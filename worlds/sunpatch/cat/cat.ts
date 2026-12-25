import * as THREE from 'three/webgpu'
import { Fn, attribute, cameraPosition, cameraViewMatrix, float, mix, modelWorldMatrix, mx_noise_float, normalWorld, positionLocal, positionPrevious, positionWorld, reflect, smoothstep, uniform, varying, vec3, vec4 } from 'three/tsl'
import { MeshBVH, acceleratedRaycast } from 'three-mesh-bvh'
import { clamp, damp, drift, lerp, random, smooth, spring } from '@core/feel'
import type { Stage } from '@core/stage'
import { light } from '../sun.ts'
import { EARS, EAR_ROOT, earPoint } from './ears.ts'
import { CAPSULES, bones, hairMaterial, strands, touch, type Coat } from './fur.ts'
import { file } from '@core/files'

type V = [number, number, number]
const EYE: V = [0.0182, 0.0042, 0.0318]
const EYE_R = 0.0098
export type Pose = 'curled' | 'sitting'

export interface Visitor {
  root: THREE.Group
  pose: Pose | null
  /** Puts it there. Only ever called while nobody is looking. */
  /** `aside`: how far its body is turned away from the way its face will go. */
  settle(pose: Pose | null, at?: THREE.Vector3, facing?: number, aside?: number): void
  /** 1 when it has noticed you. */
  regard: number
  hit(ray: THREE.Raycaster): { point: THREE.Vector3; normal: THREE.Vector3 } | null
  /** Whether it lies on this spot of the floor, or within `room` of it. */
  covers(x: number, z: number, room: number): boolean
  /** The hand, every frame it is out. */
  feel(capsules: { a: THREE.Vector3; b: THREE.Vector3; r: number }[], velocity: THREE.Vector3): void
  /** How much it is being stroked right now, and how content it is with life. */
  stroke: number
  content: number
  breath: number
  blink(slow?: boolean): void
  /** A slow one, that many seconds from now. */
  blinkSoon(seconds: number): void
  flick(): void
  onFlick: (() => void) | null
  /** Sun on its ears, 0..1. */
  sun: number
}

interface Body { group: THREE.Group; hit: THREE.Mesh; rig: ReturnType<typeof bones>; run: ((d: number) => void) | null; shade: (first: boolean) => void; ears: THREE.Group[]; lids: [THREE.Object3D, THREE.Object3D][]; eyes: THREE.Object3D[]; face: THREE.Group; head: THREE.Vector3; pupil: any }

async function load(name: Pose) {
  const buf = await (await fetch(file(`/worlds/sunpatch/${name}.bin`))).arrayBuffer()
  const size = new Uint32Array(buf, 0, 1)[0]
  const h = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, size)))
  let o = 4 + size
  const idx = new Uint32Array(buf, o, h.m); o += h.m * 4
  const i16 = (k: number) => { const a = new Int16Array(buf, o, h.n * 3), f = new Float32Array(h.n * 3); for (let i = 0; i < f.length; i++) f[i] = (a[i] / 32767) * k; o += h.n * 6; return f }
  const pos = i16(h.scale), nrm = i16(1), flow = i16(1)
  const rgba = new Uint8Array(buf, o, h.n * 4); o += h.n * 4
  const tag = new Uint8Array(buf, o, h.n * 4)
  return { h, idx, pos, nrm, flow, rgba, tag }
}

const hashed = (x: number, y: number, z: number) => { let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(z, 2147483647 - 1274126177); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 2147483648 - 1 }
/** Smooth noise, -1..1. */
function soft(x: number, y: number, z: number) {
  const X = Math.floor(x), Y = Math.floor(y), Z = Math.floor(z)
  const f = (t: number) => t * t * (3 - 2 * t), u = f(x - X), v = f(y - Y), w = f(z - Z)
  const row = (j: number, k: number) => hashed(X, Y + j, Z + k) * (1 - u) + hashed(X + 1, Y + j, Z + k) * u
  return (row(0, 0) * (1 - v) + row(1, 0) * v) * (1 - w) + (row(0, 1) * (1 - v) + row(1, 1) * v) * w
}

