/**
 * Slabs from before the first day. Nobody is known to have written on them, so nobody is made up: a cat crossed a
 * corner, a sparrow looked for something, leaves came down, a bicycle, the mason's own float, and once a year. They come
 * from the slab's own number and go through the same tools as everything else.
 */
import { SIZE, TOOL } from './field.ts'
import { PIECE, toText, turn, type Mark } from './strokes.ts'

type P = [number, number, number]
const NOON = 690
const pieces = (b: number[]) => { const d: string[] = []; for (let i = 0; i < b.length; i += PIECE) d.push(toText(b.slice(i, i + PIECE))); return d }
const quarter = (v: number) => Math.max(24, Math.min(5576, Math.round(v * 4)))

/** A line of [x, y, depth] in mm, as the record of a hand that drew it. */
function line(t: number, pts: P[]): Mark {
  let x = quarter(pts[0][0]), y = quarter(pts[0][1]), z = 0
  const b: number[] = [], m = { t, m: NOON, x, y }
  for (const [px, py, pz] of pts) {
    const tx = quarter(px), ty = quarter(py), tz = Math.round(pz * 10), n = Math.max(1, Math.ceil(Math.max(Math.abs(tx - x), Math.abs(ty - y)) / 48)), x0 = x, y0 = y, z0 = z
    for (let i = 1; i <= n; i++) {
      const nx = Math.round(x0 + ((tx - x0) * i) / n), ny = Math.round(y0 + ((ty - y0) * i) / n)
      z = Math.round(z0 + ((tz - z0) * i) / n)
      b.push(nx - x + 128, ny - y + 128, z)
      x = nx; y = ny
    }
  }
  return { ...m, d: pieces(b) }
}

const YEAR: [number, number][][][] = [
  [[[0.3, 0.16], [0.52, 0], [0.5, 0.5], [0.49, 1]]],
  [[[0.78, 0.26], [0.52, 0.03], [0.2, 0.2], [0.28, 0.48], [0.6, 0.48], [0.78, 0.2], [0.76, 0.6], [0.6, 1]]],
  [[[0.76, 0.24], [0.5, 0.02], [0.18, 0.22], [0.3, 0.5], [0.62, 0.46], [0.77, 0.2], [0.72, 0.62], [0.52, 1]]],
  [[[0.56, 0], [0.12, 0.64], [0.86, 0.6]], [[0.64, 0.34], [0.6, 1]]],
]

