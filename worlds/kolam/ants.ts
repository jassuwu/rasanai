// Small black ants. They live in a crack at the foot of the step, keep to a trail, walk along the lines rather than
// across them, stop to touch feelers when they meet, and carry the flour home a grain at a time.
import * as THREE from 'three/webgpu'
import { Fn, attribute, cos, float, max, mix, normalLocal, positionLocal, sin, step, transformNormalToView, varying, vec3 } from 'three/tsl'
import { clamp, damp, drift, random, smooth } from '@core/feel'
import type { Flour } from './flour'
import { STEP, type Kolam } from './pulli'

export const MOST = 280
/** the crack they come out of */
export const NEST = { x: -0.652, z: 0.135 }

/** How many are out, by hours since the wash. */
export const crowd = (since: number) => smooth(since, 1.45, 2.9) * (1 - smooth(since, 8, 12.4)) * 0.94 + smooth(since, 0.9, 1.6) * (1 - smooth(since, 13, 14.5)) * 0.06

interface Ant {
  /** 0 inside, 1 going out, 2 at the flour, 3 going home, 4 scouting */
  state: number
  road: Road | null
  /** metres along the road, and where on it this one stops */
  s: number
  stop: number
  side: number
  speed: number
  wait: number
  carry: number
  pause: number
  x: number
  z: number
  turn: number
  phase: number
  size: number
  seed: number
  goal: { x: number; z: number } | null
}
interface Road { p: Float32Array; n: number }
const GAP = STEP * 2

export interface Ants {
  mesh: THREE.InstancedMesh | THREE.Mesh
  list: Ant[]
  /** flour that exists right now: they only walk to what is there */
  update(dt: number, t: number, since: number): void
  /** sends the nearest free one to a place; tells when it has taken its grain and when it has gone */
  invite(x: number, z: number): { ant: Ant; state(): 'coming' | 'tasting' | 'leaving' | 'gone'; release(): void } | null
  /** puts the right number on the ground at once, already spread along the roads */
  crowdNow(since: number): void
  /** a new pattern: everybody is at home, two or three are already looking about */
  use(kolam: Kolam, day: number, since: number): void
  /** everybody stops for a moment */
  freeze(): void
  on(f: { take?(x: number, z: number): void }): void
}

