// The working mesh: welded triangles for geometry maths, plus a corner table for the texture seams.
import { type V3, add, cross, dot, len, mul, norm, sub } from './math.ts'

export interface Mesh {
  /** split vertices, one per position + uv */
  pos: Float64Array; uv: Float64Array; tri: Uint32Array
  /** split vertex -> welded point */
  weld: Uint32Array; points: number
}

export function weldOf(pos: ArrayLike<number>) {
  const key = new Map<string, number>(), n = pos.length / 3, weld = new Uint32Array(n)
  for (let i = 0; i < n; i++) {
    const k = `${Math.round(pos[i * 3] * 1e7)},${Math.round(pos[i * 3 + 1] * 1e7)},${Math.round(pos[i * 3 + 2] * 1e7)}`
    let w = key.get(k); if (w === undefined) key.set(k, (w = key.size)); weld[i] = w
  }
  return { weld, points: key.size }
}

/** area-weighted normals, shared across seams */
export function normals(m: Mesh, pos: ArrayLike<number> = m.pos): Float64Array {
  const acc = new Float64Array(m.points * 3), out = new Float64Array(m.weld.length * 3)
  for (let i = 0; i < m.tri.length; i += 3) {
    const [a, b, c] = [m.tri[i], m.tri[i + 1], m.tri[i + 2]]
    const e: V3 = [pos[b * 3] - pos[a * 3], pos[b * 3 + 1] - pos[a * 3 + 1], pos[b * 3 + 2] - pos[a * 3 + 2]]
    const f: V3 = [pos[c * 3] - pos[a * 3], pos[c * 3 + 1] - pos[a * 3 + 1], pos[c * 3 + 2] - pos[a * 3 + 2]]
    const n = cross(e, f), l = len(n) || 1
    // angle weights keep the normal stable on long thin triangles
    const P = [a, b, c].map((v) => [pos[v * 3], pos[v * 3 + 1], pos[v * 3 + 2]] as V3)
    for (let k = 0; k < 3; k++) {
      const u = norm(sub(P[(k + 1) % 3], P[k])), v = norm(sub(P[(k + 2) % 3], P[k])), w = Math.acos(Math.min(1, Math.max(-1, dot(u, v)))), q = m.weld[[a, b, c][k]]
      for (let d = 0; d < 3; d++) acc[q * 3 + d] += (n[d] / l) * w
    }
  }
  for (let i = 0; i < m.weld.length; i++) { const q = m.weld[i], n = norm([acc[q * 3], acc[q * 3 + 1], acc[q * 3 + 2]]); out.set(n, i * 3) }
  return out
}

/** MikkTSpace-ish tangents from uv, one per split vertex */
export function tangents(m: Mesh, nor: Float64Array): Float64Array {
  const n = m.weld.length, t = new Float64Array(n * 3), b = new Float64Array(n * 3), out = new Float64Array(n * 4)
  for (let i = 0; i < m.tri.length; i += 3) {
    const v = [m.tri[i], m.tri[i + 1], m.tri[i + 2]], P = v.map((k) => [m.pos[k * 3], m.pos[k * 3 + 1], m.pos[k * 3 + 2]] as V3)
    const e1 = sub(P[1], P[0]), e2 = sub(P[2], P[0])
    const [u1, v1, u2, v2] = [m.uv[v[1] * 2] - m.uv[v[0] * 2], m.uv[v[1] * 2 + 1] - m.uv[v[0] * 2 + 1], m.uv[v[2] * 2] - m.uv[v[0] * 2], m.uv[v[2] * 2 + 1] - m.uv[v[0] * 2 + 1]]
    const r = u1 * v2 - u2 * v1; if (Math.abs(r) < 1e-14) continue
    const s = Math.sign(r), T = mul(sub(mul(e1, v2), mul(e2, v1)), s), B = mul(sub(mul(e2, u1), mul(e1, u2)), s)
    for (const k of v) for (let d = 0; d < 3; d++) { t[k * 3 + d] += T[d]; b[k * 3 + d] += B[d] }
  }
  for (let i = 0; i < n; i++) {
    const N: V3 = [nor[i * 3], nor[i * 3 + 1], nor[i * 3 + 2]], T0: V3 = [t[i * 3], t[i * 3 + 1], t[i * 3 + 2]], B: V3 = [b[i * 3], b[i * 3 + 1], b[i * 3 + 2]]
    const T = norm(sub(T0, mul(N, dot(T0, N))))
    out.set([...T, dot(cross(N, T), B) < 0 ? -1 : 1], i * 4)
  }
  return out
}

/** cotangent weights and lumped area on welded points */
export function laplacian(m: Mesh) {
  const nb: Map<number, number>[] = Array.from({ length: m.points }, () => new Map()), area = new Float64Array(m.points)
  const P = new Float64Array(m.points * 3)
  m.weld.forEach((w, i) => P.set([m.pos[i * 3], m.pos[i * 3 + 1], m.pos[i * 3 + 2]], w * 3))
  const p = (i: number): V3 => [P[i * 3], P[i * 3 + 1], P[i * 3 + 2]]
  for (let i = 0; i < m.tri.length; i += 3) {
    const v = [m.weld[m.tri[i]], m.weld[m.tri[i + 1]], m.weld[m.tri[i + 2]]]
    const A = len(cross(sub(p(v[1]), p(v[0])), sub(p(v[2]), p(v[0])))) / 2
    for (let k = 0; k < 3; k++) {
      area[v[k]] += A / 3
      const a = v[(k + 1) % 3], b = v[(k + 2) % 3], e = sub(p(a), p(v[k])), f = sub(p(b), p(v[k]))
      const cot = Math.max(0.05, Math.min(10, dot(e, f) / (len(cross(e, f)) || 1e-12))) / 2
      nb[a].set(b, (nb[a].get(b) ?? 0) + cot); nb[b].set(a, (nb[b].get(a) ?? 0) + cot)
    }
  }
  // flat arrays for speed
  const start = new Uint32Array(m.points + 1); nb.forEach((s, i) => (start[i + 1] = start[i] + s.size))
  const to = new Uint32Array(start[m.points]), w = new Float64Array(start[m.points])
  nb.forEach((s, i) => { let o = start[i]; for (const [k, v] of s) { to[o] = k; w[o++] = v } })
  return { start, to, w, area, P }
}
export type Lap = ReturnType<typeof laplacian>
void add
