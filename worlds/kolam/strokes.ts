// A line of flour written down small enough to share: where the fingers went and how much they let go on the way.
import { clamp, random } from '@core/feel'
import type { Flour } from './flour'
import type { Kolam } from './pulli'
import { STEP } from './pulli'

/** x, z in tenths of a millimetre and the volume let go since the point before, in cubic mm. */
export type Stroke = number[]
/** cubic mm in one clump */
export const CLUMP = 0.3

/** How wide a pour spreads by the time it lands. */
export const spreadOf = (mm3PerMm: number, height = 0.026) => 0.0011 + 0.00026 * Math.min(mm3PerMm, 16) + height * 0.013

/** `most` is mm of flour past which more of it adds nothing: a hundred visitors on one line must not build a wall. */
export function lay(flour: Flour, s: Stroke, hour: number, seed: number | string, from = 0, each?: (x: number, z: number, fromX: number, fromZ: number) => void, most = Infinity, to = s.length) {
  const rnd = random(seed)
  let owed = 0
  for (let i = Math.max(from, 0); i + 2 < to; i += 3) {
    const x1 = s[i] / 1e4, z1 = s[i + 1] / 1e4
    const x0 = i >= 3 ? s[i - 3] / 1e4 : x1, z0 = i >= 3 ? s[i - 2] / 1e4 : z1
    const mm = Math.hypot(x1 - x0, z1 - z0) * 1000
    const wide = spreadOf(mm < 0.4 ? 9 : s[i + 2] / mm)
    // a place that is full takes no more, and no hand lets go of more than this at once
    let full = most < Infinity
    for (let q = Math.max(1, Math.ceil(mm / 5)), k = 0; full && k <= q; k++) {
      const x = x0 + ((x1 - x0) * k) / q, z = z0 + ((z1 - z0) * k) / q
      full = flour.amount(x, z) > most && flour.amount(x + 0.005, z) > most && flour.amount(x - 0.005, z) > most && flour.amount(x, z + 0.005) > most && flour.amount(x, z - 0.005) > most
    }
    if (full) { owed = 0; each?.(x1, z1, x0, z0); continue }
    owed += Math.min(s[i + 2], 200) / CLUMP
    const n = Math.floor(owed)
    owed -= n
    for (let k = 0; k < n; k++) {
      const u = (k + rnd()) / n, a = rnd() * 6.2832, far = rnd() < 0.045 ? 2.6 : 1
      const r = Math.sqrt(-Math.log(1 - rnd() * 0.985)) * wide * far, x = x0 + (x1 - x0) * u + Math.cos(a) * r, z = z0 + (z1 - z0) * u + Math.sin(a) * r
      if (flour.amount(x, z) > most) continue
      flour.drop(x, z, far > 1 ? 0.0007 : 0.0012, far > 1 ? 0.1 : CLUMP, hour)
    }
    each?.(x1, z1, x0, z0)
  }
}

/** The dots: a pinch let go in one place, twenty-five or forty-nine times, none quite like the next. */
export function layDots(flour: Flour, k: Kolam, day: number) {
  for (let i = 0; i < k.dots.length; i++) layDot(flour, k, day, i)
}
export function layDot(flour: Flour, k: Kolam, day: number, which: number) {
  const rnd = random('dots:' + day + ':' + which), [x, z] = k.dots[which]
  const ox = x + rnd.normal() * 0.0011, oz = z + rnd.normal() * 0.0011, n = rnd.int(60, 110), w = rnd.range(0.0015, 0.0022)
  for (let i = 0; i < n; i++) { const a = rnd() * 6.2832, r = Math.sqrt(-Math.log(1 - rnd() * 0.98)) * w; flour.drop(ox + Math.cos(a) * r, oz + Math.sin(a) * r, 0.0012, CLUMP, 0.12) }
}

/** The house's own handwriting along a stretch of today's line. `ends` is how far beside it, in metres, the line it has to
 * meet lies at either end. */
export function houseLine(k: Kolam, strand: number, from: number, to: number, seed: string, ends?: [number, number]): Stroke {
  const rnd = random(seed)
  const s = k.strands[strand], len = s.length / 4
  const out: Stroke = []
  let ox = 0, oz = 0, thick = rnd.range(3.4, 4.4)
  const every = 2
  for (let i = from; i < to; i += every) {
    ox = ox * 0.93 + rnd.normal() * 0.00021
    oz = oz * 0.93 + rnd.normal() * 0.00021
    thick += (3.8 - thick) * 0.05 + rnd.normal() * 0.24
    const j = (((i % len) + len) % len) * 4
    // she slows into the turns, and the line fattens there
    const near = (((i + 9) % len) * 4), bend = 1 - (s[j + 2] * s[near + 2] + s[j + 3] * s[near + 3])
    let off = 0
    if (ends) { const ease = Math.min(9, (to - from) / 2), u = clamp(1 - (i - from) / ease), v = clamp(1 - (to - 1 - i) / ease); off = ends[0] * u * u * (3 - 2 * u) + ends[1] * v * v * (3 - 2 * v) }
    out.push(Math.round((s[j] + ox - s[j + 3] * off) * 1e4), Math.round((s[j + 1] + oz + s[j + 2] * off) * 1e4), Math.round((i === from ? (ends ? 3 : 9) : Math.max(1.8, thick * (1 + bend * 0.9))) * every * STEP * 1000 * 10) / 10)
  }
  return out
}

/** Is there flour on this piece of the line, or running along beside it? The neighbour's line is a little further off. */
export function lies(flour: Flour, k: Kolam, strand: number, i: number) {
  const s = k.strands[strand], o = i * 4, beside = (k.grid.spacing * 0.25) / 8
  for (let q = -8; q <= 8; q++) if (flour.amount(s[o] - s[o + 3] * q * beside, s[o + 1] + s[o + 2] * q * beside) > 0.035) return true
  return false
}
