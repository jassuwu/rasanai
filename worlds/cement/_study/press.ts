import { writeFileSync } from 'node:fs'
import { deflateRawSync } from 'node:zlib'
import sharp from 'sharp'

/** A box minimum or a box mean, over the cells the hand covers. */
const slide = (src: Float32Array, W: number, H: number, r: number, mean: boolean) => {
  let a = src
  for (const [step, line, n, m] of [[1, W, W, H], [W, 1, H, W]]) {
    const b = new Float32Array(W * H).fill(NaN)
    for (let j = 0; j < m; j++) for (let i = 0; i < n; i++) {
      const at = j * line + i * step
      if (Number.isNaN(src[at]) && mean) continue
      let v = mean ? 0 : 1e9, c = 0
      for (let k = Math.max(0, i - r); k <= Math.min(n - 1, i + r); k++) {
        const q = a[j * line + k * step]
        if (Number.isNaN(q)) continue
        v = mean ? v + q : Math.min(v, q); c++
      }
      if (c) b[at] = mean ? v / c : v
    }
    a = b
  }
  return a
}

/** Nearest covered cell for every cell, by two sweeps. */
const nearest = (inside: Uint8Array, W: number, H: number) => {
  const near = new Int32Array(W * H).fill(-1)
  for (let i = 0; i < W * H; i++) if (inside[i]) near[i] = i
  const d = (i: number, j: number) => { const x = (i % W) - (j % W), y = Math.floor(i / W) - Math.floor(j / W); return x * x + y * y }
  const pull = (x: number, y: number, a: number, b: number) => {
    if (a < 0 || b < 0 || a >= W || b >= H) return
    const i = y * W + x, c = near[b * W + a]
    if (c >= 0 && (near[i] < 0 || d(i, c) < d(i, near[i]))) near[i] = c
  }
  for (let r = 0; r < 2; r++) {
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) for (const [a, b] of [[-1, 0], [0, -1], [-1, -1], [1, -1]]) pull(x, y, x + a, y + b)
    for (let y = H - 1; y >= 0; y--) for (let x = W - 1; x >= 0; x--) for (const [a, b] of [[1, 0], [0, 1], [1, 1], [-1, 1]]) pull(x, y, x + a, y + b)
  }
  return { near, dist: Float32Array.from(near, (n, i) => (n < 0 ? 1e6 : Math.sqrt(d(i, n)))) }
}

/** mm up for each mm out: the side of the pressed hand. */
const WALL = 4.5

/**
 * Flesh gives: every part of the hand comes down to the ground, its own roundness stays at the rim, and the creases of palm and fingers stand up in the print.
 * Three planes of whole hundredths of a millimetre, each cell less the one before it, low bytes then high bytes, deflated: the underside with its side wall going on
 * outward, how far outside the outline a cell is, and how high the flesh beside it hangs, which decides whether paste rolls up there.
 */
export const bake = async (p: { W: number; H: number; z: number[]; crease: number[] }, file: string) => {
  const { W, H } = p, cell = 0.3, n = W * H, z = new Float32Array(p.z.map((q) => (q === 0 ? NaN : q / 1000)))
  const low = slide(slide(slide(z, W, H, 20, false), W, H, 24, true), W, H, 24, true)
  const mm = new Float32Array(n).fill(NaN), inside = new Uint8Array(n)
  let floor = 1e9
  for (const q of low) if (q < floor) floor = q
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const at = y * W + x
    if (Number.isNaN(z[at])) continue
    const own = Math.max(0, z[at] - low[at]), hollow = Math.min(12, Math.max(0, low[at] - floor))
    const xx = -105 + x * cell, zz = -205 + y * cell, bow = (xx + 14) / 46
    // The heel of the hand ends in a curve and lifts away toward the wrist.
    const away = Math.max(0, (zz + 24 + bow * bow * 9) / 16)
    const v = (own < 1 ? own : 1 + (own - 1) * 0.5) + hollow * 0.09 + Math.max(0, p.crease[at] / 1000) * 2.6 + away * away * 5
    if (v > 7) continue
    mm[at] = v; inside[at] = 1
  }
  // Single cells the drawing of the triangles missed.
  for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) { const at = y * W + x; if (!inside[at] && inside[at - 1] + inside[at + 1] + inside[at - W] + inside[at + W] > 2) { inside[at] = 1; let s = 0, c = 0; for (const o of [-1, 1, -W, W]) if (!Number.isNaN(mm[at + o])) { s += mm[at + o]; c++ } mm[at] = s / c } }
  // The saw of the cells is taken off the outline by a soft one, and the heights along it are evened before they are carried out.
  const cover = slide(Float32Array.from(inside), W, H, 3, true)
  for (let i = 0; i < n; i++) inside[i] = cover[i] > 0.5 && inside[i] ? 1 : 0
  const { near, dist } = nearest(inside, W, H)
  const ring = Float32Array.from(mm, (v, i) => (inside[i] ? v : NaN))
  const even = slide(slide(ring, W, H, 7, true), W, H, 7, true)
  const edge = slide(slide(Float32Array.from(near, (k) => (k < 0 ? 7 : even[k])), W, H, 9, true), W, H, 9, true)
  const hang = slide(slide(Float32Array.from(slide(ring, W, H, 22, false), (v, i) => v), W, H, 14, true), W, H, 14, true)
  const beside = slide(slide(Float32Array.from(near, (k) => (k < 0 ? 7 : hang[k])), W, H, 14, true), W, H, 14, true)
  const under = new Uint16Array(n), far = new Uint16Array(n), foot = new Uint16Array(n), see = new Uint8Array(n)
  const h = (v: number) => Math.min(65535, Math.max(0, Math.round(v * 100)))
  for (let i = 0; i < n; i++) {
    const out = inside[i] ? 0 : dist[i] * cell
    under[i] = h(inside[i] ? mm[i] : Math.min(20, edge[i] + out * WALL))
    far[i] = h(Math.min(15, out)); foot[i] = out > 15 ? 2000 : h(beside[i])
    see[i] = Math.min(255, under[i] * 0.3)
  }
  await sharp(Buffer.from(see), { raw: { width: W, height: H, channels: 1 } }).png().toFile('.shots/cement/print-raw.png')
  const bytes = Buffer.concat([under, far, foot].map((a) => { const b = Buffer.alloc(n * 2); for (let i = 0; i < n; i++) { const d = (a[i] - (i ? a[i - 1] : 0)) & 65535; b[i] = d & 255; b[n + i] = d >> 8 } return b }))
  const zip = deflateRawSync(bytes, { level: 9 })
  writeFileSync(file, zip)
  return zip.length
}
if (import.meta.main) console.log('print bytes', await bake(JSON.parse((await import('node:fs')).readFileSync('.shots/cement/print-hand.json', 'utf8')), 'public/worlds/cement/print.bin'))
