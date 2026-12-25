/**
 * Sculpts the visitor in two poses and writes them out as meshes that know how their fur lies.
 *   bun worlds/sunpatch/_make/cat.ts [preview-folder]
 */
import { writeFileSync } from 'node:fs'
import { add, clamp, cross, dot, ellipsoid, frame, lerp, local, mesh, mul, norm, smooth, sub, tube, turn, world, type Frame, type Solid, type Tag, type V } from './sdf.ts'
import { render, type Hairs, type Paint } from './look.ts'

const EYE: V = [0.0182, 0.0042, 0.0318]
const EYE_R = 0.0098

/** One skull for both poses. z runs to the nose. */
function skull(f: Frame): Solid[] {
  const back = (z: number, y = 0, x = 0): V => norm([x, y, z])
  const e = (at: V, r: V, flow: V, fur: number, k: number, tag: Tag = {}) => ellipsoid(f, at, r, { flow, fur, k, tag: { head: 1, ...tag } })
  const both = (at: V, r: V, flow: V, fur: number, k: number, tag: Tag = {}) => [e(at, r, flow, fur, k, tag), e([-at[0], at[1], at[2]], r, [-flow[0], flow[1], flow[2]], fur, k, tag)]
  return [
    e([0, 0.0045, -0.004], [0.0400, 0.0400, 0.0440], back(-1, -0.12), 0.0085, 0.012),
    ...both([0.0255, -0.0125, 0.0085], [0.0215, 0.0215, 0.0235], back(-0.82, -0.32, 0.5), 0.0095, 0.018),
    e([0, -0.013, 0.0385], [0.0205, 0.0155, 0.0215], back(-0.95, -0.15), 0.0032, 0.013, { pale: 0.8 }),
    ...both([0.0088, -0.0145, 0.0505], [0.0108, 0.0092, 0.0102], back(-0.9, -0.2, 0.42), 0.0032, 0.006, { pale: 1 }),
    e([0, -0.0245, 0.0455], [0.0095, 0.0065, 0.0095], back(-0.85, -0.5), 0.0045, 0.008, { pale: 1 }),
    e([0, 0.0035, 0.044], [0.0082, 0.0078, 0.0195], back(-1, 0.25), 0.0035, 0.012),
    ...both([0.0185, 0.0145, 0.029], [0.0125, 0.0075, 0.0115], back(-0.9, 0.3, 0.25), 0.0045, 0.010),
    ...both([0.0215, 0.0270, -0.006], [0.0135, 0.0115, 0.0085], back(-0.5, 0.75, 0.2), 0.006, 0.014),
  ]
}
const sockets = (f: Frame) => (p: V, d: number) => {
  const q = local(f, p)
  for (const s of [-1, 1]) {
    // an almond, its outer corner a little higher than its inner one
    const ex = (q[0] - EYE[0] * s) * s, ey = q[1] - EYE[1] - ex * 0.32
    const c = Math.hypot(ex, ey * (1.32 + Math.abs(ex) * 26), q[2] - EYE[2]) - EYE_R * 0.99
    d = -(Math.min(-d, c) - Math.max(0.003 - Math.abs(-d - c), 0) ** 2 / 0.012)
  }
  // The groove down from the nose.
  const n = Math.hypot(q[0], q[2] - 0.0615) - 0.0013
  if (q[1] < -0.0085 && q[1] > -0.021) d = Math.max(d, -n)
  return d
}

const paw = (at: V, dir: V, up: V, toes: number, tag: Tag): Solid[] => {
  const f = frame(at, dir, up)
  const o = { flow: [0, -0.25, 1] as V, fur: 0.005, k: 0.012, tag: { paw: 1, pale: 1, ...tag } }
  const r: Solid[] = [ellipsoid(f, [0, 0.002, 0], [0.0165, 0.0125, 0.021], o)]
  for (let i = 0; i < toes; i++) { const x = (i - (toes - 1) / 2) * 0.0092; r.push(ellipsoid(f, [x, -0.0015, 0.0165 - Math.abs(x) * 0.42], [0.0056, 0.0085, 0.0095], { ...o, k: 0.0035 })) }
  return r
}

