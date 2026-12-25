import * as THREE from 'three/webgpu'
import { random } from '@core/feel'
import type { Hand, HandPose } from '@core/hand'
import { seat, type Grip } from '../hands.ts'
import type { Shape } from '../vessel.ts'

const FINGERS = ['index', 'middle', 'ring', 'pinky'] as const

/**
 * Closes each finger until its own flesh meets the wall, knuckle by knuckle, the way a real grip happens. Done once
 * against the hand's capsules and kept in grips.json. Run tools/grips.ts again if the shared hand ever changes.
 */
export function fit(h: Hand, shape: Shape, grip: Grip, rim?: number, press = -0.0016): HandPose {
  const at = new THREE.Object3D()
  at.position.set(0, 1, 0)
  const life = h.life
  h.life = 0
  const pose: any = { cup: 0.5, wrist: 6, thumb: { out: 46, drop: 40, roll: 66, mcp: 4, ip: 4 } }
  FINGERS.forEach((f, i) => { pose[f] = { mcp: 0, pip: 4, dip: 2, spread: [3, 0, -2, -4][i] } })
  /** How deep one segment of this finger sits in the wall, metres. */
  const depth = (finger: string, segment: number) => {
    let worst = -1
    let n = 0
    for (const c of h.capsules()) {
      if (c.finger !== finger || n++ !== segment) continue
      for (let k = 0.25; k <= 1; k += 0.25) {
        const x = c.a.x + (c.b.x - c.a.x) * k, y = c.a.y + (c.b.y - c.a.y) * k - 1, z = c.a.z + (c.b.z - c.a.z) * k
        const r = shape.bottom + ((shape.top - shape.bottom) * Math.min(1, Math.max(0, y / shape.height)))
        worst = Math.max(worst, r + c.r - Math.hypot(x, z))
      }
    }
    return worst
  }
  const seatIt = () => { h.pose(pose, 0); h.snap(); seat(h, at, shape, grip); h.update(0) }
  const close = (set: (deg: number) => void, finger: string, segment: number, least: number, most: number) => {
    let a = least, b = most
    for (let i = 0; i < 6; i++) { const m = (a + b) / 2; set(m); seatIt(); if (depth(finger, segment) < press) a = m; else b = m }
    set(a)
  }
  const segments = (finger: string) => h.capsules().filter((c) => c.finger === finger).length
  for (const f of FINGERS) {
    const extra = segments(f) - 3
    ;(['mcp', 'pip', 'dip'] as const).forEach((joint, i) => close((d) => { pose[f][joint] = d }, f, Math.max(0, i + extra), 0, [78, 88, 55][i]))
  }
  thumb(h, at, shape, pose, seatIt, rim)
  seatIt()
  h.life = life
  return pose
}

/** A thumb has too many ways to bend to be closed joint by joint, so it feels about until it lies round the near side. */
function thumb(h: Hand, cup: THREE.Object3D, shape: Shape, pose: any, seatIt: () => void, rim?: number) {
  const low = [-15, 10, 0, 0, 0], high = [60, 100, 120, 50, 65]
  const a = new THREE.Vector3(), b = new THREE.Vector3(), p = new THREE.Vector3(), mid = new THREE.Vector3(), index = new THREE.Vector3()
  const angle = (v: THREE.Vector3) => Math.atan2(v.z, v.x), wrap = (d: number) => Math.atan2(Math.sin(d), Math.cos(d))
  let palms = 0
  for (const c of h.capsules()) { if (c.finger === 'palm') { mid.add(c.a).add(c.b); palms += 2 } if (c.finger === 'index') index.copy(c.b) }
  mid.divideScalar(palms).sub(cup.position); index.sub(cup.position)
  const side = Math.sign(wrap(angle(index) - angle(mid)))
  const cost = (x: number[]) => {
    pose.thumb = { out: x[0], drop: x[1], roll: x[2], mcp: x[3], ip: x[4] }
    seatIt()
    let sum = 0, i = 0
    for (const c of h.capsules()) {
      if (c.finger !== 'thumb') continue
      a.copy(c.a).sub(cup.position); b.copy(c.b).sub(cup.position)
      for (let k = i ? 0.2 : 0.6; k <= 1.001; k += 0.2) {
        p.lerpVectors(a, b, k)
        const r = shape.bottom + ((shape.top - shape.bottom) * Math.min(1, Math.max(0, p.y / shape.height))) + 0.0009
        const deep = r + c.r - Math.hypot(p.x, p.z)
        sum += Math.max(0, deep - 0.001) ** 2 * 9e6
        if (i) sum += Math.min(0, deep - 0.0002) ** 2 * (i === 2 ? (rim ? 1.8e6 : 5e5) : 1.5e5)
      }
      i++
    }
    sum += Math.max(0, (rim ? 1.2 : 1.5) + side * wrap(angle(b) - angle(mid))) ** 2 * 7
    // its tip lies on the wall a little under the rim, where a thumb goes by itself
    sum += ((b.y - (rim ?? index.y - 0.012)) / 0.007) ** 2 * (rim ? 1.4 : 0.2)
    return sum + ((x[2] - 60) / 60) ** 2 * 0.3
  }
  const rnd = random('thumb')
  let best = [53, 77, 87, 4, 30], least = cost(best)
  const attempt = (x: number[]) => { const c = cost(x); if (c < least) { least = c; best = x } }
  for (let n = 0; n < 700; n++) attempt(low.map((l, i) => l + rnd() * (high[i] - l)))
  for (let wide = 14; wide > 0.5; wide *= 0.86) for (let k = 0; k < 22; k++) attempt(best.map((v, i) => Math.min(high[i], Math.max(low[i], v + (rnd() - 0.5) * 2 * wide))))
  cost(best)
}
