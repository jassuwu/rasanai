// Everything light enough for the fan to move: ribbons on the cage, your own hair, dust in the beam, lint on the wires, spit.
import * as THREE from 'three/webgpu'
import {
  Fn, attribute, color, cross, dot, float, mix, normalView, normalize, positionGeometry, positionView, pow, screenUV, sin, smoothstep,
  texture, uv, varying, vec2, vec3, viewportSharedTexture,
} from 'three/tsl'
import { clamp, drift, random, wander } from '@core/feel'
import type { Stage } from '@core/stage'
import { Cloth } from './cloth.ts'
import { RIM, WIRES, cage, lean } from './fanbody.ts'
import { V, mesh } from './make.ts'
import { wind, type Air } from './wind.ts'

/** Satin strips knotted to the front wires. They exist so that you can see the wind. */
export function ribbons(scene: THREE.Scene, headGroup: THREE.Group, weave: THREE.Texture) {
  const looks: [number, number, number, string, number][] = [[0.128, 2.25, 0.46, '#c2331f', 0.017], [0.134, 2.12, 0.36, '#d9a43a', 0.012], [0.139, 0.62, 0.4, '#c2331f', 0.015]]
  const v = new THREE.Vector3(), inv = new THREE.Matrix4(), w = new THREE.Vector3()
  // One satin for all three, with the dye carried by the cloth.
  const m = new THREE.MeshPhysicalNodeMaterial({ side: THREE.DoubleSide, roughness: 0.42, sheen: 0.6, sheenRoughness: 0.35 })
  const dye: any = attribute('dye', 'vec3'), satin = texture(weave, uv().mul(vec2(0.5, 0.5))).r
  // Edges have frayed, and the free end more so.
  const edge = smoothstep(0.5, 0.42, uv().x.sub(0.5).abs())
  m.colorNode = mix(dye.mul(0.55), dye, edge.mul(satin.mul(0.4).add(0.75)))
  m.sheenColor = new THREE.Color('#ffc9a8')
  const paint = (g: THREE.BufferGeometry, tone: string) => {
    const c = new THREE.Color(tone), n = g.attributes.position.count, a = new Float32Array(n * 3)
    for (let i = 0; i < n; i++) c.toArray(a, i * 3)
    return g.setAttribute('dye', new THREE.BufferAttribute(a, 3))
  }
  const list = looks.map(([r, a, long, tone, wide], n) => {
    const tie = V(Math.cos(a) * r, Math.sin(a) * r, cage(r) + 0.004)
    const rows = Math.round(long / 0.017)
    const cloth = new Cloth({
      columns: 3, rows, size: [wide, long], weight: 0.085, drag: 1.5, bend: 0.16, damping: 0.6, substeps: 5, passes: 5, uv: [1, long / wide], curl: 0.16 + n * 0.05,
      place: (u, k, out) => { headGroup.localToWorld(out.copy(tie)); const twist = k * 5 + n; out.x += (u - 0.5) * wide * Math.cos(twist) + Math.sin(k * 7 + n) * 0.012 * k; out.y -= k * long; out.z += 0.004 + k * 0.02 + (u - 0.5) * wide * Math.sin(twist) },
      pinned: (_c, row) => row === 0,
    })
    // While the fan is off they lie against the wires.
    cloth.collide = (p, i) => {
      v.set(p[i], p[i + 1], p[i + 2]).applyMatrix4(inv)
      const d = Math.hypot(v.x, v.y)
      if (d > RIM + 0.012 || v.z < -0.05) return
      const z = (d < RIM ? cage(d) : 0.02) + 0.0025
      if (v.z < z) { v.z = z; v.applyMatrix4(headGroup.matrixWorld); p[i] = v.x; p[i + 1] = v.y; p[i + 2] = v.z }
    }
    paint(cloth.geometry, tone)
    const o = mesh(cloth.geometry, m)
    o.frustumCulled = false
    scene.add(o)
    const knot = mesh(paint(new THREE.TorusKnotGeometry(0.0042, 0.0019, 40, 6, 2, 3), tone), m)
    knot.position.copy(tie); knot.position.z -= 0.003; knot.scale.set(1.2, 0.9, 0.9); knot.rotation.z = n
    headGroup.add(knot)
    return { cloth, tie, wide }
  })
  // Satin has a thickness. Where a strip turns its edge to you, or twists through itself, this narrow core keeps it one unbroken line.
  // It always faces the eye and lies a hair behind the strip, so it is only seen where the strip is thinner than it.
  const total = list.reduce((n, r) => n + r.cloth.rows, 0) * 2
  const cg = new THREE.BufferGeometry(), cp = new Float32Array(total * 3), cn = new Float32Array(total * 3), cu = new Float32Array(total * 2), cd = new Float32Array(total * 3), ci: number[] = []
  {
    let o = 0
    list.forEach(({ cloth }, n) => {
      const c = new THREE.Color(looks[n][3]), t = cloth.geometry.attributes.uv
      for (let r = 0; r < cloth.rows; r++) for (let e = 0; e < 2; e++, o++) {
        cu[o * 2] = 0.3 + 0.4 * e; cu[o * 2 + 1] = t.getY(r * 3); c.toArray(cd, o * 3)
        if (e && r < cloth.rows - 1) ci.push(o - 1, o, o + 1, o, o + 2, o + 1)
      }
    })
  }
  cg.setAttribute('position', new THREE.BufferAttribute(cp, 3).setUsage(THREE.DynamicDrawUsage)); cg.setAttribute('normal', new THREE.BufferAttribute(cn, 3).setUsage(THREE.DynamicDrawUsage))
  cg.setAttribute('uv', new THREE.BufferAttribute(cu, 2)); cg.setAttribute('dye', new THREE.BufferAttribute(cd, 3)); cg.setIndex(ci)
  const core = new THREE.Mesh(cg, m)
  core.frustumCulled = false; core.receiveShadow = true
  scene.add(core)
  const along = new THREE.Vector3(), to = new THREE.Vector3(), side = new THREE.Vector3(), face = new THREE.Vector3()
  return {
    list,
    /** Lays the cores along the strips: a third of their width, and never under three pixels. */
    show(eye: THREE.Vector3, fov: number) {
      const px = (Math.tan((fov * Math.PI) / 360) * 2) / innerHeight
      let o = 0
      for (const { cloth, wide } of list) {
        const p = cloth.p, n = cloth.n, R = cloth.rows
        for (let row = 0; row < R; row++) {
          const a = row * 9 + 3, u = Math.max(0, row - 1) * 9 + 3, d = Math.min(R - 1, row + 1) * 9 + 3
          to.set(p[a] - eye.x, p[a + 1] - eye.y, p[a + 2] - eye.z)
          const far = to.length() + 1e-9
          along.set(p[d] - p[u], p[d + 1] - p[u + 1], p[d + 2] - p[u + 2])
          side.crossVectors(to, along)
          // Coming straight at the eye it has no side of its own: the last one will do.
          if (side.lengthSq() > 1e-12) side.normalize(); else side.set(1, 0, 0)
          face.set(n[a], n[a + 1], n[a + 2])
          if (face.dot(to) > 0) face.negate()
          face.addScaledVector(to, -0.6 / far).normalize()
          const half = Math.max(wide * 0.15, px * far * 1.6), back = 0.0012 / far
          for (let e = -1; e < 2; e += 2, o += 3) {
            cp[o] = p[a] + side.x * half * e + to.x * back; cp[o + 1] = p[a + 1] + side.y * half * e + to.y * back; cp[o + 2] = p[a + 2] + side.z * half * e + to.z * back
            cn[o] = face.x; cn[o + 1] = face.y; cn[o + 2] = face.z
          }
        }
      }
      cg.attributes.position.needsUpdate = cg.attributes.normal.needsUpdate = true
    },
    /** Mean flutter, 0..1. */
    flutter: 0,
    /** Your breath keeps the ribbons out from between your eye and the flower. `k` 0..1 is how firmly. */
    part(eye: THREE.Vector3, hub: THREE.Vector3, k: number) {
      const line = to.copy(eye).sub(hub), far = line.length(); line.divideScalar(far)
      for (const { cloth, tie } of list) {
        const { p, q, fixed } = cloth, step = 1 / 300
        for (let i = 0; i < fixed.length; i++) {
          if (fixed[i]) continue
          const a = i * 3; w.set(p[a] - hub.x, p[a + 1] - hub.y, p[a + 2] - hub.z)
          const along = w.dot(line); if (along < 0.075 || along > far) continue
          w.addScaledVector(line, -along)
          // The sight line narrows to a point at the eye.
          const lat = w.length(), clear = 0.2 * (1 - along / far) + 0.035; if (lat > clear) continue
          if (lat < 0.03) w.set(Math.sign(tie.x) || 1, 0.2, 0)
          w.normalize().multiplyScalar(k * 0.6 * (1 - (lat / clear) ** 2) * step)
          q[a] -= w.x; q[a + 1] -= w.y; q[a + 2] -= w.z
        }
      }
    },
    step(dt: number, air: Air) {
      headGroup.updateWorldMatrix(true, false)
      inv.copy(headGroup.matrixWorld).invert()
      let f = 0
      for (const { cloth, tie, wide } of list) {
        for (let c = 0; c < 3; c++) { w.copy(tie); w.x += (c - 1) * wide * 0.22; headGroup.localToWorld(w); cloth.hold(c, w.x, w.y, w.z) }
        cloth.step(dt, air)
        f += cloth.liveliness
      }
      this.flutter = clamp(f / list.length / 3)
    },
  }
}