function grow(d: Awaited<ReturnType<typeof load>>, count: number, seed: string): Coat {
  const rnd = random(seed)
  const n = d.idx.length / 3
  const sum = new Float32Array(n)
  let total = 0
  const { pos, idx } = d
  for (let i = 0; i < n; i++) {
    const a = idx[i * 3] * 3, b = idx[i * 3 + 1] * 3, c = idx[i * 3 + 2] * 3
    const ux = pos[b] - pos[a], uy = pos[b + 1] - pos[a + 1], uz = pos[b + 2] - pos[a + 2], vx = pos[c] - pos[a], vy = pos[c + 1] - pos[a + 1], vz = pos[c + 2] - pos[a + 2]
    // Short hair needs to be thicker sown than long hair, and nobody sees the belly.
    const fur = d.rgba[idx[i * 3] * 4 + 3] / 255 * 0.03
    const want = fur < 0.0008 ? 0 : clamp(0.012 / fur, 0.7, 2.6) * (pos[a + 1] < 0.004 ? 0.2 : 1)
    total += Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx) * want
    sum[i] = total
  }
  const out: Coat = { count, root: new Float32Array(count * 4), nrm: new Float32Array(count * 4), flow: new Float32Array(count * 4), col: new Float32Array(count * 4), tag: new Float32Array(count * 4), width: 0.00017 }
  for (let k = 0; k < count; k++) {
    const want = rnd() * total
    let lo = 0, hi = n - 1
    while (lo < hi) { const m = (lo + hi) >> 1; if (sum[m] < want) lo = m + 1; else hi = m }
    let u = rnd(), v = rnd()
    if (u + v > 1) { u = 1 - u; v = 1 - v }
    const w = 1 - u - v
    const a = idx[lo * 3], b = idx[lo * 3 + 1], c = idx[lo * 3 + 2]
    const three = (arr: ArrayLike<number>, s: number, j: number) => arr[a * s + j] * w + arr[b * s + j] * u + arr[c * s + j] * v
    const o = k * 4
    for (let j = 0; j < 3; j++) {
      out.root[o + j] = three(pos, 3, j); out.nrm[o + j] = three(d.nrm, 3, j); out.flow[o + j] = three(d.flow, 3, j)
      out.col[o + j] = (three(d.rgba, 4, j) / 255) ** 2
    }
    // Neighbours lean together, which is what makes locks instead of static.
    const [px, py, pz] = [out.root[o], out.root[o + 1], out.root[o + 2]]
    for (let j = 0; j < 3; j++) out.flow[o + j] += soft(px * 150 + j * 17, py * 150, pz * 150) * 0.24 + soft(px * 50, py * 50 + j * 31, pz * 50) * 0.16
    const long = (three(d.rgba, 4, 3) / 255) * 0.03
    // A few guard hairs stand past the rest and catch the light first.
    const guard = rnd.chance(0.07)
    out.root[o + 3] = long * rnd.range(0.72, 1.08) * (guard ? 1.35 : 1)
    out.nrm[o + 3] = rnd()
    out.col[o + 3] = clamp(0.36 + long * 7 + (guard ? 0.12 : 0), 0.3, 0.66)
    for (let j = 0; j < 4; j++) out.tag[o + j] = three(d.tag, 4, j) / 255
  }
  return out
}

/** Hairs placed by hand: whiskers, brows, the tufts inside an ear. */
function placed(list: { p: V; n: V; d: V; l: number; c: V; up: number }[], width: number): Coat {
  const k = list.length
  const o: Coat = { count: k, root: new Float32Array(k * 4), nrm: new Float32Array(k * 4), flow: new Float32Array(k * 4), col: new Float32Array(k * 4), tag: new Float32Array(k * 4), width }
  const rnd = random('whisker')
  list.forEach((h, i) => { o.root.set([...h.p, h.l], i * 4); o.nrm.set([...h.n, rnd()], i * 4); o.flow.set([...h.d, 0], i * 4); o.col.set([...h.c, h.up], i * 4) })
  return o
}

const view = (v: any): any => (varying as any)(cameraViewMatrix.mul(modelWorldMatrix.mul(vec4(v, 0))).xyz).normalize()

