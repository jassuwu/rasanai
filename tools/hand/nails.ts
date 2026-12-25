// Nail plates: a smooth quadric fitted to the sculpted nail bed, so the skin folds rise over its edges by themselves.
import type { JointSpec } from '../../src/core/hand/asset.ts'
import type { Finger } from '../../src/core/hand/types.ts'
import { type Q4, type V3, add, cross, len, norm, qinv, qrot, smooth, sub } from './math.ts'
import type { Quads } from './multires.ts'
import { jointName } from './rigging.ts'
import { at } from './source.ts'

/** metres along the last bone from its joint (cuticle, end of the nail), half width, sideways centre */
export const NAILS: Record<Finger, { root: number; end: number; half: number; x: number }> = {
  thumb: { root: 0.0172, end: 0.0302, half: 0.0059, x: 0 },
  index: { root: 0.0102, end: 0.0217, half: 0.0054, x: 0.0002 },
  middle: { root: 0.0106, end: 0.0242, half: 0.0054, x: -0.0013 },
  ring: { root: 0.0111, end: 0.0243, half: 0.0053, x: -0.0012 },
  pinky: { root: 0.0147, end: 0.0242, half: 0.004, x: 0.0002 },
}

export interface Plate { finger: Finger; joint: number; pos: number[]; nor: number[]; uv: number[]; tri: number[]; point: (u: number, v: number, sink?: number) => V3; frame: { q: Q4; o: V3 } }

export function local(m: Quads, j: JointSpec, r: number) {
  const q = qinv(j.q as Q4), o = j.p as V3, map = new Map<number, V3>(), quads: number[][] = []
  for (let i = 0; i < m.quads.length; i += 4) {
    if (len(sub(at(m.pos, m.quads[i]), o)) > r) continue
    const f = [0, 1, 2, 3].map((k) => m.quads[i + k]); quads.push(f)
    for (const v of f) if (!map.has(v)) map.set(v, qrot(q, sub(at(m.pos, v), o)))
  }
  return { map, quads }
}

export function nailPlate(m: Quads, joints: JointSpec[], f: Finger): Plate {
  const joint = joints.findIndex((j) => j.name === jointName(f, f === 'thumb' ? 2 : 3)), j = joints[joint], N = NAILS[f]
  const { map } = local(m, j, 0.045), L = N.end - N.root
  // least squares over y = c0 + c1 x + c2 t + c3 x2 + c4 xt + c5 t2 + c6 x4 on the clean middle of the nail
  const basis = (x: number, t: number) => [1, x, t, x * x, x * t, t * t, x ** 4]
  const K = 7, A = Array.from({ length: K }, () => new Float64Array(K + 1))
  for (const p of map.values()) {
    const x = (p[0] - N.x) / N.half, t = (-p[2] - N.root) / L
    if (p[1] < 0 || Math.abs(x) > 0.72 || t < 0.16 || t > 0.82) continue
    const b = basis(x, t); for (let r = 0; r < K; r++) { for (let c = 0; c < K; c++) A[r][c] += b[r] * b[c]; A[r][K] += b[r] * p[1] }
  }
  A.forEach((r, i) => (r[i] += 1e-6))
  for (let i = 0; i < K; i++) {
    let p = i; for (let r = i; r < K; r++) if (Math.abs(A[r][i]) > Math.abs(A[p][i])) p = r
    ;[A[i], A[p]] = [A[p], A[i]]
    for (let r = 0; r < K; r++) if (r !== i) { const s = A[r][i] / A[i][i]; for (let c = i; c <= K; c++) A[r][c] -= s * A[i][c] }
  }
  const co = A.map((r, i) => r[K] / r[i])
  const Y = (x: number, t: number) => basis(x, t).reduce((s, b, i) => s + b * co[i], 0)

  const nu = 20, nv = 22, pos: V3[] = [], uv: number[] = [], tri: number[] = []
  const point = (u: number, v: number, sink = 0): V3 => {
    // rounded root, softly squared free edge, sides that narrow a touch toward the root
    const a = Math.abs(u), t = v * (1 - 0.07 * a ** 3.2) + Math.max(0, 1 - v) ** 1.5 * (0.27 * a ** 2.3) - 0.06 * (1 - v)
    const x = u * (0.93 + 0.07 * smooth(0, 0.5, v)) * (1 - 0.05 * smooth(0.8, 1, v))
    const lift = 0.00012 - 0.0002 * smooth(0.12, -0.05, t) - 0.0001 * a ** 6 + 0.00006 * smooth(0.7, 1, v)
    return [N.x + x * N.half, Y(x, t) + lift - sink, -(N.root + t * L)]
  }
  for (let r = 0; r <= nv; r++) for (let c = 0; c <= nu; c++) {
    const u = -1 + (2 * c) / nu, v = r / nv
    pos.push(point(u, v)); uv.push(c / nu, v)
    if (r < nv && c < nu) { const i = r * (nu + 1) + c; tri.push(i, i + 1, i + nu + 2, i, i + nu + 2, i + nu + 1) }
  }
  // free edge: round over the lip, then a short underside
  let prev = nv * (nu + 1)
  for (const [k, s] of [[1.006, 0.00012], [1.002, 0.00036], [0.9, 0.00042]]) {
    const row = pos.length
    for (let c = 0; c <= nu; c++) { pos.push(point(-1 + (2 * c) / nu, k, s)); uv.push(c / nu, Math.min(1, 1.0)) }
    for (let c = 0; c < nu; c++) tri.push(prev + c, prev + c + 1, row + c + 1, prev + c, row + c + 1, row + c)
    prev = row
  }
  const nor: V3[] = pos.map(() => [0, 0, 0])
  for (let i = 0; i < tri.length; i += 3) { const [a, b, c] = tri.slice(i, i + 3), n = cross(sub(pos[b], pos[a]), sub(pos[c], pos[a])); for (const k of [a, b, c]) nor[k] = add(nor[k], n) }
  if (nor[0][1] < 0) for (let i = 0; i < tri.length; i += 3) { const t = tri[i]; tri[i] = tri[i + 1]; tri[i + 1] = t }
  const sgn = nor[Math.floor(nv / 2) * (nu + 1) + nu / 2][1] < 0 ? -1 : 1
  const q = j.q as Q4, o = j.p as V3
  return {
    finger: f, joint, tri, uv, point, frame: { q, o }, pos: pos.flatMap((p) => add(qrot(q, p), o)),
    nor: nor.flatMap((n) => qrot(q, norm([n[0] * sgn, n[1] * sgn, n[2] * sgn]))),
  }
}