export interface Pose { solids: Solid[]; head: Frame; cut: (p: V, d: number) => number; lo: V; hi: V; tailRoot: V; chest: V }

/** Asleep in a ring, chin on its own tail. Whoever lies on the floor is at +z. */
function curled(): Pose {
  const head = frame([-0.050, 0.0655, 0.093], [0.66, -0.17, 0.74], [0.12, 1, 0.02])
  const chinward = world(head, [0, -0.01, -0.03])
  const spine = tube([
    { p: [0.150, 0.054, 0.056], r: 0.047 }, { p: [0.158, 0.075, 0.002], r: 0.069 }, { p: [0.120, 0.089, -0.066], r: 0.074 }, { p: [0.040, 0.081, -0.108], r: 0.067 },
    { p: [-0.045, 0.079, -0.103], r: 0.071 }, { p: [-0.118, 0.077, -0.052], r: 0.067 }, { p: [-0.137, 0.066, 0.012], r: 0.052 }, { p: [-0.108, 0.063, 0.058], r: 0.042 }, { p: chinward, r: 0.033 },
  ], {
    fur: (t) => lerp(0.024, 0.018, smooth(t, 0.7, 1)), k: 0.03, reverse: true, droop: 0.35, flat: 1.06,
    tag: (t) => ({ s: 1 - t, breath: smooth(t, 0.2, 0.42) * (1 - smooth(t, 0.6, 0.8)), head: smooth(t, 0.86, 1) }),
  })
  const tail = tube([
    { p: [0.165, 0.040, 0.062], r: 0.021 }, { p: [0.157, 0.027, 0.112], r: 0.0175 }, { p: [0.110, 0.021, 0.152], r: 0.0165 }, { p: [0.040, 0.0195, 0.171], r: 0.016 },
    { p: [-0.035, 0.0185, 0.168], r: 0.0155 }, { p: [-0.098, 0.018, 0.142], r: 0.0145 }, { p: [-0.140, 0.0165, 0.100], r: 0.011 },
  ], { fur: (t) => lerp(0.016, 0.021, t), k: 0.010, tag: (t) => ({ tail: smooth(t, 0.42, 1), ring: t * 0.34 + 0.01 }) })
  const o = (flow: V, fur: number, k: number, tag: Tag) => ({ flow: norm(flow), fur, k, tag })
  const W0 = frame([0, 0, 0], [0, 0, 1], [0, 1, 0])
  const haunch = frame([0.108, 0.064, 0.052], [-0.62, -0.22, 0.75], [0.25, 1, 0.1])
  return {
    head, tailRoot: [0.05, 0.02, 0.17], chest: [0.02, 0.08, -0.05],
    cut: sockets(head), lo: [-0.25, -0.012, -0.21], hi: [0.255, 0.185, 0.215],
    solids: [
      spine,
      ellipsoid(W0, [0.01, 0.050, -0.020], [0.125, 0.056, 0.085], o([0.6, -0.5, 0.5], 0.02, 0.04, { s: 0.55, breath: 0.8, pale: 0.35 })),
      ellipsoid(W0, [0.012, 0.079, -0.085], [0.098, 0.063, 0.060], o([1, -0.2, 0.2], 0.023, 0.035, { s: 0.52, breath: 1 })),
      // the thigh is the biggest single shape you see from the floor
      ellipsoid(haunch, [0, 0, 0], [0.045, 0.056, 0.062], o([0, -0.55, 0.8], 0.019, 0.018, { s: 0.93, leg: 1 })),
      tube([{ p: [0.112, 0.036, 0.098], r: 0.027 }, { p: [0.078, 0.023, 0.124], r: 0.018 }, { p: [0.030, 0.019, 0.132], r: 0.0145 }], { fur: 0.011, k: 0.02, tag: (t) => ({ leg: 1, s: 0.97, pale: smooth(t, 0.55, 0.9) }) }),
      ...paw([0.014, 0.0165, 0.133], [-0.96, 0.02, 0.12], [0, 1, 0.25], 4, {}),
      ellipsoid(W0, [-0.108, 0.063, 0.028], [0.043, 0.048, 0.048], o([-0.35, -0.6, 0.5], 0.017, 0.025, { s: 0.14 })),
      tube([{ p: [-0.122, 0.040, 0.052], r: 0.029 }, { p: [-0.100, 0.026, 0.100], r: 0.021 }, { p: [-0.052, 0.0215, 0.125], r: 0.0165 }], { fur: 0.010, k: 0.02, tag: (t) => ({ leg: 1, s: 0.1, pale: smooth(t, 0.5, 0.85) }) }),
      ...paw([-0.034, 0.0205, 0.129], [0.97, -0.02, 0.22], [0, 1, 0.1], 4, {}),
      ...skull(head),
      tail,
    ],
  }
}

