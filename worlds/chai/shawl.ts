import * as THREE from 'three/webgpu'
import { attribute, bumpMap, faceDirection, float, mix, mx_fractal_noise_float, mx_noise_float, positionLocal, sin, smoothstep, uniform, uv, vec3 } from 'three/tsl'
import { edgelight, own, tone } from './place.ts'
import { file } from '@core/files'

/** The grid the wool was hung on, in tools/cloth/drape.ts: threads across, threads down, and how the file counts metres. */
const NU = 84, NV = 44, UNIT = 1 / 8000
const FINER = 2
const U = NU * FINER, V = NV * FINER

export interface Look { wool: string; stripe: string; wide: number; long: number; pane: number }

/** Between the threads of the file the cloth is still a curve, or its folds would show corners against the light. */
function finer(raw: Int16Array, from: number) {
  const out = new Float32Array((U + 1) * (V + 1) * 3)
  const w = (f: number) => [((2 - f) * f - 1) * f * 0.5, ((3 * f - 5) * f * f + 2) * 0.5, ((4 - 3 * f) * f + 1) * f * 0.5, (f - 1) * f * f * 0.5]
  const at = (u: number, v: number) => from + (Math.min(NV, Math.max(0, v)) * (NU + 1) + Math.min(NU, Math.max(0, u))) * 3
  for (let v = 0, o = 0; v <= V; v++) {
    const y = Math.min(NV - 1, Math.floor(v / FINER)), wy = w(v / FINER - y)
    for (let u = 0; u <= U; u++, o += 3) {
      const x = Math.min(NU - 1, Math.floor(u / FINER)), wx = w(u / FINER - x)
      for (let b = 0; b < 4; b++) for (let a = 0; a < 4; a++) { const k = wx[a] * wy[b] * UNIT; if (!k) continue; const i = at(x + a - 1, y + b - 1); out[o] += raw[i] * k; out[o + 1] += raw[i + 1] * k; out[o + 2] += raw[i + 2] * k }
    }
  }
  return out
}

const TASSELS = 64, KNOT = 4
/** The two short ends of a shawl are never hemmed: what is left of the warp is knotted and hangs. */
function fringe(p: Float32Array, out: number[]) {
  const at = (u: number, v: number, e: number) => p[(v * (U + 1) + u) * 3 + e]
  for (const end of [0, U]) for (let t = 0; t < TASSELS; t++) {
    const f = ((t + 0.5) / TASSELS) * V, v = Math.min(V - 1, Math.floor(f)), k = f - v, inner = end ? U - 3 : 3
    const A = [0, 1, 2].map((e) => at(end, v, e) * (1 - k) + at(end, v + 1, e) * k), B = [0, 1, 2].map((e) => at(inner, v, e) * (1 - k) + at(inner, v + 1, e) * k), S = [0, 1, 2].map((e) => at(end, v + 1, e) - at(end, v, e))
    const n = Math.hypot(...A.map((a, e) => a - B[e])) || 1, m = Math.hypot(...S) || 1, long = 0.042 + 0.012 * Math.sin(t * 7.3)
    for (let r = 0; r < KNOT; r++) {
      const q = r / (KNOT - 1), wide = [0.0022, 0.0034, 0.0026, 0.0046][r], sink = q * q * 0.75 + q * 0.12
      for (const s of [-1, 1]) for (let e = 0; e < 3; e++) out.push(A[e] + ((A[e] - B[e]) / n) * long * q * (1 - sink) + (S[e] / m) * wide * s + (e === 1 ? -long * sink : 0))
    }
  }
}

function normals(p: Float32Array, index: number[]) {
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setIndex(index); g.computeVertexNormals()
  return g.attributes.normal as THREE.BufferAttribute
}

/** How far each spot lies below the wool round it: folds are dark at the bottom whatever the light does. */
function hollows(p: Float32Array, n: ArrayLike<number>, count: number) {
  const out = new Float32Array(count).fill(1)
  for (let v = 0; v <= V; v++) for (let u = 0; u <= U; u++) {
    const i = (v * (U + 1) + u) * 3
    let deep = 0
    for (const [r, k] of [[4, 0.5], [9, 0.5]]) for (const [a, b] of [[1, 0], [-1, 0], [0.7, 0.7], [-0.7, 0.7], [0.7, -0.7], [-0.7, -0.7]]) {
      const x = Math.min(U, Math.max(0, Math.round(u + a * r))), y = Math.min(V, Math.max(0, Math.round(v + b * r * 0.6))), j = (y * (U + 1) + x) * 3
      const dx = p[j] - p[i], dy = p[j + 1] - p[i + 1], dz = p[j + 2] - p[i + 2], l = Math.hypot(dx, dy, dz) + 1e-3
      deep += (k / 6) * Math.max(-0.4, (dx * n[i] + dy * n[i + 1] + dz * n[i + 2]) / l)
    }
    out[i / 3] = Math.min(1.12, Math.max(0.3, 1 - deep * 2.1))
  }
  return out
}

/**
 * One rectangle of wool in four states: held shut, let open by an arm that holds a glass, lifted by that arm to his mouth,
 * and with the glass held out to you. It was hung on his own body once, thread by thread, and only goes from one state to the next here.
 */
