// What is only seen once you are lifted out: the car from outside, and the coat you are carried in.
import { box, capsule, clamp, cylinder, mix, noise, polygon, slab, smax, smin, smooth, torus, type Sdf } from './sdf.ts'
import { cavity, openings } from './car.ts'
import { cord, join, onto, sculpt, stitches, type Mesh } from './mesher.ts'

const { abs, max, min, hypot, sin, cos } = Math
const side = polygon([[-2.24, 0.30], [-2.2, 0.60], [-1.98, 0.67], [-1.32, 0.775], [-0.66, 1.205], [-0.2, 1.262], [0.62, 1.25], [1.02, 1.17], [1.46, 0.90], [1.92, 0.855], [1.99, 0.62], [1.97, 0.02], [-2.18, 0.0]], 0.07)
const whole: Sdf = (x, y, z) => {
  const X = abs(x)
  const nose = 0.05 * smooth(abs(z + 0.1), 1.5, 2.1)
  let d = smax(side(z, y), X - 0.815 + nose + 0.02 * (1 - clamp((y - 0.1) / 0.5)) , 0.09)
  d = smax(d, X * 0.936 + y * 0.351 - 1.0, 0.1)
  // The crease along the flank, and rubbing strips
  d += 0.006 * Math.exp(-((y - 0.60) ** 2) / 0.00025) * smooth(X, 0.6, 0.75)
  d = smin(d, box(X - 0.808, y - 0.38, z + 0.05, 0.014, 0.028, 1.45, 0.008), 0.004)
  for (const cz of [-1.5, 1.18]) d = smax(d, -max(hypot(y + 0.12, z - cz) - 0.335, 0.52 - X), 0.03)
  // Shut lines
  const line = (v: number) => 0.004 - abs(v)
  if (y < 1.12 && X > 0.4) d = max(d, min(line(z - 0.07), 0.7 - 0 * X, 1), -9)
  return d
}
const grooves = (d: number, x: number, y: number, z: number) => {
  const X = abs(x)
  if (X < 0.45 && y > 0.9) return d
  const v = min(abs(z - 0.07), abs(z + 0.98), max(abs(z - 0.86 - (y < 0.45 ? (0.45 - y) * 0.7 : 0)), 0))
  const inDoor = y < 1.13 && y > 0.03 && X > 0.5
  let r = d
  if (inDoor) r = smax(r, 0.0045 - hypot(v, min(0, d) + 0.0), 0.003)
  // Bonnet and boot lids
  if (y > 0.5) r = smax(r, 0.0045 - hypot(min(abs(X - 0.70 + 0.02 * z), 1), min(0, d)) - (z > -1.35 && z < 1.4 ? 1 : 0), 0.003)
  return r
}
const doorHole = polygon([[0.07, 0.05], [0.07, 1.14], [0.66, 1.14], [0.87, 0.74], [0.86, 0.45], [0.62, 0.05]], 0.03)
const skin: Sdf = (x, y, z) => {
  let d = whole(x, y, z)
  d = grooves(d, x, y, z)
  d = max(d, -(cavity(x, y, z) - 0.056))
  d = smax(d, -openings(x, y, z), 0.01)
  // Wells for lamps
  d = max(d, -box(abs(x) - 0.62, y - 0.52, z + 2.2, 0.13, 0.065, 0.1, 0.02), -box(abs(x) - 0.62, y - 0.66, z - 1.98, 0.13, 0.085, 0.06, 0.02))
  return d
}
const body: Sdf = (x, y, z) => max(skin(x, y, z), x < 0 ? -max(doorHole(z, y), -0.5 - x + 0.0) : -1)
const leaf: Sdf = (x, y, z) => max(skin(x, y, z), doorHole(z, y) + 0.004, x + 0.6)
const trims: Sdf = (x, y, z) => {
  const X = abs(x)
  let d = box(x, y - 0.22, z + 2.24, 0.80, 0.085, 0.06, 0.035)
  d = min(d, box(x, y - 0.26, z - 1.99, 0.80, 0.085, 0.06, 0.035))
  // Door handles, mirrors, sills
  d = min(d, box(X - 0.822, y - 0.665, z - 0.72, 0.012, 0.016, 0.06, 0.008), box(X - 0.822, y - 0.665, z + 0.12, 0.012, 0.016, 0.06, 0.008))
  d = min(d, smin(box(X - 0.93, y - 0.80, z + 0.72, 0.085, 0.055, 0.04, 0.03), capsule(X, y, z, 0.78, 0.76, -0.72, 0.9, 0.79, -0.72, 0.018), 0.02))
  d = min(d, box(x, y + 0.02, z, 0.70, 0.07, 1.9, 0.03))
  return d
}
const lamps: Sdf = (x, y, z) => min(box(abs(x) - 0.62, y - 0.52, z + 2.15, 0.125, 0.06, 0.05, 0.02), box(abs(x) - 0.62, y - 0.66, z - 1.945, 0.125, 0.08, 0.04, 0.018))
const wheels: Sdf = (x, y, z) => {
  const X = abs(x) - 0.70
  let d = 9
  for (const cz of [-1.5, 1.18]) {
    const Y = y + 0.13, Z = z - cz
    const r = hypot(Y, Z)
    let t = slab(r - 0.29, X, 0.085, 0.03)
    t = max(t, -max(0.09 - X + 0.02 - 0.03, r - 0.19))
    const a = Math.atan2(Y, Z)
    t = min(t, slab(max(r - 0.185, 0.0065 - abs(r - 0.12) + (cos(a * 9) > 0.2 ? 0 : 0.02) - 0.02), X - 0.052 - 0.02 * (1 - r / 0.19), 0.006, 0.004))
    d = min(d, t)
  }
  return d
}

