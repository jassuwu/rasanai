// Skin weights by heat diffusion from the bones, then every hinge gives part of its weight to a joint that turns half as far.
import type { JointSpec } from '../../src/core/hand/asset.ts'
import { type Lap, type Mesh } from './surface.ts'
import { type V3, add, dot, len, mul, sub, clamp } from './math.ts'

export interface Bone { joint: number; a: V3; b: V3; /** scales how strongly nearby skin is pinned to this bone */ pull?: number }

/** (L + D) x = b by Jacobi-preconditioned conjugate gradients */
export function solve(l: Lap, diag: Float64Array, b: Float64Array, x = new Float64Array(b.length), iters = 160) {
  const n = b.length, d = new Float64Array(n), r = new Float64Array(n), z = new Float64Array(n), p = new Float64Array(n), q = new Float64Array(n)
  for (let i = 0; i < n; i++) { let s = diag[i]; for (let k = l.start[i]; k < l.start[i + 1]; k++) s += l.w[k]; d[i] = s }
  const mulA = (v: Float64Array, o: Float64Array) => { for (let i = 0; i < n; i++) { let s = d[i] * v[i]; for (let k = l.start[i]; k < l.start[i + 1]; k++) s -= l.w[k] * v[l.to[k]]; o[i] = s } }
  mulA(x, q); let rz = 0
  for (let i = 0; i < n; i++) { r[i] = b[i] - q[i]; z[i] = r[i] / d[i]; p[i] = z[i]; rz += r[i] * z[i] }
  const stop = rz * 1e-8 + 1e-30
  for (let it = 0; it < iters && rz > stop; it++) {
    mulA(p, q); let pq = 0; for (let i = 0; i < n; i++) pq += p[i] * q[i]
    const al = rz / pq; let r2 = 0
    for (let i = 0; i < n; i++) { x[i] += al * p[i]; r[i] -= al * q[i]; z[i] = r[i] / d[i]; r2 += r[i] * z[i] }
    const be = r2 / rz; rz = r2
    for (let i = 0; i < n; i++) p[i] = z[i] + be * p[i]
  }
  return x
}

export const segDist = (p: V3, a: V3, b: V3) => { const d = sub(b, a), t = clamp(dot(sub(p, a), d) / dot(d, d)); return { d: len(sub(p, add(a, mul(d, t)))), t } }

/** dense weights per welded point, by joint */
export function heat(l: Lap, bones: Bone[], n: number) {
  const near = new Int32Array(n), diag = new Float64Array(n)
  for (let i = 0; i < n; i++) {
    const p: V3 = [l.P[i * 3], l.P[i * 3 + 1], l.P[i * 3 + 2]]
    let best = Infinity
    bones.forEach((b, k) => { const e = segDist(p, b.a, b.b).d; if (e < best) { best = e; near[i] = k } })
    diag[i] = (l.area[i] * (bones[near[i]].pull ?? 1)) / Math.max(best, 0.003) ** 2
  }
  // bones that drive the same joint are one source of heat; the last joint is whatever the others leave over
  const ids = [...new Set(bones.map((b) => b.joint))], out = new Map<number, Float64Array>(), rest = new Float64Array(n).fill(1)
  for (const j of ids.slice(1)) {
    const on = (i: number) => bones[near[i]].joint === j
    const w = solve(l, diag, Float64Array.from(diag, (v, i) => (on(i) ? v : 0)), Float64Array.from(rest, (_, i) => +on(i)))
    for (let i = 0; i < n; i++) rest[i] -= w[i]
    out.set(j, w)
  }
  return out.set(ids[0], rest)
}

export function finish(m: Mesh, joints: JointSpec[], w: Map<number, Float64Array>) {
  const J = joints.length, full = Array.from({ length: J }, () => new Float64Array(m.points))
  for (const [j, f] of w) for (let i = 0; i < m.points; i++) full[j][i] += Math.max(0, f[i])
  for (let h = 0; h < J; h++) {
    const j = joints[h]; if (j.kind !== 'half') continue
    const A = full[j.up!], B = full[j.of!], H = full[h]
    for (let i = 0; i < m.points; i++) { const a = A[i], b = B[i]; if (a + b < 1e-5) continue; const s = (a * b) / (a + b); H[i] += 2 * s; A[i] -= s; B[i] -= s }
  }
  const n = m.weld.length, si = new Uint8Array(n * 4), sw = new Float32Array(n * 4)
  const order = Array.from({ length: J }, (_, k) => k)
  for (let v = 0; v < n; v++) {
    const i = m.weld[v]
    order.sort((a, b) => full[b][i] - full[a][i])
    // subtract the first influence that will not fit so weights fade to zero instead of popping
    const cut = full[order[4]][i]; let s = 0
    for (let k = 0; k < 4; k++) s += full[order[k]][i] - cut
    for (let k = 0; k < 4; k++) { const x = (full[order[k]][i] - cut) / s; si[v * 4 + k] = x > 1e-4 ? order[k] : 0; sw[v * 4 + k] = x > 1e-4 ? x : 0 }
  }
  return { skinIndex: si, skinWeight: sw }
}