/** Hair in the corners of your eyes. It lives in camera space, so the wind is turned to meet it. */
export function hair(st: Stage, key: { dir: any; color: any; fill: any }) {
  const r = random('hair')
  const GUIDES = 22, EACH = 9, NODES = 11
  const p = new Float32Array(GUIDES * NODES * 3), q = new Float32Array(p.length)
  const root: THREE.Vector3[] = [], length: number[] = [], bias: THREE.Vector3[] = []
  for (let g = 0; g < GUIDES; g++) {
    const side = g % 2 ? 1 : -1, k = r()
    // Temples and fringe, just past the edge of sight.
    root.push(V(side * (0.03 + 0.05 * r()), 0.04 + r() * 0.012, -0.05 - 0.05 * k))
    length.push(0.055 + r() * 0.055)
    bias.push(V(side * (0.002 + r() * 0.01), 0, (r() - 0.5) * 0.012))
    for (let n = 0; n < NODES; n++) { const i = (g * NODES + n) * 3, s = (n / (NODES - 1)) * length[g]; p[i] = root[g].x; p[i + 1] = root[g].y - s; p[i + 2] = root[g].z }
  }
  q.set(p)
  const S = GUIDES * EACH, pos = new Float32Array(S * NODES * 2 * 3), tan = new Float32Array(pos.length), k01 = new Float32Array(S * NODES * 2)
  const idx: number[] = [], off: THREE.Vector3[] = [], spread: number[] = []
  for (let s = 0; s < S; s++) {
    off.push(V((r() - 0.5) * 0.005, (r() - 0.5) * 0.004, (r() - 0.5) * 0.005)); spread.push(0.4 + r() * 1.8)
    for (let n = 0; n < NODES; n++) { const a = (s * NODES + n) * 2; k01[a] = k01[a + 1] = n / (NODES - 1); if (n < NODES - 1) idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2) }
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage))
  g.setAttribute('along', new THREE.BufferAttribute(tan, 3).setUsage(THREE.DynamicDrawUsage))
  g.setAttribute('k', new THREE.BufferAttribute(k01, 1))
  g.setIndex(idx)
  const m = new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide })
  const t: any = normalize(attribute('along', 'vec3')), view: any = normalize(positionView).negate()
  const tl: any = dot(t, key.dir), sinL: any = float(1).sub(tl.mul(tl)).max(0).sqrt()
  const half: any = normalize(key.dir.add(view)), th: any = dot(t, half)
  const gloss = pow(float(1).sub(th.mul(th)).max(0).sqrt(), float(90))
  m.colorNode = (color('#2a1a10') as any).mul(vec3(key.color).mul(sinL.mul(0.16)).add(vec3(key.fill).mul(1.6))).add(vec3(key.color).mul(gloss.mul(0.05))).add(color('#120a06').mul(0.02))
  const o = new THREE.Mesh(g, m)
  o.frustumCulled = false
  st.camera.add(o)
  const w = new THREE.Vector3(), iq = new THREE.Quaternion(), down = new THREE.Vector3(), prevPos = new THREE.Vector3(), prevQ = new THREE.Quaternion(), moved = new THREE.Vector3(), eye = new THREE.Vector3()
  let first = true
  return {
    mesh: o,
    /** `show` 0..1: how much of it hangs in your eyes. */
    step(dt: number, air: Air, show: number) {
      const cam = st.camera
      iq.copy(cam.quaternion).invert()
      if (first) { prevPos.copy(cam.position); prevQ.copy(cam.quaternion); first = false }
      moved.copy(cam.position).sub(prevPos).applyQuaternion(iq); prevPos.copy(cam.position)
      eye.copy(cam.position)
      down.set(0, -9.81, 0).applyQuaternion(iq)
      const n = 3, h = Math.min(dt, 1 / 30) / n
      for (let s = 0; s < n; s++) for (let gi = 0; gi < GUIDES; gi++) {
        const base = root[gi]
        wind(air, eye.x + base.x, eye.y + base.y * 0.4, eye.z - 0.05, w).applyQuaternion(iq)
        const gust = 1 + 0.5 * wander(air.time * 7 + gi * 3.1, 50)
        // The face splits the wind: it slides off sideways and up over the brow.
        const wx = w.x * gust + Math.sign(base.x) * w.z * 0.42 + wander(air.time * 11 + gi, 51) * w.z * 0.35, wy = w.y * gust + w.z * 0.26 + wander(air.time * 9 + gi * 2, 52) * w.z * 0.3, wz = w.z * gust * 0.62
        const seg = length[gi] / (NODES - 1)
        for (let k = 0; k < NODES; k++) {
          const i = (gi * NODES + k) * 3
          if (k < 1) { p[i] = base.x; p[i + 1] = base.y; p[i + 2] = base.z; continue }
          const loose = k / NODES
          for (let c = 0; c < 3; c++) {
            const air1 = c === 0 ? wx : c === 1 ? wy : wz, g1 = c === 0 ? down.x : c === 1 ? down.y : down.z
            // The strand keeps its place in the room while the head moves off without it.
            let v = (p[i + c] - q[i + c]) / h
            v += (g1 + (air1 - v) * 7.5 * (0.6 + loose)) * h
            q[i + c] = p[i + c]
            p[i + c] += v * h - (s === 0 ? (c === 0 ? moved.x : c === 1 ? moved.y : moved.z) * 0.6 * loose : 0)
          }
          // Hair remembers its curl.
          const rest = bias[gi]
          p[i] += (base.x + rest.x * k * 0.7 - p[i]) * 0.012; p[i + 1] += (base.y - seg * k * 0.94 - p[i + 1]) * 0.016; p[i + 2] += (base.z + rest.z * loose - p[i + 2]) * 0.02
        }
        for (let it = 0; it < 3; it++) for (let k = 1; k < NODES; k++) {
          const b = (gi * NODES + k) * 3, a = b - 3
          const dx = p[b] - p[a], dy = p[b + 1] - p[a + 1], dz = p[b + 2] - p[a + 2], d = Math.hypot(dx, dy, dz) + 1e-9, f = (d - seg) / d
          const wa = k === 1 ? 0 : 0.35, wb = 1 - wa
          p[a] += dx * f * wa; p[a + 1] += dy * f * wa; p[a + 2] += dz * f * wa
          p[b] -= dx * f * wb; p[b + 1] -= dy * f * wb; p[b + 2] -= dz * f * wb
          if (p[b + 2] > -0.032) p[b + 2] = -0.032
        }
      }
      o.visible = show > 0.02
      if (!o.visible) return
      for (let s = 0; s < S; s++) {
        const gi = s % GUIDES, o3 = off[s], sp = spread[s]
        for (let k = 0; k < NODES; k++) {
          const i = (gi * NODES + k) * 3, a = (gi * NODES + Math.max(0, k - 1)) * 3, b = (gi * NODES + Math.min(NODES - 1, k + 1)) * 3
          const f = k / (NODES - 1), grow = 0.35 + sp * f
          const x = p[i] + o3.x * grow, y = p[i + 1] + o3.y * grow, z = p[i + 2] + o3.z * grow
          const tx = p[b] - p[a], ty = p[b + 1] - p[a + 1], l = Math.hypot(tx, ty) + 1e-9
          const thick = 0.00011 * (1 - f * 0.75) * show, j = (s * NODES + k) * 6
          pos[j] = x - (ty / l) * thick; pos[j + 1] = y + (tx / l) * thick; pos[j + 2] = z
          pos[j + 3] = x + (ty / l) * thick; pos[j + 4] = y - (tx / l) * thick; pos[j + 5] = z
          for (let e = 0; e < 2; e++) { tan[j + e * 3] = tx; tan[j + e * 3 + 1] = ty; tan[j + e * 3 + 2] = p[b + 2] - p[a + 2] }
        }
      }
      g.attributes.position.needsUpdate = true
      g.attributes.along.needsUpdate = true
    },
  }
}