export async function shawl(id: string, look: Look) {
  const raw = new Int16Array(await (await fetch(file(`${import.meta.env.BASE_URL}worlds/chai/${id}.shawl`))).arrayBuffer())
  const size = (NU + 1) * (NV + 1) * 3
  const shapes = [0, 1, 2, 3].map((s) => { const cloth = finer(raw, s * size), more: number[] = []; fringe(cloth, more); const all = new Float32Array(cloth.length + more.length); all.set(cloth); all.set(more, cloth.length); return all })
  const wool = (U + 1) * (V + 1), index: number[] = []
  for (let v = 0; v < V; v++) for (let u = 0; u < U; u++) { const a = v * (U + 1) + u, c = a + U + 1; index.push(a, a + 1, c, a + 1, c + 1, c) }
  for (let t = 0; t < TASSELS * 2; t++) for (let r = 0; r < KNOT - 1; r++) { const a = wool + (t * KNOT + r) * 2; index.push(a, a + 1, a + 2, a + 1, a + 3, a + 2) }
  const count = shapes[0].length / 3, cloth = new Float32Array(count * 2)
  for (let i = 0; i < count; i++) {
    if (i < wool) { cloth[i * 2] = ((i % (U + 1)) / U) * look.wide; cloth[i * 2 + 1] = (Math.floor(i / (U + 1)) / V) * look.long; continue }
    const t = Math.floor((i - wool) / (KNOT * 2)); cloth[i * 2] = t < TASSELS ? 0 : look.wide; cloth[i * 2 + 1] = (((t % TASSELS) + 0.5) / TASSELS) * look.long
  }
  const g = new THREE.BufferGeometry(), N = shapes.map((p) => normals(p, index))
  g.setIndex(index)
  g.setAttribute('position', new THREE.BufferAttribute(shapes[0], 3)); g.setAttribute('normal', N[0]); g.setAttribute('uv', new THREE.BufferAttribute(cloth, 2))
  const hollow = hollows(shapes[0], N[0].array, count)
  for (let i = wool; i < count; i++) hollow[i] = 0.9
  g.setAttribute('hollow', new THREE.BufferAttribute(hollow, 1))
  g.morphAttributes.position = shapes.slice(1).map((p) => new THREE.BufferAttribute(p, 3))
  g.morphAttributes.normal = N.slice(1)
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 1.1, 0), 0.95)

  const m = new THREE.MeshPhysicalNodeMaterial({ roughness: 1, side: THREE.DoubleSide, sheen: 0.45, sheenRoughness: 0.55 })
  m.sheenColor.set(look.stripe)
  const s = uv() as any, wide = own(look.wide), long = own(look.long)
  const end = s.x.min(wide.sub(s.x)), edge = s.y.min(long.sub(s.y))
  const line = (x: any, at: number, w: number) => smoothstep(w, w * 0.75, x.sub(at).abs()) as any
  // a woven border across each end, a thin line along the sides, and on some a windowpane check
  const comb = smoothstep(0.35, 0.6, s.y.mul(38).fract().sub(0.5).abs().mul(2)) as any
  const border = line(end, 0.052, 0.013).add(line(end, 0.083, 0.004)).add(line(end, 0.02, 0.004)).add(line(end, 0.118, 0.012).mul(comb)).add(line(edge, 0.022, 0.004)).clamp(0, 1)
  const pane = line(s.x.div(0.118).fract(), 0.5, 0.035).add(line(s.y.div(0.118).fract(), 0.5, 0.035)).clamp(0, 1)
  const worn = mx_fractal_noise_float((vec3 as any)(s.x.mul(9), s.y.mul(5), 1), 3).mul(0.16).add(1)
  const weave = mx_noise_float((vec3 as any)(s.x.mul(170), s.y.mul(420), 2)).mul(0.22).add(1)
  const inside = faceDirection.lessThan(0).select(float(0.42), float(1))
  const c = mix(tone(look.wool), tone(look.stripe), border.mul(0.85).max(pane.mul(own(look.pane)))).mul(worn).mul(weave)
  const deep = (attribute('hollow', 'float') as any).mul(inside)
  m.colorNode = c.mul(deep)
  m.normalNode = bumpMap(mx_noise_float((vec3 as any)(s.x.mul(120), s.y.mul(300), 5)).mul(0.0011).add(mx_noise_float((vec3 as any)(s.x.mul(26), s.y.mul(17), 9)).mul(0.0022)), float(1))
  m.emissiveNode = edgelight(c, own(1.5)).mul(deep.min(1))
  // the free part never hangs quite still, and it trails a little behind a man who moves
  const time = uniform(0), swing = uniform(new THREE.Vector3())
  const free = smoothstep(0.25, 1, s.y.div(long)) as any
  const stir = sin(s.x.mul(7).add(time.mul(1.1))).mul(0.6).add(sin(s.x.mul(15).sub(time.mul(1.7)).add(s.y.mul(4))).mul(0.4)).mul(0.0045)
  m.positionNode = (positionLocal as any).add((vec3 as any)(swing.x.add(stir), (swing as any).length().mul(0.12), swing.z.add(stir)).mul(free.mul(free)))
  const mesh = new THREE.Mesh(g, m)
  mesh.receiveShadow = true
  const root = new THREE.Group()
  root.add(mesh)
  return {
    root,
    /** 0 held shut, 1 open round an arm with a glass; how far that arm has gone up to his mouth, and how far out to you. */
    set(open: number, sip: number, held: number) { const w = mesh.morphTargetInfluences!, near = open * (1 - held); w[0] = near * (1 - sip); w[1] = near * sip; w[2] = open * held },
    stir(t: number, x: number, z: number) { time.value = t; swing.value.set(x, 0, z) },
  }
}
export type Shawl = Awaited<ReturnType<typeof shawl>>
