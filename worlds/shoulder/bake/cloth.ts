/**
 * A small tailor. Cuts a garment as the surface around a body, gives it more cloth than it needs, and lets it fall:
 * the folds that are left are the ones wool really makes. Runs once in bun, never in the browser.
 */
export type P = [number, number, number]
export type Sdf = (x: number, y: number, z: number) => number

export const capsule = (a: readonly number[], b: readonly number[], ra: number, rb = ra): Sdf => {
  const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2], l2 = dx * dx + dy * dy + dz * dz || 1e-9
  return (x, y, z) => {
    let t = ((x - a[0]) * dx + (y - a[1]) * dy + (z - a[2]) * dz) / l2
    t = t < 0 ? 0 : t > 1 ? 1 : t
    return Math.hypot(x - a[0] - dx * t, y - a[1] - dy * t, z - a[2] - dz * t) - (ra + (rb - ra) * t)
  }
}
export const blend = (k: number, ...f: Sdf[]): Sdf => (x, y, z) => {
  let d = f[0](x, y, z)
  for (let i = 1; i < f.length; i++) {
    const e = f[i](x, y, z), h = Math.max(k - Math.abs(d - e), 0) / k
    d = Math.min(d, e) - h * h * k * 0.25
  }
  return d
}
export const grow = (f: Sdf, r: number): Sdf => (x, y, z) => f(x, y, z) - r
export const box = (c: P, h: P, r = 0.02): Sdf => (x, y, z) => {
  const qx = Math.abs(x - c[0]) - h[0] + r, qy = Math.abs(y - c[1]) - h[1] + r, qz = Math.abs(z - c[2]) - h[2] + r
  return Math.hypot(Math.max(qx, 0), Math.max(qy, 0), Math.max(qz, 0)) + Math.min(Math.max(qx, qy, qz), 0) - r
}
/** The same field, looked up instead of worked out. */
export function sampled(f: Sdf, lo: P, hi: P, h = 0.008): Sdf {
  const nx = Math.ceil((hi[0] - lo[0]) / h) + 2, ny = Math.ceil((hi[1] - lo[1]) / h) + 2, nz = Math.ceil((hi[2] - lo[2]) / h) + 2
  const v = new Float32Array(nx * ny * nz)
  for (let k = 0, q = 0; k < nz; k++) for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++, q++) v[q] = f(lo[0] + i * h, lo[1] + j * h, lo[2] + k * h)
  const nxy = nx * ny
  return (x, y, z) => {
    let a = (x - lo[0]) / h, b = (y - lo[1]) / h, c = (z - lo[2]) / h
    a = a < 0 ? 0 : a > nx - 1.001 ? nx - 1.001 : a; b = b < 0 ? 0 : b > ny - 1.001 ? ny - 1.001 : b; c = c < 0 ? 0 : c > nz - 1.001 ? nz - 1.001 : c
    const i = a | 0, j = b | 0, k = c | 0, o = i + nx * j + nxy * k
    a -= i; b -= j; c -= k
    const p = v[o] + (v[o + 1] - v[o]) * a, q = v[o + nx] + (v[o + nx + 1] - v[o + nx]) * a
    const r = v[o + nxy] + (v[o + nxy + 1] - v[o + nxy]) * a, s = v[o + nxy + nx] + (v[o + nxy + nx + 1] - v[o + nxy + nx]) * a
    const e = p + (q - p) * b
    return e + (r + (s - r) * b - e) * c
  }
}
/** keep where n.p < d */
export interface Cut { n: P; d: number; near?: P; r?: number }

export interface Mesh { p: Float64Array; tri: Uint32Array }

