// Bakes the relief of the left palm on the shared map: bun worlds/glue/tools/print.ts
// R friction ridges, G the shared hand's own creases laid flat (dark is deep), B finer lines this palm has besides.
// Rerun if the hand or its relief map changes.
import { mkdirSync, readFileSync, renameSync } from 'node:fs'
import sharp from 'sharp'
import { MAP, fbm } from '../field'
import { random } from '../../../src/core/feel'

globalThis.fetch = (async (u: string) => new Response(readFileSync('public' + u))) as any
const { loadAsset } = await import('../../../src/core/hand/asset')
const asset = await loadAsset('left')
const J: Record<string, [number, number]> = {}
for (const j of asset.joints) J[j.name] = [j.p[0], j.p[2]]
type P = [number, number]
const W = 2048, H = Math.round((W * MAP.h) / MAP.w), S = MAP.w / W
const r = random(11)
const px = (x: number) => (x - MAP.x0) / S - 0.5, pz = (z: number) => (z - MAP.z0) / S - 0.5
const mm = 0.001
const fingers = ['index', 'middle', 'ring', 'pinky'].map((f) => [J[f + '-finger-phalanx-proximal'], J[f + '-finger-phalanx-intermediate'], J[f + '-finger-phalanx-distal'], J[f + '-finger-tip']] as P[])
const thumb = [J['thumb-metacarpal'], J['thumb-phalanx-proximal'], J['thumb-phalanx-distal'], J['thumb-tip']] as P[]
const [I, M, R, K] = fingers, w = J['wrist']
const at = (a: P, b: P, t: number): P => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]
const off = (a: P, x: number, z: number): P => [a[0] + x * mm, a[1] + z * mm]

// --- where there is a hand at all
const mask = new Uint8Array(W * H)
{
  const pos = asset.geometry.attributes.position.array, nor = asset.geometry.attributes.normal.array, idx = asset.geometry.index!.array
  for (let f = 0; f < idx.length; f += 3) {
    const v = [idx[f], idx[f + 1], idx[f + 2]]
    if (nor[v[0] * 3 + 1] > 0.1) continue
    const X = v.map((i) => px(pos[i * 3])), Z = v.map((i) => pz(pos[i * 3 + 2]))
    for (let j = Math.max(0, Math.floor(Math.min(...Z)) - 2); j <= Math.min(H - 1, Math.max(...Z) + 2); j++) for (let i = Math.max(0, Math.floor(Math.min(...X)) - 2); i <= Math.min(W - 1, Math.max(...X) + 2); i++) mask[j * W + i] = 1
  }
}

// --- which way the ridges run
const dirs: { x: number; z: number; c: number; s: number; w: number }[] = []
const along = (p: P, deg: number, weight = 1) => { const a = deg * Math.PI / 90; dirs.push({ x: p[0], z: p[1], c: Math.cos(a), s: Math.sin(a), w: weight }) }
// Angles from +x toward +z, for a hand whose thumb is toward +x.
for (const f of [...fingers, thumb]) {
  const lean = Math.atan2(f[3][1] - f[1][1], f[3][0] - f[1][0]) * 180 / Math.PI + 90
  along(at(f[0], f[1], 0.55), lean + 8); along(at(f[0], f[1], 0.9), lean - 4); along(at(f[1], f[2], 0.5), lean + 6); along(f[2], lean)
}
along(off(I[0], 6, 12), 40); along(off(I[0], -8, 4), -30); along(off(M[0], 0, 10), 5); along(off(R[0], 0, 11), -8); along(off(K[0], -2, 10), -35)
along(off(M[0], 2, 30), 18); along(off(R[0], 0, 32), 28); along(off(K[0], -1, 34), 48); along([w[0] - 24 * mm, w[1] - 22 * mm], 62); along([w[0] - 20 * mm, w[1] - 8 * mm], 70)
along([w[0] - 4 * mm, w[1] - 26 * mm], 55); along([w[0] + 10 * mm, w[1] - 14 * mm], 100); along([w[0] + 16 * mm, w[1] - 34 * mm], 118); along([w[0] + 28 * mm, w[1] - 48 * mm], 140); along([w[0] + 26 * mm, w[1] - 26 * mm], 128)
const orient = (x: number, z: number) => {
  let c = 0, s = 0
  for (const d of dirs) { const q = (x - d.x) ** 2 + (z - d.z) ** 2 + 9e-6, k = d.w / (q * q); c += d.c * k; s += d.s * k }
  let a = Math.atan2(s, c) / 2
  // A loop on each fingertip.
  for (const f of [...fingers, thumb]) {
    const core = at(f[2], f[3], 0.62), delta = off(at(f[2], f[3], 0.08), 5.5, 0)
    const d = Math.hypot(x - core[0], z - core[1]), k = Math.max(0, 1 - d / 0.016)
    if (k <= 0) continue
    const t = 0.5 * (Math.atan2(z - core[1], x - core[0]) - Math.atan2(z - delta[1], x - delta[0])) + Math.PI / 2
    const kk = Math.min(1, k * 2)
    const cc = Math.cos(2 * a) * (1 - kk) + Math.cos(2 * t) * kk, ss = Math.sin(2 * a) * (1 - kk) + Math.sin(2 * t) * kk
    a = Math.atan2(ss, cc) / 2
  }
  return a + fbm(x, z, 0.012, 41) * 0.35
}