/** Upright at the edge of the light, making up its mind. Faces +z. */
function sitting(): Pose {
  const head = frame([0, 0.292, 0.052], [0, -0.16, 1], [0, 1, 0.1])
  const W0 = frame([0, 0, 0], [0, 0, 1], [0, 1, 0])
  const o = (flow: V, fur: number, k: number, tag: Tag) => ({ flow: norm(flow), fur, k, tag })
  const spine = tube([
    { p: [0, 0.046, -0.112], r: 0.044 }, { p: [0, 0.072, -0.094], r: 0.066 }, { p: [0, 0.122, -0.060], r: 0.069 }, { p: [0, 0.172, -0.026], r: 0.063 },
    { p: [0, 0.215, 0.002], r: 0.052 }, { p: [0, 0.252, 0.020], r: 0.040 }, { p: [0, 0.284, 0.038], r: 0.034 },
  ], { fur: (t) => lerp(0.022, 0.018, t), k: 0.03, reverse: true, droop: 0.3, tag: (t) => ({ s: 1 - t, breath: smooth(t, 0.2, 0.5) * (1 - smooth(t, 0.6, 0.85)), head: smooth(t, 0.84, 1) }) })
  const legs: Solid[] = []
  for (const s of [-1, 1]) {
    legs.push(
      ellipsoid(frame([0.052 * s, 0.062, -0.052], [0.22 * s, -0.35, 1], [0, 1, 0.35]), [0, 0, 0], [0.034, 0.055, 0.066], o([0, -0.6, 0.6], 0.018, 0.022, { s: 0.93, leg: 1 })),
      tube([{ p: [0.066 * s, 0.022, -0.052], r: 0.019 }, { p: [0.066 * s, 0.018, 0.0], r: 0.0155 }, { p: [0.064 * s, 0.0165, 0.022], r: 0.014 }], { fur: 0.008, k: 0.016, tag: () => ({ leg: 1, s: 0.96, pale: 0.5 }) }),
      ...paw([0.064 * s, 0.0145, 0.034], [0.16 * s, 0, 1], [0, 1, 0], 4, {}),
      ellipsoid(W0, [0.030 * s, 0.176, 0.020], [0.030, 0.045, 0.036], o([0.2 * s, -1, 0], 0.015, 0.02, { s: 0.12 })),
      tube([{ p: [0.029 * s, 0.158, 0.026], r: 0.0265 }, { p: [0.0265 * s, 0.098, 0.038], r: 0.0178 }, { p: [0.0245 * s, 0.050, 0.044], r: 0.0142 }, { p: [0.0235 * s, 0.024, 0.049], r: 0.0135 }], { fur: 0.009, k: 0.014, tag: (t) => ({ leg: 1, s: 0.1, pale: smooth(t, 0.62, 0.8) }) }),
      ...paw([0.0235 * s, 0.0145, 0.058], [0.05 * s, 0, 1], [0, 1, 0], 4, {}),
    )
  }
  return {
    head, tailRoot: [0.09, 0.02, -0.02], chest: [0, 0.16, 0],
    cut: sockets(head), lo: [-0.16, -0.012, -0.20], hi: [0.17, 0.39, 0.155],
    solids: [
      spine,
      ellipsoid(W0, [0, 0.158, 0.026], [0.043, 0.068, 0.042], o([0, -1, 0.12], 0.024, 0.03, { s: 0.3, pale: 0.9, breath: 0.5 })),
      ellipsoid(W0, [0, 0.226, 0.040], [0.036, 0.038, 0.032], o([0, -1, 0.2], 0.022, 0.025, { s: 0.1, pale: 0.9 })),
      ellipsoid(W0, [0, 0.062, -0.055], [0.066, 0.055, 0.072], o([0, -0.8, -0.3], 0.02, 0.03, { s: 0.8, breath: 0.4 })),
      ...legs, ...skull(head),
      tube([{ p: [0.02, 0.034, -0.150], r: 0.021 }, { p: [0.078, 0.022, -0.142], r: 0.0175 }, { p: [0.122, 0.020, -0.082], r: 0.0165 }, { p: [0.128, 0.0195, -0.012], r: 0.016 }, { p: [0.102, 0.0185, 0.050], r: 0.0155 }, { p: [0.050, 0.018, 0.086], r: 0.0145 }, { p: [-0.004, 0.0165, 0.094], r: 0.011 }],
        { fur: (t) => lerp(0.016, 0.021, t), k: 0.010, tag: (t) => ({ tail: smooth(t, 0.42, 1), ring: t * 0.34 + 0.01 }) }),
    ],
  }
}