/** Him from the shoulders, facing +z, feet at y=0. His left shoulder is +x. */
const coat: Sdf = (x, y, z) => {
  const X = abs(x)
  let d = capsule(X, y, z, 0.03, 1.455, -0.035, 0.175, 1.405, -0.03, 0.082)
  d = smin(d, capsule(X, y, z, 0.20, 1.385, -0.02, 0.255, 1.1, 0.03, 0.066), 0.07)
  const bx = x / 0.2, by = (y - 1.18) / 0.32, bz = (z + 0.01) / 0.135
  d = smin(d, (hypot(bx, by, bz) - 1) * 0.135, 0.07)
  // Pulled into folds by the weight of a child
  const pull = Math.exp(-((x - 0.12) ** 2 + (y - 1.36) ** 2) / 0.02)
  d += 0.004 * sin((y * 0.9 + x * 0.6 + 0.35 * z) * 74 + 2.2 * noise(x * 9, y * 8, z * 9)) * (0.25 + pull) * smooth(y, 1.02, 1.3)
  d += 0.0035 * noise(x * 15, y * 12, z * 14) + 0.001 * noise(x * 50, y * 50, z * 50)
  // Shoulder seam and sleeve head
  d = smax(d, 0.0035 - hypot(X - 0.192 - 0.16 * (1.4 - y), d), 0.004)
  // Collar: a fold of cloth standing round the neck
  const c = cos(-0.32), s = sin(-0.32)
  const Y = (y - 1.515) * c - (z + 0.01) * s, Z = (y - 1.515) * s + (z + 0.01) * c
  const ring = hypot(x * 0.98, Z * 0.92)
  const wave = 0.004 * sin(Math.atan2(x, Z) * 5)
  const stand = slab(max(abs(Y - 0.002) - 0.034), ring - 0.076 - wave - 0.10 * max(0, 0.02 - Y) , 0.0045, 0.004)
  const fall = slab(max(abs(Y + 0.012) - 0.036), ring - 0.094 - wave - 0.42 * max(0, 0.03 - Y), 0.0045, 0.004)
  const col = max(min(stand, fall), Z - 0.055 - 0.2 * max(0, -Y))
  return smin(d, col, 0.008)
}

export function outer() {
  const out: Record<string, () => Mesh> = {}
  out.coat = () => sculpt(coat, [-0.36, 0.98, -0.24], [0.36, 1.6, 0.24], 0.0042, { error: 0.0003 })
  out.coatThread = () => {
    const n = 90
    const arc = Array.from({ length: n + 1 }, (_, i) => { const a = mix(-2.2, 1.1, i / n); return [0.187 + 0.02 * cos(a) * 0.3, 1.395 + 0.085 * sin(a + 1.6), -0.02 + 0.085 * cos(a + 1.6)] })
    return stitches(onto(coat, arc, 0.0004), 0.005, 0.0035, 0.0006)
  }
  out.body = () => sculpt(body, [-0.92, -0.1, -2.34], [0.92, 1.34, 2.08], 0.011, { error: 0.0011 })
  out.leaf = () => sculpt(leaf, [-0.9, 0.0, 0.03], [-0.58, 1.2, 0.92], 0.0085, { error: 0.0008 })
  out.bodyTrim = () => sculpt(trims, [-1.06, -0.14, -2.36], [1.06, 0.92, 2.12], 0.011, { error: 0.001 })
  out.bodyLamps = () => sculpt(lamps, [-0.8, 0.4, -2.24], [0.8, 0.8, 2.04], 0.009, { error: 0.0006 })
  out.wheels = () => sculpt(wheels, [-0.84, -0.46, -1.84], [0.84, 0.22, 1.52], 0.0095, { error: 0.0009 })
  void cord; void join; void cylinder; void torus
  return out
}
