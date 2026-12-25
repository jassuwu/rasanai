// A mid-nineties saloon, right hand drive, seen only from the back seat. Metres. Forward is -z, y=0 is the carpet.
import { box, capsule, clamp, cylinder, lean, mix, noise, polygon, rect, slab, smax, smin, smooth, torus, type Sdf } from './sdf.ts'
import { cord, join, mirrorX, onto, sculpt, stitches, type Mesh } from './mesher.ts'

const { abs, max, min, hypot, sin, cos, PI } = Math
type Pt = number[]
const line = (n: number, f: (k: number) => Pt): Pt[] => Array.from({ length: n + 1 }, (_, i) => f(i / n))

// ---------------------------------------------------------------- the room: glass, pillars, roof

export const ROOF = 1.18
/** Inside of the trim. Negative is air. */
export function cavity(x: number, y: number, z: number) {
  const X = abs(x)
  const side = X * 0.936 + y * 0.351 - 0.889
  const low = X - 0.675
  const crown = y - (ROOF - 0.05 * (x / 0.5) ** 2 - 0.025 * ((z - 0.15) / 0.8) ** 2)
  const front = -z * 0.493 + y * 0.87 - 1.27
  const back = z * 0.575 + y * 0.818 - 1.52
  let d = smax(side, low, 0.06)
  d = smax(d, crown, 0.09)
  d = smax(d, front, 0.05)
  d = smax(d, back, 0.05)
  return max(d, -y, -1.3 - z, z - 1.5)
}
const sideGlassF = polygon([[-0.93, 0.735], [-0.03, 0.735], [-0.03, 1.065], [-0.44, 1.085], [-0.62, 1.055]], 0.035)
const sideGlassR = polygon([[0.1, 0.735], [0.82, 0.76], [0.66, 1.075], [0.1, 1.085]], 0.04)
// Along the glass: s runs up the slope from its foot.
const frontGlass = (x: number, y: number, z: number) => { const s = (z + 1.2) * 0.87 + (y - 0.78) * 0.493; return rect(x * (1 + 0.32 * clamp(s / 0.69)), s - 0.35, 0.6, 0.335, 0.05) }
const backGlass = (x: number, y: number, z: number) => { const s = -(z - 1.42) * 0.818 + (y - 0.86) * 0.575; return rect(x * (1 + 0.5 * clamp(s / 0.45)), s - 0.235, 0.56, 0.2, 0.05) }

/** Negative where there is a hole for glass. */
export function openings(x: number, y: number, z: number) {
  const s = min(sideGlassF(z, y), sideGlassR(z, y))
  const side = max(s, 0.45 - abs(x))
  const f = max(frontGlass(x, y, z), -(-z * 0.493 + y * 0.87 - 1.27 + 0.12))
  const b = max(backGlass(x, y, z), -(z * 0.575 + y * 0.818 - 1.52 + 0.1))
  return min(side, f, b)
}
const wall: Sdf = (x, y, z) => {
  const c = cavity(x, y, z)
  let d = max(-c, c - 0.055)
  d = smax(d, -openings(x, y, z), 0.014)
  return d
}
/** Trim over the pillars and rails: a skin 6 mm proud of the wall, with its own soft edges, so that parts meet in real gaps. */
const pillars: Sdf = (x, y, z) => {
  const X = abs(x)
  const c = cavity(x, y, z)
  const open = openings(x, y, z)
  // B post cover, wider at its foot, with a shallow channel for the belt.
  const bz = z - 0.035
  const w = 0.05 + 0.028 * smooth(y, 1.0, 0.72)
  let b = slab(max(abs(bz) - w, 0.70 - y, y - 1.115), c + 0.004, 0.012, 0.008)
  b = smax(b, -(hypot(bz * 0.8, c + 0.02) - 0.012), 0.008)
  b = max(b, 0.3 - X)
  // C post and rear quarter
  const cz = 0.76 + (1.08 - y) * 0.42
  let q = slab(max(cz - z, 0.80 - y - (z - 0.8) * 0.12, y - 1.125 + max(0, z - 0.95) * 0.35, z - 1.36), c + 0.003, 0.012, 0.01)
  q = max(q, 0.28 - X)
  // A posts
  let a = slab(max(abs(frontGlass(x, y, z) - 0.04) - 0.04, y - 1.11, 0.77 - y), c + 0.004, 0.012, 0.01)
  a = max(a, 0.3 - X, z + 0.4)
  return max(min(b, q, a), -(open - 0.006))
}
/** Black rubber round every hole. */
const seals: Sdf = (x, y, z) => {
  const c = cavity(x, y, z)
  const o = openings(x, y, z)
  return hypot(o - 0.004, c - 0.006) - 0.0085
}

