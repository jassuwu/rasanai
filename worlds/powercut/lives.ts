// The street has a few lives of its own: somebody on a rail with a phone, a dog, a candle on its way through a house.
// They are neighbours, not visitors. No visitor is ever given their windows and the line about company never counts them.
// Where everybody is at any second is worked out from the clock, like the electricity.
import * as THREE from 'three/webgpu'
import { normalWorld, positionWorld, smoothstep, uniform, vec3 } from 'three/tsl'
import { clamp, damp, drift, smooth } from '@core/feel'
import { LIT } from './clock.ts'
import { leaner } from './leaner.ts'
import { litBy, onFronts, sources } from './light.ts'
import { plain } from './materials.ts'
import { STREET as S } from './plan.ts'
import type { Street } from './street.ts'

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z)
/** Windows the candle passes, and the two behind whoever leans on the rail. */
export const THEIRS = [82, 84, 85, 86, 75, 76]

// ---------- a phone as a torch
const u = {
  at: uniform(V()), way: uniform(V(0, -1, 0)), torch: uniform(0),
  dogA: uniform(V()), dogB: uniform(V(0, 0, 1)),
}
const LED = vec3(0.46, 0.8, 1.45)
function beam(shadow: boolean) {
  const l: any = positionWorld.sub(u.at), far: any = l.length(), d: any = l.div(far)
  const c: any = d.dot(u.way).oneMinus()
  // no lens, so no edge: a bright middle that thins out into a wide wash. The balcony it is held over stays out of it
  const spot = c.mul(-38).exp().mul(0.9).add(c.mul(-9).exp().mul(0.05)).mul(smoothstep(0.8, 6, far))
  let e: any = spot.mul(normalWorld.dot(d.negate()).max(0)).div(far.mul(far).add(30))
  if (shadow) {
    // the one thing out there that stands in the light: a body between two points
    const mid: any = u.dogA.add(u.dogB).mul(0.5), axis: any = u.dogB.sub(u.dogA), half = axis.length().mul(0.5)
    const to: any = mid.sub(u.at), along: any = to.dot(d)
    const off: any = to.sub(d.mul(along)), n = axis.normalize()
    const gap = off.sub(n.mul(off.dot(n).clamp(half.negate(), half))).length()
    e = e.mul(smoothstep(0.09, 0.2, gap).max(smoothstep(far.sub(0.05), far.add(0.1), along)))
  }
  return LED.mul(e).mul(u.torch)
}
/** What reaches the far side of the street: the evening's own light, and one phone. */
export const onStreet: any = onFronts.add(beam(true))

/** Baked light around a place, by which way a surface faces, as the walls there have it. */
function borrowed(town: Street, p: THREE.Vector3, r: number) {
  const sum = new Float32Array(6 * 9)
  town.walls.traverse((o) => {
    const g = (o as THREE.Mesh).geometry
    if (!g?.attributes.aL0) return
    const at = g.attributes.position, n = g.attributes.normal, a = g.attributes.aL0, b = g.attributes.aL1
    for (let i = 0; i < at.count; i++) {
      const dx = at.getX(i) - p.x, dy = at.getY(i) - p.y, dz = at.getZ(i) - p.z
      if (dx * dx + dy * dy + dz * dz > r * r) continue
      for (let k = 0; k < 3; k++) {
        const v = n.getComponent(i, k), f = (k * 2 + (v < 0 ? 1 : 0)) * 9, w = v * v
        if (w < 0.3) continue
        sum[f + 8] += w
        for (let c = 0; c < 4; c++) { sum[f + c] += w * a.getComponent(i, c); sum[f + 4 + c] += w * b.getComponent(i, c) }
      }
    }
  })
  for (let f = 0; f < 54; f += 9) if (sum[f + 8]) for (let c = 0; c < 8; c++) sum[f + c] /= sum[f + 8]
  // a side no wall faces gets what the others have on average
  for (let c = 0; c < 8; c++) { let s = 0, n = 0; for (let f = 0; f < 54; f += 9) if (sum[f + 8]) { s += sum[f + c]; n++ } for (let f = 0; f < 54; f += 9) if (!sum[f + 8]) sum[f + c] = n ? s / n : 0 }
  return sum
}

