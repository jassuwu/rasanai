// Cheap scrap paper, 60 mm of it, seamless. r: height, g: how easily water runs, b: fine grain, a: cloudiness.
import { random } from '@core/feel'

export const TOOTH_SIZE = 1024

export function tooth(): { data: Uint8Array; size: number } {
  const n = TOOTH_SIZE
  const r = random('pulp')
  const c = document.createElement('canvas')
  c.width = c.height = n
  const g = c.getContext('2d', { willReadFrequently: true })!
  g.fillStyle = '#808080'
  g.fillRect(0, 0, n, n)
  g.lineCap = 'round'
  // pulp fibres: a millimetre or two long, curled, lying on top of each other
  for (let i = 0; i < 26000; i++) {
    const x = r() * n, y = r() * n
    const a = r() * 6.283, len = r.range(8, 34), bend = r.normal() * 0.5
    const up = r() < 0.5
    g.strokeStyle = up ? `rgba(255,255,255,${r.range(0.04, 0.2)})` : `rgba(0,0,0,${r.range(0.04, 0.2)})`
    g.lineWidth = r.range(0.7, 1.9)
    const dx = Math.cos(a) * len, dy = Math.sin(a) * len
    const mx = dx / 2 - dy * bend, my = dy / 2 + dx * bend
    for (let ox = -1; ox <= 1; ox++) for (let oy = -1; oy <= 1; oy++) {
      const px = x + ox * n, py = y + oy * n
      if (px < -40 || px > n + 40 || py < -40 || py > n + 40) continue
      g.beginPath()
      g.moveTo(px, py)
      g.quadraticCurveTo(px + mx, py + my, px + dx, py + dy)
      g.stroke()
    }
  }
  const fibre = g.getImageData(0, 0, n, n).data
  const bump = octave(n, 128, 'bump'), felt = octave(n, 256, 'felt'), cloud = octave(n, 16, 'cloud'), cloud2 = octave(n, 48, 'cloud2')
  const data = new Uint8Array(n * n * 4)
  for (let i = 0; i < n * n; i++) {
    const fb = fibre[i * 4] / 255
    const grain = r()
    const h = 0.5 + (fb - 0.5) * 0.95 + (bump[i] - 0.5) * 0.5 + (felt[i] - 0.5) * 0.42 + (grain - 0.5) * 0.12
    data[i * 4] = clamp255(h)
    data[i * 4 + 1] = clamp255(0.5 + (fb - 0.5) * 1.5 + (felt[i] - 0.5) * 0.35)
    data[i * 4 + 2] = clamp255(grain * 0.5 + felt[i] * 0.5)
    data[i * 4 + 3] = clamp255(cloud[i] * 0.6 + cloud2[i] * 0.4)
  }
  return { data, size: n }
}

const clamp255 = (x: number) => Math.max(0, Math.min(255, Math.round(x * 255)))

/** Value noise with `cells` across, wrapped, smooth. */
function octave(n: number, cells: number, seed: string) {
  const r = random(seed)
  const v = Float32Array.from({ length: cells * cells }, () => r())
  const out = new Float32Array(n * n)
  const step = cells / n
  for (let y = 0; y < n; y++) {
    const fy = y * step, y0 = Math.floor(fy), ky = ease(fy - y0), a = (y0 % cells) * cells, b = ((y0 + 1) % cells) * cells
    for (let x = 0; x < n; x++) {
      const fx = x * step, x0 = Math.floor(fx), kx = ease(fx - x0), i = x0 % cells, j = (x0 + 1) % cells
      const p = v[a + i] + (v[a + j] - v[a + i]) * kx, q = v[b + i] + (v[b + j] - v[b + i]) * kx
      out[y * n + x] = p + (q - p) * ky
    }
  }
  return out
}
const ease = (t: number) => t * t * (3 - 2 * t)