// ---- coat -----------------------------------------------------------------------------------------------------------
const hash = (x: number, y: number, z: number) => { let h = Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 668265263) ^ Math.imul(z | 0, 2147483647 / 3); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296 }
function noise(p: V, k: number) {
  const q = mul(p, k), i = q.map(Math.floor) as V, f = q.map((x, n) => { const t = x - i[n]; return t * t * (3 - 2 * t) })
  let s = 0
  for (let a = 0; a < 8; a++) s += hash(i[0] + (a & 1), i[1] + ((a >> 1) & 1), i[2] + (a >> 2)) * (a & 1 ? f[0] : 1 - f[0]) * ((a >> 1) & 1 ? f[1] : 1 - f[1]) * (a >> 2 ? f[2] : 1 - f[2])
  return s * 2 - 1
}
const GINGER: V = [0.60, 0.255, 0.072], RUST: V = [0.34, 0.105, 0.022], CREAM: V = [0.80, 0.56, 0.32], WHITE: V = [0.86, 0.80, 0.69], PINK: V = [0.55, 0.23, 0.18]
const mixV = (a: V, b: V, k: number): V => [lerp(a[0], b[0], k), lerp(a[1], b[1], k), lerp(a[2], b[2], k)]

function coat(p: V, n: V, t: Required<Tag>, f: Frame): V {
  const wob = noise(p, 26) * 0.5 + noise(p, 61) * 0.25
  let stripe = 0
  if (t.head > 0.5) {
    const q = local(f, p)
    // the letter on the forehead, the lines out from the eyes
    const brow = smooth(q[1], 0.010, 0.022) * (1 - smooth(q[2], 0.036, 0.046))
    const fan = q[0] * (1 + clamp(-q[2] * 8, -0.35, 0.6))
    stripe = brow * smooth(Math.cos(fan * 560 + wob * 0.8), 0.1, 0.75)
    const cheek = smooth(Math.abs(q[0]), 0.026, 0.034) * (1 - smooth(q[2], 0.024, 0.032))
    stripe = Math.max(stripe, cheek * smooth(Math.cos(q[1] * 430 + q[2] * 150 + wob), 0.2, 0.8) * 0.85)
  } else if (t.ring > 0) stripe = smooth(Math.sin(t.ring * 150 + wob * 1.2), -0.1, 0.55)
  else stripe = smooth(Math.sin(t.s * 62 + wob * 3.2 + noise(p, 14) * 1.6), 0.0, 0.6) * (t.leg > 0.5 ? 0.6 : 0.9)
  let c = mixV(GINGER, RUST, stripe * 0.82)
  const below = smooth(-n[1], 0.15, 0.75)
  c = mixV(c, CREAM, clamp(below * 0.7 + (t.leg > 0.5 ? 0.12 : 0)))
  let white = t.pale
  if (t.head > 0.5) {
    const q = local(f, p)
    white = Math.max(smooth(-q[1], 0.003, 0.012) * smooth(q[2], 0.018, 0.034), smooth(-q[1], 0.018, 0.026))
    const ring = Math.abs(Math.hypot(Math.abs(q[0]) - EYE[0], q[1] - EYE[1], q[2] - EYE[2]) - EYE_R * 1.35)
    c = mixV(c, CREAM, 0.75 * (1 - smooth(ring, 0.001, 0.005)))
    const nose = Math.hypot(q[0] * 1.0, (q[1] + 0.0055) * 1.35, q[2] - 0.0625)
    c = mixV(c, WHITE, white * 0.9)
    // the mouth: down from the nose, then out both ways and up
    const ax = Math.abs(q[0])
    const lip = q[2] > 0.03 ? Math.min(ax + (q[1] > -0.0195 && q[1] < -0.009 ? 0 : 1), Math.abs(q[1] + 0.0205 - Math.min(0.004, ax * ax * 26) + (ax > 0.0135 ? 1 : 0))) : 1
    c = mixV(c, [0.10, 0.045, 0.03], 0.85 * (1 - smooth(lip, 0.0004, 0.0019)))
    return mixV(c, PINK, 1 - smooth(nose, 0.0052, 0.0068))
  }
  return mixV(c, WHITE, smooth(white + wob * 0.35, 0.45, 0.75) * 0.92)
}