export function makeAnts(kolam: Kolam, flour: Flour, day: number, since0: number): Ants {
  const rnd = random('ants:' + day)
  let roads = makeRoads(kolam, day)
  const geometry = antShape()
  const place = new THREE.InstancedBufferAttribute(new Float32Array(MOST * 4), 4).setUsage(THREE.DynamicDrawUsage)
  const life = new THREE.InstancedBufferAttribute(new Float32Array(MOST * 4), 4).setUsage(THREE.DynamicDrawUsage)
  geometry.setAttribute('place', place)
  geometry.setAttribute('life', life)
  geometry.instanceCount = 0
  geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 5)

  const m = new THREE.MeshPhysicalNodeMaterial({ roughness: 0.32 })
  const at: any = attribute('place', 'vec4'), li: any = attribute('life', 'vec4'), leg: any = attribute('leg', 'vec4'), part: any = attribute('part', 'vec2')
  const c = cos(at.w), s = sin(at.w)
  const spin = (v: any) => vec3(v.x.mul(c).sub(v.z.mul(s)), v.y, v.x.mul(s).add(v.z.mul(c)))
  const moved = Fn(() => {
    const p: any = (positionLocal as any).toVar()
    // tripod gait: three legs carry while three swing
    const w = li.x.add(leg.z)
    const swing = sin(w).mul(-0.34).mul(li.w).mul(leg.y.sign()), rise = max(cos(w), 0).mul(0.0011).mul(li.w)
    const rx = p.x.sub(leg.x), rz = p.z.sub(leg.y), cs = cos(swing), sn = sin(swing)
    const isLeg = step(0.001, leg.w)
    p.x.assign(mix(p.x, leg.x.add(rx.mul(cs).sub(rz.mul(sn))), isLeg))
    p.z.assign(mix(p.z, leg.y.add(rx.mul(sn).add(rz.mul(cs))), isLeg))
    p.y.addAssign(rise.mul(leg.w).mul(isLeg))
    // feelers never stop
    const feel = part.x
    p.z.addAssign(sin(li.x.mul(0.31).add(p.z.mul(4000))).mul(0.0007).mul(feel))
    p.y.addAssign(sin(li.x.mul(0.43).add(1)).mul(0.0005).sub(li.z.mul(0.0011)).mul(feel))
    // head goes down to the grain
    const front = max(p.x.sub(0.0008), 0)
    p.y.subAssign(front.mul(li.z).mul(0.42))
    p.assign(mix(p, vec3(0.0034, 0.0014, 0).add(p.sub(vec3(0.0034, 0.0014, 0)).mul(li.y)), part.y))
    return spin(p.mul(at.y.fract().mul(0.6).add(0.75))).add(vec3(at.x, at.y.floor().mul(0.0001), at.z))
  })
  m.positionNode = moved()
  ;(m as any).castShadowPositionNode = moved()
  m.normalNode = transformNormalToView(spin(normalLocal))
  const white: any = varying(part.y)
  m.colorNode = mix(mix(vec3(0.02, 0.0125, 0.01), vec3(0.07, 0.024, 0.012), (varying((positionLocal as any).x.add(0.0015).mul(300).clamp(0, 1)) as any).mul(0.6)), vec3(0.88, 0.85, 0.79), white)
  m.roughnessNode = mix(float(0.3), float(0.95), white)
  const mesh = new THREE.Mesh(geometry, m)
  mesh.frustumCulled = false
  mesh.castShadow = true
  mesh.receiveShadow = true

  const list: Ant[] = []
  for (let i = 0; i < MOST; i++) {
    const a: Ant = { state: 0, road: null, s: 0, stop: 0, side: 0, speed: 0, wait: 0, carry: 0, pause: 0, x: NEST.x, z: NEST.z, turn: 0, phase: rnd() * 9, size: rnd.range(0.2, 0.8), seed: i, goal: null }
    list.push(a)
  }
  let live = 0
  const want = (since: number) => Math.round(crowd(since) * MOST)
  let hush = 0
  let listen: { take?(x: number, z: number): void } = {}

  const leave = (a: Ant, scattered: boolean) => {
    a.road = roads[Math.floor(rnd() ** 1.6 * roads.length)]
    a.stop = a.road.n * GAP * (0.22 + 0.78 * rnd() ** 0.8)
    a.side = (rnd() - 0.5) * 0.011
    a.speed = rnd.range(0.019, 0.032)
    a.state = 1; a.carry = 0; a.s = 0; a.wait = 0; a.goal = null
    if (scattered) { const home = rnd.chance(0.45); a.s = a.stop * rnd(); if (home) { a.state = 3; a.carry = rnd.chance(0.86) ? 1 : 0 } }
  }
  const crowdNow = (since: number) => {
    live = Math.max(3, want(since))
    for (let i = 0; i < live; i++) leave(list[i], true)
    // before anyone else is up, two or three are already looking about
    if (crowd(since) < 0.05) for (let i = 0; i < live; i++) { const a = list[i]; a.state = 4; a.x = rnd.range(-0.42, 0.1); a.z = rnd.range(0.12, 0.42); a.turn = rnd() * 6.28; a.speed = 0.02; a.carry = 0; a.road = null }
  }
  crowdNow(since0)

  const p2 = { x: 0, z: 0, tx: 1, tz: 0 }
  const on = (r: Road, d: number) => {
    const f = clamp(d / GAP, 0, r.n - 1.001), i = Math.floor(f), k = f - i, o = i * 2
    p2.x = r.p[o] + (r.p[o + 2] - r.p[o]) * k; p2.z = r.p[o + 1] + (r.p[o + 3] - r.p[o + 1]) * k
    const j = Math.min(r.n - 1, i + 3) * 2, h = Math.max(0, i - 2) * 2
    const dx = r.p[j] - r.p[h], dz = r.p[j + 1] - r.p[h + 1], l = Math.hypot(dx, dz) || 1
    p2.tx = dx / l; p2.tz = dz / l
  }
  const face = (a: Ant, to: number, rate: number, dt: number) => { let d = (to - a.turn) % 6.28318; if (d > Math.PI) d -= 6.28318; if (d < -Math.PI) d += 6.28318; a.turn += d * (1 - Math.exp(-rate * dt)) }

  let cursor = 0
  const ants: Ants = {
    mesh, list, crowdNow,
    on(f) { listen = { ...listen, ...f } },
    freeze() { hush = 0.5 },
    use(k, d, since) { roads = makeRoads(k, d); for (const a of list) { a.state = 0; a.carry = 0; a.goal = null; a.wait = rnd() * 9 } crowdNow(since) },
    invite(x, z) {
      let best: Ant | null = null, near = 9
      for (let i = 0; i < live; i++) { const a = list[i]; if (a.state === 0 || a.carry || a.goal) continue; const d = Math.hypot(a.x - x, a.z - z); if (d > 0.05 && d < near) { near = d; best = a } }
      if (!best) return null
      const a = best
      // called from the edge of what can be seen from down there, so nobody waits a minute for a guest
      if (near > 0.16) { a.x = x - 0.128; a.z = z + (rnd() - 0.3) * 0.05; a.turn = drift(x * 50, 3) * 0.6 }
      a.goal = { x, z }; a.state = 4; a.speed = 0.034
      let step2: 'coming' | 'tasting' | 'leaving' | 'gone' = 'coming'
      const guest = a as Ant & { done?: (s: typeof step2) => void }
      guest.done = (s) => { step2 = s }
      return { ant: a, state: () => step2, release() { a.goal = null; guest.done = undefined; if (a.state === 4) a.speed = 0.022 } }
    },
    update(dt, t, since) {
      const target = Math.max(3, want(since))
      while (live < target) { const a = list[live++]; a.state = 0; a.wait = rnd() * 6 }
      hush = Math.max(0, hush - dt)
      // meetings, a few checks each frame
      for (let n = 0; n < 900; n++) {
        cursor = (cursor + 1) % (live * live || 1)
        const a = list[cursor % live], b = list[Math.floor(cursor / live)]
        if (a === b || a.pause !== 0 || b.pause !== 0 || a.state === 0 || b.state === 0 || a.state === b.state) continue
        const d2 = (a.x - b.x) ** 2 + (a.z - b.z) ** 2
        if (d2 < 0.0065 ** 2 && Math.cos(a.turn - b.turn) < -0.3 && (a.seed + b.seed) % 3 === 0) { a.pause = b.pause = 0.25 + ((a.seed * 7 + b.seed) % 5) * 0.12; const push = a.side > b.side ? 1 : -1; a.side += push * 0.0022; b.side += push * 0.0022 }
      }
      for (let i = 0; i < live; i++) {
        const a = list[i]
        let v = 0
        if (a.pause > 0) { a.pause -= dt; if (a.pause <= 0) a.pause = -0.8 } else if (a.pause < 0) a.pause = Math.min(0, a.pause + dt)
        const held = hush > 0 || a.pause > 0
        if (a.state === 0) { a.wait -= dt; if (a.wait <= 0 && i < target) leave(a, false) }
        else if (a.state === 1 || a.state === 3) {
          const r = a.road!, dir = a.state === 1 ? 1 : -1
          // they hurry, hesitate, hurry
          const mood = 0.62 + 0.55 * drift(t * 0.9 + a.seed * 3.1, 7)
          v = held ? 0 : a.speed * Math.max(0.08, mood) * (a.carry ? 0.78 : 1)
          a.s += v * dt * dir
          on(r, a.s)
          const keep = a.side + dir * 0.0026 + drift(a.s * 38 + a.seed, 3) * 0.0034
          const x = p2.x - p2.tz * keep, z = p2.z + p2.tx * keep
          const dx = x - a.x, dz = z - a.z
          if (Math.hypot(dx, dz) > 1e-5) face(a, Math.atan2(p2.tz * dir + dz * 14, p2.tx * dir + dx * 14) + drift(t * 1.7 + a.seed, 2) * 0.3, 12, dt)
          a.x = damp(a.x, x, 20, dt); a.z = damp(a.z, z, 20, dt)
          if (Math.hypot(a.x - x, a.z - z) > 0.03) { a.x = x; a.z = z }
          if (a.state === 1 && a.s >= a.stop) { a.state = 2; a.wait = 1.1 + rnd() * 2.6 }
          if (a.state === 3 && a.s <= 0.002) { a.state = 0; a.wait = 1 + rnd() * 9; a.carry = 0 }
        } else if (a.state === 2) {
          a.wait -= dt
          if (!a.carry && a.wait < 0.5) { a.carry = flour.amount(a.x, a.z) > 0.01 || since > 1.6 ? 1 : 0; flour.lift(a.x + Math.cos(a.turn) * 0.004, a.z + Math.sin(a.turn) * 0.004, 0.0009, 0.5); listen.take?.(a.x, a.z) }
          if (a.wait <= 0) { a.state = 3; a.side = -a.side }
        } else if (a.state === 4) v = wander(a, dt, t, held)
        a.phase += (v / 0.0031) * 6.2832 * dt + (a.state === 2 ? dt * 1.5 : dt * 0.6)
        const y = Math.min(12, flour.amount(a.x, a.z) * 7)
        place.setXYZW(i, a.x, Math.floor(y) + a.size, a.z, a.turn)
        const down = a.state === 2 || (a as any).tasting ? 1 : 0
        const was = life.getZ(i)
        life.setXYZW(i, a.phase, a.state === 0 ? 0 : damp(life.getY(i), a.carry, 9, dt), damp(was, down, 7, dt), damp(life.getW(i), clamp(v / 0.008), 14, dt))
        if (a.state === 0) place.setX(i, -50)
      }
      geometry.instanceCount = live
      place.needsUpdate = life.needsUpdate = true
    },
  }
  return ants

  /** Alone, with no trail: loops and doubts, until something calls. */
  function wander(a: Ant, dt: number, t: number, held: boolean) {
    const g = a as Ant & { done?: (s: 'coming' | 'tasting' | 'leaving' | 'gone') => void; tasting?: number; back?: number }
    let v = held ? 0 : a.speed * (0.7 + 0.5 * drift(t * 1.3 + a.seed * 7, 9))
    if (g.tasting) {
      g.tasting += dt
      v = 0
      a.turn += drift(t * 2.2, 4) * dt * 0.7
      if (!a.carry && g.tasting > 2.7) { a.carry = 1; flour.lift(a.x + Math.cos(a.turn) * 0.0042, a.z + Math.sin(a.turn) * 0.0042, 0.0014, 0.85); listen.take?.(a.x, a.z) }
      if (g.tasting > 3.9) { g.tasting = 0; g.back = 0; g.done?.('leaving') }
      return v
    }
    if (a.carry) {
      // home by the nearest road: along your line for a while, then over open ground to the crack
      g.back = (g.back ?? 0) + dt
      const dx = NEST.x - a.x, dz = NEST.z - a.z, d = Math.hypot(dx, dz)
      face(a, Math.atan2(dz, dx) + drift(t * 0.8, 6) * 0.55, 3, dt)
      v *= 0.95
      if (d < 0.008) { a.state = 0; a.carry = 0; a.wait = 8; a.goal = null; g.done?.('gone'); g.done = undefined; return 0 }
    } else if (a.goal) {
      const dx = a.goal.x - a.x, dz = a.goal.z - a.z, d = Math.hypot(dx, dz)
      face(a, Math.atan2(dz, dx) + drift(t * 1.1 + 5, 6) * smooth(d, 0.01, 0.1) * 1.1, 4.5, dt)
      if (d < 0.0052) { g.tasting = 0.001; g.done?.('tasting') }
    } else {
      a.turn += drift(t * 0.7 + a.seed * 5, 11) * dt * 2.6
      const out = Math.hypot(a.x + 0.12, a.z - 0.22)
      if (out > 0.36) face(a, Math.atan2(0.22 - a.z, -0.12 - a.x), 1.6, dt)
      if (drift(t * 0.45 + a.seed * 2, 13) > 0.45) v = 0
    }
    a.x += Math.cos(a.turn) * v * dt
    a.z += Math.sin(a.turn) * v * dt
    return v
  }
}

