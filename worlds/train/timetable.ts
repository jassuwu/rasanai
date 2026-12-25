import type { Room } from '@core/net'
import { fixedClock, type Stage } from '@core/stage'
import { LENGTH, PERIOD, SPEED } from './plan.ts'

/** Everyone gets the same train: the nose passes the fence whenever the shared clock is a multiple of PERIOD. */
export interface Timetable {
  /** Which train is the current one. It changes in the middle of the quiet. */
  number: number
  /** Seconds since its nose passed. Negative while it is still coming. */
  since: number
  /** Where the nose is along the track. */
  nose: number
  /** Seconds since the last carriage passed. */
  after: number
  step(dt: number): void
  /**
   * Somebody who has just come does not want to look at an empty line for a minute. If no train is in sight, the next one
   * is this many seconds away for them. It is still the same train, with the same people on it.
   */
  hurry(seconds: number): void
  /** For tests: put the current train at this many seconds. */
  jump(since: number): void
}

/** The next train takes over this long before it passes: far enough back to be only haze. */
const HALF = PERIOD - 37

export function timetable(st: Stage, room: Room): Timetable {
  let clock = fixedClock ? PERIOD * 1000 - 40 : room.now() / 1000
  let forced = fixedClock
  let shift = 0
  const place = () => {
    t.number = Math.floor((clock + PERIOD - HALF) / PERIOD)
    t.since = clock - t.number * PERIOD
    t.nose = t.since * SPEED
    t.after = t.since - LENGTH / SPEED
  }
  const t: Timetable = {
    number: 0, since: 0, nose: 0, after: 0,
    step(dt) {
      clock += dt
      if (!forced) {
        const off = room.now() / 1000 + shift - clock
        // The clock is only corrected by slewing; a jump would teleport the train.
        if (Math.abs(off) > 3) clock += off
        else clock += Math.max(-0.02, Math.min(0.02, off)) * dt * 4
      }
      place()
    },
    hurry(seconds) {
      if (t.after < 0 && t.since > -seconds) return
      const more = (t.since < 0 ? t.number : t.number + 1) * PERIOD - clock - seconds
      if (more <= 0) return
      shift += more; clock += more
      place()
    },
    jump(since) { forced = true; clock = t.number * PERIOD + since; place() },
  }
  place()
  return t
}
