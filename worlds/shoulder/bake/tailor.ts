/** bun worlds/shoulder/bake/tailor.ts [name] : cuts and drops the clothes, writes public/worlds/shoulder/<name>.cloth */
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { LIMBS, THEM, YOU, type Body } from '../pose.ts'
import { blend, box, capsule, fall, grow, hem, normals, relax, surface, trim, type Cut, type Mesh, type P, type Sdf } from './cloth.ts'

const out = join(import.meta.dirname, '../../../public/worlds/shoulder')
mkdirSync(out, { recursive: true })
const only = process.argv[2]

const add = (a: readonly number[], x: number, y: number, z: number): P => [a[0] + x, a[1] + y, a[2] + z]
const lerp = (a: readonly number[], b: readonly number[], t: number): P => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]
const dir = (a: readonly number[], b: readonly number[]): P => { const v: P = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], l = Math.hypot(...v); return [v[0] / l, v[1] / l, v[2] / l] }
const dot = (a: readonly number[], b: readonly number[]) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
const plane = (n: P, at: readonly number[], near?: P, r?: number): Cut => ({ n, d: dot(n, at), near, r })

/** Flesh and jumper. */
function trunk(b: Body, k = 1): Sdf {
  const across = dir(b.shoulderL, b.shoulderR)
  const pair = (a: readonly number[], c: readonly number[], w: number, ra: number, rb: number) => [-1, 1].map((s) => capsule(add(a, across[0] * w * s, across[1] * w * s, across[2] * w * s), add(c, across[0] * w * s, across[1] * w * s, across[2] * w * s), ra * k, rb * k))
  return blend(0.07,
    ...pair(b.hips, b.waist, 0.075, 0.115, 0.108), ...pair(b.waist, b.chest, 0.07, 0.108, 0.112), ...pair(b.chest, lerp(b.chest, b.neck, 0.7), 0.055, 0.112, 0.07),
    capsule(b.shoulderL, lerp(b.chest, b.neck, 0.72), 0.062 * k, 0.07 * k), capsule(b.shoulderR, lerp(b.chest, b.neck, 0.72), 0.062 * k, 0.07 * k))
}
const arm = (b: Body, s: 'L' | 'R', k = 1): Sdf => blend(0.03, capsule(b[`shoulder${s}`], b[`elbow${s}`], 0.055 * k, 0.043 * k), capsule(b[`elbow${s}`], b[`wrist${s}`], 0.043 * k, 0.031 * k))
const leg = (b: Body, s: 'L' | 'R', k = 1): Sdf => blend(0.04, capsule(b[`hip${s}`], b[`knee${s}`], 0.083 * k, 0.06 * k), capsule(b[`knee${s}`], b[`ankle${s}`], 0.058 * k, 0.04 * k))
const legs = (b: Body) => blend(0.02, leg(b, 'L'), leg(b, 'R'))
const seat = (x: number): Sdf => blend(0.02, box([x, 0.395, 0.0], [0.6, 0.075, 0.245], 0.05), box([x, 0.75, 0.27], [0.6, 0.35, 0.06], 0.03))

const EXTRA = (b: Body, o: { sleeve: number; elbow: number; body: number }) => (x: number, y: number, z: number, dx: number, dy: number, dz: number) => {
  let g = 0
  for (const s of ['L', 'R'] as const) {
    const S = b[`shoulder${s}`], E = b[`elbow${s}`], W = b[`wrist${s}`]
    for (const [a, c] of [[S, E], [E, W]] as const) {
      const u = dir(a, c), l = Math.hypot(c[0] - a[0], c[1] - a[1], c[2] - a[2]), t = (x - a[0]) * u[0] + (y - a[1]) * u[1] + (z - a[2]) * u[2]
      const off = Math.hypot(x - a[0] - u[0] * t, y - a[1] - u[1] * t, z - a[2] - u[2] * t)
      if (t < -0.02 || t > l + 0.02 || off > 0.1) continue
      const along = Math.abs(dx * u[0] + dy * u[1] + dz * u[2]) ** 2
      // most of the slack sits in the crook of the elbow and just above the cuff
      const crook = Math.exp(-(Math.hypot(x - E[0], y - E[1], z - E[2]) ** 2) / 0.012)
      const cuff = Math.exp(-(Math.hypot(x - W[0], y - W[1], z - W[2]) ** 2) / 0.006)
      g = Math.max(g, along * (o.sleeve + o.elbow * crook + o.elbow * 0.6 * cuff) + 0.02)
    }
  }
  return g || o.body * (0.6 + 0.6 * Math.abs(dy))
}

