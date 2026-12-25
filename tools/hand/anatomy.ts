// Where the joints are inside the sculpt. Finger joints sit on the measured centreline of each finger.
import type { Quads } from './multires.ts'
import { type V3, add, cross, dot, len, mix, mul, norm, qinv, qrot, sub } from './math.ts'
import { arm, at, cached, planeNormal, toFrame } from './source.ts'
import { FINGERS } from '../../src/core/hand/types.ts'
import { frame, jointName } from './rigging.ts'

/** Lay a raw arm in the contract frame. */
export function align(m: Quads): Quads {
  const N = m.pos.length / 3
  let top = 0; for (let i = 0; i < N; i++) if (m.pos[i * 3 + 2] > m.pos[top * 3 + 2]) top = i
  const e = at(m.pos, top); let T = e, far = 0
  for (let i = 0; i < N; i++) { const d = len(sub(at(m.pos, i), e)); if (d > far) { far = d; T = at(m.pos, i) } }
  const slab = (o: V3, f: V3, d: number): V3 => { let c: V3 = [0, 0, 0], n = 0; for (let i = 0; i < N; i++) { const p = at(m.pos, i); if (Math.abs(dot(sub(p, o), f) - d) < 0.004) { c = add(c, p); n++ } } return mul(c, 1 / n) }
  let f = norm(sub(T, e)), W = slab(T, f, -0.195)
  for (let k = 0; k < 3; k++) { f = norm(sub(slab(T, f, -0.09), W)); W = slab(T, f, -0.195) }
  const palm: V3[] = []
  for (let i = 0; i < N; i++) { const p = at(m.pos, i), t = dot(sub(p, W), f); if (t > 0.02 && t < 0.085 && len(sub(sub(p, W), mul(f, t))) < 0.045) palm.push(p) }
  const n = planeNormal(palm), g = toFrame(m, W, f, n)
  let thumb = 0
  for (let i = 0; i < N; i++) if (g.pos[i * 3 + 2] < -0.05 && Math.abs(g.pos[i * 3]) > Math.abs(thumb)) thumb = g.pos[i * 3]
  return thumb > 0 ? toFrame(m, W, f, mul(n, -1)) : g
}

/** centroid and mean radius of the one skin outline around p in the plane through p */
export function section(m: Quads, p: V3, d: V3, reach: number): { c: V3; r: number } | null {
  const segs: { a: V3; b: V3; k: [number, number] }[] = [], N = m.pos.length / 3
  for (let i = 0; i < m.quads.length; i += 4) {
    if (len(sub(at(m.pos, m.quads[i]), p)) > reach) continue
    const hit: V3[] = [], key: number[] = []
    for (let k = 0; k < 4; k++) {
      const iu = m.quads[i + k], iv = m.quads[i + ((k + 1) % 4)], u = at(m.pos, iu), v = at(m.pos, iv), s = dot(sub(u, p), d), t = dot(sub(v, p), d)
      if (s > 0 !== t > 0) { hit.push(mix(u, v, s / (s - t))); key.push(Math.min(iu, iv) * N + Math.max(iu, iv)) }
    }
    if (hit.length === 2) segs.push({ a: hit[0], b: hit[1], k: [key[0], key[1]] })
  }
  const by = new Map<number, number[]>()
  segs.forEach((s, i) => s.k.forEach((k) => by.set(k, [...(by.get(k) ?? []), i])))
  const seen = new Set<number>(); let best: { c: V3; r: number } | null = null, score = Infinity
  for (let i = 0; i < segs.length; i++) {
    if (seen.has(i)) continue
    const loop = [i], stack = [i]; seen.add(i)
    while (stack.length) for (const k of segs[stack.pop()!].k) for (const j of by.get(k)!) if (!seen.has(j)) { seen.add(j); stack.push(j); loop.push(j) }
    if (loop.length < 12) continue
    let c: V3 = [0, 0, 0], L = 0
    for (const j of loop) { const l = len(sub(segs[j].b, segs[j].a)); c = add(c, mul(add(segs[j].a, segs[j].b), l / 2)); L += l }
    c = mul(c, 1 / L)
    const e = len(sub(c, p)); if (e >= score) continue
    score = e; best = { c, r: loop.reduce((s, j) => s + len(sub(segs[j].b, segs[j].a)) * len(sub(mix(segs[j].a, segs[j].b, 0.5), c)), 0) / L }
  }
  return best
}

interface Seed { tip: V3; knuckle: V3; /** phalanx lengths from the knuckle out */ bones: number[]; reach: number }
export interface Anatomy { at: Record<string, V3>; dorsal: Record<string, V3>; roll: Record<string, number>; lines: Record<string, { c: V3; r: number }[]> }

/** the part of the mesh within r of a segment, sharing the same vertex numbering */
function near(m: Quads, a: V3, b: V3, r: number): Quads {
  const d = sub(b, a), l = dot(d, d), q: number[] = []
  for (let i = 0; i < m.quads.length; i += 4) { const p = at(m.pos, m.quads[i]), t = Math.min(1, Math.max(0, dot(sub(p, a), d) / l)); if (len(sub(p, add(a, mul(d, t)))) < r) q.push(m.quads[i], m.quads[i + 1], m.quads[i + 2], m.quads[i + 3]) }
  return { ...m, quads: Int32Array.from(q) }
}

