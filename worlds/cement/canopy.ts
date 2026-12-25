import { clamp, random } from '@core/feel'

/**
 * What a tree does to the sun. Every gap between leaves is a pinhole and throws a round picture of the sun, so the
 * canopy is drawn as leaves and then blurred by that disc: a wide one for the crown, a small one for the low twigs.
 */
export function canopyBytes(): Uint8Array<ArrayBuffer> {
  const n = 512
  const rnd = random('leaves')
  /** Leaves in black on white: lens shapes, wrapping round the edges. */
  const spray = (count: number, leaves: number, l: number, w: number, spread: number) => {
    const f = new Float32Array(n * n).fill(1)
    for (let i = 0; i < count; i++) {
      const x = rnd() * n, y = rnd() * n, a = rnd() * 6.283
      for (let k = 0; k < leaves; k++) {
        const s = (k / leaves) * spread, side = k % 2 ? 1 : -1, len = l * (0.7 + rnd() * 0.6), t = a + side * (0.5 + rnd() * 1.1)
        const x0 = x + Math.cos(a) * s + rnd() * 3, y0 = y + Math.sin(a) * s + rnd() * 3, c = Math.cos(t), q = Math.sin(t), e = Math.ceil(len)
        for (let j = -e; j <= e; j++) for (let m = -e; m <= e; m++) {
          const u = (m * c + j * q) / len
          if (u > 0 && u < 1 && Math.abs(j * c - m * q) < 2 * u * (1 - u) * w) f[((Math.floor(y0) + j + n) % n) * n + ((Math.floor(x0) + m + n) % n)] = 0
        }
      }
    }
    return f
  }
  const disc = (f: Float32Array, r: number) => {
    const out = new Float32Array(n * n), e = Math.ceil(r)
    let area = 0
    for (let j = -e; j <= e; j++) {
      const half = Math.floor(Math.sqrt(Math.max(0, r * r - j * j)))
      area += half * 2 + 1
      for (let y = 0; y < n; y++) {
        const row = ((y + j + n) % n) * n
        let sum = 0
        for (let i = -half; i <= half; i++) sum += f[row + ((i + n) % n)]
        for (let x = 0; x < n; x++) { out[y * n + x] += sum; sum += f[row + ((x + half + 1) % n)] - f[row + ((x - half + n) % n)] }
      }
    }
    for (let i = 0; i < out.length; i++) out[i] /= area
    return out
  }
  // Where the crown is thick and where it is thin: tiling clouds, spread evenly from 0 to 1.
  const cloud = (cells: number) => {
    const f = new Float32Array(n * n)
    for (let o = 0, c = cells, amp = 1; o < 3; o++, c *= 2, amp *= 0.5) {
      const g = Float32Array.from({ length: c * c }, rnd)
      for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
        const fx = (x / n) * c, fy = (y / n) * c, i = Math.floor(fx), j = Math.floor(fy), tx = fx - i, ty = fy - j, sx = tx * tx * (3 - 2 * tx), sy = ty * ty * (3 - 2 * ty), i1 = (i + 1) % c, j1 = (j + 1) % c
        const p = g[j * c + i] + (g[j * c + i1] - g[j * c + i]) * sx, q = g[j1 * c + i] + (g[j1 * c + i1] - g[j1 * c + i]) * sx
        f[y * n + x] += (p + (q - p) * sy) * amp
      }
    }
    const v = Float32Array.from(f).sort(), lo = v[Math.floor(v.length * 0.06)], hi = v[Math.floor(v.length * 0.94)]
    return f.map((k) => clamp((k - lo) / (hi - lo)))
  }
  const wide = cloud(4), thick = cloud(7)
  // Most gaps are far smaller than the sun looks, so each throws the same soft disc, bright or faint, one over another.
  const holes = (count: number, r: number, edge: number, where: Float32Array) => {
    const f = new Float32Array(n * n)
    for (let k = 0; k < count;) {
      const x = Math.floor(rnd() * n), y = Math.floor(rnd() * n)
      if (rnd() > 0.05 + where[y * n + x] ** 1.6) continue
      k++
      const a = 0.45 + rnd() * 0.85, e = Math.ceil(r + edge)
      for (let j = -e; j <= e; j++) for (let i = -e; i <= e; i++) {
        const d = Math.sqrt(i * i + j * j)
        if (d < r + edge) f[((y + j + n) % n) * n + ((x + i + n) % n)] += a * clamp((r + edge - d) / (edge * 2))
      }
    }
    return f
  }
  const crown = holes(1900, 6.6, 1.9, thick), low = holes(900, 10, 2.8, cloud(5))
  const twigs = disc(spray(34, 7, 27, 9, 74), 3)
  const out = new Uint8Array(n * n * 4)
  for (let i = 0; i < n * n; i++) { out[i * 4] = clamp(crown[i]) * 255; out[i * 4 + 1] = twigs[i] * 255; out[i * 4 + 2] = wide[i] * 255; out[i * 4 + 3] = clamp(low[i]) * 255 }
  return out
}