function coat(b: Body, others: Sdf, o: { hem: number; x: number; cuff: number; loose: number; seed: number; h: number }): Mesh {
  const flesh = blend(0.03, trunk(b), arm(b, 'L'), arm(b, 'R'), legs(b))
  const lap = blend(0.05, capsule(add(b.hips, 0, 0.02, 0), lerp(b.hipL, b.kneeL, 1), 0.098, 0.078), capsule(add(b.hips, 0, 0.02, 0), lerp(b.hipR, b.kneeR, 1), 0.098, 0.078), capsule(add(b.hips, 0, 0.05, -0.02), add(lerp(b.kneeL, b.kneeR, 0.5), 0, 0.02, 0), 0.09, 0.06))
  const cut = blend(0.035, grow(trunk(b), 0.022 * o.loose), grow(arm(b, 'L'), 0.02 * o.loose), grow(arm(b, 'R'), 0.02 * o.loose), lap)
  const m = surface(cut, [o.x - 0.42, 0.42, -0.72], [o.x + 0.42, 1.2, 0.26], o.h)
  const cuts: Cut[] = [
    plane([0, 0, -1], [0, 0, o.hem]),
    plane([0, -1, 0], [0, 0.47, 0]),
    plane(dir(b.chest, b.neck), lerp(b.chest, b.neck, 0.93), [b.neck[0], b.neck[1], b.neck[2]], 0.13),
  ]
  for (const s of ['L', 'R'] as const) { const E = b[`elbow${s}`], W = b[`wrist${s}`]; cuts.push(plane(dir(E, W), lerp(E, W, o.cuff), [...W] as P, 0.085)) }
  const t = trim(m, cuts)
  const solid: Sdf = (x, y, z) => Math.min(flesh(x, y, z), others(x, y, z))
  fall(t, {
    body: solid, gap: 0.006, seed: o.seed, steps: 260, bend: 0.22, puff: 1.5, friction: 0.5,
    extra: EXTRA(b, { sleeve: 0.1, elbow: 0.2, body: 0.045 }),
    pin: (x, y, z) => {
      const neck = Math.hypot(x - b.neck[0], y - b.neck[1], z - b.neck[2])
      return neck < 0.1 ? 0.8 : y < 0.49 ? 0.25 : 0
    },
  })
  return hem(relax(t, 2), 0.005, 0.022)
}