export const headlinerY = (x: number, z: number) => {
  const r = ROOF - 0.05 * (x / 0.5) ** 2 - 0.025 * ((z - 0.15) / 0.8) ** 2
  // The glue has let go behind the lamp: it hangs between the rails, pinned where the grab handles bite.
  const back = smooth(z, 0.02, 0.34) * smooth(z, 0.98, 0.66)
  const side = 1 - smooth(abs(x), 0.16, 0.47)
  const pin = 1 - 0.45 * Math.exp(-((x + 0.1) ** 2 + (z - 0.60) ** 2) / 0.006)
  let sag = 0.019 * back * side * pin
  const front = smooth(z, -0.08, -0.2) * smooth(z, -0.55, -0.4)
  sag += 0.007 * front * side
  // Tension lines run from the pins to the rails.
  const fold = (cx: number, cz: number, turns: number, phase: number) => {
    const dx = x - cx, dz = z - cz, r2 = hypot(dx, dz)
    return Math.pow(0.5 + 0.5 * sin(Math.atan2(dz, dx) * turns + phase + noise(x * 5, 0, z * 5) * 1.6), 3) * Math.exp(-r2 * 5.5) * smooth(r2, 0.015, 0.07)
  }
  sag += 0.0027 * back * (fold(-0.1, 0.6, 9, 0.4) + fold(-0.46, 0.27, 8, 1.2) + fold(-0.46, 0.5, 8, 2.1) + fold(0.46, 0.4, 7, 0.2) + fold(0, 0.03, 9, 2.6))
  sag += 0.0016 * noise(x * 9, 1.3, z * 7) * (0.3 + back)
  return r - 0.012 - sag
}
const headliner: Sdf = (x, y, z) => {
  const c = cavity(x, y, z)
  const under = headlinerY(x, z) - y
  let d = smax(under, c - 0.02, 0.012)
  d = max(d, 1.045 - y)
  // Stops at the rails and at the front and rear headers.
  d = smax(d, abs(x) - 0.505 + 0.02 * smooth(z, 0.6, 1.0), 0.02)
  d = smax(d, -0.6 - z, 0.02)
  d = smax(d, z - 1.06, 0.02)
  return d
}
/** Padded roll where roof meets doors. */
const rails: Sdf = (x, y, z) => {
  const X = abs(x)
  const c = cavity(x, y, z)
  const t = hypot((X - 0.507) * 0.9, (y - 1.112 + 0.02 * ((z - 0.15) / 0.8) ** 2) * 1.1) - 0.022
  const d = smax(t, c - 0.01, 0.012)
  const front = hypot(z + 0.605, y - 1.112) - 0.022
  const back = hypot(z - 1.07, y - 1.098) - 0.024
  return min(max(d, -0.62 - z, z - 1.08), max(smin(front, back, 0.01), X - 0.5))
}

const lamp: Sdf = (x, y, z) => {
  const Y = y - (ROOF - 0.016), Z = z - 0.03
  let d = box(x, Y, Z, 0.062, 0.013, 0.036, 0.009)
  d = max(d, -box(x, Y + 0.013, Z, 0.05, 0.006, 0.026, 0.004))
  return min(d, box(x - 0.045, Y + 0.011, Z, 0.006, 0.006, 0.011, 0.002))
}
const lampLens: Sdf = (x, y, z) => {
  const Y = y - (ROOF - 0.026), Z = z - 0.03
  return box(x + 0.006, Y - 0.0006 * sin(x * 1400), Z, 0.042, 0.006, 0.024, 0.004)
}
const grab = (cz: number, sideX: number): Sdf => (x, y, z) => {
  const X = abs(x) - 0.478, Y = y - 1.092, Z = z - cz
  if (x * sideX < 0) return 0.4
  const a = 0.1
  // Hangs inwards and down from two hinges.
  const k = clamp(1 - (Z / a) ** 2)
  const bar = hypot(X + 0.012 + 0.024 * Math.sqrt(k), Y + 0.02 + 0.012 * Math.sqrt(k))
  let d = max(bar - 0.0085, abs(Z) - a)
  const feet = box(X, Y + 0.008, abs(Z) - a, 0.017, 0.015, 0.012, 0.007)
  d = smin(d, feet, 0.012)
  if (cz > 0.2) d = min(d, capsule(X, Y, Z, -0.008, -0.012, a - 0.02, -0.022, -0.026, a - 0.02, 0.0035), hypot(X + 0.024, Y + 0.03, Z - a + 0.02) - 0.0055)
  return d
}
const visors: Sdf = (x, y, z) => {
  const X = abs(x) - 0.285, t = (z + 0.5) * 0.22
  let d = box(X, y - 1.107 - t + 0.05 * (x / 0.5) ** 2 * 0.6, z + 0.5, 0.17, 0.011, 0.072, 0.01)
  d += 0.0007 * noise(x * 30, 0, z * 30)
  return min(d, capsule(X, y, z, -0.18, 1.092, -0.565, 0.17, 1.092, -0.565, 0.005))
}
const mirror: Sdf = (x, y, z) => {
  const c = cos(0.3), s = sin(0.3)
  const X = (x - 0.02) * c - (z + 0.6) * s, Z = (x - 0.02) * s + (z + 0.6) * c, Y = y - 1.03 - Z * 0.12
  let d = slab(rect(X, Y, 0.118, 0.032, 0.026), Z + 0.012, 0.018, 0.012)
  d = max(d, -slab(rect(X, Y, 0.112, 0.0265, 0.021), Z - 0.008, 0.006, 0.001))
  return smin(d, capsule(x, y, z, 0.02, 1.035, -0.62, 0.01, 1.1, -0.655, 0.009), 0.014)
}
const mirrorGlass: Sdf = (x, y, z) => {
  const c = cos(0.3), s = sin(0.3)
  const X = (x - 0.02) * c - (z + 0.6) * s, Z = (x - 0.02) * s + (z + 0.6) * c, Y = y - 1.03 - Z * 0.12
  return slab(rect(X, Y, 0.1115, 0.026, 0.021), Z - 0.001, 0.002, 0.0008)
}