/** Dust that shows only where the lamp finds it. */
export function motes(scene: THREE.Scene, lit: (x: number, y: number, z: number) => number, tone: any) {
  const N = 260, r = random('motes')
  const at = new Float32Array(N * 3), glow = new Float32Array(N), size = new Float32Array(N), v = new THREE.Vector3()
  const lo = V(-0.75, 0.7, -0.6), hi = V(0.85, 1.5, 0.85)
  for (let i = 0; i < N; i++) { at[i * 3] = r.range(lo.x, hi.x); at[i * 3 + 1] = r.range(lo.y, hi.y); at[i * 3 + 2] = r.range(lo.z, hi.z); size[i] = r.range(0.4, 1.3) ** 2 }
  const g = new THREE.InstancedBufferGeometry()
  const quad = new THREE.PlaneGeometry(1, 1)
  g.index = quad.index
  g.setAttribute('position', quad.attributes.position); g.setAttribute('uv', quad.attributes.uv)
  const A = new THREE.InstancedBufferAttribute(at, 3).setUsage(THREE.DynamicDrawUsage), G = new THREE.InstancedBufferAttribute(glow, 1).setUsage(THREE.DynamicDrawUsage)
  g.setAttribute('at', A); g.setAttribute('glow', G); g.setAttribute('big', new THREE.InstancedBufferAttribute(size, 1))
  g.instanceCount = N
  const m = new THREE.SpriteNodeMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending })
  m.positionNode = attribute('at', 'vec3')
  m.scaleNode = attribute('big', 'float').mul(0.0011)
  const d = uv().sub(0.5).length()
  m.colorNode = vec3(tone).mul(varying(attribute('glow', 'float')))
  m.opacityNode = smoothstep(0.5, 0.1, d)
  const o = new THREE.Mesh(g, m)
  o.frustumCulled = false
  o.renderOrder = 5
  scene.add(o)
  return {
    /** `still` 0..1: hanging where they are, and catching the light. */
    step(dt: number, air: Air, still = 0) {
      const own = dt
      dt *= 1 - 0.97 * still
      for (let i = 0; i < N; i++) {
        const a = i * 3
        wind(air, at[a], at[a + 1], at[a + 2], v)
        at[a] += v.x * dt * 0.8; at[a + 1] += (v.y * 0.8 - 0.004 * size[i]) * dt; at[a + 2] += v.z * dt * 0.8
        let out = false
        if (at[a] < lo.x || at[a] > hi.x || at[a + 1] < lo.y || at[a + 1] > hi.y || at[a + 2] < lo.z || at[a + 2] > hi.z) { out = true; at[a] = r.range(lo.x, hi.x); at[a + 1] = r.range(lo.y, hi.y); at[a + 2] = r.range(lo.z, 0) }
        const want = lit(at[a], at[a + 1], at[a + 2]) * (0.5 + 0.5 * Math.sin(air.time * (0.7 + size[i]) + i) + 1.6 * still)
        glow[i] = out ? 0 : glow[i] + (want - glow[i]) * Math.min(1, own * 4)
      }
      A.needsUpdate = G.needsUpdate = true
    },
  }
}