export interface Built { pos: Float32Array; nrm: Float32Array; idx: Uint32Array; flow: Float32Array; col: Float32Array; fur: Float32Array; tag: Float32Array; pose: Pose }
function build(pose: Pose, h: number): Built {
  const m = mesh(pose.solids, pose.cut, pose.lo, pose.hi, h)
  const n = m.pos.length / 3
  const flow = new Float32Array(n * 3), col = new Float32Array(n * 3), fur = new Float32Array(n), tag = new Float32Array(n * 4)
  for (let i = 0; i < n; i++) {
    const p: V = [m.pos[i * 3], m.pos[i * 3 + 1], m.pos[i * 3 + 2]], nn: V = [m.nrm[i * 3], m.nrm[i * 3 + 1], m.nrm[i * 3 + 2]]
    const ds = pose.solids.map((s) => s.d(p))
    const low = Math.min(...ds)
    let v: V = [0, 0, 0], total = 0, length = 0
    const t: Required<Tag> = { s: 0, head: 0, breath: 0, tail: 0, paw: 0, pale: 0, ring: 0, leg: 0 }
    ds.forEach((d, j) => {
      const w = Math.exp(-(d - low) / 0.0055)
      if (w < 0.004) return
      const s = pose.solids[j], g = s.tag(p) as any
      v = add(v, mul(s.flow(p), w)); length += (g.fur ?? s.fur) * w; total += w
      for (const key in t) (t as any)[key] += (g[key] ?? 0) * w
    })
    for (const key in t) (t as any)[key] /= total
    length /= total
    v = sub(v, mul(nn, dot(v, nn)))
    v = norm(add(v, mul(norm(cross(nn, [noise(p, 22), noise(add(p, [3, 1, 2]), 22), noise(add(p, [7, 5, 1]), 22)])), 0.28 * Math.hypot(...v))))
    // Bare where a cat is bare: nose, lids.
    const q = local(pose.head, p)
    const nose = Math.hypot(q[0], (q[1] + 0.0055) * 1.35, q[2] - 0.0625)
    if (nose < 0.0068) length = 0
    for (const s of [-1, 1]) { const e = Math.hypot(q[0] - EYE[0] * s, q[1] - EYE[1], q[2] - EYE[2]); if (e < EYE_R * 1.55) length *= smooth(e, EYE_R * 1.0, EYE_R * 1.55) * 0.8 }
    if (p[1] < 0.006) length *= 0.3
    flow.set(v, i * 3); fur[i] = length; col.set(coat(p, nn, t, pose.head), i * 3)
    tag.set([t.head, t.breath, t.tail, t.paw], i * 4)
  }
  return { ...m, flow, col, fur, tag, pose }
}