/** From the crack to the nearest flour, then along the strands. */
function makeRoads(k: Kolam, day: number): Road[] {
  const rnd = random('roads:' + day)
  const roads: Road[] = []
  for (const s of k.strands) {
    const len = s.length / 4
    let best = 0, near = 9
    for (let i = 0; i < len; i++) { const d = Math.hypot(s[i * 4] - NEST.x, s[i * 4 + 1] - NEST.z); if (d < near) { near = d; best = i } }
    const ex = s[best * 4], ez = s[best * 4 + 1], bend = rnd.range(-0.06, 0.06)
    for (const dir of [1, -1]) {
      const pts: number[] = []
      const n = Math.max(8, Math.round(near / GAP))
      for (let i = 0; i < n; i++) {
        const u = i / n, w = Math.sin(u * Math.PI)
        const nx = -(ez - NEST.z) / near, nz = (ex - NEST.x) / near
        const off = w * bend + drift(u * 5, day % 97) * 0.012 * w
        pts.push(NEST.x + (ex - NEST.x) * u + nx * off, NEST.z + (ez - NEST.z) * u + nz * off)
      }
      const run = Math.min(len * 0.5, 900)
      for (let i = 0; i < run; i += 2) { const j = (((best + dir * i) % len) + len) % len; pts.push(s[j * 4], s[j * 4 + 1]) }
      roads.push({ p: Float32Array.from(pts), n: pts.length / 2 })
    }
  }
  return roads
}

