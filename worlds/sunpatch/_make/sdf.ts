// A small sculpting kit: blended solids that also know which way fur grows on them.
export type V = [number, number, number]
export const add = (a: V, b: V): V => [a[0] + b[0], a[1] + b[1], a[2] + b[2]]
export const sub = (a: V, b: V): V => [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
export const mul = (a: V, k: number): V => [a[0] * k, a[1] * k, a[2] * k]
export const dot = (a: V, b: V) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
export const len = (a: V) => Math.hypot(a[0], a[1], a[2])
export const norm = (a: V): V => { const l = len(a) || 1; return [a[0] / l, a[1] / l, a[2] / l] }
export const cross = (a: V, b: V): V => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
export const lerp = (a: number, b: number, k: number) => a + (b - a) * k
export const clamp = (x: number, a = 0, b = 1) => Math.min(b, Math.max(a, x))
export const smooth = (x: number, a: number, b: number) => { const k = clamp((x - a) / (b - a)); return k * k * (3 - 2 * k) }

/** Where a point is on the animal: along the body, plus which moving part it belongs to. */
export interface Tag { s?: number; head?: number; breath?: number; tail?: number; paw?: number; pale?: number; ring?: number; leg?: number }
export interface Solid { d(p: V): number; flow(p: V): V; fur: number; k: number; tag(p: V): Tag }

export interface Frame { o: V; x: V; y: V; z: V }
/** x right, y up, z forward (toward the nose). */
export function frame(o: V, forward: V, up: V): Frame {
  const z = norm(forward)
  const x = norm(cross(up, z))
  return { o, x, y: cross(z, x), z }
}
export const local = (f: Frame, p: V): V => { const q = sub(p, f.o); return [dot(q, f.x), dot(q, f.y), dot(q, f.z)] }
export const world = (f: Frame, p: V): V => add(f.o, add(add(mul(f.x, p[0]), mul(f.y, p[1])), mul(f.z, p[2])))
export const turn = (f: Frame, v: V): V => add(add(mul(f.x, v[0]), mul(f.y, v[1])), mul(f.z, v[2]))

export function ellipsoid(f: Frame, at: V, r: V, o: { flow: V; fur: number; k: number; tag?: Tag }): Solid {
  return {
    k: o.k, fur: o.fur,
    d(p) {
      const px = p[0] - f.o[0], py = p[1] - f.o[1], pz = p[2] - f.o[2]
      const x = (px * f.x[0] + py * f.x[1] + pz * f.x[2] - at[0]) / r[0], y = (px * f.y[0] + py * f.y[1] + pz * f.y[2] - at[1]) / r[1], z = (px * f.z[0] + py * f.z[1] + pz * f.z[2] - at[2]) / r[2]
      const a = Math.sqrt(x * x + y * y + z * z)
      if (a < 1e-6) return -Math.min(r[0], r[1], r[2])
      const u = x / r[0], v = y / r[1], w = z / r[2]
      return (a * (a - 1)) / Math.sqrt(u * u + v * v + w * w)
    },
    flow: () => turn(f, o.flow), tag: () => o.tag ?? {},
  }
}

/** A tube through points, each with its own radius. `flat` squashes it vertically. Fur runs along it. */
export function tube(points: { p: V; r: number }[], o: { fur: number | ((t: number) => number); k: number; flat?: number; reverse?: boolean; droop?: number; tag?: (t: number) => Tag }): Solid {
  const n = 28
  const path: { p: V; r: number }[] = []
  const at = (i: number) => points[clamp(i, 0, points.length - 1)]
  for (let i = 0; i <= n; i++) {
    const u = (i / n) * (points.length - 1)
    const a = Math.min(points.length - 2, Math.floor(u)), t = u - a
    const c = (g: (q: { p: V; r: number }) => number) => {
      const [p0, p1, p2, p3] = [at(a - 1), at(a), at(a + 1), at(a + 2)].map(g)
      return 0.5 * (2 * p1 + (p2 - p0) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t * t + (3 * p1 - p0 - 3 * p2 + p3) * t * t * t)
    }
    path.push({ p: [c((q) => q.p[0]), c((q) => q.p[1]), c((q) => q.p[2])], r: c((q) => q.r) })
  }
  const flat = o.flat ?? 1
  const S = new Float64Array(n * 9)
  for (let i = 0; i < n; i++) {
    const a = path[i], b = path[i + 1], e = sub(b.p, a.p)
    S.set([...a.p, ...e, 1 / dot(e, e), a.r, b.r - a.r], i * 9)
  }
  const near = (p: V) => {
    let best = 1e9, bt = 0
    const x = p[0], y = p[1], z = p[2]
    for (let i = 0, o = 0; i < n; i++, o += 9) {
      const ax = x - S[o], ay = y - S[o + 1], az = z - S[o + 2]
      let h = (ax * S[o + 3] + ay * S[o + 4] + az * S[o + 5]) * S[o + 6]
      h = h < 0 ? 0 : h > 1 ? 1 : h
      const qx = ax - S[o + 3] * h, qy = (ay - S[o + 4] * h) / flat, qz = az - S[o + 5] * h
      const d = Math.sqrt(qx * qx + qy * qy + qz * qz) - S[o + 7] - S[o + 8] * h
      if (d < best) { best = d; bt = (i + h) / n }
    }
    return { d: best, t: bt }
  }
  let lastP: V | null = null, last = { d: 0, t: 0 }
  const ask = (p: V) => { if (p !== lastP) { last = near(p); lastP = p } return last }
  return {
    k: o.k, get fur() { return 0 },
    d: (p) => ask(p).d,
    flow(p) {
      const t = ask(p).t
      const i = Math.min(n - 1, Math.floor(t * n))
      const v = norm(sub(path[i + 1].p, path[i].p))
      const f = o.reverse ? mul(v, -1) : v
      return add(f, [0, -(o.droop ?? 0), 0])
    },
    tag: (p) => { const t = ask(p).t; return { ...(o.tag?.(t) ?? {}), fur: typeof o.fur === 'function' ? o.fur(t) : o.fur } as Tag },
  } as Solid
}

const smin = (a: number, b: number, k: number) => { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * k * 0.25 }
export type Cut = (p: V, d: number) => number
const blend = (solids: Solid[], cut: Cut | null, p: V) => {
  let d = solids[0].d(p)
  for (let i = 1; i < solids.length; i++) { const e = solids[i].d(p), k = solids[i].k; if (e < d + k) d = smin(d, e, k) }
  return cut ? cut(p, d) : d
}
/** Only the solids that can matter within `r` of `c`, in their original order. */
const nearby = (solids: Solid[], c: V, r: number) => {
  const d = solids.map((s) => s.d(c))
  const low = Math.min(...d)
  return { low, list: solids.filter((s, i) => d[i] < low + r * 2.6 + s.k * 1.5 + 0.004) }
}

export interface Skin { pos: Float32Array; nrm: Float32Array; idx: Uint32Array }
/** Naive surface nets. Smooth, even, no slivers: exactly what fur wants to grow on. */
export function mesh(solids: Solid[], cut: Cut | null, lo: V, hi: V, h: number): Skin {
  const n = [0, 1, 2].map((i) => Math.ceil((hi[i] - lo[i]) / h) + 1)
  const v = new Float32Array(n[0] * n[1] * n[2]).fill(1)
  const id = (x: number, y: number, z: number) => x + n[0] * (y + n[1] * z)
  const B = 6, R = (B * h * Math.sqrt(3)) / 2
  const lists = new Map<number, Solid[]>()
  const key = (x: number, y: number, z: number) => Math.floor(x / B) + 1000 * (Math.floor(y / B) + 1000 * Math.floor(z / B))
  const p: V = [0, 0, 0]
  for (let z = 0; z < n[2]; z += B) for (let y = 0; y < n[1]; y += B) for (let x = 0; x < n[0]; x += B) {
    const c: V = [lo[0] + (x + B / 2) * h, lo[1] + (y + B / 2) * h, lo[2] + (z + B / 2) * h]
    const { low, list } = nearby(solids, c, R)
    const far = Math.abs(low) > R * 1.5 + 0.02
    if (!far) lists.set(key(x, y, z), list)
    for (let k = z; k < Math.min(n[2], z + B); k++) for (let j = y; j < Math.min(n[1], y + B); j++) for (let i = x; i < Math.min(n[0], x + B); i++) {
      if (far) { v[id(i, j, k)] = low; continue }
      const q: V = [lo[0] + i * h, lo[1] + j * h, lo[2] + k * h]
      v[id(i, j, k)] = blend(list, cut, q)
    }
  }
  void p
  const cell = new Int32Array(v.length).fill(-1)
  const pos: number[] = []
  const E = [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]]
  for (let z = 0; z < n[2] - 1; z++) for (let y = 0; y < n[1] - 1; y++) for (let x = 0; x < n[0] - 1; x++) {
    const c = [0, 1, 2, 3, 4, 5, 6, 7].map((q) => v[id(x + (q & 1), y + ((q >> 1) & 1), z + (q >> 2))])
    let s = 0; for (const q of c) if (q < 0) s++
    if (s === 0 || s === 8) continue
    let px = 0, py = 0, pz = 0, m = 0
    for (const [a, b] of E) if (c[a] < 0 !== c[b] < 0) {
      const t = c[a] / (c[a] - c[b])
      px += lerp(a & 1, b & 1, t); py += lerp((a >> 1) & 1, (b >> 1) & 1, t); pz += lerp(a >> 2, b >> 2, t); m++
    }
    cell[id(x, y, z)] = pos.length / 3
    pos.push(lo[0] + (x + px / m) * h, lo[1] + (y + py / m) * h, lo[2] + (z + pz / m) * h)
  }
  const idx: number[] = []
  const quad = (a: number, b: number, c: number, d: number, flip: boolean) => { if (a < 0 || b < 0 || c < 0 || d < 0) return; flip ? idx.push(a, c, b, a, d, c) : idx.push(a, b, c, a, c, d) }
  for (let z = 1; z < n[2] - 1; z++) for (let y = 1; y < n[1] - 1; y++) for (let x = 1; x < n[0] - 1; x++) {
    const a = v[id(x, y, z)] < 0
    if (a !== v[id(x + 1, y, z)] < 0) quad(cell[id(x, y - 1, z - 1)], cell[id(x, y, z - 1)], cell[id(x, y, z)], cell[id(x, y - 1, z)], !a)
    if (a !== v[id(x, y + 1, z)] < 0) quad(cell[id(x - 1, y, z - 1)], cell[id(x - 1, y, z)], cell[id(x, y, z)], cell[id(x, y, z - 1)], !a)
    if (a !== v[id(x, y, z + 1)] < 0) quad(cell[id(x - 1, y - 1, z)], cell[id(x, y - 1, z)], cell[id(x, y, z)], cell[id(x - 1, y, z)], !a)
  }
  const nrm = new Float32Array(pos.length)
  const e = 0.0012
  const f = (q: V) => blend(lists.get(key(Math.floor((q[0] - lo[0]) / h), Math.floor((q[1] - lo[1]) / h), Math.floor((q[2] - lo[2]) / h))) ?? solids, cut, q)
  for (let i = 0; i < pos.length; i += 3) {
    const p: V = [pos[i], pos[i + 1], pos[i + 2]]
    const g = norm([f([p[0] + e, p[1], p[2]]) - f([p[0] - e, p[1], p[2]]), f([p[0], p[1] + e, p[2]]) - f([p[0], p[1] - e, p[2]]), f([p[0], p[1], p[2] + e]) - f([p[0], p[1], p[2] - e])])
    nrm.set(g, i)
  }
  return { pos: new Float32Array(pos), nrm, idx: new Uint32Array(idx) }
}