// ---- ears, for the preview the same function the game uses -----------------------------------------------------------
import { EARS, earPoint } from '../cat/ears.ts'
function earMesh(f: Frame): Paint[] {
  return EARS.map((e) => {
    const A = 14, B = 12, pos: number[] = [], col: number[] = [], idx: number[] = []
    for (let j = 0; j <= B; j++) for (let i = 0; i <= A; i++) { pos.push(...world(f, earPoint(e, (i / A) * 2 - 1, j / B))); const inside = 1 - Math.abs((i / A) * 2 - 1); col.push(...mixV(GINGER, PINK, inside * 0.5 * (1 - j / B))) }
    for (let j = 0; j < B; j++) for (let i = 0; i < A; i++) { const a = j * (A + 1) + i; idx.push(a, a + 1, a + A + 1, a + 1, a + A + 2, a + A + 1) }
    const nrm = new Float32Array(pos.length)
    for (let i = 0; i < idx.length; i += 3) { const g = (k: number): V => [pos[idx[i + k] * 3], pos[idx[i + k] * 3 + 1], pos[idx[i + k] * 3 + 2]]; const c = cross(sub(g(1), g(0)), sub(g(2), g(0))); for (let k = 0; k < 3; k++) for (let q = 0; q < 3; q++) nrm[idx[i + k] * 3 + q] += c[q] }
    for (let i = 0; i < nrm.length; i += 3) nrm.set(norm([nrm[i], nrm[i + 1], nrm[i + 2]]), i)
    return { pos: new Float32Array(pos), nrm, idx: new Uint32Array(idx), col: new Float32Array(col), glow: 0.15 }
  })
}
function lids(f: Frame, open: number): Paint[] {
  return [-1, 1].map((s) => {
    const pos: number[] = [], nrm: number[] = [], col: number[] = [], idx: number[] = [], A = 24, B = 18
    for (let j = 0; j <= B; j++) for (let i = 0; i <= A; i++) {
      const a = (i / A) * Math.PI * 2, b = (j / B) * Math.PI
      const n: V = [Math.sin(b) * Math.cos(a), Math.cos(b), Math.sin(b) * Math.sin(a)]
      pos.push(...world(f, add([EYE[0] * s, EYE[1], EYE[2]], mul(n, EYE_R)))); nrm.push(...turn(f, n))
      const line = Math.abs(n[1] + 0.22 + n[0] * n[0] * -0.25)
      const pupil = Math.abs(n[0] - 0.12 * s) < 0.16
      col.push(...(open > 0.5 ? (pupil ? [0.01, 0.01, 0.01] : [0.55, 0.42, 0.06]) : line < 0.07 ? [0.05, 0.025, 0.015] : mixV(CREAM, GINGER, 0.3)) as V)
    }
    for (let j = 0; j < B; j++) for (let i = 0; i < A; i++) { const a = j * (A + 1) + i; idx.push(a, a + 1, a + A + 1, a + 1, a + A + 2, a + A + 1) }
    return { pos: new Float32Array(pos), nrm: new Float32Array(nrm), idx: new Uint32Array(idx), col: new Float32Array(col) }
  })
}
function strands(b: Built, count: number): Hairs {
  const tri = b.idx.length / 3, sum = new Float32Array(tri)
  let total = 0
  for (let i = 0; i < tri; i++) { const g = (k: number): V => { const j = b.idx[i * 3 + k]; return [b.pos[j * 3], b.pos[j * 3 + 1], b.pos[j * 3 + 2]] }; total += Math.hypot(...cross(sub(g(1), g(0)), sub(g(2), g(0)))) / 2; sum[i] = total }
  const out: Hairs = { a: new Float32Array(count * 3), b: new Float32Array(count * 3), c: new Float32Array(count * 3), col: new Float32Array(count * 3) }
  let seed = 7; const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296 }
  for (let k = 0; k < count; k++) {
    const want = rnd() * total; let lo = 0, hi = tri - 1
    while (lo < hi) { const m = (lo + hi) >> 1; if (sum[m] < want) lo = m + 1; else hi = m }
    let u = rnd(), v = rnd(); if (u + v > 1) { u = 1 - u; v = 1 - v }
    const ids = [0, 1, 2].map((q) => b.idx[lo * 3 + q]), w = [1 - u - v, u, v]
    const mix = (arr: Float32Array, n: number) => Array.from({ length: n }, (_, c) => ids.reduce((s, id, q) => s + arr[id * n + c] * w[q], 0))
    const p = mix(b.pos, 3) as V, n = norm(mix(b.nrm, 3) as V), g = norm(mix(b.flow, 3) as V), l = mix(b.fur, 1)[0] * (0.7 + rnd() * 0.5)
    const j: V = [(rnd() - 0.5) * 0.35, (rnd() - 0.5) * 0.35, (rnd() - 0.5) * 0.35]
    const d1 = norm(add(add(mul(n, 0.62), g), j)), d2 = norm(add(add(mul(n, 0.18), g), j))
    const m = add(p, mul(d1, l * 0.5)), e = add(m, mul(d2, l * 0.5))
    out.a.set(p, k * 3); out.b.set(m, k * 3); out.c.set(e, k * 3)
    out.col.set(mul(mix(b.col, 3) as V, 0.75 + rnd() * 0.5), k * 3)
  }
  return out
}