// ---------------------------------------------------------------- seats

const SX = 0.335
const L = lean(0.27, -0.045, 0.3)
const backShape = polygon([[-0.235, -0.06], [0.235, -0.06], [0.248, 0.25], [0.205, 0.47], [0.125, 0.585], [-0.125, 0.585], [-0.205, 0.47], [-0.248, 0.25]], 0.075)
/** Front seat, origin on its own centre line. */
export const seat: Sdf = (x, y, z) => {
  const v = L.v(y, z), w = L.w(y, z)
  const X = abs(x)
  const d2 = backShape(x, v)
  const t = mix(0.074, 0.046, smooth(v, 0.05, 0.6))
  // The spine of the shell bellies backwards and dips where knees go.
  const belly = 0.02 * (1 - (x / 0.25) ** 2) - 0.022 * Math.exp(-((v - 0.2) ** 2) / 0.02) * (1 - (x / 0.2) ** 2 * 0.8)
  let d = slab(d2, w - belly * 0.6, t, 0.036)
  // Welt channel all round, where the back panel is sewn to the sides.
  const rim = abs(d2 + 0.042)
  if (w > 0) d = smax(d, 0.0055 - hypot(rim, d), 0.006)
  // Bolsters and tucks on the sitting side.
  if (w < 0) { d -= 0.02 * smooth(X, 0.13, 0.19) * smooth(v, 0.02, 0.12) * smooth(v, 0.5, 0.38); d += 0.007 * Math.exp(-((X - 0.135) ** 2) / 0.00005) + 0.006 * Math.exp(-((v - 0.4) ** 2) / 0.00006) }
  d += 0.0013 * noise(x * 11 + 3, v * 8, w * 9) + 0.0007 * noise(x * 31, v * 25, w * 20)
  // Tension puckers at the shoulders.
  d += 0.0011 * sin(Math.atan2(v - 0.5, X - 0.12) * 16) * Math.exp(-((d2 + 0.03) ** 2) / 0.0007) * smooth(v, 0.34, 0.5)
  // Squab
  const cy = y - 0.2 - 0.12 * (-z - 0.3) * 0.7, cz = z + 0.31
  let q = box(x, cy, cz, 0.25, 0.085, 0.27, 0.055)
  q -= 0.018 * smooth(X, 0.14, 0.2) * smooth(cy, 0, 0.06)
  q += 0.006 * Math.exp(-((X - 0.145) ** 2) / 0.00005) * smooth(cy, 0.02, 0.05)
  q += 0.0015 * noise(x * 10, cy * 10 + 7, cz * 10)
  return smin(d, q, 0.012)
}
/** Elasticated pocket on the back of the seat, pulled out of shape by what has been kept in it. */
const pocket: Sdf = (x, y, z) => {
  const v = L.v(y, z), w = L.w(y, z)
  const top = 0.31 - 0.03 * (1 - (x / 0.17) ** 2) + 0.012 * sin(x * 21 + 1)
  const X = abs(x)
  const belly = 0.02 * (1 - (x / 0.25) ** 2) - 0.022 * Math.exp(-((v - 0.2) ** 2) / 0.02) * (1 - (x / 0.2) ** 2 * 0.8)
  const face = belly * 0.6 + mix(0.074, 0.046, smooth(v, 0.05, 0.6))
  // Hangs open most at the mouth, nailed down at its sides.
  const open = smooth(X, 0.182, 0.10) * (0.006 + 0.03 * smooth(v, 0.05, 0.30) * (0.8 + 0.35 * sin(x * 13 + 0.6)))
  let s = face + open + 0.0025 * noise(x * 14, v * 10, 2) * smooth(X, 0.18, 0.12)
  // Gathered elastic
  const hem = Math.exp(-((v - top + 0.012) ** 2) / 0.00012)
  s += hem * (0.0022 + 0.0014 * sin(x * 330 + 2 * noise(x * 20, 0, 0)))
  const d2 = max(X - 0.185 + 0.012 * smooth(v, 0.2, 0.0), v - top, 0.015 - v)
  return slab(d2, w - s, 0.0022, 0.002)
}
const pocketThings: Sdf = (x, y, z) => {
  const v = L.v(y, z), w = L.w(y, z)
  // A road atlas, a comic, their corners soft from being read.
  const f = 0.0685
  const c1 = cos(0.06), s1 = sin(0.06)
  const bx = (x + 0.03) * c1 - (v - 0.24) * s1, bv = (x + 0.03) * s1 + (v - 0.24) * c1
  const bend = 0.09 * bx * bx
  return max(box(bx, bv, w - f - 0.0075 - bend, 0.108, 0.148, 0.0048, 0.002), 0.262 - v)
}
const comic: Sdf = (x, y, z) => {
  const v = L.v(y, z), w = L.w(y, z)
  const c1 = cos(-0.11), s1 = sin(-0.11)
  const bx = (x - 0.045) * c1 - (v - 0.215) * s1, bv = (x - 0.045) * s1 + (v - 0.215) * c1
  return max(box(bx, bv, w - 0.0885 - 0.3 * bx * bx - 0.012 * smooth(bv, 0.05, 0.13), 0.084, 0.13, 0.0016, 0.001), 0.262 - v)
}
const seatPlastic: Sdf = (x, y, z) => {
  const v = L.v(y, z), w = L.w(y, z)
  const X = abs(x)
  // Hinge covers and the runners' shroud.
  let d = slab(hypot((v + 0.0) * 0.9, w - 0.005) - 0.05, X - 0.252, 0.012, 0.007)
  d = smin(d, slab(rect(z + 0.27, y - 0.17, 0.24, 0.036, 0.02), X - 0.254, 0.011, 0.007), 0.02)
  d = min(d, box(x, y - 0.09, z + 0.28, 0.225, 0.03, 0.2, 0.012))
  // Recliner wheel on the outer side
  d = min(d, slab(hypot(v, w - 0.005) - 0.03 + 0.0012 * cos(Math.atan2(v, w) * 24), X - 0.272, 0.012, 0.004))
  // Headrest guides
  const g = hypot(abs(X - 0.058), w + 0.002)
  d = min(d, max(g - 0.0135, abs(v - 0.588) - 0.007))
  return d
}
const posts: Sdf = (x, y, z) => {
  const v = L.v(y, z), w = L.w(y, z)
  return max(hypot(abs(x) - 0.058, w + 0.002) - 0.0055, abs(v - 0.65) - 0.075)
}
const restShape = polygon([[-0.128, 0.625], [0.128, 0.625], [0.118, 0.735], [0.094, 0.778], [-0.094, 0.778], [-0.118, 0.735]], 0.036)
export const headrest: Sdf = (x, y, z) => {
  const v = L.v(y, z), w = L.w(y, z) + 0.004 + 0.12 * (L.v(y, z) - 0.7)
  const d2 = restShape(x, v)
  let d = slab(d2, w, 0.05 - 0.012 * (x / 0.13) ** 2, 0.034)
  d = smax(d, 0.0045 - hypot(abs(w) - 0.018, d), 0.005)
  d += 0.0012 * noise(x * 16, v * 16, w * 12) + 0.0008 * sin(Math.atan2(v - 0.7, x) * 18) * Math.exp(-((abs(w) - 0.018) ** 2) / 0.00016)
  return d
}