// ---------- the dog nobody owns
/** Sitting under the pole, then down the road and back, up the lane, and home again to whoever has the light. */
const WAY = new THREE.CatmullRomCurve3([[2.6, -12.8], [-1, -11.8], [-5, -11.4], [-8.6, -11.9], [-7.4, -12.6], [-3, -12.2], [1.6, -12.9], [3.4, -15.4], [3.0, -21], [4.0, -28], [4.4, -33.2], [5.2, -32.4], [5.0, -27], [5.35, -22.4], [4.6, -17.4], [3.4, -14], [2.6, -12.8]].map(([x, z]) => V(x, 0, z)), false, 'centripetal')
const LONG = WAY.getLength()
/** Seconds after the cut, and how much of the way is behind it by then. */
const WHEN: [number, number][] = (() => {
  const near = (x: number, z: number, from: number) => { let best = 1e9, k = 0; for (let i = Math.round(from * 400); i <= 400; i++) { const p = WAY.getPointAt(i / 400), d = Math.hypot(p.x - x, p.z - z); if (d < best) { best = d; k = i / 400 } } return k }
  const a = near(-8.6, -11.9, 0), b = near(4.4, -33.2, a), c = near(5.35, -22.4, b)
  return [[5, 0], [17, a], [19, a], [42, b], [46.5, b], [54.5, c], [59.5, c], [68, 1]]
})()
function along(t: number) {
  if (t <= WHEN[0][0]) return 0
  for (let i = 1; i < WHEN.length; i++) {
    const [t1, s1] = WHEN[i], [t0, s0] = WHEN[i - 1]
    // sets off and stops within a step or two
    if (t < t1) { const k = (t - t0) / (t1 - t0), e = 0.06; const q = k < e ? k * k / (2 * e) : k > 1 - e ? 1 - e - (1 - k) ** 2 / (2 * e) + (0) : k - e / 2; return s0 + (s1 - s0) * clamp(q / (1 - e)) }
  }
  return 1
}
const HIDE = new THREE.Color('#c79a66'), PALE = new THREE.Color('#e6d6ba'), MUZZLE = new THREE.Color('#3a2a20')
/** Three floors up a dog is a speck. This one is on the large side. */
const BIG = 1.3
type Bit = [a: THREE.Vector3, b: THREE.Vector3, r: number, c?: THREE.Color]
function dog(town: Street) {
  const pt = (n: number) => Array.from({ length: n }, () => V())
  const [rump, chest, throat, skull, brow, snout, nose, tail0, tail1, tail2, earL0, earL1, earR0, earR1] = pt(14)
  const leg = Array.from({ length: 4 }, () => pt(4))
  const bits: Bit[] = [
    [rump, chest, 0.098], [chest, throat, 0.07], [chest, chest, 0.112, PALE], [throat, skull, 0.055], [skull, brow, 0.062], [brow, snout, 0.036], [snout, nose, 0.03, MUZZLE], [rump, rump, 0.1],
    [tail0, tail1, 0.022], [tail1, tail2, 0.02, PALE], [earL0, earL1, 0.026, MUZZLE], [earR0, earR1, 0.026, MUZZLE],
    ...leg.flatMap((l, i): Bit[] => [[l[0], l[1], i < 2 ? 0.042 : 0.056], [l[1], l[2], 0.024], [l[2], l[3], 0.022, PALE]]),
  ]
  const round = new THREE.LatheGeometry([[0.001, -1], [0.45, -0.95], [0.78, -0.8], [0.96, -0.55], [1, -0.25], [1, 0.25], [0.96, 0.55], [0.78, 0.8], [0.45, 0.95], [0.001, 1]].map(([x, y]) => new THREE.Vector2(x, y)), 10)
  const m = plain('#ffffff', 0.95)
  const lit = [uniform(new THREE.Vector4()), uniform(new THREE.Vector4())]
  litBy(m, sources(lit[0], lit[1]).mul((normalWorld.y as any).mul(0.35).add(0.65)).add(beam(false)), [], null, true)
  const mesh = new THREE.InstancedMesh(round, m, bits.length)
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
  bits.forEach((b, i) => mesh.setColorAt(i, b[3] ?? HIDE))
  mesh.frustumCulled = false
  mesh.name = 'dog'
  const SPOTS = 14, table: Float32Array[] = []
  const root = V(), ahead = V(), look = V(), dir = V(), q = new THREE.Quaternion(), mat = new THREE.Matrix4(), up = V(0, 1, 0), mid = V(), size = V()
  let yaw = 0, sit = 1, headYaw = 0, headUp = 0, cos = 1, sin = 0, still = 0
  /** From the dog's own metres, nose at +z, to the street's. */
  const put = (o: THREE.Vector3, x: number, y: number, z: number) => o.set(root.x + (x * cos + z * sin) * BIG, root.y + y * BIG, root.z + (z * cos - x * sin) * BIG)
  const mixed = (a: number, b: number) => a + (b - a) * sit
  return {
    mesh, eyes: [V(), V()], root, get facing() { return yaw + headYaw },
    light() { for (let i = 0; i <= SPOTS; i++) { WAY.getPointAt(i / SPOTS, root); root.y = S.y; table.push(borrowed(town, root, 2.2).slice(18, 26)) } },
    step(dt: number, t: number, time: number, to: THREE.Vector3 | null) {
      const s = t < 0 ? 1 : along(t), s2 = t < 0 ? 1 : along(t + 0.25), moving = Math.abs(s2 - s) * LONG > 0.02
      WAY.getPointAt(s, root); root.y = S.y + 0.005
      WAY.getPointAt(clamp(s + 0.35 / LONG), ahead)
      still = moving ? 0 : still + dt
      const home = s >= 1 || s <= 0
      const want = home ? 0.25 : Math.atan2(ahead.x - root.x, ahead.z - root.z)
      const turn = Math.atan2(Math.sin(want - yaw), Math.cos(want - yaw))
      yaw += dt > 0 ? turn * (1 - Math.exp(-dt * (moving ? 5 : 2))) : turn
      cos = Math.cos(yaw); sin = Math.sin(yaw)
      sit = damp(sit, home && still > 1.2 ? 1 : 0, 3, dt)
      // looks at whoever is holding the light, or at nothing much
      if (to) look.copy(to).sub(root); else look.set(Math.sin(yaw + 0.7 * drift(time * 0.5, 3)), 0.12 * drift(time * 0.7, 8), Math.cos(yaw + 0.7 * drift(time * 0.5, 3)))
      const side = Math.atan2(look.x, look.z) - yaw
      headYaw = damp(headYaw, clamp(Math.atan2(Math.sin(side), Math.cos(side)), -1.2, 1.2), 5, dt)
      headUp = damp(headUp, clamp(Math.atan2(look.y - 0.6, Math.hypot(look.x, look.z)), -0.3, 0.75) - (moving && !to ? 0.25 : 0), 5, dt)
      const gone = s * LONG, beat = (gone / (0.62 * BIG)) * Math.PI * 2, go = moving ? 1 : 0
      const bob = go * 0.012 * Math.sin(beat * 2)
      put(rump, 0, mixed(0.435 + bob, 0.15), mixed(-0.2, -0.13)); put(chest, 0, mixed(0.43 - bob, 0.38), mixed(0.17, 0.07))
      put(throat, 0, mixed(0.545, 0.53), mixed(0.28, 0.11)); 
      const hy = mixed(0.625, 0.63) + bob, hz = mixed(0.36, 0.14), cy = Math.cos(headYaw), sy = Math.sin(headYaw), cu = Math.cos(headUp), su = Math.sin(headUp)
      const face = (o: THREE.Vector3, x: number, y: number, z: number) => { const z1 = z * cu - y * su, y1 = y * cu + z * su; put(o, x * cy + z1 * sy, hy + y1, hz + z1 * cy - x * sy) }
      face(skull, 0, 0, 0); face(brow, 0, 0.012, 0.07); face(snout, 0, -0.012, 0.15); face(nose, 0, -0.02, 0.19)
      face(earL0, 0.045, 0.05, 0); face(earL1, 0.062, 0.115, 0.012); face(earR0, -0.045, 0.05, 0); face(earR1, -0.062, 0.115, 0.012)
      face(this.eyes[0], 0.032, 0.03, 0.105); face(this.eyes[1], -0.032, 0.03, 0.105)
      const glad = to ? Math.sin(time * 15) * 0.09 : 0.03 * Math.sin(time * 2)
      put(tail0, 0, mixed(0.5, 0.12), mixed(-0.29, -0.23)); put(tail1, glad * 0.6, mixed(0.64, 0.06), mixed(-0.38, -0.36)); put(tail2, glad * 1.5, mixed(0.72, 0.07), mixed(-0.31, -0.5))
      leg.forEach((l, i) => {
        const x = i % 2 ? -0.075 : 0.075, front = i < 2, z0 = front ? 0.17 : -0.21
        // a trot: opposite corners together
        const p = beat + (i === 0 || i === 3 ? 0 : Math.PI), reach = go * 0.15 * Math.cos(p), lift = go * 0.075 * Math.max(0, -Math.sin(p))
        if (front) {
          put(l[0], x, mixed(0.4, 0.34), mixed(z0, 0.08)); put(l[1], x, mixed(0.225 + lift * 0.6, 0.2), mixed(z0 - 0.02 + reach * 0.45, 0.075)); put(l[2], x, mixed(0.07 + lift, 0.06), mixed(z0 + reach, 0.08)); put(l[3], x, 0.02 + lift * (1 - sit), mixed(z0 + 0.035 + reach, 0.115))
        } else {
          put(l[0], x * mixed(1, 1.1), mixed(0.4, 0.17), mixed(z0, -0.12)); put(l[1], x * mixed(1, 1.5), mixed(0.26 + lift * 0.5, 0.16), mixed(z0 + 0.05 + reach * 0.4, 0.03)); put(l[2], x * mixed(1, 1.5), mixed(0.13 + lift, 0.03), mixed(z0 - 0.055 + reach, -0.05)); put(l[3], x * mixed(1, 1.5), 0.02 + lift * (1 - sit), mixed(z0 + reach, 0.04))
        }
      })
      for (let i = 0; i < bits.length; i++) {
        const [a, b, r] = bits[i]
        dir.subVectors(b, a); const l = dir.length()
        if (l > 1e-4) q.setFromUnitVectors(up, dir.divideScalar(l)); else q.identity()
        mesh.setMatrixAt(i, mat.compose(mid.addVectors(a, b).multiplyScalar(0.5), q, size.set(r * BIG, l / 2 + r * 0.8 * BIG, r * BIG)))
      }
      mesh.instanceMatrix.needsUpdate = true
      u.dogA.value.copy(rump); u.dogB.value.copy(throat)
      const f = clamp(s) * SPOTS, i = Math.min(SPOTS - 1, Math.floor(f))
      if (table.length) for (let c = 0; c < 8; c++) (lit[c >> 2].value as THREE.Vector4).setComponent(c & 3, table[i][c] + (table[i + 1][c] - table[i][c]) * (f - i))
    },
  }
}