function body(st: Stage, d: Awaited<ReturnType<typeof load>>, count: number, hands: ReturnType<typeof touch>): Body {
  const { h } = d
  const group = new THREE.Group()
  const rig = bones()
  const [hp, hx, hy, hz] = (h.head as V[]).map((v) => new THREE.Vector3(...v))
  const neck = hp.clone().addScaledVector(hz, -0.035).addScaledVector(hy, -0.012)
  rig.u.headAt.value.copy(neck)
  rig.u.tailAt.value.set(...(h.tailRoot as V))

  // --- skin: what shows between the hairs
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.BufferAttribute(d.pos, 3))
  g.setAttribute('normal', new THREE.BufferAttribute(d.nrm, 3))
  g.setAttribute('flow', new THREE.BufferAttribute(d.flow, 3))
  g.setAttribute('coat', new THREE.BufferAttribute(d.rgba, 4, true))
  g.setAttribute('tag', new THREE.BufferAttribute(d.tag, 4, true))
  g.setIndex(new THREE.BufferAttribute(d.idx, 1))
  const tag = attribute('tag', 'vec4') as any, coat = attribute('coat', 'vec4') as any, nn = attribute('normal', 'vec3') as any
  const bare = smoothstep(0.03, 0.0, coat.w)
  const skin = hairMaterial({
    along: view(rig.vector(attribute('flow', 'vec3') as any, tag)), out: view(rig.vector(nn, tag)), tip: mix(float(0.12), float(0.8), varying(bare)), albedo: (varying(coat.xyz.mul(coat.xyz)) as any).mul(0.8),
    thin: float(0.1),
  })
  skin.positionNode = (Fn as any)(() => { const at = rig.point(positionLocal, nn, tag).toVar(); positionPrevious.assign(at); return at })()
  skin.castShadowPositionNode = rig.point(positionLocal.add(nn.mul(coat.w.mul(0.03 * 0.42))), nn, tag)
  // Shadows are cast by the side the sun sees. Cast by the far side, light creeps in under the tail where it meets the floor.
  skin.shadowSide = THREE.FrontSide
  skin.receivedShadowPositionNode = varying(modelWorldMatrix.mul(vec4(rig.point(attribute('position', 'vec3') as any, nn, tag).add(rig.vector(nn, tag).mul(0.012)), 1)).xyz).add((light.L as any).mul(0.014))
  const hit = new THREE.Mesh(g, skin)
  hit.castShadow = hit.receiveShadow = true
  hit.frustumCulled = false
  g.computeBoundingBox(); g.computeBoundingSphere()
  ;(g as any).boundsTree = new MeshBVH(g)
  hit.raycast = acceleratedRaycast
  group.add(hit)

  const fur = strands(st, grow(d, count, h.n + 'fur'), rig, hands)
  group.add(fur.mesh)

  // --- the face hangs on the same bone, as ordinary objects
  const face = new THREE.Group()
  const frame = new THREE.Group()
  frame.matrixAutoUpdate = false
  frame.matrix.makeBasis(hx, hy, hz).setPosition(hp.clone().sub(neck))
  face.position.copy(neck)
  face.add(frame)
  group.add(face)

  const rnd = random('face')
  const GINGER: V = [0.60, 0.255, 0.072], CREAM: V = [0.82, 0.60, 0.36], WHISKER: V = [0.74, 0.69, 0.60]
  const ears = EARS.map((e) => {
    const A = 16, B = 14
    const pos: number[] = [], idx: number[] = [], rim: number[] = []
    for (let j = 0; j <= B; j++) for (let i = 0; i <= A; i++) { const u = (i / A) * 2 - 1, v = j / B; const q = earPoint(e, u, v); pos.push(q[0] - e.side * EAR_ROOT[0], q[1] - EAR_ROOT[1], q[2] - EAR_ROOT[2]); rim.push(u, v) }
    for (let j = 0; j < B; j++) for (let i = 0; i < A; i++) { const a = j * (A + 1) + i; e.side > 0 ? idx.push(a, a + A + 1, a + 1, a + 1, a + A + 1, a + A + 2) : idx.push(a, a + 1, a + A + 1, a + 1, a + A + 2, a + A + 1) }
    const eg = new THREE.BufferGeometry()
    eg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); eg.setAttribute('uv', new THREE.Float32BufferAttribute(rim, 2)); eg.setIndex(idx); eg.computeVertexNormals()
    // Thin skin with blood in it. With the sun behind, this is the brightest red in the room after your own eyelids.
    const em = new THREE.MeshPhysicalNodeMaterial({ side: THREE.DoubleSide, roughness: 0.7 })
    const uvn = attribute('uv', 'vec2') as any
    // Down too short to draw: streaks that run up and out from the root.
    const down = mx_noise_float(vec3(uvn.x.mul(26), uvn.y.mul(4).sub(uvn.x.abs().mul(3)), 7)).mul(0.24).add(1)
    em.colorNode = mix(vec3(0.30, 0.125, 0.085), vec3(0.36, 0.15, 0.06), smoothstep(0.55, 1, uvn.x.abs())).mul(smoothstep(-0.2, 0.6, uvn.y)).mul(down)
    const seenFrom = Fn(() => {
      const p = varying(modelWorldMatrix.mul(vec4(positionLocal, 1)).xyz)
      void p
      // thick and dark at the root, thin at the rim, with two vessels fanning up it
      const thin = uvn.y.clamp(0, 1).pow(1.6).mul(0.85).add(uvn.x.abs().pow(3).mul(0.62).mul(uvn.y.mul(0.7).add(0.3))).add(0.03)
      const vessel = smoothstep(0.10, 0.0, uvn.x.sub(uvn.y.mul(0.35).sub(0.1)).abs()).add(smoothstep(0.08, 0.0, uvn.x.add(uvn.y.mul(0.5)).add(0.05).abs())).mul(smoothstep(0.95, 0.4, uvn.y))
      const through = thin.mul(vessel.mul(-0.5).add(1)).mul(mx_noise_float(vec3(uvn.mul(4), 2)).mul(0.25).add(1))
      // A little gets through as deep red. Where more does, it is orange.
      return mix(vec3(0.66, 0.11, 0.045), vec3(1.04, 0.40, 0.13), smoothstep(0.08, 0.95, through)).mul(through).mul(down)
    })()
    const lit = uniform(1)
    em.emissiveNode = (light.beam as any).mul(seenFrom).mul(lit).mul(0.062)
    const ear = new THREE.Mesh(eg, em)
    ear.castShadow = true
    const pivot = new THREE.Group()
    pivot.position.set(e.side * EAR_ROOT[0], EAR_ROOT[1], EAR_ROOT[2])
    pivot.add(ear)
    pivot.userData.lit = lit
    const nr = eg.attributes.normal as THREE.BufferAttribute
    const hairs: Parameters<typeof placed>[0] = []
    const at = (i: number, j: number) => { const k = j * (A + 1) + i; return { p: [pos[k * 3], pos[k * 3 + 1], pos[k * 3 + 2]] as V, n: [nr.getX(k), nr.getY(k), nr.getZ(k)] as V } }
    for (let k = 0; k < 5200; k++) {
      const u = rnd.range(-1, 1), v = Math.sqrt(1 - rnd() * 0.995) * -1 + 1
      const q = earPoint(e, u, v), up = earPoint(e, u * 0.96, Math.min(1, v + 0.06))
      const near = at(clamp(Math.round((u + 1) / 2 * A), 0, A), clamp(Math.round(v * B), 0, B)).n
      // earPoint's normal points out of the cup's back on the outer side
      const back: V = near[2] > 0 ? [-near[0], -near[1], -near[2]] : near
      hairs.push({ p: [q[0] - e.side * EAR_ROOT[0] + back[0] * 0.0010, q[1] - EAR_ROOT[1], q[2] - EAR_ROOT[2] + back[2] * 0.0010], n: back, d: [(up[0] - q[0]) * 300, (up[1] - q[1]) * 300, (up[2] - q[2]) * 300], l: rnd.range(0.0035, 0.0062), c: GINGER.map((x) => x * rnd.range(0.7, 1.1)) as V, up: 0.35 })
    }
    const on = (u: number, v: number): V => { const q = earPoint(e, u, v); return [q[0] - e.side * EAR_ROOT[0], q[1] - EAR_ROOT[1], q[2] - EAR_ROOT[2]] }
    const off = (a: V, b: V): V => [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
    // Long pale hair, from the edge by the brow across the opening.
    for (let k = 0; k < 820; k++) {
      const v = Math.pow(rnd(), 1.3) * 0.56 + 0.02, front = rnd.chance(0.8), u = front ? rnd.range(-0.97, -0.6) : rnd.range(0.6, 0.95)
      hairs.push({ p: on(u, v), n: [0, 0.7, 0.7], d: [e.side * (front ? 0.95 : -0.5) * rnd.range(0.4, 1.3), 0.8, 0.15], l: rnd.range(0.009, 0.023) * (1.1 - v * 0.7), c: CREAM.map((x, j) => lerp(GINGER[j] * 0.8, x, rnd.range(0.35, 1))) as V, up: 0.36 })
    }
    // The edge is never a line: a fringe that stands out past it, and a down that thins out toward the middle.
    for (let k = 0; k < 2600; k++) {
      const s = rnd.chance(0.5) ? -1 : 1, fringe = k < 1500, v = 1 - Math.pow(rnd(), 1.25)
      const u = s * (fringe ? rnd.range(0.93, 1) : 1 - Math.pow(rnd(), 1.7) * 0.62)
      const p = on(u, v), out = off(on(s, v), on(s * 0.8, v)), up = off(on(s, Math.min(1, v + 0.05)), on(s, v - 0.03))
      const a = Math.hypot(...out) + 1e-6, b = Math.hypot(...up) + 1e-6, w = fringe ? rnd.range(0.5, 1.1) : rnd.range(0.1, 0.5)
      hairs.push({ p, n: fringe ? [out[0] / a, out[1] / a + 0.6, out[2] / a + 0.2] : [0, 0.6, 0.8], d: [out[0] / a * w + up[0] / b, out[1] / a * w + up[1] / b, out[2] / a * w + up[2] / b], l: fringe ? rnd.range(0.0026, 0.0056) : rnd.range(0.0018, 0.004), c: GINGER.map((x, j) => lerp(x, CREAM[j], rnd.range(0.1, fringe ? 0.6 : 0.85))) as V, up: fringe ? 0.5 : 0.3 })
    }
    const coatE = strands(st, placed(hairs, 0.00016), null, null)
    pivot.add(coatE.mesh)
    frame.add(pivot)
    return pivot
  })

  const pupil = uniform(0.16)
  const lidGeo = new THREE.SphereGeometry(EYE_R * 1.05, 28, 14, 0, Math.PI * 2, 0, Math.PI / 2)
  const rimGeo = new THREE.TorusGeometry(EYE_R * 1.056, 0.00085, 8, 40).rotateX(Math.PI / 2)
  const lidMat = new THREE.MeshPhysicalNodeMaterial({ roughness: 0.8 }); lidMat.color.setRGB(0.26, 0.105, 0.032)
  const rimMat = new THREE.MeshPhysicalNodeMaterial({ roughness: 0.5 }); rimMat.color.setRGB(0.035, 0.014, 0.008)
  const ball = new THREE.MeshPhysicalNodeMaterial({ roughness: 0.12, clearcoat: 1, clearcoatRoughness: 0.03 })
  const q = positionLocal.div(EYE_R)
  const slit = smoothstep(0, 0.06, q.x.abs().sub((pupil as any).mul(float(1).sub(q.y.mul(q.y).mul(2.1)).max(0))))
  const iris = smoothstep(0.86, 0.80, q.xy.length())
  ball.colorNode = mix(vec3(0.02, 0.012, 0.008), mix(vec3(0.004, 0.004, 0.004), mix(vec3(0.42, 0.36, 0.06), vec3(0.28, 0.13, 0.02), smoothstep(0.35, 0.8, q.xy.length())), slit), iris)
  // The window is behind it, so what shines in its eyes is the lit floor between you, and the light coming back off the wall.
  const nw = normalWorld, back = reflect(positionWorld.sub(cameraPosition).normalize(), nw)
  const boards = smoothstep(-0.12, -0.42, back.y).mul(smoothstep(-0.98, -0.6, back.y))
  const wall = back.dot(vec3(light.L.x.negate(), light.L.y, light.L.z.negate()).normalize()).max(0).pow(420)
  ball.emissiveNode = (light.beam as any).mul(vec3(1, 0.74, 0.46)).mul(boards.mul(0.010).mul(iris.mul(0.6).add(0.4)).add(wall.mul(0.22))).add(light.beam.mul(ball.colorNode as any).mul(iris).mul(slit).mul(0.055))
  const lids: Body['lids'] = [], eyes: THREE.Object3D[] = []
  for (const s of [-1, 1]) {
    const eye = new THREE.Group()
    eye.position.set(EYE[0] * s, EYE[1], EYE[2])
    eye.rotation.y = 0.24 * s
    const b = new THREE.Mesh(new THREE.SphereGeometry(EYE_R, 32, 24), ball)
    b.receiveShadow = true
    const lid = (down: boolean) => {
      const l = new THREE.Group()
      const m = new THREE.Mesh(lidGeo, lidMat), r = new THREE.Mesh(rimGeo, rimMat)
      if (down) m.rotation.x = Math.PI
      m.receiveShadow = true
      l.add(m, r)
      const hairs: Parameters<typeof placed>[0] = []
      for (let k = 0; k < 1100; k++) {
        const az = rnd.range(-1.45, 1.45), el = Math.pow(rnd(), 1.6) * 1.3 + 0.05
        const o: V = [Math.sin(az) * Math.cos(el), Math.sin(el) * (down ? -1 : 1), Math.cos(az) * Math.cos(el)]
        const R = EYE_R * 1.05
        const c = down ? CREAM.map((x, j) => (x * 0.3 + GINGER[j] * 0.7) * rnd.range(0.7, 1)) : GINGER.map((x) => x * rnd.range(0.62, 1.05) * lerp(0.8, 1.1, Math.min(1, el)))
        hairs.push({ p: [o[0] * R, o[1] * R, o[2] * R], n: o, d: [s * 0.55 + o[0] * 0.5, down ? -0.7 : 0.8, 0.05], l: rnd.range(0.0068, 0.0125) * (0.6 + 0.4 * Math.min(1, el * 1.6)), c: c as V, up: 0.34 })
      }
      l.add(strands(st, placed(hairs, 0.00013), null, null).mesh)
      eye.add(l)
      return l
    }
    lids.push([lid(false), lid(true)])
    eye.add(b)
    eyes.push(b)
    frame.add(eye)
  }
  const bristles: Parameters<typeof placed>[0] = []
  for (const s of [-1, 1]) {
    // Three rows of three, fanned like fingers. Closer than that and they read as one white stripe.
    for (let k = 0; k < 9; k++) {
      const row = k % 3, along = Math.floor(k / 3)
      const dir: V = [s * (0.9 + along * 0.03), (row - 1.1) * 0.36 + (along - 1) * 0.07 + rnd.range(-0.07, 0.07), 0.36 - along * 0.30]
      bristles.push({ p: [s * (0.0105 + along * 0.0028), -0.0160 + row * 0.0046, 0.0585 - along * 0.0035], n: [s * 0.35, 0.35, 0.8], d: dir, l: rnd.range(0.042, 0.070) * (row === 0 ? 0.8 : 1), c: WHISKER, up: 0.22 })
    }
    for (let k = 0; k < 3; k++) bristles.push({ p: [s * (0.016 + k * 0.003), 0.0175, 0.033], n: [0, 0.6, 0.8], d: [s * (0.3 + k * 0.2), 0.7, 0.5], l: rnd.range(0.022, 0.033), c: WHISKER, up: 0.5 })
  }
  const w = strands(st, placed(bristles, 0.00024), null, null)
  frame.add(w.mesh)
  group.visible = false
  return { group, hit, rig, run: fur.run, shade: (first) => fur.shade?.(fur.mesh, first), ears, lids, eyes, face, head: hp, pupil }
}