const bench: Sdf = (x, y, z) => {
  const X = abs(x)
  // Cushion with a waterfall front edge.
  const cy = y - 0.245 - 0.03 * smooth(z, 0.85, 0.45), cz = z - 0.7
  let c = box(x, cy, cz, 0.645, 0.1, 0.29, 0.065)
  const seat = 0.012 * Math.exp(-(((X - 0.33) / 0.17) ** 2)) * Math.exp(-(((z - 0.72) / 0.16) ** 2))
  c += seat * smooth(cy, 0.03, 0.08)
  const top = smooth(cy, 0.02, 0.07)
  c += top * (0.0065 * (Math.exp(-((X - 0.565) ** 2) / 0.00005) + Math.exp(-((X - 0.075) ** 2) / 0.00005)) + 0.0055 * Math.exp(-((z - 0.505) ** 2) / 0.00006))
  c += 0.0018 * noise(x * 9, cy * 8, z * 9)
  // Backrest, leaning the way they do
  const B = lean(0.3, 0.95, 0.34)
  const v = B.v(y, z), w = B.w(y, z) - 0.05
  let b = slab(rect(x, v - 0.29, 0.64, 0.31, 0.09), w, 0.075, 0.05)
  b += smooth(-w, 0.02, 0.06) * (0.0065 * (Math.exp(-((X - 0.565) ** 2) / 0.00005) + Math.exp(-((X - 0.075) ** 2) / 0.00005)) + 0.006 * Math.exp(-((v - 0.46) ** 2) / 0.00006) - 0.014 * smooth(X, 0.5, 0.6))
  b += 0.0018 * noise(x * 9, v * 9, w * 9)
  return smin(b, c, 0.014)
}

// ---------------------------------------------------------------- doors, both rear (mirrored) and what shows of the front

