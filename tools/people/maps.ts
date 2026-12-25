import sharp from 'sharp'
import { readTga, type Raster } from './tga.ts'

export type Lab = [number, number, number]
const lin = new Float32Array(256).map((_, i) => { const c = i / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4 })
const f = (t: number) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116)
export function toLab(r: number, g: number, b: number, out: Lab): Lab {
  const R = lin[r], G = lin[g], B = lin[b]
  const x = f((0.4124 * R + 0.3576 * G + 0.1805 * B) / 0.95047)
  const y = f(0.2126 * R + 0.7152 * G + 0.0722 * B)
  const z = f((0.0193 * R + 0.1192 * G + 0.9505 * B) / 1.08883)
  out[0] = 116 * y - 16; out[1] = 500 * (x - y); out[2] = 200 * (y - z)
  return out
}
const inv = (t: number) => (t > 0.206893 ? t * t * t : (t - 16 / 116) / 7.787)
const enc = (c: number) => { const v = c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055; return v < 0 ? 0 : v > 1 ? 255 : Math.round(v * 255) }
function fromLab(L: number, a: number, b: number, px: Uint8Array, i: number) {
  const y = (L + 16) / 116, x = inv(a / 500 + y) * 0.95047, z = inv(y - b / 200) * 1.08883, Y = inv(y)
  px[i] = enc(3.2406 * x - 1.5372 * Y - 0.4986 * z)
  px[i + 1] = enc(-0.9689 * x + 1.8758 * Y + 0.0415 * z)
  px[i + 2] = enc(0.0557 * x - 0.204 * Y + 1.057 * z)
}
export const sat = (x: number) => (x < 0 ? 0 : x > 1 ? 1 : x)
export const step = (a: number, b: number, x: number) => { const t = sat((x - a) / (b - a)); return t * t * (3 - 2 * t) }

/** white where any of these uv triangles are, in image space (v down) */
export async function rasterise(tris: number[][], size: number, grow = 3): Promise<Uint8Array> {
  if (!tris.length) return new Uint8Array(size * size)
  const d = tris.map((t) => `M${t.map((v) => (v * size).toFixed(1)).join(' ')}Z`).join('')
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}"><rect width="100%" height="100%" fill="#000"/><path d="${d}" fill="#fff" stroke="#fff" stroke-width="${grow}"/></svg>`
  return new Uint8Array(await sharp(Buffer.from(svg), { unlimited: true }).toColourspace('b-w').extractChannel(0).raw().toBuffer())
}

export const blur = async (src: Uint8Array, size: number, sigma: number) =>
  new Uint8Array(await sharp(src, { raw: { width: size, height: size, channels: 1 } }).blur(sigma).toColourspace('b-w').extractChannel(0).raw().toBuffer())

/**
 * Local strand direction from the picture itself, as (cos 2a, sin 2a): the sign of a hair does not matter.
 * Read at full size, where single strands can be seen, against the light around each: a photo of dark hair is mostly the
 * shine that lay on it, and the edge of a shine runs across the strands. Then agreed upon over a finger's breadth.
 */