function trousers(b: Body, others: Sdf, o: { x: number; loose: number; seed: number; h: number }): Mesh {
  const flesh = legs(b)
  const hipsAt = capsule(add(b.hipL, 0, 0.01, 0.02), add(b.hipR, 0, 0.01, 0.02), 0.1)
  const m = surface(blend(0.035, grow(flesh, 0.014 * o.loose), hipsAt), [o.x - 0.32, 0.02, -0.76], [o.x + 0.32, 0.74, 0.16], o.h)
  const cuts: Cut[] = [plane([0, 0, 1], [0, 0, 0.02])]
  for (const s of ['L', 'R'] as const) cuts.push(plane(dir(b[`knee${s}`], b[`ankle${s}`]), lerp(b[`knee${s}`], b[`ankle${s}`], 0.96), [...b[`ankle${s}`]] as P, 0.09))
  const t = trim(m, cuts)
  fall(t, {
    body: (x, y, z) => Math.min(flesh(x, y, z), others(x, y, z)), gap: 0.003, seed: o.seed, steps: 220, bend: 0.09, friction: 0.45,
    extra: (x, y, z, dx, dy, dz) => {
      let g = 0.02
      for (const s of ['L', 'R'] as const) {
        const K = b[`knee${s}`], H = b[`hip${s}`], A = b[`ankle${s}`]
        const near = Math.exp(-(Math.hypot(x - K[0], y - K[1], z - K[2]) ** 2) / 0.02), hip = Math.exp(-(Math.hypot(x - H[0], y - H[1], z - H[2]) ** 2) / 0.03), end = Math.exp(-(Math.hypot(x - A[0], y - A[1], z - A[2]) ** 2) / 0.02)
        const u = z > K[2] + 0.02 ? dir(H, K) : dir(K, A)
        g = Math.max(g, (0.05 + 0.1 * near + 0.14 * hip + 0.16 * end) * (dx * u[0] + dy * u[1] + dz * u[2]) ** 2 + 0.025)
      }
      return g
    },
    pin: (_x, _y, z) => (z > 0 ? 0.6 : 0),
  })
  return hem(relax(t, 2), 0.003, 0.012)
}

/** A canvas bag that has been set down on a lap and has things in it. */
function bag(): Mesh {
  const c: P = [0.535, 0.735, -0.3]
  const m = trim(surface(blend(0.05, box(c, [0.155, 0.105, 0.062], 0.05), box(add(c, 0, -0.05, 0), [0.15, 0.06, 0.075], 0.05)), [0.34, 0.58, -0.42], [0.74, 0.9, -0.18], 0.0075), [plane([0, 1, 0], [0, c[1] + 0.095, 0])])
  const stuff = blend(0.03, box(add(c, 0.02, -0.035, 0.004), [0.1, 0.06, 0.036], 0.03), box(add(c, -0.07, -0.02, 0), [0.03, 0.07, 0.03], 0.02))
  const lap = legs(THEM)
  fall(m, { body: (x, y, z) => Math.min(stuff(x, y, z), lap(x, y, z) - 0.03), gap: 0.004, steps: 150, bend: 0.16, puff: 0.6, friction: 0.6, seed: 4, extra: (_x, _y, _z, _dx, dy) => 0.035 + 0.05 * dy * dy })
  return hem(relax(m, 1), 0.003, 0.028)
}
function shoes(b: Body): Mesh {
  const parts: Sdf[] = []
  for (const s of ['L', 'R'] as const) {
    const A = b[`ankle${s}`], K = b[`knee${s}`], out = s === 'L' ? -1 : 1, fwd: P = [out * 0.12, 0, -0.99]
    const at = (f: number, y: number, side = 0): P => [A[0] + fwd[0] * f + 0.99 * side, y, A[2] + fwd[2] * f]
    void K
    parts.push(blend(0.035, capsule(add(A, 0, 0.075, 0), add(A, 0, -0.03, 0), 0.046, 0.043), capsule(at(-0.045, 0.045), at(0.09, 0.043), 0.036, 0.037), capsule(at(0.08, 0.045, -0.008), at(0.155, 0.036, -0.004), 0.041, 0.031)))
    parts.push(blend(0.012, box(at(-0.02, 0.012), [0.034, 0.012, 0.065], 0.012), box(at(0.105, 0.01), [0.044, 0.01, 0.08], 0.01)))
  }
  const f = blend(0.006, ...parts)
  const lo: P = [Math.min(b.ankleL[0], b.ankleR[0]) - 0.1, -0.02, Math.min(b.ankleL[2], b.ankleR[2]) - 0.24], hi: P = [Math.max(b.ankleL[0], b.ankleR[0]) + 0.1, 0.24, Math.max(b.ankleL[2], b.ankleR[2]) + 0.12]
  return relax(surface(f, lo, hi, 0.0065), 2)
}