const doorFace = (y: number) => 0.662 - 0.02 * smooth(y, 0.35, 0.7) + 0.012 * smooth(y, 0.45, 0.2)
export const door: Sdf = (x, y, z) => {
  const X = abs(x)
  const f = doorFace(y)
  let d = max(f - X, X - 0.74, y - 0.735, -y)
  // Sill cap rolls over towards the glass.
  const sill = box(X - 0.69, y - 0.716, z - 0.0, 0.052, 0.02, 1.2, 0.014)
  d = smin(d, sill, 0.022)
  // Rear armrest, dished on top, with a finger well.
  const rear = (cz: number, l: number) => {
    const Z = z - cz
    const taper = smooth(abs(Z), l, l - 0.1)
    let a = box(X - f - 0.03 + 0.045 * (1 - taper), y - 0.515, Z, 0.092, 0.036, l, 0.026)
    a = smax(a, -(box(X - f + 0.028, y - 0.552, Z + 0.07, 0.017, 0.03, 0.055, 0.012)), 0.01)
    return a
  }
  d = smin(d, rear(0.42, 0.24), 0.03)
  d = smin(d, rear(-0.42, 0.29), 0.03)
  // Sewn-in cloth panel sits a little below the vinyl.
  const p = max(rect(z - 0.44, y - 0.63, 0.29, 0.052, 0.03) , -1)
  const p2 = rect(z + 0.42, y - 0.63, 0.34, 0.052, 0.03)
  const inset = min(p, p2)
  d += 0.005 * smooth(inset, 0.004, -0.004) * smooth(X, 0.7, 0.66)
  d = smax(d, 0.0035 - hypot(inset, d), 0.004)
  // Shut line between front and rear door
  const gap = min(abs(z - 0.035) - 0.003, 1)
  if (abs(z - 0.035) > 0.045) d = d; else d = smax(d, 0.05 - abs(z - 0.035), 0.012)
  void gap
  d += 0.00045 * noise(x * 60, y * 60, z * 60)
  return d
}
const cards: Sdf = (x, y, z) => {
  // The cloth itself, stretched and slightly pillowed.
  const X = abs(x)
  const inset = min(rect(z - 0.44, y - 0.63, 0.286, 0.048, 0.027), rect(z + 0.42, y - 0.63, 0.336, 0.048, 0.027))
  const f = doorFace(y) + 0.0015 - 0.004 * smooth(inset, 0, -0.03) + 0.0008 * noise(z * 14, y * 14, 0)
  return slab(inset, X - f, 0.003, 0.003)
}
const pillarFoot: Sdf = (x, y, z) => {
  const X = abs(x)
  return box(X - 0.7, y - 0.36, z - 0.035, 0.045, 0.37, 0.042, 0.012)
}
/** Window winder. angle in radians. */
const winder = (sx: number, cz: number, angle: number): Sdf => (x, y, z) => {
  const X = (0.645 - x * sx)
  const Y = y - 0.625, Z = z - cz
  const c = cos(angle), s = sin(angle)
  const u = Z * c + Y * s, t = -Z * s + Y * c
  let d = slab(hypot(Y, Z) - 0.027, X - 0.004, 0.006, 0.004)
  d = smin(d, slab(rect(u - 0.045, t, 0.055, 0.011 - 0.003 * clamp(u / 0.09), 0.009), X - 0.017 - 0.008 * clamp(u / 0.09), 0.0055, 0.004), 0.012)
  const k = hypot(u - 0.088, t)
  const h = X - 0.047
  const barrel = max(k - (0.0125 - 0.0025 * clamp((h + 0.02) / 0.04) + 0.0006 * cos(Math.atan2(u - 0.088, t) * 14)), abs(h) - 0.019)
  return min(d, smax(barrel, k * 0.5 + abs(h) - 0.0235, 0.004))
}
const doorBits: Sdf = (x, y, z) => {
  const X = abs(x)
  // Inner handle in its little dish
  const Y = y - 0.648, Z = z - 0.63
  let dish = slab(rect(Z, Y, 0.055, 0.026, 0.02), X - 0.643, 0.006, 0.004)
  dish = max(dish, -box(X - 0.634, Y, Z, 0.012, 0.02, 0.048, 0.01))
  let d = dish
  // Lock buttons on the sill
  d = min(d, cylinder(X - 0.668, y - 0.75, z - 0.735, 0.005, 0.02, 0.002), cylinder(X - 0.668, y - 0.773, z - 0.735, 0.0065, 0.006, 0.003), cylinder(X - 0.668, y - 0.733, z - 0.735, 0.011, 0.003, 0.001))
  return d
}
const chrome: Sdf = (x, y, z) => {
  const X = abs(x)
  const Y = y - 0.648, Z = z - 0.63
  let d = slab(rect(Z + 0.004, Y, 0.04, 0.0125, 0.01), X - 0.631 - 0.06 * (Z + 0.04) * 0.2, 0.0035, 0.003)
  // Ashtray lid let into the armrest
  d = min(d, slab(rect(X - 0.6, z - 0.56, 0.026, 0.034, 0.006), y - 0.5525, 0.0022, 0.0015), capsule(X, y, z, 0.585, 0.556, 0.59, 0.615, 0.556, 0.59, 0.0028))
  return d
}
const belts: Sdf = (x, y, z) => {
  const X = abs(x)
  // Anchor and D-ring on the B post
  let d = slab(hypot(z - 0.035, y - 1.02) - 0.02, cavity(x, y, z) + 0.018, 0.009, 0.005)
  d = min(d, max(slab(rect(z - 0.035, y - 0.985, 0.032, 0.014, 0.008), cavity(x, y, z) + 0.026, 0.004, 0.003), -rect(z - 0.035, y - 0.983, 0.026, 0.004, 0.003)))
  // Buckles standing up out of the bench
  const bk = (cx: number) => box((x - cx) * 0.97 + (y - 0.36) * 0.2, y - 0.365, z - 0.86 + (y - 0.36) * 0.3, 0.018, 0.035, 0.0095, 0.005)
  d = min(d, bk(0.12), bk(0.22))
  return max(d, 0.02 - X)
}
/** The webbing: a flat strap from the ring to the shoulder and down to the floor. */
const webbing: Sdf = (x, y, z) => {
  const X = abs(x)
  const strap = (a: Pt, b: Pt, nz: number) => {
    const k = clamp(((X - a[0]) * (b[0] - a[0]) + (y - a[1]) * (b[1] - a[1]) + (z - a[2]) * (b[2] - a[2])) / ((b[0] - a[0]) ** 2 + (b[1] - a[1]) ** 2 + (b[2] - a[2]) ** 2))
    const qx = X - mix(a[0], b[0], k), qy = y - mix(a[1], b[1], k), qz = z - mix(a[2], b[2], k)
    const tw = nz * k
    const w = qz * cos(tw) - qx * sin(tw), t = qz * sin(tw) + qx * cos(tw)
    return max(abs(w) - 0.023, abs(t) - 0.0011, abs(qy) - 0.03)
  }
  return min(strap([0.568, 0.984, 0.035], [0.647, 0.60, 0.028], 0.1), strap([0.647, 0.60, 0.028], [0.655, 0.12, 0.03], 0))
}

