// After the last loop. What went astray is brushed off with the side of the hand and drawn again where the line belongs,
// and ends that do not meet are brought together. All of it while the light is still on its way along the line.
import { clamp, smooth } from '@core/feel'
import type { Flour } from './flour'
import type { Grains } from './grains'
import type { Guide } from './guide'
import type { Hands } from './hands'
import type { Pour } from './pour'
import type { Kolam } from './pulli'
import { houseLine, layDot, type Stroke } from './strokes'

/** The shortest piece of a stroke that can be meant: anything less was only crossing. */
const MEANT = 0.03
/** How far to either side of a poured line its grains lie. */
const WIDE = 0.0088

/** Splits a stroke into what belongs to the pattern and what does not. `kinds` is what the guide said of each point, and
 * `least` how sure it has to have been. */
export function sort(s: Stroke, kinds: number[], least: number, good: ((run: Stroke) => void) | null, stray: ((x: number, z: number) => void) | null) {
  const n = s.length / 3, far = (k: number) => (k ? Math.hypot(s[k * 3] - s[k * 3 - 3], s[k * 3 + 1] - s[k * 3 - 2]) / 1e4 : 0)
  for (let i = 0; i < n;) {
    const fits = kinds[i] >= least
    let j = i + 1, long = 0
    while (j < n && kinds[j] >= least === fits) long += far(j++)
    if (fits && (long > MEANT || j - i > n * 0.8)) good?.(s.slice(i * 3, j * 3))
    else if (stray) for (let k = i; k < j; k++) {
      const x = s[k * 3] / 1e4, z = s[k * 3 + 1] / 1e4, m = Math.max(1, Math.ceil(far(k) / 0.003)), dx = k ? s[k * 3 - 3] / 1e4 - x : 0, dz = k ? s[k * 3 - 2] / 1e4 - z : 0
      for (let q = 0; q < m; q++) stray(x + dx * (q / m), z + dz * (q / m))
      // the first pinch lands a little beside where the line begins
      if (k === 0) for (let q = 0; q < 6; q++) stray(x + Math.cos(q * 1.0472) * 0.009, z + Math.sin(q * 1.0472) * 0.009)
    }
    i = j
  }
}

export interface Ending {
  /** flour that belongs nowhere */
  stray(x: number, z: number): void
  /** the last loop has closed */
  start(k: Kolam, day: number): void
  readonly sweeping: boolean
  update(dt: number): void
  clear(): void
}