/** Grey fluff caught on the cage. Every strand holds on by one end. */
export function lint(headGroup: THREE.Group, uTime: any, uWind: any, light: any) {
  const N = 1100, r = random('lint')
  const base = new THREE.PlaneGeometry(1, 1, 1, 5)
  const g = new THREE.InstancedBufferGeometry()
  g.index = base.index
  g.setAttribute('position', base.attributes.position); g.setAttribute('uv', base.attributes.uv)
  const at = new Float32Array(N * 3), way = new Float32Array(N * 4)
  let clumpA = 0, clumpR = 0
  for (let i = 0; i < N; i++) {
    // It gathers in tufts, mostly where wires cross.
    if (i % 11 === 0) { clumpR = r.chance(0.55) ? r.pick([0.0865, 0.146, 0.043]) + r.range(-0.003, 0.003) : r.range(0.05, 0.198); clumpA = r.int(0, WIRES / 2 - 1) * 2 }
    const rr = clumpR + r.normal() * 0.0035, a = (clumpA / WIRES) * Math.PI * 2 - lean(rr) + r.range(-0.0008, 0.0008) / rr
    at[i * 3] = Math.cos(a) * rr; at[i * 3 + 1] = Math.sin(a) * rr; at[i * 3 + 2] = cage(rr) + r.range(-0.0006, 0.0009)
    way[i * 4] = r.range(-1, 1); way[i * 4 + 1] = r.range(-1, 0.6); way[i * 4 + 2] = r.range(0.0008, 0.0036) * (r.chance(0.05) ? 2.4 : 1); way[i * 4 + 3] = r.range(0, 40)
  }
  g.setAttribute('at', new THREE.InstancedBufferAttribute(at, 3)); g.setAttribute('way', new THREE.InstancedBufferAttribute(way, 4))
  g.instanceCount = N
  const m = new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide })
  m.positionNode = Fn(() => {
    const k: any = uv().y, w: any = attribute('way', 'vec4'), p: any = attribute('at', 'vec3')
    const t: any = uTime.mul(23).add(w.w), blow: any = uWind
    const hang: any = vec3(w.x.mul(0.8), w.y.sub(0.5), w.x.mul(w.y).mul(0.5).add(0.35))
    const flap: any = vec3(sin(t.add(k.mul(3))).mul(0.32), sin(t.mul(1.37).add(k.mul(2.4))).mul(0.32), 1.15)
    const dir: any = normalize((mix as any)(hang, flap.add(vec3(w.x, w.y, 0).mul(0.35)), blow.min(1)))
    const curl: any = vec3(sin(k.mul(5).add(w.w)), sin(k.mul(4).add(w.w.mul(2))), sin(k.mul(6).add(w.w.mul(3)))).mul(0.55).mul(k).mul(float(1.2).sub(blow.mul(0.7)))
    const at2 = p.add(dir.add(curl).mul(w.z).mul(k))
    const across = normalize(cross(dir, vec3(0.2, 0.3, 1))).mul(positionGeometry.x).mul(0.0003).mul(float(1.3).sub(k))
    return at2.add(across) as any
  })()
  m.colorNode = (color('#9b948a') as any).mul(vec3(light)).mul(uv().y.mul(0.5).add(0.6))
  const o = new THREE.Mesh(g, m)
  o.frustumCulled = false
  headGroup.add(o)
  return o
}