// --- ridges: noise that is asked, over and over, to line up
const BINS = 24, PERIOD = 0.00049 / S
const kernels = Array.from({ length: BINS }, (_, b) => {
  const a = (b / BINS) * Math.PI, list: number[] = [], wt: number[] = []
  let mean = 0
  for (let y = -5; y <= 5; y++) for (let x = -5; x <= 5; x++) {
    const n = -x * Math.sin(a) + y * Math.cos(a), t = x * Math.cos(a) + y * Math.sin(a)
    const g = Math.exp(-(n * n) / (2 * 2.3 ** 2) - (t * t) / (2 * 2.1 ** 2)) * Math.cos((2 * Math.PI * n) / PERIOD)
    if (Math.abs(g) < 0.02) continue
    list.push(y * W + x); wt.push(g); mean += g
  }
  mean /= wt.length
  return { list: Int32Array.from(list), wt: Float32Array.from(wt, (v) => v - mean) }
})
const bin = new Uint8Array(W * H)
let ridge = new Float32Array(W * H), next = new Float32Array(W * H)
const cells: number[] = []
const step = 8
const coarse = new Float32Array((W / step + 2) * (Math.ceil(H / step) + 2))
for (let j = 0; j <= H / step; j++) for (let i = 0; i <= W / step; i++) coarse[j * (W / step + 1) + i] = orient(MAP.x0 + i * step * S, MAP.z0 + j * step * S)
for (let j = 6; j < H - 6; j++) for (let i = 6; i < W - 6; i++) {
  const o = j * W + i
  ridge[o] = r() * 2 - 1
  if (!mask[o]) continue
  cells.push(o)
  const a = coarse[Math.round(j / step) * (W / step + 1) + Math.round(i / step)]
  bin[o] = ((Math.round((a / Math.PI) * BINS + (r() - 0.5) * 0.8) % BINS) + BINS) % BINS
}
for (let pass = 0; pass < 7; pass++) {
  for (let q = 0; q < cells.length; q++) {
    const o = cells[q], k = kernels[bin[o]], l = k.list, t = k.wt
    let s = 0
    for (let m = 0; m < l.length; m++) s += ridge[o + l[m]] * t[m]
    next[o] = Math.max(-1, Math.min(1, s * (pass < 3 ? 0.5 : 0.28)))
  }
  const swap = ridge; ridge = next; next = swap
}