export async function flow(src: Raster, size: number): Promise<Uint8Array> {
  const W = src.w, by = W / size
  const g = new Float32Array(W * W)
  for (let i = 0; i < W * W; i++) g[i] = src.px[i * src.c] * 0.3 + src.px[i * src.c + 1] * 0.59 + src.px[i * src.c + 2] * 0.11
  let around: Float32Array = g
  const R = Math.round(W / 256), near = (x: number) => Math.min(W - 1, x + R) - Math.max(0, x - R) + 1
  for (let k = 0; k < 2; k++) {
    around = box(around, W, R)
    for (let y = 0, i = 0; y < W; y++) for (let x = 0; x < W; x++, i++) around[i] /= near(x) * near(y)
  }
  for (let i = 0; i < W * W; i++) around[i] = g[i] / (around[i] + 3)
  let a: Float32Array = new Float32Array(size * size), b: Float32Array = new Float32Array(size * size), e: Float32Array = new Float32Array(size * size)
  for (let y = 3; y < W - 3; y++) for (let x = 3; x < W - 3; x++) {
    const i = y * W + x, o = Math.floor(y / by) * size + Math.floor(x / by)
    const dx = around[i + 1] - around[i - 1], dy = around[i - W] - around[i + W]
    // gradient (dx,dy) is across the strand; the strand is at 90 degrees, which flips the sign of the doubled angle
    a[o] -= dx * dx - dy * dy
    b[o] -= 2 * dx * dy
    e[o] += dx * dx + dy * dy
  }
  const r = Math.round(size / 85)
  for (let k = 0; k < 3; k++) { a = box(a, size, r); b = box(b, size, r); e = box(e, size, r) }
  const out = new Uint8Array(size * size * 3)
  for (let i = 0; i < size * size; i++) {
    const l = Math.hypot(a[i], b[i]) || 1
    out[i * 3] = Math.round((a[i] / l) * 127 + 128)
    out[i * 3 + 1] = Math.round((b[i] / l) * 127 + 128)
    // how far the strands around here agree
    out[i * 3 + 2] = Math.round(Math.min(1, l / (e[i] + 1e-9)) * 255)
  }
  return out
}
function box(src: Float32Array, n: number, r: number): Float32Array {
  const t = new Float32Array(src.length), o = new Float32Array(src.length)
  for (let y = 0; y < n; y++) { let s = 0; for (let x = -r; x < n; x++) { if (x + r < n) s += src[y * n + x + r]; if (x - r - 1 >= 0) s -= src[y * n + x - r - 1]; if (x >= 0) t[y * n + x] = s } }
  for (let x = 0; x < n; x++) { let s = 0; for (let y = -r; y < n; y++) { if (y + r < n) s += t[(y + r) * n + x]; if (y - r - 1 >= 0) s -= t[(y - r - 1) * n + x]; if (y >= 0) o[y * n + x] = s } }
  return o
}

export interface SkinJob {
  /** where skin may be at all, size x size */
  region: Uint8Array
  /** the picture's own skin colour */
  from: Lab
  to?: Lab
}
/** Soft skin mask by colour inside the allowed region; also moves the tone when asked. Mutates `img`. */
export function skin(img: Raster, job: SkinJob): Uint8Array {
  const { w, h, c, px } = img
  const out = new Uint8Array(w * h)
  const hue = Math.atan2(job.from[2], job.from[1]), chroma = Math.hypot(job.from[1], job.from[2])
  const lab: Lab = [0, 0, 0]
  const k = job.to ? Math.sqrt(job.to[0] / job.from[0]) : 1
  for (let i = 0, p = 0; i < w * h; i++, p += c) {
    if (!job.region[i]) continue
    toLab(px[p], px[p + 1], px[p + 2], lab)
    const [L, a, b] = lab
    let dh = Math.abs(Math.atan2(b, a) - hue)
    if (dh > Math.PI) dh = 2 * Math.PI - dh
    const C = Math.hypot(a, b)
    const s = step(0.95, 0.55, dh) * step(chroma * 0.22, chroma * 0.5, C) * step(job.from[0] - 42, job.from[0] - 24, L) * (job.region[i] / 255)
    out[i] = Math.round(s * 255)
    if (!job.to || s === 0) continue
    // lips and cheeks keep some of their own red, darks keep their depth
    const L2 = job.to[0] + (L - job.from[0]) * k
    const a2 = job.to[1] + (a - job.from[1]) * 0.75
    const b2 = job.to[2] + (b - job.from[2]) * 0.8
    fromLab(L + (L2 - L) * s, a + (a2 - a) * s, b + (b2 - b) * s, px, p)
  }
  return out
}

/** mean colour where `on(i)` holds */
export function average(img: Raster, on: (i: number) => boolean): Lab | null {
  const m: Lab = [0, 0, 0], lab: Lab = [0, 0, 0]
  let n = 0
  for (let i = 0; i < img.w * img.h; i += 7) {
    if (!on(i)) continue
    toLab(img.px[i * img.c], img.px[i * img.c + 1], img.px[i * img.c + 2], lab)
    m[0] += lab[0]; m[1] += lab[1]; m[2] += lab[2]; n++
  }
  return n > 200 ? [m[0] / n, m[1] / n, m[2] / n] : null
}
/** moves a colour to another and keeps light strands light and dark ones dark. Mutates `img`. */
export function recolour(img: Raster, weight: (i: number) => number, from: Lab, to: Lab) {
  const lab: Lab = [0, 0, 0]
  for (let i = 0; i < img.w * img.h; i++) {
    const w = weight(i)
    if (w <= 0) continue
    const p = i * img.c
    toLab(img.px[p], img.px[p + 1], img.px[p + 2], lab)
    const near = Math.min(1.4, lab[0] / from[0])
    fromLab(lab[0] + (lab[0] * (to[0] / from[0]) - lab[0]) * w, lab[1] + (to[1] - from[1]) * near * w, lab[2] + (to[2] - from[2]) * near * w, img.px, p)
  }
}

