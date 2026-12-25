// The evening, on the server's clock. `t` is seconds since the last cut while it is dark and negative seconds to
// the next one while it is lit, so everybody on the site is in the same second of it.
import type { Room } from '@core/net'

export const LIT = 72
export const DARK = 104
export const CYCLE = LIT + DARK

const wrap = (x: number) => { const m = ((x % CYCLE) + CYCLE) % CYCLE; return m < DARK ? m : m - CYCLE }

/** Behind the title the lit room goes round between these two seconds, long after the lights came back and before the first dip. */
const IDLE_FROM = -40, IDLE_TO = -16
/** After the button: long enough to find out where you are and hear the fridge. */
export const SETTLE = 14
/** How long the lights may stay on in an evening of one's own before the next cut, and the length it would like to have. */
const SHORT = 16, LONG = 110

export interface Evening {
  readonly t: number
  /** Seconds since the lights came back; grows until the next cut. */
  readonly back: number
  readonly dark: boolean
  /** An evening of one's own: not the second everybody else is in. */
  readonly alone: boolean
  /** Runs `f` when `t` passes `at`. Skipped when someone wakes up on the far side of it. */
  on(at: number, f: () => void): void
  /** Called when the clock had to jump: a tab woke up, or the server was finally heard. */
  jumped(f: () => void): void
  /**
   * The first cut belongs to whoever just sat down. The lights are on behind the title for as long as it takes, go
   * `SETTLE` seconds after `begin`, and once they are back it slips into everybody's evening while both are lit.
   */
  mine(): void
  begin(): void
  /** Everybody's second, from now on. */
  ours(): void
  step(dt: number): void
  /** Go to another moment and stay on our own clock. For tests. */
  jump(to: number): void
}

/** How long to leave the lights on, `s` seconds before everybody's cut, and whether that already meets theirs. */
export function plan(s: number): { left: number; meets: boolean } {
  if (s >= SHORT && s <= LONG) return { left: s, meets: true }
  // one more dark of one's own, with the lights on for as long as makes the next return fit
  for (const l of [60, 48, 72, 36, 84, 26, 96, SHORT, LONG]) { const then = (((s - l - DARK) % CYCLE) + CYCLE) % CYCLE; if (then >= SHORT && then <= LONG) return { left: l, meets: false } }
  return { left: 60, meets: false }
}

export function evening(room: Pick<Room, 'now'>, at: number | null): Evening {
  let mode: 'ours' | 'title' | 'mine' | 'fixed' = at !== null ? 'fixed' : 'ours'
  let t = at ?? wrap(room.now() / 1000)
  // seconds until the next cut of an evening of one's own, and whether that one is everybody's too
  let left = 0, meets = false
  const cues: { at: number; f: () => void }[] = []
  const jumps: (() => void)[] = []
  /** Seconds to everybody's next cut. */
  const theirs = () => { const w = wrap(room.now() / 1000); return w < 0 ? -w : CYCLE - w }
  return {
    get t() { return t },
    get back() { return t < 0 ? t + LIT : t - DARK },
    get dark() { return t >= 0 },
    get alone() { return mode === 'title' || mode === 'mine' },
    on(when, f) { cues.push({ at: when, f }) },
    jumped(f) { jumps.push(f) },
    mine() { if (mode === 'ours') { mode = 'title'; t = IDLE_FROM } },
    begin() { if (mode === 'title') { mode = 'mine'; t = -SETTLE; left = SETTLE; meets = false } },
    ours() { mode = 'ours' },
    jump(to) { mode = 'fixed'; t = to; for (const f of jumps) f() },
    step(dt) {
      let next = t + dt
      let jump = false
      if (mode === 'title') { t = next >= IDLE_TO ? next - (IDLE_TO - IDLE_FROM) : next; return }
      if (mode === 'ours') {
        const want = wrap(room.now() / 1000)
        let off = want - next
        if (off > CYCLE / 2) off -= CYCLE
        if (off < -CYCLE / 2) off += CYCLE
        if (Math.abs(off) > 0.7) { next = want; jump = true } else next += off * Math.min(1, dt * 0.8)
      }
      if (next >= DARK) { next -= CYCLE; if (mode === 'mine') ({ left, meets } = plan(theirs())) }
      if (mode === 'mine' && next < 0) {
        left = meets ? theirs() : left - dt
        // The lit room looks the same at any second of it once the lamps are warm. So a lit time that is too short or
        // too long is only a cut on the television, not a change of pace.
        const over = left + next
        if (meets && Math.abs(over) < 0.4 && next > -LIT + 12) mode = 'ours'
        else if (next > -LIT + 12 && next < -1 && over < -0.4) { t = -left; return }
        else if (next > IDLE_TO && over > 0.4) { t = next - Math.min(over, IDLE_TO + LIT - 12); return }
      }
      const from = t
      t = next
      if (jump) { for (const f of jumps) f(); return }
      for (let i = 0; i < cues.length; i++) {
        const c = cues[i].at
        const passed = from <= t ? c > from && c <= t : c > from || c <= t
        if (passed) cues[i].f()
      }
    },
  }
}