// --- creases
const crease = new Float32Array(W * H)
function line(pts: P[], width: number, depth: number, o: { taper?: number; rough?: number; seed?: number } = {}) {
  // Catmull-Rom through the points, wandering a little the way skin does.
  const dense: P[] = []
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[Math.max(0, i - 1)], b = pts[i], c = pts[i + 1], d = pts[Math.min(pts.length - 1, i + 2)]
    const n = Math.max(3, Math.ceil(Math.hypot(c[0] - b[0], c[1] - b[1]) / 0.00025))
    for (let k = 0; k < n; k++) {
      const t = k / n, t2 = t * t, t3 = t2 * t
      dense.push([0, 1].map((q) => 0.5 * (2 * b[q] + (c[q] - a[q]) * t + (2 * a[q] - 5 * b[q] + 4 * c[q] - d[q]) * t2 + (3 * b[q] - a[q] - 3 * c[q] + d[q]) * t3)) as P)
    }
  }
  const n = dense.length, seed = o.seed ?? (r() * 1000) | 0, rough = o.rough ?? 1
  dense.forEach(([x, z], i) => {
    const u = i / (n - 1), end = Math.min(1, Math.min(u, 1 - u) / (o.taper ?? 0.2))
    const X = x + fbm(x, z, 0.0035, seed) * 0.0005 * rough, Z = z + fbm(x, z, 0.0035, seed + 7) * 0.0005 * rough
    const wd = (width * (0.55 + 0.45 * end) * (1 + fbm(x, z, 0.004, seed + 3) * 0.5)) / S, dp = depth * Math.sqrt(end) * (0.85 + fbm(x, z, 0.005, seed + 9) * 0.5)
    const cx = px(X), cz = pz(Z), rad = Math.ceil(wd * 3 + 1)
    for (let b = Math.max(0, Math.floor(cz - rad)); b <= Math.min(H - 1, cz + rad); b++) for (let a = Math.max(0, Math.floor(cx - rad)); a <= Math.min(W - 1, cx + rad); a++) {
      const d2 = ((a - cx) ** 2 + (b - cz) ** 2) / (wd * wd)
      const v = dp * (Math.exp(-d2) * 0.75 + Math.exp(-d2 * 0.16) * 0.25)
      if (v > crease[b * W + a]) crease[b * W + a] = v
    }
  })
}
// everything smaller: nobody has only four lines
for (let i = 0; i < 1500; i++) {
  const x = MAP.x0 + r() * MAP.w, z = MAP.z0 + r() * MAP.h
  if (!mask[Math.round(pz(z)) * W + Math.round(px(x))]) continue
  const palm = z > M[0][1] - 12 * mm
  const a = palm ? (r.chance(0.6) ? r.range(1.0, 2.1) : r.range(-0.5, 0.9)) : r.range(-0.3, 0.3) + (r.chance(0.25) ? 1.5 : 0)
  const l = (palm ? r.range(2, 13) : r.range(2, 7)) * mm * (0.5 + r() * 0.5)
  const bend = r.range(-0.3, 0.3)
  const q = (t: number): P => [x + Math.cos(a + bend * t) * l * t, z + Math.sin(a + bend * t) * l * t]
  line([q(-0.5), q(-0.17), q(0.17), q(0.5)], r.range(0.00005, 0.00013), r.range(0.1, 0.26) + (r.chance(0.12) ? r.range(0.12, 0.35) : 0), { taper: 0.4 })
}
// companions: short lines that leave the main ones, and the chain where two run side by side
for (const [a, b, c] of [[[K[0], -6, 20], [R[0], 0, 18], [M[0], 2, 16]], [[R[0], -4, 47], [R[0], 8, 44], [M[0], 4, 38]], [[w, 12, -34], [w, 20, -30], [w, 30, -34]], [[w, 14, -24], [w, 22, -20], [w, 30, -20]], [[w, 13, -44], [w, 22, -42], [w, 34, -46]], [[w, -20, -50], [w, -12, -44], [w, -4, -42]], [[w, -26, -30], [w, -18, -26], [w, -10, -28]], [[I[0], 6, 16], [I[0], -2, 12], [M[0], 8, 14]], [[M[0], -9, 20], [M[0], -10, 8], [M[0], -9, 0]], [[R[0], 9, 22], [R[0], 10, 8], [R[0], 10, 1]]] as [P, number, number][][]) line([off(...a), off(...b), off(...c)], r.range(0.00012, 0.0002), r.range(0.3, 0.55), { taper: 0.4 })