export function before(day: number): Mark[] {
  let s = Math.imul(day ^ 0x5bd1e995, 2654435761) >>> 0
  const rnd = () => { s = (s + 0x6d2b79f5) >>> 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296 }
  const out: Mark[] = [], on = (x: number, y: number, m = 20) => x > m && y > m && x < SIZE - m && y < SIZE - m

  /** Four toes and a pad, each foot nearly in the track of the one before it. */
  const cat = () => {
    const left = rnd() < 0.5, a = Math.floor(left ? 20 + rnd() * 26 : 236 - rnd() * 26), [c, q] = turn(a), step = 96 + rnd() * 18
    let x = left ? 40 + rnd() * 240 : SIZE - 40 - rnd() * 240, y = SIZE - 20
    for (let i = 0; i < 16; i++) {
      x += q * step; y -= c * step
      const off = i % 2 ? 17 : -17, fx = x + c * off, fy = y + q * off, d = 2.5 + rnd() * 1.1
      if (!on(fx, fy, 30)) continue
      const at = (along: number, side: number): [number, number] => [fx + q * along + c * side, fy - c * along + q * side]
      const [ax, ay] = at(0, -4), [bx, by] = at(0, 4)
      out.push(line(TOOL.touch, [[ax, ay, d], [bx, by, d]]))
      for (const [along, side] of [[12, -12.5], [18.5, -4.6], [18.5, 4.6], [12, 12.5]]) { const [tx, ty] = at(along, side); out.push(line(TOOL.reed, [[tx, ty, d * 0.82]])) }
    }
  }
  const bird = () => {
    let x = 200 + rnd() * 1000, y = 200 + rnd() * 1000, a = rnd() * 256
    const b: number[] = [], m = { t: TOOL.bird, m: NOON, x: quarter(x), y: quarter(y) }
    for (let i = 0, n = 9 + rnd() * 12; i < n; i++) {
      a += (rnd() - 0.5) * 26
      const [c, q] = turn(a), side = i % 2 ? 12 : -12, dx = c * 24 - q * side * 2, dy = q * 24 + c * side * 2
      if (!on(x + dx, y + dy, 50)) break
      x += dx; y += dy
      b.push(Math.round(dx / 2) + 128, Math.round(dy / 2) + 128, ((Math.round(a) % 256) + 256) % 256, 19 + Math.floor(rnd() * 8))
    }
    if (b.length) out.push({ ...m, d: pieces(b) })
  }
  const leaves = () => {
    for (let i = 0, n = 2 + Math.floor(rnd() * 2); i < n; i++) out.push({ t: TOOL.leaf, m: NOON, x: quarter(150 + rnd() * 1100), y: quarter(150 + rnd() * 1100), a: Math.floor(rnd() * 256), d: pieces([8, 14, 20, 26]) })
  }
  /** One wheel, over the edge of the boards and off again: a soft trough and the tread in it. */
  const wheel = () => {
    const x0 = 260 + rnd() * 880, lean = (rnd() - 0.5) * 0.5, bow = (rnd() - 0.5) * 120, mid = (y: number) => x0 + (y - 700) * lean + Math.sin((y / SIZE) * Math.PI) * bow
    for (const side of [-8, 8]) out.push(line(TOOL.touch, Array.from({ length: 48 }, (_, i): P => { const y = 8 + i * 29.4; return [mid(y) + side, y, 1.7] })))
    out.push(line(TOOL.coin, Array.from({ length: 172 }, (_, i): P => { const y = 10 + i * 8; return [mid(y) + (i % 2 ? 10 : -10), y, 2.9] })))
  }
  /** Where the float was set down and drawn off again. */
  const float = () => {
    const y = 180 + rnd() * 1040, tip = (rnd() - 0.5) * 220, bow = (rnd() - 0.5) * 60
    out.push(line(TOOL.coin, Array.from({ length: 36 }, (_, i): P => { const k = i / 35; return [30 + k * 1340, Math.max(20, Math.min(1380, y + tip * (k - 0.5) + Math.sin(k * Math.PI) * bow)), 0.9 + 0.5 * Math.sin(k * 3)] })))
  }
  const year = () => {
    const x = 420 + rnd() * 160, y = 560 + rnd() * 240
    // Through every point on a soft curve, as a finger would.
    const soft = (l: [number, number][]) => l.flatMap((_, k): [number, number][] => (k === l.length - 1 ? [l[k]] : [0, 0.2, 0.4, 0.6, 0.8].map((f): [number, number] => {
      const p = l[Math.max(0, k - 1)], q = l[k], r = l[k + 1], t = l[Math.min(l.length - 1, k + 2)], g = f * f, h = g * f
      const at = (i: 0 | 1) => 0.5 * (2 * q[i] + (r[i] - p[i]) * f + (2 * p[i] - 5 * q[i] + 4 * r[i] - t[i]) * g + (3 * q[i] - p[i] - 3 * r[i] + t[i]) * h)
      return [at(0), at(1)]
    })))
    YEAR.forEach((glyph, i) => { for (const l of glyph) out.push(line(TOOL.reed, soft(l).map(([a, b]): P => [x + i * 132 + a * 112, y + b * 190 + i * 5, 6.2]))) })
  }

  const k = Math.abs(day) % 9
  if (k === 8) year()
  const all = [cat, wheel, leaves, bird, float]
  // Every third slab has the cat, every fourth the wheel, and the small things are nearly everywhere.
  if (k % 3 === 0) cat()
  if (k % 4 === 1) wheel()
  if (rnd() < 0.75) leaves()
  if (rnd() < 0.6) bird()
  if (rnd() < 0.42 || out.length < 2) float()
  if (out.length < 3) all[2 + Math.floor(rnd() * 2)]()
  return out
}