/** Four strongest limbs per vertex, by distance to the bone. */
function weigh(m: Mesh, b: Body) {
  const n = m.p.length / 3, idx = new Uint8Array(n * 4), w = new Uint8Array(n * 4)
  for (let i = 0; i < n; i++) {
    const x = m.p[i * 3], y = m.p[i * 3 + 1], z = m.p[i * 3 + 2]
    const d = LIMBS.map(([a, c], j) => [j, Math.max(0.004, capsule(b[a], b[c], j < 3 ? 0.11 : j < 7 ? 0.045 : 0.07)(x, y, z))] as [number, number]).sort((p, q) => p[1] - q[1]).slice(0, 4)
    const k = d.map(([, e]) => 1 / (e / d[0][1]) ** 3), s = k.reduce((p, q) => p + q)
    let left = 255
    d.forEach(([j], q) => { idx[i * 4 + q] = j; const v = q === 3 ? left : Math.min(left, Math.round((k[q] / s) * 255)); w[i * 4 + q] = v; left -= v })
    if (left) w[i * 4] += left
  }
  return { idx, w }
}

function save(name: string, m: Mesh, b: Body) {
  const n = m.p.length / 3, lo = [9, 9, 9], hi = [-9, -9, -9]
  for (let i = 0; i < m.p.length; i++) { lo[i % 3] = Math.min(lo[i % 3], m.p[i]); hi[i % 3] = Math.max(hi[i % 3], m.p[i]) }
  const nor = normals(m), { idx, w } = weigh(m, b)
  const head = new ArrayBuffer(4 * 8), f = new Float32Array(head), u = new Uint32Array(head)
  u[0] = n; u[1] = m.tri.length; for (let q = 0; q < 3; q++) { f[2 + q] = lo[q]; f[5 + q] = Math.max(1e-6, hi[q] - lo[q]) }
  const pos = new Uint16Array(n * 4), nn = new Int8Array(n * 4)
  for (let i = 0; i < n; i++) for (let q = 0; q < 3; q++) { pos[i * 4 + q] = Math.round(((m.p[i * 3 + q] - lo[q]) / f[5 + q]) * 65535); nn[i * 4 + q] = Math.round(nor[i * 3 + q] * 127) }
  const tri = n < 65536 ? new Uint16Array(m.tri) : m.tri
  const parts = [head, pos.buffer, nn.buffer, idx.buffer, w.buffer, tri.buffer].map((x) => Buffer.from(x as ArrayBuffer))
  writeFileSync(join(out, name + '.cloth'), Buffer.concat(parts))
  console.log(name, n, 'vertices', m.tri.length / 3, 'triangles', Math.round(Buffer.concat(parts).length / 1024) + ' KB')
}

const youSolid = blend(0.02, trunk(YOU), arm(YOU, 'L'), arm(YOU, 'R'))
const jobs: Record<string, () => void> = {
  'you-coat': () => save('you-coat', coat(YOU, seat(0), { hem: -0.4, x: 0, cuff: 0.93, loose: 1.05, seed: 5, h: 0.0092 }), YOU),
  'them-coat': () => save('them-coat', coat(THEM, (x, y, z) => Math.min(seat(0.5)(x, y, z), youSolid(x, y, z) - 0.02), { hem: -0.36, x: 0.5, cuff: 0.9, loose: 1.1, seed: 11, h: 0.0092 }), THEM),
  'you-legs': () => save('you-legs', trousers(YOU, seat(0), { x: 0, loose: 1, seed: 3, h: 0.0095 }), YOU),
  'them-legs': () => save('them-legs', trousers(THEM, seat(0.5), { x: 0.5, loose: 1.5, seed: 8, h: 0.0095 }), THEM),
  bag: () => save('bag', bag(), THEM),
  'you-shoes': () => save('you-shoes', shoes(YOU), YOU),
  'them-shoes': () => save('them-shoes', shoes(THEM), THEM),
}
for (const [k, f] of Object.entries(jobs)) if (!only || only === k) { const t = performance.now(); f(); console.log('  ' + ((performance.now() - t) / 1000).toFixed(1) + 's') }