export async function visitor(st: Stage): Promise<Visitor> {
  const hands = touch()
  const [a, b] = await Promise.all([load('curled'), load('sitting')])
  const bodies: Record<Pose, Body> = { curled: body(st, a, 135000, hands), sitting: body(st, b, 90000, hands) }
  const root = new THREE.Group()
  root.add(bodies.curled.group, bodies.sitting.group)
  // Once behind the title, or the first touch waits for it.
  const warm = st.tick(() => { if (st.frame < 3) return; for (const b of Object.values(bodies)) { b.run?.(1 / 60); b.shade(true) } warm() })
  st.scene.add(root)

  const oval = (b: Body) => { b.hit.geometry.computeBoundingBox(); const { min, max } = b.hit.geometry.boundingBox!; return { x: (min.x + max.x) / 2, z: (min.z + max.z) / 2, a: (max.x - min.x) / 2, b: (max.z - min.z) / 2 } }
  const ovals: Record<Pose, ReturnType<typeof oval>> = { curled: oval(bodies.curled), sitting: oval(bodies.sitting) }
  const inverse = new THREE.Matrix4(), va = new THREE.Vector3(), nm = new THREE.Vector3()
  const lid = spring(0, 3.2, 0.05)
  const flickL = spring(0, 7.5, 0.62), flickR = spring(0, 7.5, 0.62)
  const nod = spring(0, 1.1, 0.25), sway = spring(0, 0.9, 0.2), roll = spring(0, 1.0, 0.2)
  const tip = spring(0, 0.8, 0.45)
  const e = new THREE.Euler(), quat = new THREE.Quaternion(), pushed = new THREE.Vector3()
  const headWorld = new THREE.Vector3()
  let nextFlick = 6, nextTail = 4, nextBlink = 3, wide = 0, blinking = 0, slowly = false, nearHead = 0, fresh = 0, phase = 0, calm = 9, pressed = false, sideways = 0, heed = 0, kindly = false

  const v: Visitor = {
    root, pose: null, regard: 0, stroke: 0, content: 0, breath: 0, sun: 1, onFlick: null,
    settle(pose, at, facing = 0, aside = 0) {
      v.pose = pose
      sideways = aside; v.regard = 0; heed = 0
      bodies.curled.group.visible = pose === 'curled'
      bodies.sitting.group.visible = pose === 'sitting'
      // Fur stands a little off the skin, so an animal set down exactly on the boards would float.
      if (at) root.position.copy(at).setY(at.y - 0.011)
      root.rotation.y = facing + aside
      root.updateMatrixWorld(true)
      fresh = 0
      lid.set(pose === 'sitting' ? 1 : 0)
      wide = pose === 'sitting' ? 1 : 0
    },
    hit(ray) {
      if (!v.pose) return null
      ;(ray as any).firstHitOnly = true
      const h = ray.intersectObject(bodies[v.pose].hit, false)[0]
      if (!h) return null
      nm.copy(h.face!.normal).transformDirection(root.matrixWorld)
      return { point: h.point, normal: nm }
    },
    covers(x, z, room) {
      if (!v.pose) return false
      const o = ovals[v.pose], c = Math.cos(root.rotation.y), s = Math.sin(root.rotation.y)
      const dx = x - root.position.x, dz = z - root.position.z
      return Math.hypot((c * dx - s * dz - o.x) / (o.a + room), (s * dx + c * dz - o.z) / (o.b + room)) < 1
    },
    feel(capsules, velocity) {
      if (!v.pose) return
      inverse.copy(root.matrixWorld).invert()
      const n = Math.min(CAPSULES, capsules.length)
      let touchHead = 0, touching = 0
      headWorld.copy(bodies[v.pose].head).applyMatrix4(root.matrixWorld)
      for (let i = 0; i < CAPSULES; i++) {
        if (i >= n) { hands.a[i].set(0, -9, 0, 0.01); hands.b[i].set(0, -9, 0, 0); continue }
        const c = capsules[i]
        va.copy(c.a).applyMatrix4(inverse); hands.a[i].set(va.x, va.y, va.z, c.r)
        va.copy(c.b).applyMatrix4(inverse); hands.b[i].set(va.x, va.y, va.z, 0)
        touchHead = Math.max(touchHead, 1 - smooth(c.b.distanceTo(headWorld), 0.05, 0.10))
        if (va.y > 0 && va.length() < 0.3) touching = 1
      }
      hands.v.value.copy(velocity).transformDirection(inverse).multiplyScalar(velocity.length())
      const speed = velocity.length()
      pressed = touching > 0
      v.stroke = touching * smooth(speed, 0.01, 0.09) * (1 - smooth(speed, 0.9, 2))
      nearHead = touchHead
      pushed.copy(hands.v.value)
    },
    blink(slow = false) { blinking = 1; slowly = slow },
    blinkSoon(seconds) { nextBlink = st.time + seconds; kindly = true },
    flick() { const s = Math.random() < 0.5 ? flickL : flickR; s.kick(11); v.onFlick?.() },
  }

  st.tick((dt, t) => {
    if (!v.pose) return
    const body = bodies[v.pose]
    fresh += dt
    // Asleep it breathes about eighteen times a minute, slower when it is content.
    phase += dt * Math.PI * 2 * (v.pose === 'curled' ? 0.31 - v.content * 0.05 : 0.42)
    const s = Math.sin(phase)
    v.breath = s > 0 ? Math.pow(s, 0.8) : -Math.pow(-s, 1.25) * 0.8
    body.rig.u.breath.value = v.breath * (v.pose === 'curled' ? 0.0036 : 0.0018)

    v.content = clamp(v.content + (v.stroke > 0.15 ? dt * 0.12 : -dt * 0.012))
    if (t > nextFlick) { v.flick(); nextFlick = t + 5 + Math.random() * 9 }
    if (nearHead > 0.6 && v.stroke > 0.2 && Math.random() < dt * 0.35) v.flick()
    flickL.step(dt); flickR.step(dt)
    const q = v.pose === 'sitting' ? 1 : 0
    const turnEar = (g: THREE.Group, side: number, f: number, seed: number) => {
      const hear = drift(t * 0.21, seed) * 0.10
      g.rotation.set(-0.05 + f * 0.05 + nearHead * -0.16, side * (hear + f * 0.62) - sideways * v.regard * (1 - heed) * 0.5, side * (-f * 0.26 - nearHead * 0.18))
    }
    turnEar(body.ears[0], -1, flickL.value * 0.09, 71)
    turnEar(body.ears[1], 1, flickR.value * 0.09, 72)

    if (t > nextTail) { tip.kick(0.8 + Math.random() * 1.6); nextTail = t + 3 + Math.random() * 9 * (1 + v.content) }
    tip.target = 0; tip.step(dt)
    body.rig.u.tail.value.copy(quat.setFromEuler(e.set(tip.value * -0.10, tip.value * 0.13, 0)) as any)

    // It leans into the hand.
    const lean = nearHead * clamp(v.stroke * 1.5)
    nod.target = lean * -0.13 + q * (0.10 + drift(t * 0.13, 5) * 0.09)
    // First it looks where it was going. Then an ear, and then the whole face comes round to you.
    heed = damp(heed, v.regard, 2.2, dt)
    sway.target = lean * clamp(pushed.x * -1.5, -0.12, 0.12) + q * (drift(t * 0.11, 6) * lerp(0.22, 0.05, heed) - sideways * heed * 0.94)
    roll.target = lean * 0.15 + q * drift(t * 0.09, 8) * 0.05
    nod.step(dt); sway.step(dt); roll.step(dt)
    quat.setFromEuler(e.set(nod.value, sway.value, roll.value))
    body.rig.u.head.value.copy(quat as any)
    body.rig.u.headBy.value.set(0, v.breath * 0.0008 + lean * 0.003, 0)
    body.face.quaternion.copy(quat)
    body.face.position.copy(body.rig.u.headAt.value).add(body.rig.u.headBy.value)

    // Eyes: a slow blink is how it says that you are all right.
    if (v.pose === 'sitting' && t > nextBlink) { v.blink(kindly || Math.random() < 0.6); kindly = false; nextBlink = t + 3.5 + Math.random() * 5 }
    if (blinking > 0) { blinking -= dt * (slowly ? 0.62 : 5); if (blinking < 0) blinking = 0 }
    const peek = v.pose === 'curled' ? smooth(nearHead, 0.5, 1) * 0.32 * (1 - v.content) : wide
    lid.hz = slowly && blinking > 0 ? 1.3 : 4
    lid.target = blinking > 0.12 ? 0 : peek
    const o = clamp(lid.step(dt))
    // Asleep, the eye sinks back into the fur and only the line of it is left.
    for (const b of body.eyes) b.parent!.position.z = EYE[2] - (1 - o) * 0.0021
    for (const [up, down] of body.lids) { up.rotation.x = 0.24 - o * 0.95; down.rotation.x = 0.24 + o * 0.42 }
    body.pupil.value = damp(body.pupil.value, 0.13 + (1 - clamp(light.beam.value.r / 5)) * 0.35, 2, dt)
    for (const ear of body.ears) ear.userData.lit.value = v.sun
    // Untouched fur has nothing to work out. What a stroke taught it fades over a minute, so now and then is enough.
    calm = v.stroke > 0 || pressed ? 0 : calm + dt
    const busy = fresh < 0.5 || calm < 2.5
    if (busy || st.frame % 12 === 0) body.run?.(Math.min(dt * (busy ? 1 : 12), 0.2))
    root.updateMatrixWorld()
    body.shade(fresh < 0.1)
  }, 30)
  return v
}