export function anatomy(m: Quads, seeds: Record<string, Seed>, meta: Record<string, V3>, dorsal: Record<string, V3>): Anatomy {
  const out: Anatomy = { at: { wrist: [0, 0, 0] }, dorsal: { ...dorsal }, roll: { thumb: 0, index: 3, middle: -1, ring: -7, pinky: -14 }, lines: {} }
  for (const f of FINGERS) {
    const s = seeds[f], full = m
    m = near(full, s.tip, s.knuckle, 0.035)
    // real tip: the farthest skin along the finger
    let dir = norm(sub(s.tip, s.knuckle)), tip = s.tip, best = -1
    for (let i = 0; i < m.pos.length / 3; i++) { const p = at(m.pos, i); if (len(sub(p, s.tip)) < 0.012) { const t = dot(sub(p, s.knuckle), dir); if (t > best) { best = t; tip = p } } }
    // walk the centreline from tip to knuckle
    const line: { c: V3; r: number }[] = []; let p = add(tip, mul(dir, -0.006)), d = dir
    for (let i = 0; i < 60; i++) {
      let q = section(m, p, d, s.reach); if (!q) break
      q = section(m, q.c, d, s.reach) ?? q
      line.push(q)
      if (line.length > 5) d = norm(mix(d, norm(sub(line[line.length - 5].c, q.c)), 0.4))
      p = add(q.c, mul(d, -0.0015))
      if (dot(sub(p, s.knuckle), dir) < 0.026) break
    }
    out.lines[f] = line
    const path = [mix(tip, line[0].c, 0.35), ...line.map((l) => l.c), s.knuckle]
    const along = (x: number): V3 => { for (let i = path.length - 1; i > 0; i--) { const l = len(sub(path[i - 1], path[i])); if (x <= l) return mix(path[i], path[i - 1], x / l); x -= l } return path[0] }
    const n = s.bones.length
    out.at[jointName(f, f === 'thumb' ? 0 : 0)] = meta[f]
    out.at[jointName(f, 1)] = s.knuckle
    let x = 0
    for (let i = 0; i < n; i++) { x += s.bones[i]; out.at[jointName(f, 2 + i)] = along(x) }
    // the last bone runs through the middle of the pulp, not to whichever bit of skin sticks out furthest
    const dip = out.at[jointName(f, 1 + n)], axis = norm(sub(line[Math.min(3, line.length - 1)].c, dip))
    let reach = 0
    for (let i = 0; i < m.pos.length / 3; i++) { const p = sub(at(m.pos, i), dip); if (len(p) < 0.04 && len(sub(p, mul(axis, dot(p, axis)))) < 0.006) reach = Math.max(reach, dot(p, axis)) }
    out.at[jointName(f, 2 + n)] = add(dip, mul(axis, reach - 0.001))
    // the hinge of the finger is square to the way the nail faces
    const P0 = out.at[jointName(f, 2 + n)], q = frame(sub(P0, dip), dorsal[f]); let nn: V3 = [0, 0, 0]
    for (let i = 0; i < m.quads.length; i += 4) {
      const a = at(m.pos, m.quads[i]), l = qrot(qinv(q), sub(a, P0))
      if (Math.abs(l[0]) < 0.0035 && l[2] > 0.004 && l[2] < 0.01 && l[1] > 0.002) nn = add(nn, cross(sub(at(m.pos, m.quads[i + 1]), a), sub(at(m.pos, m.quads[i + 3]), a)))
    }
    const nail = norm(nn)
    // the thumb pulp bulges sideways and fools the average, its nail was measured 20 degrees round
    out.dorsal[f] = f === 'thumb' ? qrot(q, [-Math.sin(0.35), Math.cos(0.35), 0]) : norm(mix(norm(dorsal[f]), nail, 0.5))
    m = full
  }
  return out
}

/** the flexion axis of the wrist sits this far in front of the narrowest slab that align() finds */
const WRIST = 0.009
export const maleArm = (level: number): Quads => cached(`male-${level}`, () => {
  const m = align(arm('male', level))
  for (let i = 2; i < m.pos.length; i += 3) m.pos[i] += WRIST
  return { ...m }
})
const fwd = (r: Record<string, V3>) => Object.fromEntries(Object.entries(r).map(([k, v]) => [k, [v[0], v[1], v[2] + WRIST] as V3]))

export const MALE = {
  seeds: Object.fromEntries(Object.entries({
    thumb: { tip: [-0.077, -0.03, -0.114], knuckle: [-0.0525, -0.022, -0.0595], bones: [0.0305], reach: 0.03 },
    index: { tip: [-0.031, -0.008, -0.18], knuckle: [-0.0262, 0.0045, -0.0965], bones: [0.0425, 0.0235], reach: 0.03 },
    middle: { tip: [0, -0.012, -0.194], knuckle: [-0.0015, 0.006, -0.1], bones: [0.0455, 0.0275], reach: 0.03 },
    ring: { tip: [0.0275, -0.02, -0.183], knuckle: [0.0205, 0.002, -0.0955], bones: [0.0415, 0.0265], reach: 0.03 },
    pinky: { tip: [0.068, -0.03, -0.153], knuckle: [0.0362, -0.005, -0.0855], bones: [0.0335, 0.0195], reach: 0.03 },
  } as Record<string, Seed>).map(([k, v]) => [k, { ...v, tip: fwd({ a: v.tip }).a, knuckle: fwd({ a: v.knuckle }).a }])) as Record<string, Seed>,
  meta: fwd({ thumb: [-0.0215, -0.0125, -0.0215], index: [-0.0125, 0.0, -0.0285], middle: [-0.0025, 0.0025, -0.0285], ring: [0.0075, 0.001, -0.0275], pinky: [0.0155, -0.0025, -0.0265] }),
  dorsal: { thumb: [-0.72, 0.62, -0.1], index: [-0.05, 1, 0], middle: [0.02, 1, 0], ring: [0.14, 1, 0], pinky: [0.3, 1, 0] } as Record<string, V3>,
}