export function surface(f: Sdf, lo: P, hi: P, h: number): Mesh {
  const nx = Math.ceil((hi[0] - lo[0]) / h) + 1, ny = Math.ceil((hi[1] - lo[1]) / h) + 1, nz = Math.ceil((hi[2] - lo[2]) / h) + 1
  const v = new Float32Array(nx * ny * nz), id = (i: number, j: number, k: number) => i + nx * (j + ny * k)
  for (let k = 0; k < nz; k++) for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) v[id(i, j, k)] = f(lo[0] + i * h, lo[1] + j * h, lo[2] + k * h)
  const cell = new Int32Array(nx * ny * nz).fill(-1), pts: number[] = []
  const E = [[0, 1], [0, 2], [0, 4], [1, 3], [1, 5], [2, 3], [2, 6], [3, 7], [4, 5], [4, 6], [5, 7], [6, 7]]
  for (let k = 0; k < nz - 1; k++) for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
    const c: number[] = []
    let inside = 0
    for (let q = 0; q < 8; q++) { const d = v[id(i + (q & 1), j + ((q >> 1) & 1), k + (q >> 2))]; c.push(d); if (d < 0) inside++ }
    if (!inside || inside === 8) continue
    let x = 0, y = 0, z = 0, n = 0
    for (const [a, b] of E) if (c[a] < 0 !== c[b] < 0) {
      const t = c[a] / (c[a] - c[b])
      x += (a & 1) + t * ((b & 1) - (a & 1)); y += ((a >> 1) & 1) + t * (((b >> 1) & 1) - ((a >> 1) & 1)); z += (a >> 2) + t * ((b >> 2) - (a >> 2)); n++
    }
    cell[id(i, j, k)] = pts.length / 3
    pts.push(lo[0] + (i + x / n) * h, lo[1] + (j + y / n) * h, lo[2] + (k + z / n) * h)
  }
  const tri: number[] = []
  const quad = (a: number, b: number, c: number, d: number, flip: boolean) => {
    if (a < 0 || b < 0 || c < 0 || d < 0) return
    if (flip) tri.push(a, c, b, a, d, c); else tri.push(a, b, c, a, c, d)
  }
  for (let k = 1; k < nz - 1; k++) for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) {
    const a = v[id(i, j, k)] < 0
    if (a !== v[id(i + 1, j, k)] < 0) quad(cell[id(i, j - 1, k - 1)], cell[id(i, j, k - 1)], cell[id(i, j, k)], cell[id(i, j - 1, k)], !a)
    if (a !== v[id(i, j + 1, k)] < 0) quad(cell[id(i - 1, j, k - 1)], cell[id(i - 1, j, k)], cell[id(i, j, k)], cell[id(i, j, k - 1)], !a)
    if (a !== v[id(i, j, k + 1)] < 0) quad(cell[id(i - 1, j - 1, k)], cell[id(i, j - 1, k)], cell[id(i, j, k)], cell[id(i - 1, j, k)], !a)
  }
  return { p: new Float64Array(pts), tri: new Uint32Array(tri) }
}