// ---------- a candle on its way through a house
interface Leg { w: number; from: number; to: number; x: [number, number, number]; n: [number, number, number]; come: number; go: number }
/** Which window, when it gets there and leaves, how long the coming and going take; x across the opening and n how near the glass on the way in, there, and on the way out. */
const CARRIED: Leg[] = [
  { w: 84, from: 30, to: 46, x: [0.9, 0.25, -1.35], n: [0, 0.9, 0.7], come: 9, go: 2.6 },
  { w: 82, from: 46, to: 57.5, x: [1.4, 0.05, -1.4], n: [0.7, 0.95, 0.1], come: 3, go: 3 },
  // up the stairs
  { w: 85, from: 60.5, to: 71, x: [-1.4, 0, 1.4], n: [0.1, 1, 0.8], come: 3.2, go: 2.4 },
  { w: 86, from: 71, to: 1e3, x: [-1.4, 0.15, 0], n: [0.8, 1, 1], come: 2.8, go: 1 },
]
/** After the lights are back it burns on for a moment, because nobody thinks of it. */
const FORGOTTEN = 6.5
function carry(town: Street, t: number, time: number) {
  const at = t < 0 ? t + LIT + 104 : t
  for (const l of CARRIED) {
    const o = l.w * 4, st = town.state
    let y = 0
    const end = Math.min(l.to, 104 + FORGOTTEN)
    if (at > l.from && at < end + 0.4) {
      const a = smooth(at, l.from, l.from + l.come), b = smooth(at, l.to - l.go, l.to)
      const x = l.x[0] + (l.x[1] - l.x[0]) * a + (l.x[2] - l.x[1]) * b
      const n = l.n[0] + (l.n[1] - l.n[0]) * a + (l.n[2] - l.n[1]) * b
      // a hand round it on the way, and a flame that leans back
      const quick = Math.max(4 * a * (1 - a) * (l.come < 5 ? 1 : 0.3), 4 * b * (1 - b))
      y = smooth(at, l.from, l.from + 0.7) * (1 - smooth(at, end - 0.5, end)) * (1 - 0.35 * quick) * (1 + 0.07 * Math.sin(time * 5.3 + l.w) * Math.sin(time * 2.2) + 0.2 * quick * Math.sin(time * 11))
      if (at > 104 + FORGOTTEN - 0.2) y *= 1 - smooth(at, 104 + FORGOTTEN - 0.2, 104 + FORGOTTEN)
      st[o + 2] = x
      // put down on the sill, it burns by itself: more than 2 says that nobody stands behind it
      st[o + 3] = n + (l.to > 104 && at > 80 ? 2 : 0)
    }
    st[o + 1] = y
  }
}

