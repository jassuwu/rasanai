// Signed distance shapes. Everything in the car is sculpted from these, offline, so nothing has a hard box edge.
export type Sdf = (x: number, y: number, z: number) => number

export const clamp = (x: number, a = 0, b = 1) => (x < a ? a : x > b ? b : x)
export const mix = (a: number, b: number, k: number) => a + (b - a) * k
export const smooth = (x: number, a: number, b: number) => { const k = clamp((x - a) / (b - a)); return k * k * (3 - 2 * k) }
export const smin = (a: number, b: number, k: number) => { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * k * 0.25 }
export const smax = (a: number, b: number, k: number) => -smin(-a, -b, k)

export function box(x: number, y: number, z: number, hx: number, hy: number, hz: number, r: number) {
  const qx = Math.abs(x) - hx + r, qy = Math.abs(y) - hy + r, qz = Math.abs(z) - hz + r
  const ax = Math.max(qx, 0), ay = Math.max(qy, 0), az = Math.max(qz, 0)
  return Math.sqrt(ax * ax + ay * ay + az * az) + Math.min(Math.max(qx, qy, qz), 0) - r
}
export function rect(x: number, y: number, hx: number, hy: number, r: number) {
  const qx = Math.abs(x) - hx + r, qy = Math.abs(y) - hy + r
  return Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - r
}
/** A flat shape given thickness, with a rolled edge. */
export function slab(d2: number, w: number, t: number, r: number) {
  const a = d2 + r, b = Math.abs(w) - t + r
  return Math.hypot(Math.max(a, 0), Math.max(b, 0)) + Math.min(Math.max(a, b), 0) - r
}
export function capsule(x: number, y: number, z: number, ax: number, ay: number, az: number, bx: number, by: number, bz: number, r: number) {
  const px = x - ax, py = y - ay, pz = z - az, dx = bx - ax, dy = by - ay, dz = bz - az
  const h = clamp((px * dx + py * dy + pz * dz) / (dx * dx + dy * dy + dz * dz))
  return Math.hypot(px - dx * h, py - dy * h, pz - dz * h) - r
}
/** Along y. */
export function cylinder(x: number, y: number, z: number, r: number, h: number, round = 0.002) {
  const a = Math.hypot(x, z) - r + round, b = Math.abs(y) - h + round
  return Math.min(Math.max(a, b), 0) + Math.hypot(Math.max(a, 0), Math.max(b, 0)) - round
}
/** Ring lying in the xz plane. */
export const torus = (x: number, y: number, z: number, R: number, r: number) => Math.hypot(Math.hypot(x, z) - R, y) - r

/** Convex or concave polygon, exact, with rounded corners. */
export function polygon(pts: [number, number][], round = 0): (x: number, y: number) => number {
  const n = pts.length
  // Shrink first so that rounding grows it back to its drawn size.
  const c = pts.reduce((s, p) => [s[0] + p[0] / n, s[1] + p[1] / n] as [number, number], [0, 0] as [number, number])
  const area = pts.reduce((s, p, i) => { const q = pts[(i + 1) % n]; return s + p[0] * q[1] - q[0] * p[1] }, 0)
  const sgn = area > 0 ? 1 : -1
  const lines = pts.map((p, i) => { const q = pts[(i + 1) % n]; const dx = q[0] - p[0], dy = q[1] - p[1], l = Math.hypot(dx, dy); const nx = (dy / l) * sgn, ny = (-dx / l) * sgn; return [nx, ny, nx * p[0] + ny * p[1] - round] })
  const inner = lines.map((b, i) => {
    const a = lines[(i + n - 1) % n]
    const det = a[0] * b[1] - a[1] * b[0]
    return Math.abs(det) < 1e-6 ? [c[0], c[1]] : [(a[2] * b[1] - a[1] * b[2]) / det, (a[0] * b[2] - a[2] * b[0]) / det]
  })
  return (x, y) => {
    let d = Infinity, s = 1
    for (let i = 0, j = n - 1; i < n; j = i, i++) {
      const vi = inner[i], vj = inner[j]
      const ex = vj[0] - vi[0], ey = vj[1] - vi[1], wx = x - vi[0], wy = y - vi[1]
      const h = clamp((wx * ex + wy * ey) / (ex * ex + ey * ey))
      const bx = wx - ex * h, by = wy - ey * h
      d = Math.min(d, bx * bx + by * by)
      const c1 = y >= vi[1], c2 = y < vj[1], c3 = ex * wy > ey * wx
      if ((c1 && c2 && c3) || (!c1 && !c2 && !c3)) s = -s
    }
    return s * Math.sqrt(d) - round
  }
}

/** Local frame: rotate about x by `a` (radians, positive leans the top backwards, toward +z) around a pivot. */
export function lean(py: number, pz: number, a: number) {
  const c = Math.cos(a), s = Math.sin(a)
  return {
    v: (y: number, z: number) => (y - py) * c + (z - pz) * s,
    w: (y: number, z: number) => -(y - py) * s + (z - pz) * c,
    y: (v: number, w: number) => py + v * c - w * s,
    z: (v: number, w: number) => pz + v * s + w * c,
  }
}

// value noise, for wear and sag
const hash = (i: number, j: number, k: number) => { let h = Math.imul(i, 374761393) ^ Math.imul(j, 668265263) ^ Math.imul(k, 2147483647 ^ 0x5bd1e995); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 2147483648 - 1 }
export function noise(x: number, y: number, z: number) {
  const i = Math.floor(x), j = Math.floor(y), k = Math.floor(z)
  const f = (t: number) => t * t * t * (t * (t * 6 - 15) + 10)
  const u = f(x - i), v = f(y - j), w = f(z - k)
  const g = (a: number, b: number, c: number) => hash(i + a, j + b, k + c)
  return mix(mix(mix(g(0, 0, 0), g(1, 0, 0), u), mix(g(0, 1, 0), g(1, 1, 0), u), v), mix(mix(g(0, 0, 1), g(1, 0, 1), u), mix(g(0, 1, 1), g(1, 1, 1), u), v), w)
}