export function makeEnding(o: { flour: Flour; grains: Grains; guide: Guide; hands: Hands; pour: Pour; brush(): void }): Ending {
  let strays: [number, number][] = [], kolam: Kolam, day = 0, t = -1, stage = 0, swept = 0, x0 = 0, x1 = 0, long = 0, fromX = 0, fromZ = 0
  /** stretches the house has to draw: which line, from where to where */
  let todo: { n: number; a: number; b: number; over: boolean; line: Stroke }[] = [], off: typeof todo = [], some = 1
  const dots = new Set<number>()
  /** where along the pattern the hand has to go to get at what lies at this distance from the left */
  const middle = (x: number) => { let sum = 0, w = 0; for (let i = 0; i < strays.length; i += 1 + (strays.length >> 8)) { const [a, b] = strays[i], k = Math.exp(-(((a - x) / 0.07) ** 2)); sum += b * k; w += k } return w > 1e-3 ? sum / w : 0 }

  /** Wherever the hand's own line is not there, or was brushed over by accident, the house draws it. */
  const mend = () => {
    kolam.strands.forEach((s, n) => {
      const len = s.length / 4
      // two strokes that pass each other by: neither end is right
      for (let i = 0; i < len; i++) { const a = o.guide.beside(n, i), b = o.guide.beside(n, i + 1); if (a < 9 && b < 9 && Math.abs(a - b) > 0.003) for (let k = -4; k < 6; k++) o.guide.loosen(n, i + k) }
    })
    for (const [x, z] of strays) o.guide.near(x, z, WIDE + 0.002, (n, i) => o.guide.loosen(n, i))
    kolam.strands.forEach((s, n) => {
      const len = s.length / 4, there = (i: number) => o.guide.beside(n, i) < 9
      // a line that wandered off had begun to do so a little earlier
      const ends: [number, number][] = []
      for (let i = 0; i < len; i++) if (there(i)) { if (!there(i - 1)) ends.push([i, 1]); if (!there(i + 1)) ends.push([i, -1]) }
      for (const [i, way] of ends) for (let k = i, m = 0; m < 24 && there(k) && Math.abs(o.guide.beside(n, k)) > 0.0022; k += way, m++) o.guide.loosen(n, k)
      let start = 0
      while (start < len && !there(start)) start++
      // begin on a piece that stands, so that a gap over the seam is one gap
      for (let i = start; i < start + len;) {
        if (there(i) && start < len) { i++; continue }
        let j = i, stands = 0
        while (j < start + len && stands < 6) { stands = there(j) ? stands + 1 : 0; j++ }
        const a = i, b = j - stands, beside = (k: number) => { const v = o.guide.beside(n, k); return v < 9 ? v : 0 }
        todo.push({ n, a, b, over: false, line: houseLine(kolam, n, a - 1, b + 2, 'rest' + a, [beside(a - 1), beside(b)]) })
        i = j
      }
    })
    // taking a line off nicks the ones that cross it, and they are drawn over once more
    const cut = kolam.strands.map((s) => new Uint8Array(s.length / 4))
    for (const { n, a, b } of todo) { const s = kolam.strands[n], len = s.length / 4; for (let k = a; k < b; k++) { const c = (((k % len) + len) % len) * 4; o.guide.near(s[c], s[c + 1], WIDE, (m, i) => { if (o.guide.beside(m, i) < 9) cut[m][i] = 1 }) } }
    cut.forEach((c, n) => {
      for (let i = 0; i < c.length; i++) if (c[i]) { const a = i; while (i < c.length && c[i]) i++; todo.push({ n, a, b: i, over: true, line: houseLine(kolam, n, a - 1, i + 1, 'over' + a, [o.guide.beside(n, a) % 9, o.guide.beside(n, i - 1) % 9]) }) }
    })
    some = Math.min(6, Math.ceil(todo.length / 14))
    kolam.dots.forEach(([x, z], i) => { if (strays.some(([a, b]) => Math.hypot(a - x, b - z) < 0.014)) { dots.add(i); o.flour.lift(x, z, 0.0085, 1) } })
  }

  const e: Ending = {
    get sweeping() { return stage === 1 },
    stray(x, z) { if (strays.length < 9000) strays.push([x, z]) },
    start(k, d) { kolam = k; day = d; t = 0; stage = 0 },
    clear() { strays = []; t = -1; stage = 0; todo = []; off = []; dots.clear(); o.pour.brush = null },
    update(dt) {
      if (t < 0) return
      t += dt
      // the fingers let go first
      if (stage === 0 && t > 0.28) {
        // a little beside the line needs no brush, it is only drawn over
        if (strays.length < 45) { for (const [x, z] of strays) o.flour.lift(x, z, WIDE, 1); stage = 2 } else {
          strays.sort((a, b) => a[0] - b[0])
          x0 = strays[0][0] - 0.03; x1 = strays[strays.length - 1][0] + 0.05; long = clamp((x1 - x0) * 1.7, 0.45, 0.95)
          fromX = o.pour.at.x; fromZ = o.pour.at.z; swept = 0; stage = 1; t = 0
        }
      }
      if (stage === 1) {
        const come = smooth(t / 0.26), go = clamp((t - 0.24) / long), e2 = go * go * (3 - 2 * go), x = x0 + (x1 - x0) * e2
        if (go > 0 && t - dt <= 0.24) o.brush()
        o.pour.brush = { x: fromX + (x - fromX) * come, z: fromZ + (middle(x) - fromZ) * come, low: come }
        while (swept < strays.length && strays[swept][0] < x) {
          const [a, b] = strays[swept++]
          o.flour.lift(a, b, WIDE, 1)
          if (Math.random() < 0.5) o.grains.add(a, 0.001, b, 0.25 + Math.random() * 0.5, 0.06 + Math.random() * 0.2, (Math.random() - 0.5) * 0.3, 0.0002 + Math.random() * 0.0002, 0.16)
          if (Math.random() < 0.05) o.grains.puff(a, 0.004, b, 0.16 + Math.random() * 0.1, 0.03 + Math.random() * 0.04, (Math.random() - 0.5) * 0.08, 0.006 + Math.random() * 0.007, 1)
        }
        if (go >= 1) { o.pour.brush = null; stage = 2 }
        return
      }
      // taking off and laying down never fall into the same frame
      if (stage === 2) { mend(); strays = []; stage = 3; return }
      if (stage === 3) {
        // a few at a time, so that it runs along the line and never lies half empty
        for (const j of off) o.hands.house(j.line, 1600)
        if (off.length) off = []
        else if (!o.hands.busy && todo.length) {
          off = todo.splice(0, some)
          for (const { n, a, b, over } of off) if (!over) { const s = kolam.strands[n], len = s.length / 4; for (let k = a; k < b; k++) { const c = (((k % len) + len) % len) * 4; o.flour.lift(s[c], s[c + 1], 0.0062, 1); const v = o.guide.beside(n, k) - 100; if (v > -1 && Math.abs(v) > 0.002) o.flour.lift(s[c] - s[c + 3] * v, s[c + 1] + s[c + 2] * v, WIDE, 1) } }
        }
        for (const i of dots) layDot(o.flour, kolam, day, i)
        dots.clear()
        if (!todo.length && !off.length) stage = 4
      }
    },
  }
  return e
}