// ---------------------------------------------------------------- in front

const DR = 0.335
const dash: Sdf = (x, y, z) => {
  const face = -0.745 - 0.10 * smooth(y, 0.75, 0.45) + 0.03 * (x / 0.6) ** 2
  let d = max(z - face, y - 0.785 + 0.03 * smooth(z, -0.9, -0.72) + 0.02 * (x / 0.6) ** 2, 0.4 - y, -1.3 - z, abs(x) - 0.67)
  d = smax(d, -(0.05 - abs(y - 0.42)) - 0.02, 0.01)
  const hood = max(hypot((x - DR) * 0.62, (y - 0.735) * 1.0) - 0.115, z + 0.70 - 0.05 * (y - 0.75), -1.1 - z)
  d = smin(d, hood, 0.05)
  d = max(d, -box(x - DR, y - 0.755, z + 0.70, 0.15, 0.062, 0.07, 0.04))
  // Centre stack
  let c = box(x, y - 0.55, z + 0.83, 0.12, 0.2, 0.11, 0.03)
  c = max(c, -box(x, y - 0.6, z + 0.715, 0.095, 0.03, 0.02, 0.004), -box(x, y - 0.525, z + 0.715, 0.095, 0.03, 0.02, 0.004))
  d = smin(d, c, 0.03)
  // Vents: two in the middle
  const vx = abs(x) - 0.05
  d = max(d, -box(vx, y - 0.685, z + 0.735, 0.042, 0.026, 0.04, 0.008))
  // Tunnel and console between the seats
  let t = box(x, y - 0.1, z + 0.3, 0.095, 0.13, 0.62, 0.035)
  t = smin(t, box(x, y - 0.24, z + 0.1, 0.06, 0.05, 0.2, 0.02), 0.03)
  return smin(d, t, 0.03)
}
const slats: Sdf = (x, y, z) => {
  const vx = abs(x) - 0.05
  const inside = box(vx, y - 0.685, z + 0.75, 0.043, 0.027, 0.03, 0.006)
  const k = ((y - 0.685) + 0.4 * (z + 0.74)) / 0.0105
  return max(inside, (abs(k - Math.round(k)) - 0.12) * 0.009)
}
const wheel: Sdf = (x, y, z) => {
  const c = cos(-0.45), s = sin(-0.45)
  const X = x - DR, y0 = y - 0.685, z0 = z + 0.47
  // Its own frame: the column runs along Y.
  const Y = y0 * s - z0 * c, Z = y0 * c + z0 * s
  const turn = 0.05
  const u = X * cos(turn) - Z * sin(turn), v = X * sin(turn) + Z * cos(turn)
  let d = torus(u, Y, v, 0.18, 0.0135 + 0.0007 * cos(Math.atan2(u, v) * 60))
  const spoke = (a: number, w: number) => { const p = u * cos(a) + v * sin(a), q = -u * sin(a) + v * cos(a); return box(p - 0.1, Y + 0.018 - 0.14 * max(0, p - 0.06), q, 0.085, 0.008, w, 0.007) }
  const sp = min(spoke(0.25, 0.017), spoke(PI - 0.25, 0.017), spoke(-PI / 2 - 0.35, 0.013), spoke(-PI / 2 + 0.35, 0.013))
  d = smin(d, sp, 0.012)
  d = smin(d, box(u, Y + 0.02, v, 0.07, 0.022, 0.052, 0.02), 0.02)
  d = min(d, capsule(X, y, z, 0, 0.665, -0.51, 0, 0.6, -0.72, 0.034))
  // Stalks
  d = min(d, capsule(X, y, z, 0.04, 0.665, -0.55, 0.17, 0.685, -0.545, 0.0058), capsule(X, y, z, -0.04, 0.665, -0.55, -0.17, 0.68, -0.545, 0.0058))
  return d
}
const gear: Sdf = (x, y, z) => {
  const X = x - 0.005
  // Knob a hand can hide
  let d = smin(hypot(X, (y - 0.455) * 0.85, z + 0.4) - 0.025, capsule(X, y, z, 0, 0.44, -0.4, 0.003, 0.30, -0.43, 0.0075), 0.012)
  // Boot, folded
  const h = clamp((y - 0.235) / 0.085)
  const r = mix(0.052, 0.012, Math.pow(h, 0.75)) + 0.004 * sin(h * 24) * (1 - h) + 0.002 * cos(Math.atan2(X, z + 0.43) * 4)
  d = min(d, max(hypot(X, z + 0.43 + 0.0) - r, abs(y - 0.275) - 0.045) * 0.8)
  // Handbrake
  d = min(d, smin(capsule(x, y, z, 0.0, 0.315, -0.14, 0.0, 0.33, 0.02, 0.0135), capsule(x, y, z, 0, 0.33, 0.02, 0, 0.332, 0.045, 0.0075), 0.006))
  return d
}
const wipers = (a: number): Mesh[] => { void a; return [] }
void wipers