const preview = process.argv[2]
const only = process.argv[3]
const list: [string, () => Pose][] = ([['curled', curled], ['sitting', sitting]] as [string, () => Pose][]).filter(([n]) => !only || n === only)
for (const [name, make] of list) {
  const t0 = performance.now()
  const b = build(make(), preview ? 0.0042 : 0.0027)
  console.log(name, b.pos.length / 3, 'points', b.idx.length / 3, 'triangles', Math.round(performance.now() - t0), 'ms')
  if (preview) {
    const skin: Paint = { pos: b.pos, nrm: b.nrm, idx: b.idx, col: b.col }
    const f = b.pose.head
    const clay: Paint = { ...skin, col: new Float32Array(b.col.length).fill(0.55) }
    const hair = strands(b, 60000)
    const extra = [...earMesh(f), ...lids(f, name === 'sitting' ? 1 : 0)]
    const views: [string, V, V, number][] = name === 'curled'
      ? [['low', [0.02, 0.10, 0.62], [0, 0.062, 0], 36], ['top', [0.0, 0.62, 0.30], [0, 0.03, 0], 38], ['face', [0.12, 0.10, 0.36], [-0.035, 0.05, 0.09], 24]]
      : [['front', [0.05, 0.12, 0.85], [0, 0.17, 0], 30], ['side', [0.8, 0.2, 0.15], [0, 0.17, 0], 30], ['face', [0.06, 0.24, 0.38], [0, 0.285, 0.05], 20]]
    await Promise.all(views.flatMap(([v, e, to, fov]) => [process.argv[4] !== 'clay' ? null : render(`${preview}/${name}-${v}-clay.png`, [clay, ...extra], null, e, to, fov, 560, 400, [0.5, 0.7, 0.6]), render(`${preview}/${name}-${v}.png`, [skin, ...extra], hair, e, to, fov, 560, 400)]))
  } else {
    // One header, then flat arrays. Everything a strand needs is on the skin it grows from.
    const n = b.pos.length / 3
    const q = (a: Float32Array, k: number) => Int16Array.from(a, (x) => Math.round(clamp(x * k, -1, 1) * 32767))
    const by = (a: Float32Array, k = 1) => Uint8Array.from(a, (x) => Math.round(clamp(x * k) * 255))
    const rgba = new Uint8Array(n * 4)
    for (let i = 0; i < n; i++) { for (let c = 0; c < 3; c++) rgba[i * 4 + c] = Math.round(Math.sqrt(clamp(b.col[i * 3 + c])) * 255); rgba[i * 4 + 3] = Math.round(clamp(b.fur[i] / 0.03) * 255) }
    const h = b.pose.head
    const head = JSON.stringify({ n, m: b.idx.length, scale: 0.5, head: [h.o, h.x, h.y, h.z], chest: b.pose.chest, tailRoot: b.pose.tailRoot })
    const bytes = new TextEncoder().encode(head.padEnd(Math.ceil((head.length + 4) / 4) * 4 - 4 + 4, ' '))
    const chunks = [new Uint8Array(new Uint32Array([bytes.length]).buffer), bytes, new Uint8Array(b.idx.buffer), new Uint8Array(q(b.pos, 2).buffer), new Uint8Array(q(b.nrm, 1).buffer), new Uint8Array(q(b.flow, 1).buffer), rgba, by(b.tag)]
    writeFileSync(new URL(`../../../public/worlds/sunpatch/${name}.bin`, import.meta.url), Buffer.concat(chunks))
    console.log('  wrote', chunks.reduce((s, c) => s + c.length, 0) / 1e6, 'MB')
  }
}