// --- the big creases are the shared hand's, read through its triangles
const big = new Float32Array(W * H)
{
  const img = await sharp('public/lib/hand/relief.webp').extractChannel(0).raw().toBuffer({ resolveWithObject: true }), iw = img.info.width, ih = img.info.height
  const tap = (u: number, v: number) => {
    const x = Math.max(0, Math.min(iw - 1.001, u * iw - 0.5)), y = Math.max(0, Math.min(ih - 1.001, v * ih - 0.5)), i = x | 0, j = y | 0, a = x - i, b = y - j
    const g = (q: number, w: number) => img.data[w * iw + q]
    return (g(i, j) * (1 - a) + g(i + 1, j) * a) * (1 - b) + (g(i, j + 1) * (1 - a) + g(i + 1, j + 1) * a) * b
  }
  const pos = asset.geometry.attributes.position.array, nor = asset.geometry.attributes.normal.array, uv = asset.geometry.attributes.uv.array, idx = asset.geometry.index!.array
  const skin = asset.geometry.groups[0]
  const deep = new Float32Array(W * H).fill(9)
  for (let f = skin.start; f < skin.start + skin.count; f += 3) {
    const v = [idx[f], idx[f + 1], idx[f + 2]]
    if (nor[v[0] * 3 + 1] + nor[v[1] * 3 + 1] + nor[v[2] * 3 + 1] > 0.1) continue
    const X = v.map((i) => px(pos[i * 3])), Z = v.map((i) => pz(pos[i * 3 + 2])), Y = v.map((i) => pos[i * 3 + 1]), U = v.map((i) => uv[i * 2]), T = v.map((i) => uv[i * 2 + 1])
    const det = (X[1] - X[0]) * (Z[2] - Z[0]) - (X[2] - X[0]) * (Z[1] - Z[0])
    if (Math.abs(det) < 1e-9) continue
    for (let j = Math.max(0, Math.floor(Math.min(...Z))); j <= Math.min(H - 1, Math.ceil(Math.max(...Z))); j++) for (let i = Math.max(0, Math.floor(Math.min(...X))); i <= Math.min(W - 1, Math.ceil(Math.max(...X))); i++) {
      const b1 = ((i - X[0]) * (Z[2] - Z[0]) - (X[2] - X[0]) * (j - Z[0])) / det, b2 = ((X[1] - X[0]) * (j - Z[0]) - (i - X[0]) * (Z[1] - Z[0])) / det, b0 = 1 - b1 - b2
      if (b0 < -0.02 || b1 < -0.02 || b2 < -0.02) continue
      const y = b0 * Y[0] + b1 * Y[1] + b2 * Y[2], o = j * W + i
      if (y > deep[o]) continue
      deep[o] = y
      big[o] = Math.max(0, Math.min(1, (0.9 - tap(b0 * U[0] + b1 * U[1] + b2 * U[2], b0 * T[0] + b1 * T[1] + b2 * T[2]) / 255) / 0.62))
    }
  }
}

const out = Buffer.alloc(W * H * 3)
for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
  const o = j * W + i, c = Math.min(1, crease[o]), g = big[o]
  if (!mask[o]) { out[o * 3] = 128; out[o * 3 + 1] = 255; out[o * 3 + 2] = 255; continue }
  const x = MAP.x0 + i * S, z = MAP.z0 + j * S
  const worn = Math.max(0.25, Math.min(1, 0.8 + fbm(x, z, 0.01, 61) * 0.7))
  out[o * 3] = 128 + 120 * ridge[o] * (1 - c * 0.8) * (1 - g) * worn * (mask[o] ? 1 : 0)
  out[o * 3 + 1] = 255 * (1 - g)
  out[o * 3 + 2] = 255 * (1 - c)
}
mkdirSync('public/worlds/glue', { recursive: true })
await sharp(out, { raw: { width: W, height: H, channels: 3 } }).webp({ quality: 88, smartSubsample: true }).toFile('.shots/glue-palm-new.webp'); renameSync('.shots/glue-palm-new.webp', 'public/worlds/glue/palm.webp')
await sharp(out, { raw: { width: W, height: H, channels: 3 } }).resize(900).png().toFile('.shots/glue-crease.png').catch(() => {})
await sharp(out, { raw: { width: W, height: H, channels: 3 } }).extract({ left: 700, top: 900, width: 700, height: 700 }).png().toFile('.shots/glue-ridge.png')
console.log('palm', W, H)