/** Removes everything beyond the cuts and lays the new edge exactly on the line. */
export function trim(m: Mesh, cuts: Cut[]): Mesh {
  const n = m.p.length / 3, off = new Float64Array(n).fill(-1)
  const by = new Int32Array(n).fill(-1)
  for (let i = 0; i < n; i++) for (let c = 0; c < cuts.length; c++) {
    const k = cuts[c]
    if (k.near && Math.hypot(m.p[i * 3] - k.near[0], m.p[i * 3 + 1] - k.near[1], m.p[i * 3 + 2] - k.near[2]) > (k.r ?? 0.1)) continue
    const d = k.n[0] * m.p[i * 3] + k.n[1] * m.p[i * 3 + 1] + k.n[2] * m.p[i * 3 + 2] - k.d
    if (d > off[i]) { off[i] = d; by[i] = c }
  }
  const tri: number[] = []
  for (let t = 0; t < m.tri.length; t += 3) {
    const a = m.tri[t], b = m.tri[t + 1], c = m.tri[t + 2]
    if (off[a] > 0 && off[b] > 0 && off[c] > 0) continue
    if ((off[a] > 0 ? 1 : 0) + (off[b] > 0 ? 1 : 0) + (off[c] > 0 ? 1 : 0) > 1) continue
    tri.push(a, b, c)
  }
  const out = compact({ p: m.p, tri: new Uint32Array(tri) }, (i, j) => {
    // snap what is left hanging over the line
    if (off[i] > 0 && by[i] >= 0) { const c = cuts[by[i]]; for (let q = 0; q < 3; q++) j[q] -= c.n[q] * off[i] }
  })
  return largest(out)
}
function compact(m: Mesh, fix?: (i: number, p: number[]) => void): Mesh {
  const map = new Map<number, number>(), p: number[] = []
  const tri = Uint32Array.from(m.tri, (i) => {
    let j = map.get(i)
    if (j === undefined) { j = p.length / 3; map.set(i, j); const q = [m.p[i * 3], m.p[i * 3 + 1], m.p[i * 3 + 2]]; fix?.(i, q); p.push(...q) }
    return j
  })
  return { p: new Float64Array(p), tri }
}
function largest(m: Mesh): Mesh {
  const n = m.p.length / 3, root = Int32Array.from({ length: n }, (_, i) => i)
  const find = (i: number): number => { while (root[i] !== i) i = root[i] = root[root[i]]; return i }
  for (let t = 0; t < m.tri.length; t += 3) { root[find(m.tri[t])] = find(m.tri[t + 1]); root[find(m.tri[t + 1])] = find(m.tri[t + 2]) }
  const size = new Map<number, number>()
  for (let i = 0; i < n; i++) size.set(find(i), (size.get(find(i)) ?? 0) + 1)
  const best = [...size].sort((a, b) => b[1] - a[1])[0][0]
  const tri: number[] = []
  for (let t = 0; t < m.tri.length; t += 3) if (find(m.tri[t]) === best) tri.push(m.tri[t], m.tri[t + 1], m.tri[t + 2])
  return compact({ p: m.p, tri: new Uint32Array(tri) })
}

export interface Fall {
  /** solid things the cloth lies on */
  body: Sdf
  gap?: number
  /** extra length of cloth, given where it is and the way the thread runs */
  extra: (x: number, y: number, z: number, dx: number, dy: number, dz: number) => number
  /** 0 free .. 1 sewn to where it was cut */
  pin?: (x: number, y: number, z: number) => number
  bend?: number
  gravity?: number
  steps?: number
  seed?: number
  /** a little push along the normal: padding, wool with air in it */
  puff?: number
  friction?: number
}