/** One ant, 5 mm long, head toward +x. leg: pivot x, pivot z, phase, how far down the leg. part: feeler, grain. */
function antShape() {
  const pos: number[] = [], nor: number[] = [], leg: number[] = [], part: number[] = []
  const v = new THREE.Vector3(), n = new THREE.Vector3()
  const add = (g: THREE.BufferGeometry, l: (p: THREE.Vector3) => [number, number, number, number], q: [number, number]) => {
    const f = g.index ? g.toNonIndexed() : g
    const P = f.attributes.position, N = f.attributes.normal
    for (let i = 0; i < P.count; i++) { v.fromBufferAttribute(P, i); n.fromBufferAttribute(N, i); pos.push(v.x, v.y, v.z); nor.push(n.x, n.y, n.z); leg.push(...l(v)); part.push(...q) }
  }
  const none = (): [number, number, number, number] => [0, 0, 0, 0]
  const egg = (x: number, y: number, rx: number, ry: number, rz: number, tilt = 0, seg = 10) => { const g = new THREE.SphereGeometry(1, seg, 7); g.scale(rx, ry, rz); g.rotateZ(tilt); g.translate(x, y, 0); return g }
  add(egg(-0.00165, 0.00118, 0.00115, 0.00078, 0.00078, 0.14, 12), none, [0, 0]) // gaster
  add(egg(-0.00052, 0.00108, 0.0002, 0.00026, 0.00018), none, [0, 0]) // waist
  add(egg(0.00022, 0.00124, 0.00068, 0.00038, 0.00034, 0.1), none, [0, 0])
  add(egg(0.00062, 0.00138, 0.0003, 0.00034, 0.0003), none, [0, 0])
  add(egg(0.00132, 0.00132, 0.00054, 0.0004, 0.00048, -0.32, 12), none, [0, 0]) // head
  for (const s of [-1, 1]) {
    add(stick([0.00176, 0.00108, s * 0.00012], [0.00205, 0.00092, s * 0.00002], 0.00006), none, [0, 0]) // jaws
    add(stick([0.00158, 0.00148, s * 0.0002], [0.00205, 0.0021, s * 0.00066], 0.000045), none, [0.35, 0])
    add(stick([0.00205, 0.0021, s * 0.00066], [0.0031, 0.0016, s * 0.0011], 0.00004), none, [1, 0])
  }
  // legs: front, middle, back; alternate three move together
  const roots = [0.00058, 0.0002, -0.00016], feet: [number, number][] = [[0.0021, 0.0017], [0.00015, 0.0024], [-0.00235, 0.0019]]
  for (let i = 0; i < 3; i++) for (const s of [-1, 1]) {
    const phase = ((i + (s > 0 ? 1 : 0)) % 2) * Math.PI
    const root: [number, number, number] = [roots[i], 0.00108, s * 0.00026]
    const knee: [number, number, number] = [roots[i] + (feet[i][0] - roots[i]) * 0.42, 0.0021, s * (0.00026 + (feet[i][1] - 0.00026) * 0.45)]
    const ankle: [number, number, number] = [roots[i] + (feet[i][0] - roots[i]) * 0.8, 0.00055, s * (0.00026 + (feet[i][1] - 0.00026) * 0.82)]
    const foot: [number, number, number] = [feet[i][0], 0.00002, s * feet[i][1]]
    const reach = Math.hypot(foot[0] - root[0], foot[2] - root[2])
    const l = (p: THREE.Vector3): [number, number, number, number] => [root[0], root[2], phase, Math.max(0.002, Math.hypot(p.x - root[0], p.z - root[2]) / reach)]
    add(stick(root, knee, 0.000085), l, [0, 0]); add(stick(knee, ankle, 0.00006), l, [0, 0]); add(stick(ankle, foot, 0.00004), l, [0, 0])
  }
  // the grain
  const grain = new THREE.IcosahedronGeometry(0.00052, 1)
  const gp = grain.attributes.position, r = random('grain')
  const seen = new Map<string, number>()
  for (let i = 0; i < gp.count; i++) { v.fromBufferAttribute(gp, i); const k = v.toArray().map((x) => x.toFixed(6)).join(); if (!seen.has(k)) seen.set(k, r.range(0.72, 1.2)); v.multiplyScalar(seen.get(k)!); gp.setXYZ(i, v.x * 1.25 + 0.0025, v.y + 0.00118, v.z) }
  grain.computeVertexNormals()
  add(grain, none, [0, 1])

  const g = new THREE.InstancedBufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3))
  g.setAttribute('leg', new THREE.Float32BufferAttribute(leg, 4))
  g.setAttribute('part', new THREE.Float32BufferAttribute(part, 2))
  return g
}

function stick(a: [number, number, number], b: [number, number, number], r: number) {
  const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b)
  const g = new THREE.CylinderGeometry(r * 0.75, r, A.distanceTo(B), 5, 1, true)
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), B.clone().sub(A).normalize()))
  g.translate((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2)
  return g
}