/** mean colour of the pixels under these uv points */
export function sample(img: Raster, uvs: [number, number][]): Lab {
  const all: Lab[] = uvs.map(([u, v]) => {
    const i = (Math.min(img.h - 1, Math.max(0, Math.round(v * img.h))) * img.w + Math.min(img.w - 1, Math.max(0, Math.round(u * img.w)))) * img.c
    return toLab(img.px[i], img.px[i + 1], img.px[i + 2], [0, 0, 0])
  })
  all.sort((p, q) => p[0] - q[0])
  const mid = all.slice(Math.floor(all.length * 0.3), Math.ceil(all.length * 0.8))
  return [0, 1, 2].map((k) => mid.reduce((s, x) => s + x[k], 0) / mid.length) as Lab
}

export const webp = async (px: Uint8Array, w: number, h: number, c: 1 | 3 | 4, size: number, quality: number) =>
  new Uint8Array(await sharp(px, { raw: { width: w, height: h, channels: c } }).resize(size, size, { kernel: 'lanczos3', fit: 'fill' }).webp({ quality, smartSubsample: true, alphaQuality: 90, effort: 3 }).toBuffer())

/**
 * What no triangle uses takes the colour of what lies next to it, at every size. A scan is cut open somewhere (over the forehead,
 * down the back), and once a picture is shrunk or seen from afar, whatever stood in the cut shows as a pale seam.
 */
export function fillGaps(px: Uint8Array, size: number, c: number, used: Uint8Array) {
  const sums: Float32Array[] = [], sizes: number[] = []
  let w = size, at = new Float32Array(w * w * (c + 1))
  for (let i = 0; i < w * w; i++) if (used[i]) { for (let k = 0; k < c; k++) at[i * (c + 1) + k] = px[i * c + k]; at[i * (c + 1) + c] = 1 }
  sums.push(at); sizes.push(w)
  while (w > 1) {
    const h = w >> 1, up = new Float32Array(h * h * (c + 1))
    for (let y = 0; y < h; y++) for (let x = 0; x < h; x++) for (let k = 0; k <= c; k++) {
      const o = (y * 2 * w + x * 2) * (c + 1) + k
      up[(y * h + x) * (c + 1) + k] = at[o] + at[o + c + 1] + at[o + w * (c + 1)] + at[o + (w + 1) * (c + 1)]
    }
    // one texel counts as one, however many it stands for: the rim of a gap follows its nearest neighbours
    for (let i = 0; i < h * h; i++) { const n = up[i * (c + 1) + c]; if (n > 0) for (let k = 0; k <= c; k++) up[i * (c + 1) + k] /= n }
    sums.push((at = up)); sizes.push((w = h))
  }
  for (let l = sums.length - 2; l >= 0; l--) {
    const s = sums[l], big = sums[l + 1], n = sizes[l], m = sizes[l + 1]
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      const i = (y * n + x) * (c + 1)
      if (s[i + c] > 0) continue
      const fx = Math.min(m - 1, Math.max(0, x / 2 - 0.25)), fy = Math.min(m - 1, Math.max(0, y / 2 - 0.25))
      const x0 = Math.floor(fx), y0 = Math.floor(fy), x1 = Math.min(m - 1, x0 + 1), y1 = Math.min(m - 1, y0 + 1), u = fx - x0, v = fy - y0
      for (let k = 0; k < c; k++) s[i + k] = (big[(y0 * m + x0) * (c + 1) + k] * (1 - u) + big[(y0 * m + x1) * (c + 1) + k] * u) * (1 - v) + (big[(y1 * m + x0) * (c + 1) + k] * (1 - u) + big[(y1 * m + x1) * (c + 1) + k] * u) * v
    }
  }
  for (let i = 0; i < size * size; i++) if (!used[i]) for (let k = 0; k < c; k++) px[i * c + k] = Math.round(sums[0][i * (c + 1) + k])
}

export { readTga, type Raster }