/** The tray of the rear windscreen and everything low that must keep light out. */
const tray: Sdf = (x, y, z) => {
  let d = max(y - 0.875, 0.80 - y, 1.13 - z, z - 1.5, abs(x) - 0.7)
  d = smin(d, box(x, y - 0.4, z - 1.32, 0.7, 0.45, 0.06, 0.02), 0.02)
  return min(d, max(y - 0.012 - 0.002 * noise(x * 20, 0, z * 20), -0.1 - y, abs(x) - 0.75, abs(z) - 1.5))
}

// ---------------------------------------------------------------- everything together

/** Solid of the whole cabin, for occlusion and for cloth. */
export const all: Sdf = (x, y, z) => {
  let d = wall(x, y, z)
  d = min(d, headliner(x, y, z), tray(x, y, z), door(x, y, z))
  if (d > 0) d = min(d, seat(x - SX, y, z), seat(x + SX, y, z), headrest(x - SX, y, z), headrest(x + SX, y, z), bench(x, y, z), dash(x, y, z))
  if (d > 0) d = min(d, visors(x, y, z), mirror(x, y, z), wheel(x, y, z), pocket(x - SX, y, z), pocket(x + SX, y, z), pillars(x, y, z))
  return d
}
export { bench, SX }

/** Each part is independent, so a few workers can share them out. */
export function parts() {
  const out: Record<string, () => Mesh> = {}
  const add = (name: string, m: () => Mesh) => { out[name] = m }
  const S = [-0.29, 0.02, -0.62], T = [0.29, 1.05, 0.26]
  add('seat', () => sculpt(seat, S, T, 0.0042, { error: 0.00035 }))
  add('headrest', () => sculpt(headrest, [-0.15, 0.8, 0.02], [0.15, 1.05, 0.26], 0.003, { error: 0.00025 }))
  add('pocket', () => sculpt(pocket, [-0.2, 0.24, -0.05], [0.2, 0.62, 0.22], 0.0024, { error: 0.0003 }))
  add('atlas', () => sculpt(pocketThings, [-0.16, 0.3, 0], [0.12, 0.72, 0.26], 0.0026, { error: 0.0002 }))
  add('comic', () => sculpt(comic, [-0.08, 0.3, 0], [0.18, 0.66, 0.26], 0.0016, { error: 0.0002 }))
  add('seatPlastic', () => sculpt(seatPlastic, [-0.3, 0.04, -0.55], [0.3, 0.88, 0.2], 0.003, { error: 0.00025 }))
  add('posts', () => sculpt(posts, [-0.08, 0.8, 0.08], [0.08, 0.98, 0.2], 0.002, { error: 0.0002 }))
  add('bench', () => sculpt(bench, [-0.67, 0.1, 0.38], [0.67, 0.95, 1.36], 0.006, { error: 0.0005 }))
  add('headliner', () => sculpt(headliner, [-0.53, 1.02, -0.62], [0.53, 1.2, 1.08], 0.0052, { error: 0.00022, soft: 0.004 }))
  add('rails', () => sculpt(rails, [-0.54, 1.05, -0.64], [0.54, 1.15, 1.1], 0.0045, { error: 0.0003 }))
  add('pillars', () => sculpt(pillars, [-0.72, 0.66, -1.24], [0.72, 1.16, 1.4], 0.005, { error: 0.0003 }))
  add('seals', () => sculpt(seals, [-0.76, 0.7, -1.28], [0.76, 1.2, 1.5], 0.0048, { error: 0.0005 }))
  add('wall', () => sculpt(wall, [-0.8, -0.1, -1.4], [0.8, 1.26, 1.6], 0.011, { error: 0.0014 }))
  add('door', () => sculpt(door, [-0.76, 0.2, -1.0], [0.76, 0.76, 1.12], 0.0045, { error: 0.0004 }))
  add('cards', () => sculpt(cards, [-0.68, 0.56, -0.78], [0.68, 0.7, 0.75], 0.0028, { error: 0.0003 }))
  add('pillarFoot', () => sculpt(pillarFoot, [-0.76, 0, -0.03], [0.76, 0.75, 0.1], 0.006, { error: 0.0004 }))
  add('winders', () => join([sculpt(winder(-1, 0.3, -0.7), [-0.66, 0.5, 0.17], [-0.56, 0.74, 0.42], 0.002, { error: 0.00018 }), sculpt(winder(1, 0.3, 2.3), [0.56, 0.5, 0.17], [0.66, 0.74, 0.42], 0.002, { error: 0.00018 })]))
  add('doorBits', () => sculpt(doorBits, [-0.7, 0.6, 0.55], [0.7, 0.79, 0.76], 0.0024, { error: 0.0002 }))
  add('chrome', () => sculpt(chrome, [-0.68, 0.53, 0.5], [0.68, 0.68, 0.7], 0.0022, { error: 0.00018 }))
  add('belts', () => sculpt(belts, [-0.68, 0.3, -0.02], [0.68, 1.06, 0.92], 0.003, { error: 0.0002 }))
  add('webbing', () => sculpt(webbing, [-0.68, 0.1, -0.02], [0.68, 1.0, 0.09], 0.0022, { error: 0.0003 }))
  add('lamp', () => sculpt(lamp, [-0.08, 1.12, -0.03], [0.08, 1.2, 0.09], 0.002, { error: 0.00015 }))
  add('lampLens', () => sculpt(lampLens, [-0.06, 1.13, 0], [0.06, 1.18, 0.07], 0.0013, { error: 0.00008 }))
  add('grabs', () => join([sculpt(grab(0.38, -1), [-0.52, 1.03, 0.24], [-0.42, 1.12, 0.52], 0.0022, { error: 0.00015 }), sculpt(grab(0.38, 1), [0.42, 1.03, 0.24], [0.52, 1.12, 0.52], 0.0022, { error: 0.00015 }), sculpt(grab(-0.3, -1), [-0.52, 1.03, -0.44], [-0.42, 1.12, -0.16], 0.0024, { error: 0.0002 })]))
  add('visors', () => sculpt(visors, [-0.5, 1.02, -0.6], [0.5, 1.16, -0.4], 0.0038, { error: 0.0003 }))
  add('mirror', () => sculpt(mirror, [-0.14, 0.97, -0.7], [0.18, 1.13, -0.52], 0.0024, { error: 0.0002 }))
  add('mirrorGlass', () => sculpt(mirrorGlass, [-0.13, 0.98, -0.68], [0.17, 1.08, -0.54], 0.002, { error: 0.0001 }))
  add('dash', () => sculpt(dash, [-0.7, 0.0, -1.32], [0.7, 0.9, 0.36], 0.0075, { error: 0.0006 }))
  add('slats', () => sculpt(slats, [-0.1, 0.65, -0.79], [0.1, 0.72, -0.71], 0.0022, { error: 0.0002 }))
  add('wheel', () => sculpt(wheel, [0.12, 0.48, -0.75], [0.54, 0.9, -0.36], 0.0034, { error: 0.0003 }))
  add('gear', () => sculpt(gear, [-0.07, 0.22, -0.5], [0.07, 0.5, 0.07], 0.0026, { error: 0.0002 }))
  add('tray', () => sculpt(tray, [-0.76, -0.12, -1.5], [0.76, 0.9, 1.52], 0.014, { error: 0.002 }))

  // Piping round the seat backs and headrests, and the thread beside it.
  const rim = (inset: number, k: number): Pt => {
    // Walk the outline of the back by angle.
    const a = k * PI * 2
    let r = 0.05
    for (let i = 0; i < 60; i++) r += (-(backShape(cos(a) * r, 0.26 + sin(a) * r) + inset)) * 0.8
    const x = cos(a) * r, v = 0.26 + sin(a) * r
    return [x, L.y(v, 0.12), L.z(v, 0.12)]
  }
  // Straight in from behind: following the slope would slide into the welt and jump about.
  const land = (pts: Pt[], lift: number): Pt[] => pts.map((p) => {
    const v = L.v(p[1], p[2])
    let w = 0.16
    for (let i = 0; i < 60; i++) w -= (seat(p[0], L.y(v, w), L.z(v, w)) - lift) * 0.7
    return [p[0], L.y(v, w), L.z(v, w)]
  })
  const smoothed = (pts: Pt[], n: number): Pt[] => { let q = pts; for (let r = 0; r < n; r++) q = q.map((_, i) => [0, 1, 2].map((k) => (q[(i + q.length - 1) % q.length][k] + 2 * q[i][k] + q[(i + 1) % q.length][k]) / 4) as Pt); return q }
  const pipe = smoothed(land(line(220, (k) => rim(0.042, k)).slice(0, -1), 0.0012), 3)
  add('piping', () => join([
    cord(pipe, 0.0031, { closed: true, sides: 8 }),
    ...[-1, 1].map((s) => cord(onto(headrest, line(110, (k) => {
      const a = k * PI * 2
      let r = 0.03
      for (let i = 0; i < 60; i++) r += -(restShape(cos(a) * r, 0.7 + sin(a) * r) + 0.004) * 0.8
      const v = 0.7 + sin(a) * r, w = s * 0.018 - 0.004 - 0.12 * (v - 0.7)
      return [cos(a) * r, L.y(v, w), L.z(v, w)]
    }).slice(0, -1), 0.0008), 0.0021, { closed: true, sides: 7 })),
  ]))
  const close = (p: Pt[]) => [...p, p[0]]
  add('thread', () => join([
    stitches(close(land(line(260, (k) => rim(0.053, k)).slice(0, -1), 0.0003))),
    stitches(onto(pocket, line(60, (k) => { const x = mix(-0.165, 0.165, k); const top = 0.31 - 0.03 * (1 - (x / 0.17) ** 2) + 0.012 * sin(x * 21 + 1); return [x, L.y(top - 0.024, 0.13), L.z(top - 0.024, 0.13)] }), 0.0003)),
  ]))
  add('doorThread', () => {
    const one = join([
      stitches(onto(door, line(160, (k) => { const a = k * PI * 2; const q = rrect(a, 0.297, 0.059, 0.034); return [-0.645, 0.63 + q[1], 0.44 + q[0]] }), 0.0003)),
    ])
    return join([one, mirrorX(one)])
  })
  return out
}
function rrect(a: number, hx: number, hy: number, r: number): [number, number] {
  let l = 0.02
  for (let i = 0; i < 80; i++) l += -rect(cos(a) * l, sin(a) * l, hx, hy, r) * 0.7
  return [cos(a) * l, sin(a) * l]
}