export function fall(m: Mesh, o: Fall): Mesh {
  const p = m.p, n = p.length / 3, rest0 = Float64Array.from(p), prev = Float64Array.from(p)
  const edges: number[] = [], opp = new Map<number, number>(), bends: number[] = []
  const key = (a: number, b: number) => (a < b ? a * n + b : b * n + a)
  for (let t = 0; t < m.tri.length; t += 3) for (let e = 0; e < 3; e++) {
    const a = m.tri[t + e], b = m.tri[t + ((e + 1) % 3)], c = m.tri[t + ((e + 2) % 3)], k = key(a, b), other = opp.get(k)
    if (other === undefined) { opp.set(k, c); edges.push(a, b) } else bends.push(other, c)
  }
  const ne = edges.length / 2, nb = bends.length / 2
  const L = new Float64Array(ne), B = new Float64Array(nb)
  const len = (a: number, b: number) => Math.hypot(p[a * 3] - p[b * 3], p[a * 3 + 1] - p[b * 3 + 1], p[a * 3 + 2] - p[b * 3 + 2])
  const stretch = (a: number, b: number) => {
    const l = len(a, b) || 1e-9
    return 1 + o.extra((p[a * 3] + p[b * 3]) / 2, (p[a * 3 + 1] + p[b * 3 + 1]) / 2, (p[a * 3 + 2] + p[b * 3 + 2]) / 2, (p[b * 3] - p[a * 3]) / l, (p[b * 3 + 1] - p[a * 3 + 1]) / l, (p[b * 3 + 2] - p[a * 3 + 2]) / l)
  }
  for (let i = 0; i < ne; i++) L[i] = len(edges[i * 2], edges[i * 2 + 1]) * stretch(edges[i * 2], edges[i * 2 + 1])
  for (let i = 0; i < nb; i++) B[i] = len(bends[i * 2], bends[i * 2 + 1]) * stretch(bends[i * 2], bends[i * 2 + 1])
  const pin = new Float64Array(n)
  if (o.pin) for (let i = 0; i < n; i++) pin[i] = o.pin(p[i * 3], p[i * 3 + 1], p[i * 3 + 2])
  let s = o.seed ?? 1
  const rnd = () => { s = (s * 16807) % 2147483647; return s / 2147483647 - 0.5 }
  for (let i = 0; i < p.length; i++) p[i] += rnd() * 0.0016
  prev.set(p)
  const nor = new Float64Array(p.length)
  const e0 = 0.004
  const steps = o.steps ?? 220, gap = o.gap ?? 0.004, g = (o.gravity ?? 9.8) * 0.0000055, bend = o.bend ?? 0.12, mu = o.friction ?? 0.35
  const order = Uint32Array.from({ length: ne }, (_, i) => i)
  for (let i = ne - 1; i > 0; i--) { const j = Math.floor((rnd() + 0.5) * (i + 1)); const t = order[i]; order[i] = order[j]; order[j] = t }
  const lo: P = [9, 9, 9], hi: P = [-9, -9, -9]
  for (let i = 0; i < p.length; i++) { lo[i % 3] = Math.min(lo[i % 3], p[i] - 0.05); hi[i % 3] = Math.max(hi[i % 3], p[i] + 0.05) }
  const solid = sampled(o.body, lo, hi)
  for (let step = 0; step < steps; step++) {
    const calm = step > steps * 0.8 ? 0.9 : 0.982
    if (o.puff) normals(m, nor)
    for (let i = 0; i < n; i++) for (let q = 0; q < 3; q++) {
      const j = i * 3 + q, v = (p[j] - prev[j]) * calm
      prev[j] = p[j]
      p[j] += Math.max(-0.006, Math.min(0.006, v)) + (q === 1 ? -g : 0) + (o.puff ? nor[j] * o.puff * 0.00001 : 0)
    }
    for (let it = 0; it < 12; it++) {
      for (let e = 0; e < ne; e++) { const i = order[e]; solve(p, edges[i * 2], edges[i * 2 + 1], L[i], 0.5) }
      for (let i = 0; i < nb; i++) solve(p, bends[i * 2], bends[i * 2 + 1], B[i], bend * 0.5)
      if (it % 4 === 3) for (let i = 0; i < n; i++) {
        const x = p[i * 3], y = p[i * 3 + 1], z = p[i * 3 + 2], d = solid(x, y, z) - gap
        if (d < 0) {
          const e = e0
          let gx = solid(x + e, y, z) - gap - d, gy = solid(x, y + e, z) - gap - d, gz = solid(x, y, z + e) - gap - d
          const l = Math.hypot(gx, gy, gz) || 1
          gx /= l; gy /= l; gz /= l
          p[i * 3] -= gx * d; p[i * 3 + 1] -= gy * d; p[i * 3 + 2] -= gz * d
          for (let q = 0; q < 3; q++) prev[i * 3 + q] += (p[i * 3 + q] - prev[i * 3 + q]) * mu
        }
        if (pin[i] > 0) for (let q = 0; q < 3; q++) p[i * 3 + q] += (rest0[i * 3 + q] - p[i * 3 + q]) * pin[i]
      }
    }
  }
  return m
}
function solve(p: Float64Array, a: number, b: number, l: number, k: number) {
  a *= 3; b *= 3
  const dx = p[b] - p[a], dy = p[b + 1] - p[a + 1], dz = p[b + 2] - p[a + 2], d = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1e-9
  const f = (k * (d - l)) / d
  p[a] += dx * f; p[a + 1] += dy * f; p[a + 2] += dz * f
  p[b] -= dx * f; p[b + 1] -= dy * f; p[b + 2] -= dz * f
}
export function normals(m: Mesh, out = new Float64Array(m.p.length)) {
  out.fill(0)
  const { p, tri } = m
  for (let t = 0; t < tri.length; t += 3) {
    const a = tri[t] * 3, b = tri[t + 1] * 3, c = tri[t + 2] * 3
    const ux = p[b] - p[a], uy = p[b + 1] - p[a + 1], uz = p[b + 2] - p[a + 2], vx = p[c] - p[a], vy = p[c + 1] - p[a + 1], vz = p[c + 2] - p[a + 2]
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx
    for (const i of [a, b, c]) { out[i] += nx; out[i + 1] += ny; out[i + 2] += nz }
  }
  for (let i = 0; i < out.length; i += 3) { const l = Math.hypot(out[i], out[i + 1], out[i + 2]) || 1; out[i] /= l; out[i + 1] /= l; out[i + 2] /= l }
  return out
}
/** Irons out the noise of the grid without touching the folds. */
export function relax(m: Mesh, times: number, amount = 0.4) {
  const n = m.p.length / 3, sum = new Float64Array(n * 3), cnt = new Float64Array(n)
  const edge = boundary(m), rim = new Uint8Array(n)
  for (const [a, b] of edge) rim[a] = rim[b] = 1
  for (let r = 0; r < times; r++) for (const k of [amount, -amount * 1.04]) {
    sum.fill(0); cnt.fill(0)
    for (let t = 0; t < m.tri.length; t += 3) for (let e = 0; e < 3; e++) {
      const a = m.tri[t + e], b = m.tri[t + ((e + 1) % 3)]
      if (rim[a] && !rim[b]) continue
      for (let q = 0; q < 3; q++) sum[a * 3 + q] += m.p[b * 3 + q]
      cnt[a]++
    }
    for (let i = 0; i < n; i++) if (cnt[i]) for (let q = 0; q < 3; q++) m.p[i * 3 + q] += (sum[i * 3 + q] / cnt[i] - m.p[i * 3 + q]) * k
  }
  return m
}
export function boundary(m: Mesh): [number, number][] {
  const n = m.p.length / 3, seen = new Map<number, [number, number] | null>()
  for (let t = 0; t < m.tri.length; t += 3) for (let e = 0; e < 3; e++) {
    const a = m.tri[t + e], b = m.tri[t + ((e + 1) % 3)], k = a < b ? a * n + b : b * n + a
    seen.set(k, seen.has(k) ? null : [a, b])
  }
  return [...seen.values()].filter((e): e is [number, number] => !!e)
}
/** Cloth has an edge you can see: turn every free edge in on itself. */
export function hem(m: Mesh, thick: number, deep: number): Mesh {
  const nor = normals(m), rim = boundary(m), n0 = m.p.length / 3, p = Array.from(m.p), tri = Array.from(m.tri)
  const inward = new Map<number, P>()
  const third = new Map<string, number>()
  for (let t = 0; t < m.tri.length; t += 3) for (let e = 0; e < 3; e++) third.set(m.tri[t + e] + ',' + m.tri[t + ((e + 1) % 3)], m.tri[t + ((e + 2) % 3)])
  for (const [a, b] of rim) {
    const c = third.get(a + ',' + b)!
    for (const i of [a, b]) { const v = inward.get(i) ?? [0, 0, 0]; for (let q = 0; q < 3; q++) v[q] += m.p[c * 3 + q] - (m.p[a * 3 + q] + m.p[b * 3 + q]) / 2; inward.set(i, v) }
  }
  const under = new Map<number, [number, number]>()
  for (const [i, v] of inward) {
    const l = Math.hypot(...v) || 1, at = p.length / 3
    for (let q = 0; q < 3; q++) p.push(m.p[i * 3 + q] - nor[i * 3 + q] * thick)
    for (let q = 0; q < 3; q++) p.push(m.p[i * 3 + q] - nor[i * 3 + q] * thick * 1.2 + (v[q] / l) * deep)
    under.set(i, [at, at + 1])
  }
  for (const [a, b] of rim) {
    const [a1, a2] = under.get(a)!, [b1, b2] = under.get(b)!
    tri.push(b, a, a1, b, a1, b1, b1, a1, a2, b1, a2, b2)
  }
  void n0
  return { p: new Float64Array(p), tri: new Uint32Array(tri) }
}