/** What comes out of a mouth that close. Beads that land on the wires, catch the lamp, creep, and dry. */
export function spit(headGroup: THREE.Group, key: { dir: any; color: any }) {
  const N = 110, r = random('spit')
  const g = new THREE.SphereGeometry(1, 14, 10)
  // A bead is a lens: it holds the whole picture behind it upside down, with a dark rim and one hard spark of lamp.
  const m = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: true })
  const n: any = normalView, view: any = normalize(positionView).negate()
  const face = n.dot(view).max(0)
  const held = viewportSharedTexture(screenUV.add(vec2(n.x, n.y.negate()).mul(-0.11).mul(float(1.15).sub(face)))).rgb
  const spark: any = n.dot(normalize(key.dir.add(view))).max(0)
  const second: any = n.dot(normalize(vec3(-0.5, 0.35, 0.8))).max(0)
  m.colorNode = held.mul(smoothstep(0.05, 0.62, face).mul(0.95).add(0.12)).add(vec3(key.color).mul(pow(spark, float(260)).mul(5).add(pow(spark, float(14)).mul(0.16)))).add(vec3(key.color).mul(pow(second, float(120)).mul(0.5)))
    .add(vec3(key.color).mul(pow(float(1).sub(face), float(3)).mul(0.12)))
  const o = new THREE.InstancedMesh(g, m, N)
  o.frustumCulled = false
  o.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
  o.renderOrder = 4
  headGroup.add(o)
  const drops = Array.from({ length: N }, () => ({ r: 0.1, wire: 0, size: 0, full: 0, age: 1e3, side: 0, slip: 0, wob: 0 }))
  const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), P = new THREE.Vector3(), S = new THREE.Vector3(), E = new THREE.Euler()
  let next = 0, owed = 0
  for (let i = 0; i < N; i++) o.setMatrixAt(i, M.makeScale(0, 0, 0))
  return {
    mesh: o,
    /** Lands around x, y in the fan's own frame. */
    spray(dt: number, x: number, y: number, amount: number) {
      owed += amount * dt * 7
      while (owed > 1) {
        owed--
        const d = drops[next]; next = (next + 1) % N
        const px = x + r.normal() * 0.02, py = y + r.normal() * 0.017
        d.r = clamp(Math.hypot(px, py), 0.046, 0.19)
        const turn = (Math.atan2(py, px) + lean(d.r)) / (Math.PI * 2) * WIRES
        d.wire = d.r < 0.09 ? Math.round(turn / 2) * 2 : Math.round(turn)
        d.full = 0.00055 + 0.0016 * r() ** 2.6; d.size = 0; d.age = 0; d.side = r.range(-0.7, 0.7); d.slip = d.full > 0.0011 ? r.range(0.2, 1) : 0; d.wob = 1
      }
    },
    step(dt: number, power: number, t: number) {
      for (let i = 0; i < N; i++) {
        const d = drops[i]
        if (d.age > 95) { if (d.size > 0) { d.size = 0; o.setMatrixAt(i, M.makeScale(0, 0, 0)) } continue }
        d.age += dt * (1 + power * 0.6)
        d.wob *= Math.exp(-dt * 9)
        d.size = d.full * Math.min(1, d.age * 30) * (1 - (d.age / 95) ** 3)
        const a = (d.wire / WIRES) * Math.PI * 2 - lean(d.r)
        // Fat ones walk down their wire, a little at a time.
        if (d.slip > 0) { const down = Math.sin(a); const stick = drift(t * 0.7 + i, 90) > 0.1 ? 1 : 0; d.r = clamp(d.r - down * d.slip * 0.0035 * stick * dt, 0.045, 0.2) }
        P.set(Math.cos(a) * d.r, Math.sin(a) * d.r, cage(d.r) + 0.0007 + d.size * 0.25)
        P.x += Math.sin(a) * d.side * 0.0006; P.y -= Math.cos(a) * d.side * 0.0006 + d.size * 0.25
        const w = 1 + Math.sin(d.age * 70) * 0.25 * d.wob
        E.set(0, 0, a); Q.setFromEuler(E)
        S.set(d.size * 1.25 * w, d.size / w, d.size * 0.85)
        o.setMatrixAt(i, M.compose(P, Q, S))
      }
      o.instanceMatrix.needsUpdate = true
    },
  }
}