// ---------- all of them
const POOL: [number, number, number, number][] = [
  // seconds after the cut, and where the light goes: the road, the box on the pole, the wall of the lane, and then the dog
  [0, 1.5, -9.3, -11.6], [35, 1.2, -9.3, -12.2], [37, 0.8, -5.6, -13.6], [40.5, 0.4, -5.0, -13.6], [43.5, 6.4, -4.6, -20.2], [47, 6.4, -3.2, -23], [50, 6.3, -6.6, -22], [53, 5.6, -9.2, -20.5], [54.5, 5.3, -9.2, -22.4],
  // it walks off, and the light goes back to the wall for a while before it looks for it again
  [59, 5.3, -9.2, -22.4], [62, 6.4, -3.6, -20.8], [66.5, 6.4, -2.9, -21.8], [69.5, 2.6, -9.0, -12.8],
  [81, 2.6, -9.0, -12.8], [84, 6.4, -4.6, -20], [88, 6.4, -3.6, -22.5], [92, 5.8, -9.3, -20], [95.5, 2.6, -9.0, -12.8], [120, 2.4, -9.3, -12.4],
]
/** When the light rests on the dog, and the once it comes up to us to see who else is out. */
const FOUND: [number, number][] = [[54.5, 60], [69.5, 73.6], [77.6, 81], [95.5, 200]], UPWARDS = [74, 76.8]
export async function lives(town: Street) {
  const root = new THREE.Group()
  root.name = 'lives'
  const her = leaner(), pet = dog(town)
  const dot = () => { const c = uniform(new THREE.Color(0, 0, 0)), m = new THREE.MeshBasicNodeMaterial(); m.colorNode = c; return { m, c: c.value as THREE.Color } }
  const led = dot(), eyes = dot()
  const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.016, 8, 6), led.m), shine = [0, 1].map(() => new THREE.Mesh(new THREE.SphereGeometry(0.017, 8, 6), eyes.m))
  root.add(her.root, pet.mesh, lamp, ...shine)
  for (const o of [pet.mesh, lamp, ...shine]) o.castShadow = o.receiveShadow = false
  const aim = V(), hand = her.phone, want = V(), to = V()
  let on = 0, read = 1, show = 0, around = new Float32Array(54)
  return {
    root,
    /** Once the baked light is here. */
    light() { around = borrowed(town, V(0.45, 4.3, S.far + 0.3), 1.5); pet.light() },
    come: (st: Parameters<typeof her.come>[0]) => her.come(st, pet.mesh),
    /** `gain` how far the eyes are turned up, `camera` where they are. */
    step(dt: number, t: number, time: number, gain: number, camera: THREE.Camera) {
      carry(town, t, time)
      const back = t + LIT, tt = t < 0 ? 104 + back : t, eye = camera.position
      const lit = t < 0 ? back < 1.9 : t > 34
      on = damp(on, lit ? 1 : 0, 30, dt)
      const found = t < 0 ? back < 3 : FOUND.some(([a, b]) => t > a && t < b)
      const up = tt > UPWARDS[0] && tt < UPWARDS[1]
      pet.step(dt, t, time, found ? hand : null)
      // where the light should go
      let i = 1
      while (i < POOL.length - 1 && POOL[i][0] < tt) i++
      const a = POOL[i - 1], b = POOL[i], k = smooth(tt, a[0], b[0])
      want.set(a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k, a[3] + (b[3] - a[3]) * k)
      if (found) want.copy(pet.root)
      // up to us, though not into our eyes
      if (up) want.set(eye.x + 0.5, eye.y - 1.1, eye.z - 1)
      want.x += 0.35 * drift(time * 0.8, 41) + 0.06 * drift(time * 3.1, 42); want.y += 0.2 * drift(time * 0.7, 43); want.z += 0.3 * drift(time * 0.9, 44)
      const jump = dt <= 0 || aim.lengthSq() === 0
      if (jump) aim.copy(want)
      aim.x = damp(aim.x, want.x, 2.6, dt); aim.y = damp(aim.y, want.y, 2.6, dt); aim.z = damp(aim.z, want.z, 2.6, dt)
      const reading = t < 0 ? smooth(back, 2.4, 4) : 1 - smooth(t, 31.5, 33.6)
      read = jump ? reading : damp(read, reading, 3, dt); show = jump ? (up ? 1 : 0) : damp(show, up ? 1 : 0, 3, dt)
      // beside a flame one's own eyes are turned down, and a small light far off would drown in it. Not in the mind, though
      const keen = clamp((80 / gain) ** 0.4, 1, 3)
      u.torch.value = on * 6.5 * keen
      // the screen is on whenever the phone is, and a wall in torchlight sends some of it home
      const lane = smooth(-aim.z, 14.5, 18)
      her.step(dt, time, {
        aim, read, show, around, camera, glow: 0.9 / gain,
        screen: (0.0045 * read * (t < 0 ? 3 : 1) + 0.0045 * on * (1 - read)) * keen, bounce: 0.0075 * on * keen * (0.35 + 0.65 * lane) * (1 - show),
      })
      u.at.value.copy(hand); u.way.value.subVectors(aim, hand).normalize()
      her.lamp(lamp.position)
      to.subVectors(eye, lamp.position).normalize()
      // what shows from the side is the edge of it, and from behind there is a phone in the way
      const face = to.dot(u.way.value), v = on * (0.3 * smooth(face, -0.35, 0.1) + 7 * Math.max(0, face) ** 14) / gain
      led.c.setRGB(v * 2.6, v * 2.8, v * 3)
      to.subVectors(hand, pet.root).normalize()
      const seen = found ? on * smooth(Math.cos(pet.facing - Math.atan2(to.x, to.z)), 0.2, 0.8) * smooth(aim.distanceTo(pet.root), 2, 0.7) * smooth(Math.sin(time * 0.9) + Math.sin(time * 2.3), -1.7, -1.5) : 0
      eyes.c.setRGB(seen * 1.1 / gain, seen * 1.9 / gain, seen * 1.2 / gain)
      shine.forEach((s, j) => s.position.copy(pet.eyes[j]))
    },
  }
}
