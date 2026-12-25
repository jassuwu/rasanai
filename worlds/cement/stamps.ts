/** Flat things that get pressed in: a hand and a leaf. Built from fixed bytes so that they never change under old prints. */
import type { Stamp } from './field.ts'

/** `palm` is the first hand, kept for the prints that were made with it. */
export interface Stamps { palm: Stamp; leaf: Stamp; hand: Stamp }

/** 0 is the lowest point, `scale` mm at 254, 255 is outside. */
export function stampFrom(bytes: Uint8Array | Uint8ClampedArray, w: number, h: number, cell: number, scale: number, torn: number): Stamp {
  const n = w * h
  const under = new Float32Array(n), out = new Float32Array(n), fromX = new Float32Array(n), fromY = new Float32Array(n)
  const near = new Int32Array(n).fill(-1)
  for (let i = 0; i < n; i++) { under[i] = bytes[i] === 255 ? 255 : (bytes[i] / 254) * scale; if (bytes[i] !== 255) near[i] = i }
  // Two sweeps carry the nearest inside cell outward.
  const dist = (i: number, j: number) => { const dx = (i % w) - (j % w), dy = Math.floor(i / w) - Math.floor(j / w); return dx * dx + dy * dy }
  const pull = (i: number, x: number, y: number, dx: number, dy: number) => {
    const a = x + dx, b = y + dy
    if (a < 0 || b < 0 || a >= w || b >= h) return
    const c = near[b * w + a]
    if (c >= 0 && (near[i] < 0 || dist(i, c) < dist(i, near[i]))) near[i] = c
  }
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = y * w + x; pull(i, x, y, -1, 0); pull(i, x, y, 0, -1); pull(i, x, y, -1, -1); pull(i, x, y, 1, -1) }
  for (let y = h - 1; y >= 0; y--) for (let x = w - 1; x >= 0; x--) { const i = y * w + x; pull(i, x, y, 1, 0); pull(i, x, y, 0, 1); pull(i, x, y, 1, 1); pull(i, x, y, -1, 1) }
  for (let i = 0; i < n; i++) {
    if (near[i] < 0) { out[i] = 99; continue }
    out[i] = Math.sqrt(dist(i, near[i])) * cell
    const x = i % w, y = Math.floor(i / w), nx = near[i] % w, ny = Math.floor(near[i] / w)
    // Mirror into the shape: what rises at the rim comes from as far inside.
    fromX[i] = Math.max(0, Math.min(w - 1, nx + (nx - x) * 0.8)); fromY[i] = Math.max(0, Math.min(h - 1, ny + (ny - y) * 0.8))
  }
  return { w, h, cell, under, out, fromX, fromY, torn }
}

/** A plane leaf, 74 mm: the veins stand proud underneath, so they press deepest. */
export function leafBytes(w = 180, h = 220): Uint8Array {
  const b = new Uint8Array(w * h).fill(255)
  const cx = w / 2, tip = 14, base = 172
  const veins: [number, number, number, number, number][] = []
  for (let k = 0; k < 7; k++) {
    const y0 = base - 18 - k * 19, len = 74 - k * 7.5
    for (const s of [-1, 1]) veins.push([cx, y0, cx + s * len * 0.82, y0 - len * 0.62, 1.5 - k * 0.12])
  }
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const v = (y - tip) / (base - tip)
    const dx = x - cx - Math.max(0, y - base) * 0.12
    if (v > 1) { if (v < 1.27 && Math.abs(dx) < 2.6 + (v - 1) * 4) b[y * w + x] = 20 + Math.abs(dx) * 12; continue }
    if (v < 0) continue
    const teeth = Math.abs((((y * 0.105) % 1) + 1) % 1 - 0.5) * 7
    const half = 70 * Math.sqrt(Math.max(0, v)) * (1 - v * v * v * 0.72) * (0.55 + 0.45 * v) * 1.12 - teeth * 0.8
    if (Math.abs(dx) > half) continue
    let z = 150 + 50 * (Math.abs(dx) / Math.max(1, half))
    const mid = Math.abs(dx) / (1.3 + v * 1.9)
    if (mid < 1.6) z = Math.min(z, 10 + mid * 78)
    for (const [ax, ay, bx, by, r] of veins) {
      const ux = bx - ax, uy = by - ay, t = Math.max(0, Math.min(1, ((x - ax) * ux + (y - ay) * uy) / (ux * ux + uy * uy)))
      const px = x - ax - ux * t, py = y - ay - uy * t - 5 * t * (1 - t)
      const d = Math.sqrt(px * px + py * py) / (r * (1.15 - 0.6 * t))
      if (d < 1.8) z = Math.min(z, 46 + d * 58)
    }
    b[y * w + x] = Math.min(254, z)
  }
  return b
}
export const LEAF_CELL = 0.46

const HAND = { w: 680, h: 744, cell: 0.3 }
/** print.bin, unpacked: three planes of hundredths of a millimetre, each cell less the one before. `_study/press.ts` writes it. */
function handFrom(b: Uint8Array): Stamp {
  const { w, h, cell } = HAND, n = w * h
  const plane = (k: number) => {
    const a = new Float32Array(n), o = k * n * 2
    for (let i = 0, v = 0; i < n; i++) { v = (v + b[o + i] + (b[o + n + i] << 8)) & 65535; a[i] = v / 100 }
    return a
  }
  const none = new Float32Array(0)
  return { w, h, cell, under: plane(0), out: plane(1), foot: plane(2), fromX: none, fromY: none, torn: 22 }
}

/** From the two files as they are kept: palm.bin and, unpacked, print.bin. */
export function makeStamps(palm: Uint8Array, print: Uint8Array): Stamps {
  return { palm: stampFrom(palm, 340, 372, 0.6, 16, 40), leaf: stampFrom(leafBytes(), 180, 220, LEAF_CELL, 2.2, 30), hand: handFrom(print) }
}
