// The morning waits. Whoever comes, at whatever hour, comes at ten to six: a kolam is drawn at dawn. The drawing brings the
// light on, and once the last loop has closed the rest of the day goes over it: sun, ants, feet, dusk, a bucket of water.
import { clamp, damp } from '@core/feel'
import { WASH } from './clock'

/** ten to six, in hours since the wash */
export const OPEN = 5.83 - WASH
/** seconds since the last loop closed, hours since the wash */
const AFTER: [number, number][] = [[0, 1.6], [1.1, 2.35], [2.9, 3], [30, 3.35], [48, 3.8], [56, 5], [64, 8.4], [71, 11.9], [78, 13.4], [85, 15], [93, 21], [97, 23.3], [106, 23.95], [113, 24.5], [120, 24 + OPEN]]
const END = 124
/** from here on it is only passing, and nobody is called down to the ants any more */
const PASSING = 48

export interface Day {
  /** hours since the wash, 0..24 */
  since: number
  /** seconds since the kolam was whole, -1 while it is being drawn */
  after: number
  readonly passing: boolean
  whole(): void
  /** `share` 0..1 of what was open is drawn. `wait` stops the clock while a head is down by the ants, `hurry` runs it faster */
  update(dt: number, share: number, wait: boolean, hurry: boolean): void
  /** the old one is washed away and a new morning needs its dots */
  onNew(f: () => void): void
  /** straight to the next dawn */
  skip(): void
}

export function makeDay(): Day {
  let waited = 0, rate = 0, renew = () => {}, turned = false
  const d: Day = {
    since: OPEN, after: -1,
    get passing() { return d.after >= PASSING },
    whole() { if (d.after < 0) { d.after = 0; rate = 0; turned = false } },
    onNew(f) { renew = f },
    skip() { if (!turned) renew(); d.since = OPEN; d.after = -1; waited = 0 },
    update(dt, share, wait, hurry) {
      if (d.after < 0) {
        // It gets light by itself, very slowly, and faster under the hands of somebody who draws.
        waited += dt
        d.since = Math.max(d.since, damp(d.since, OPEN + 0.56 * clamp(share) + Math.min(0.16, waited * 0.0004), 0.35, dt))
        return
      }
      rate = damp(rate, wait && d.after >= PASSING - 4 && !turned ? 0 : hurry && d.passing ? 2.6 : 1, 1.6, dt)
      d.after += dt * rate
      let i = 0
      while (i < AFTER.length - 2 && d.after > AFTER[i + 1][0]) i++
      const [t0, h0] = AFTER[i], [t1, h1] = AFTER[i + 1]
      // corners in the table are not felt: the clock gathers way and loses it again
      d.since = Math.max(d.since, damp(d.since, h0 + (h1 - h0) * clamp((d.after - t0) / (t1 - t0)) - (turned ? 24 : 0), 2.2, dt))
      if (d.since >= 24) { d.since -= 24; turned = true; renew() }
      if (d.after > END) { d.after = -1; waited = 0 }
    },
  }
  return d
}
