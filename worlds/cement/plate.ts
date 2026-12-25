/** The mason's date stamp, pressed into a corner of every slab. Drawn from line letters so that it needs no font. */
import type { Stamp } from './field.ts'
import { stampFrom } from './stamps.ts'

type L = number[][]
// On a 4 x 6 box, y down.
const GLYPHS: Record<string, L> = {
  '0': [[1, 0, 3, 0, 4, 1, 4, 5, 3, 6, 1, 6, 0, 5, 0, 1, 1, 0]], '1': [[1, 1, 2, 0, 2, 6], [1, 6, 3, 6]], '2': [[0, 1, 1, 0, 3, 0, 4, 1, 4, 2, 0, 6, 4, 6]],
  '3': [[0, 1, 1, 0, 3, 0, 4, 1, 4, 2, 3, 3, 4, 4, 4, 5, 3, 6, 1, 6, 0, 5], [1.5, 3, 3, 3]], '4': [[3, 6, 3, 0, 0, 4, 4, 4]], '5': [[4, 0, 0, 0, 0, 3, 3, 2.5, 4, 3.5, 4, 5, 3, 6, 0, 6]],
  '6': [[3.6, 0, 1, 1, 0, 3, 0, 5, 1, 6, 3, 6, 4, 5, 4, 4, 3, 3, 0, 3.4]], '7': [[0, 0, 4, 0, 1.5, 6]], '8': [[1, 3, 0, 2, 0, 1, 1, 0, 3, 0, 4, 1, 4, 2, 3, 3, 1, 3, 0, 4, 0, 5, 1, 6, 3, 6, 4, 5, 4, 4, 3, 3]],
  '9': [[4, 2.6, 1, 3, 0, 2, 0, 1, 1, 0, 3, 0, 4, 1, 4, 3, 3, 5, 0.6, 6]],
  A: [[0, 6, 2, 0, 4, 6], [0.8, 4, 3.2, 4]], B: [[0, 0, 0, 6, 3, 6, 4, 5, 4, 4, 3, 3, 0, 3], [0, 0, 3, 0, 4, 1, 4, 2, 3, 3]], C: [[4, 1, 3, 0, 1, 0, 0, 1, 0, 5, 1, 6, 3, 6, 4, 5]],
  D: [[0, 0, 0, 6, 2.6, 6, 4, 4.6, 4, 1.4, 2.6, 0, 0, 0]], E: [[4, 0, 0, 0, 0, 6, 4, 6], [0, 3, 3, 3]], F: [[4, 0, 0, 0, 0, 6], [0, 3, 3, 3]], G: [[4, 1, 3, 0, 1, 0, 0, 1, 0, 5, 1, 6, 3, 6, 4, 5, 4, 3, 2.4, 3]],
  J: [[4, 0, 4, 5, 3, 6, 1, 6, 0, 5]], L: [[0, 0, 0, 6, 4, 6]], M: [[0, 6, 0, 0, 2, 3, 4, 0, 4, 6]], N: [[0, 6, 0, 0, 4, 6, 4, 0]], O: [[1, 0, 3, 0, 4, 1, 4, 5, 3, 6, 1, 6, 0, 5, 0, 1, 1, 0]],
  P: [[0, 6, 0, 0, 3, 0, 4, 1, 4, 2.4, 3, 3.4, 0, 3.4]], R: [[0, 6, 0, 0, 3, 0, 4, 1, 4, 2.2, 3, 3.2, 0, 3.2], [2, 3.2, 4, 6]], S: [[4, 1, 3, 0, 1, 0, 0, 1, 0, 2, 1, 3, 3, 3, 4, 4, 4, 5, 3, 6, 1, 6, 0, 5]],
  T: [[0, 0, 4, 0], [2, 0, 2, 6]], U: [[0, 0, 0, 5, 1, 6, 3, 6, 4, 5, 4, 0]], V: [[0, 0, 2, 6, 4, 0]], Y: [[0, 0, 2, 3, 4, 0], [2, 3, 2, 6]],
}
const MONTHS = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC']

/** Days since 1970 to "24 DEC 2026", by whole-number arithmetic. */
export const EPOCH_DAY = 20811 // 2026-12-24, the day the first slab was poured

export function plateText(day: number): string {
  const z = day + 719468, era = Math.floor(z / 146097), doe = z - era * 146097
  const yoe = Math.floor((doe - Math.floor(doe / 1460) + Math.floor(doe / 36524) - Math.floor(doe / 146096)) / 365)
  const doy = doe - (365 * yoe + Math.floor(yoe / 4) - Math.floor(yoe / 100)), mp = Math.floor((5 * doy + 2) / 153)
  const d = doy - Math.floor((153 * mp + 2) / 5) + 1, m = mp < 10 ? mp + 2 : mp - 10
  return `${d} ${MONTHS[m]} ${yoe + era * 400 + (m < 2 ? 1 : 0)}`
}

export function plate(day: number): Stamp {
  const text = plateText(day)
  const cell = 0.5, gw = 11.2, gap = 5, pad = 14
  let chars = 0
  for (const c of text) chars += c === ' ' ? 9 : gw + gap
  const w = Math.ceil(chars - gap + pad * 2), h = 46
  const b = new Uint8Array(w * h)
  const seg: number[][] = []
  let x0 = pad
  for (const c of text) {
    if (c === ' ') { x0 += 9; continue }
    for (const l of GLYPHS[c]) for (let i = 0; i + 3 < l.length; i += 2) seg.push([x0 + l[i] * 2.8, 14 + l[i + 1] * 3, x0 + l[i + 2] * 2.8, 14 + l[i + 3] * 3])
    x0 += gw + gap
  }
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const e = Math.min(x, y, w - 1 - x, h - 1 - y)
    // The plate prints as a shallow tray with a proud rim, and the letters bite deeper.
    let z = e < 2 ? 40 + e * 20 : e < 5 ? 90 : 165
    for (const [ax, ay, bx, by] of seg) {
      const ux = bx - ax, uy = by - ay, t = Math.max(0, Math.min(1, ((x - ax) * ux + (y - ay) * uy) / (ux * ux + uy * uy + 1e-6)))
      const px = x - ax - ux * t, py = y - ay - uy * t, d = Math.sqrt(px * px + py * py)
      if (d < 2.6) z = Math.min(z, d < 1.3 ? 0 : (d - 1.3) * 120)
    }
    b[y * w + x] = Math.min(254, z)
  }
  return stampFrom(b, w, h, cell, 2.6, 20)
}