export interface Skin { pos: ArrayLike<number>; nor: ArrayLike<number>; uv: ArrayLike<number>; tri: ArrayLike<number> }
export interface Fold { pos: number[]; nor: number[]; uv: number[]; tri: number[] }

/** The living edge of the nail: a fine rim of skin that rides up over the plate at the root and down both sides. */
export function nailFold(plate: Plate, skin: Skin): Fold {
  const { q, o } = plate.frame, iq = qinv(q), P: V3[] = [], Nn: V3[] = [], U: [number, number][] = [], T: number[][] = [], seen = new Map<number, number>()
  const mid = plate.point(0, 0.5)
  for (let i = 0; i < skin.tri.length; i += 3) {
    const ids = [0, 1, 2].map((k) => skin.tri[i + k]), first = qrot(iq, sub(at(skin.pos, ids[0]), o))
    if (len(sub(first, mid)) > 0.018) continue
    T.push(ids.map((v) => { let n = seen.get(v); if (n === undefined) { seen.set(v, (n = P.length)); P.push(qrot(iq, sub(at(skin.pos, v), o))); Nn.push(qrot(iq, at(skin.nor, v))); U.push([skin.uv[v * 2], skin.uv[v * 2 + 1]]) } return n }))
  }
  const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], mad = (a: V3, b: V3, s: number): V3 => [a[0] + b[0] * s, a[1] + b[1] * s, a[2] + b[2] * s]
  /** highest skin along n above p, as a height, with its normal and uv */
  const drop = (p: V3, n: V3) => {
    let best = -Infinity, nor: V3 = n, uv: [number, number] = [0, 0]
    for (const [a, b, c] of T) {
      const e1 = sub(P[b], P[a]), e2 = sub(P[c], P[a]), h = cross(n, e2), d = dot(e1, h); if (Math.abs(d) < 1e-16) continue
      const s = sub(p, P[a]), x = dot(s, h) / d; if (x < -1e-4 || x > 1.0001) continue
      const k = cross(s, e1), y = dot(n, k) / d; if (y < -1e-4 || x + y > 1.0001) continue
      const t = dot(e2, k) / d; if (Math.abs(t) > 0.0022 || t < best || dot(Nn[a], n) < 0) continue
      best = t; nor = norm(mad(mad(mad([0, 0, 0], Nn[a], 1 - x - y), Nn[b], x), Nn[c], y)); uv = [U[a][0] * (1 - x - y) + U[b][0] * x + U[c][0] * y, U[a][1] * (1 - x - y) + U[b][1] * x + U[c][1] * y]
    }
    return { h: best, nor, uv }
  }
  // walk the edge: up one side from the free edge, across the root, back down the other
  const path: [number, number][] = []
  for (let i = 0; i <= 16; i++) path.push([-1, 0.94 * (1 - i / 16)])
  for (let i = 1; i < 20; i++) path.push([-1 + i / 10, 0])
  for (let i = 0; i <= 16; i++) path.push([1, (0.94 * i) / 16])
  const E = [-0.42, -0.36, -0.22, 0, 0.3, 0.65, 1.05, 1.5].map((x) => x / 1000), cols = path.length, rows = E.length
  const pos: V3[] = [], uv: number[] = [], out: V3[] = [], tri: number[] = [], edge: V3[] = path.map(([u, v]) => plate.point(u * 0.99, v))
  // soften the two corners so the rim turns instead of folding
  for (let pass = 0; pass < 3; pass++) for (let i = 1; i < cols - 1; i++) edge[i] = [0, 1, 2].map((k) => edge[i][k] * 0.5 + (edge[i - 1][k] + edge[i + 1][k]) * 0.25) as V3
  for (let i = 0; i < cols; i++) {
    const [u, v] = path[i], e = 0.03, n = norm(cross(sub(plate.point(Math.min(1, u + e), v), plate.point(Math.max(-1, u - e), v)), sub(plate.point(u, v + e), plate.point(u, Math.max(0, v - e)))))
    const up: V3 = n[1] < 0 ? [-n[0], -n[1], -n[2]] : n, along = norm(sub(edge[Math.min(cols - 1, i + 1)], edge[Math.max(0, i - 1)]))
    let away = norm(cross(along, up)); if (dot(away, sub(edge[i], plate.point(0, 0.55))) < 0) away = [-away[0], -away[1], -away[2]]
    const fade = smooth(0, 5, i) * smooth(cols - 1, cols - 6, i), root = smooth(12, 20, i) * smooth(cols - 13, cols - 21, i)
    let last: ReturnType<typeof drop> | null = null
    const hits = E.map((d) => { const r = drop(mad(edge[i], away, d), up); if (Number.isFinite(r.h)) last = r; return Number.isFinite(r.h) ? r : last })
    const first = hits.find(Boolean)!
    for (let k = 0; k < rows; k++) {
      const hit = hits[k] ?? first, sk = clampTo(hit.h, -0.0012, 0.0012), w = 0.75 + 0.35 * root
      const rise = [-0.05, 0.05, 0.13, 0.17, 0.12, 0.06, 0.015, -0.05][k] / 1000 * w * (k ? 0.35 + 0.65 * fade : 1)
      const base = k <= 2 ? 0 : k === 3 ? Math.max(0, sk) * 0.6 : sk
      pos.push(mad(mad(edge[i], away, E[k] * (k < 3 ? 0.8 + 0.5 * root : 1)), up, base + rise)); uv.push(...(hits[Math.max(k, 3)] ?? first).uv); out.push(hit.nor)
    }
  }
  for (let i = 0; i < cols - 1; i++) for (let k = 0; k < rows - 1; k++) { const a = i * rows + k, b = a + rows; tri.push(a, b, b + 1, a, b + 1, a + 1) }
  const nor: V3[] = pos.map(() => [0, 0, 0])
  for (let i = 0; i < tri.length; i += 3) { const [a, b, c] = tri.slice(i, i + 3), n = cross(sub(pos[b], pos[a]), sub(pos[c], pos[a])); for (const k of [a, b, c]) nor[k] = add(nor[k], n) }
  const c0 = (cols >> 1) * rows + 3
  if (nor[c0][1] < 0) { for (let i = 0; i < tri.length; i += 3) { const t = tri[i]; tri[i] = tri[i + 1]; tri[i + 1] = t } for (const n of nor) { n[0] *= -1; n[1] *= -1; n[2] *= -1 } }
  const blend = [0, 0, 0, 0, 0.15, 0.55, 0.95, 1]
  return { tri, uv, pos: pos.flatMap((p) => add(qrot(q, p), o)), nor: nor.flatMap((n, i) => { const g = norm(n), b = blend[i % rows]; return qrot(q, norm([g[0] * (1 - b) + out[i][0] * b, g[1] * (1 - b) + out[i][1] * b, g[2] * (1 - b) + out[i][2] * b])) }) }
}
const clampTo = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x))

/** Tuck the sculpted nail bed away under its plate so it can never show through. */
export function tuck(plate: Plate, pos: Float64Array | Float32Array, N = NAILS[plate.finger]) {
  const { q, o } = plate.frame, iq = qinv(q), L = N.end - N.root
  for (let i = 0; i < pos.length / 3; i++) {
    const p = qrot(iq, sub([pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]], o)), t = (-p[2] - N.root) / L, u = (p[0] - N.x) / N.half
    if (p[1] < 0 || t < -0.03 || t > 0.97 || Math.abs(u) > 0.99) continue
    const top = plate.point(Math.min(1, Math.max(-1, u)), Math.min(1, Math.max(0, t)))[1], deep = 0.0004 * smooth(0.99, 0.85, Math.abs(u)) * smooth(-0.03, 0.08, t) * smooth(0.97, 0.9, t) + 0.0001
    if (p[1] > top - deep) { const w = add(qrot(q, [p[0], top - deep, p[2]]), o); pos[i * 3] = w[0]; pos[i * 3 + 1] = w[1]; pos[i * 3 + 2] = w[2] }
  }
}
