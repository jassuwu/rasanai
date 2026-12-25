import { clamp, damp } from '@core/feel'
import type { Pointer } from '@core/pointer'
import type { Stage } from '@core/stage'
import type { Seen } from './eye.ts'
import { HZ, pack, type Stored } from './waves.ts'

/** What the visitor's hand is doing, whether a camera, a mouse or a finger says so. Metres, +x to their right. */
export interface Waving {
  x: number
  y: number
  /** 63 numbers in palm lengths, body space (+x the person's left, +z ahead). Null without a camera. */
  hand: Float32Array | null
  /** 0..1 how surely this is a wave. */
  amount: number
  /** 0..1 the hand is up. */
  raised: number
  /** 0..1 it may be about to go up: they have turned back once. The head waits to see. */
  maybe: number
  /** Where the pointer was before the waving began, on the screen. The head stays there. */
  readonly from: { x: number; y: number }
  /** A train is in sight, so somebody who turns back once is already waving at it. */
  near: boolean
  speed: number
  by: Stored['by']
  /** The camera's latest answer, or null when no hand is in front of it. */
  see(s: Seen | null): void
  /** The last two or three seconds, once there is a whole wave in them. */
  recording(): Stored | null
  forget(): void
}

export function waving(st: Stage, p: Pointer): Waving {
  const wrist: number[] = [], hands: number[] = []
  const shown = new Float32Array(63)
  let seen: Seen | null = null
  let lastSeen = -10, lastLook = -10, gap = 0.07
  let clock = 0
  let x0 = 0, going = 0, turnAt = 0, turnX = 0, far = 0
  // What the pointer itself does. The hand on the screen comes back to the middle on its own after any move, and that is
  // not a wave: a look to the side is one move, a wave is a move that turns round without stopping.
  let s0 = 0, own = 0, paused = 0, quick = 0, turns = 0
  const start = { x: 0, y: 0 }
  let energy = 0, up = 0
  let key = 0
  let ox = 0, oy = 0, first = true
  const w: Waving = {
    x: 0, y: 0, hand: null, amount: 0, raised: 0, maybe: 0, from: { x: 0, y: 0 }, near: false, speed: 0, by: 'm',
    see(s) {
      // A slow computer looks less often. A hand is gone when several looks missed it, however long that takes.
      if (st.time - lastLook < 1.5) gap += (st.time - lastLook - gap) * 0.2
      lastLook = st.time
      if (s) { seen = s; lastSeen = st.time }
    },
    recording() {
      if (wrist.length / 2 < HZ * 2) return null
      return pack(w.by, wrist, w.by === 'h' && hands.length === (wrist.length / 2) * 63 ? hands : null)
    },
    forget() { wrist.length = 0; hands.length = 0 },
  }
  st.tick((dt, t) => {
    const keep = clamp(gap * 4, 0.4, 1.2)
    const camera = seen !== null && t - lastSeen < keep
    const by: Stored['by'] = camera ? 'h' : p.type === 'touch' ? 't' : 'm'
    if (by !== w.by) { w.by = by; w.forget(); first = true }
    let run: number
    if (camera && seen) {
      if (first) { ox = seen.x; oy = seen.y }
      // The middle of the swing drifts to wherever they hold their hand.
      ox = damp(ox, seen.x, 0.5, dt); oy = damp(oy, seen.y, 0.5, dt)
      w.x = damp(w.x, clamp(seen.x - ox, -0.5, 0.5), 22, dt)
      w.y = damp(w.y, clamp(seen.y - oy, -0.4, 0.4), 22, dt)
      for (let i = 0; i < 63; i++) shown[i] = damp(shown[i], seen.hand[i], 20, dt)
      w.hand = shown
      run = w.x
    } else {
      const k = (p.keys.has('ArrowRight') ? 1 : 0) - (p.keys.has('ArrowLeft') ? 1 : 0)
      key = damp(key, k * 0.15, 11, dt)
      const mx = p.raw.x * 0.5 * (innerWidth / innerHeight) * 0.62, my = p.raw.y * 0.5 * 0.62
      run = mx + key
      if (p.type === 'touch' && p.down && p.held < dt * 1.5) {
        ox = mx; oy = my; s0 = run
        // A thumb that comes back through the air and strokes the same way again is waving too.
        if (w.near && going && t - turnAt < 1.1) { going = 2; paused = 0; turnX = run }
      }
      if (first) { ox = mx; oy = my }
      ox = damp(ox, mx, 1.1, dt); oy = damp(oy, my, 1.1, dt)
      w.x = damp(w.x, clamp(run - ox, -0.42, 0.42), 26, dt)
      w.y = damp(w.y, clamp(my - oy, -0.22, 0.22), 20, dt)
      w.hand = null
    }
    if (first) { s0 = run; own = 0; going = 0; far = 0; turnX = run; first = false }
    w.speed = damp(w.speed, Math.abs(w.x - x0) / dt, 14, dt)
    x0 = w.x
    own = damp(own, (run - s0) / dt, 26, dt)
    s0 = run

    // A wave is a hand that keeps changing its mind.
    quick = Math.max(quick * Math.exp(-1.5 * dt), Math.abs(own))
    const d = Math.abs(own) < Math.max(0.05, quick * 0.15) ? 0 : Math.sign(own)
    far = Math.max(far, Math.abs(run - turnX))
    if (d === 0) {
      paused += dt
      if (paused > (by === 't' ? 0.45 : 0.36)) { going = 0; far = 0; turnX = run; turns = 0 }
    } else {
      if (d !== going) {
        const swing = far
        if (going === 0) { start.x = p.raw.x; start.y = p.raw.y }
        else if (swing > 0.022 && t - turnAt < 1.1 && t - turnAt > 0.05) {
          // Somebody who looks aside and back rests in between. The first turn has to be a clean one; after that a hand may
          // hang for a moment at the end of each stroke, as most hands do.
          const clean = turns++ ? clamp((0.34 - paused) / 0.14) : clamp((0.17 - paused) / 0.07)
          energy = Math.min(1.25, energy + clamp(swing / 0.09, 0.3, 1) * 0.42 * clean)
          // Somebody who looked round first and waved from there keeps the view they turned to.
          if (w.raised < 0.1) { w.from.x = clamp(start.x, p.raw.x - 0.25, p.raw.x + 0.25); w.from.y = clamp(start.y, p.raw.y - 0.25, p.raw.y + 0.25) }
        }
        going = d; turnAt = t; turnX = run; far = 0
      }
      paused = 0
    }
    energy = damp(energy, 0, t - turnAt > 0.7 ? 4.5 : 0.35, dt)
    w.amount = damp(w.amount, clamp((energy - 0.25) / 0.6), 12, dt)
    w.maybe = clamp(energy / 0.3)
    // A look aside turns back once, so a hand only goes up when they have turned back twice. With nobody there it takes more.
    const enough = w.raised > 0.5 ? 0.15 : w.near ? 0.2 : 0.5
    const sure = w.raised > 0.5 || by === 't' || turns >= 2
    const lift = camera ? clamp(1 - (t - lastSeen) / (keep * 0.85)) : energy > enough && sure ? 1 : 0
    up = lift ? 0.55 : up - dt
    w.raised = damp(w.raised, up > 0 ? 1 : 0, up > 0 ? 11 : 3.4, dt)

    clock += dt
    while (clock >= 1 / HZ) {
      clock -= 1 / HZ
      if (w.amount > 0.12) {
        // Kept the way a camera would have seen it: +x is the person's own left.
        wrist.push(-w.x, w.y)
        if (w.hand) for (let i = 0; i < 63; i++) hands.push(w.hand[i])
        if (wrist.length > HZ * 3 * 2) { wrist.splice(0, 2); if (hands.length > HZ * 3 * 63) hands.splice(0, 63) }
      } else if (w.amount < 0.03 && wrist.length && wrist.length / 2 < HZ * 2) w.forget()
    }
  }, -20)
  return w
}
