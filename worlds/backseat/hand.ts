import { Vector2 } from 'three/webgpu'
import { clamp, smooth } from '@core/feel'
import type { Pointer } from '@core/pointer'
import type { Stage } from '@core/stage'

/** The misted window, as far as a hand cares. Everything is a point on the screen, -1..1; `on` says whether that is glass. */
export interface Pane { on(at: Vector2, finger: boolean): boolean; down(at: Vector2): void; move(at: Vector2): void; up(): void; dot(at: Vector2): void }

/**
 * One finger has to do three things here: roll the head, hold the eyes shut and draw on the window. A mouse rolls the head
 * without being pressed. On a phone a finger that moves is rolling the head, from wherever the head was, and a finger that
 * stays is heavy eyelids. If the press lands on the misted glass, moving is drawing, and staying is still the eyelids.
 */
export function hand(st: Stage, p: Pointer) {
  const from = new Vector2(), last = new Vector2(), d = new Vector2()
  let doing: 'nothing' | 'rolling' | 'shutting' | 'drawing' = 'nothing', held = 0, inside = false, meant = 0, pull = 0
  let glass = false, drawn = false, idle = 0, busy = 0
  const was = new Vector2()
  const h = {
    at: new Vector2(), touched: false,
    /** What the head hears of it. On the title, and until the hand has really moved inside the car, that is very little: a press is not a wish to look at the door. */
    look: new Vector2(),
    /** They got in. */
    inside() { inside = true; was.copy(p.raw) },
    /** Eyes held shut. */
    get shut() { return doing === 'shutting' || p.keys.has('Space') },
    get drawing() { return doing === 'drawing' },
    /** The head keeps still while a hand is at the glass, and a little after, or the second eye of a face would never find its place. */
    still: false,
    pane: null as Pane | null,
    /** A tap in the middle of a drawing is a dot. Says whether the glass took it. */
    tap() {
      if (doing === 'drawing') return true
      if (!(inside && busy > 0 && h.pane?.on(p.raw, p.type === 'touch'))) return false
      h.pane.dot(p.raw); busy = 5
      return true
    },
  }
  const lift = () => { if (drawn) h.pane?.up(); drawn = false; doing = 'nothing' }
  st.tick((dt) => {
    const finger = p.type === 'touch'
    busy = Math.max(0, busy - dt)
    if (!p.down) { lift(); held = 0; glass = false } else {
      if (!held) { from.copy(p.raw); last.copy(p.raw); glass = !!(inside && h.pane?.on(p.raw, finger)) }
      held += dt
      const far = d.subVectors(p.raw, from).length()
      if (doing === 'nothing') {
        if (glass) { if (far > 0.018) doing = 'drawing'; else if (held > 0.2) doing = 'shutting' } else if (!finger) doing = 'shutting'
        else if (far > 0.07) doing = 'rolling'
        else if (held > 0.2) doing = 'shutting'
      } else if (doing === 'shutting' && glass && held < 0.55 && far > 0.05) doing = 'drawing'
      if (doing === 'drawing') {
        if (!drawn) { drawn = true; h.pane!.down(from); idle = 0 }
        idle = d.subVectors(p.raw, last).length() > 0.002 ? 0 : idle + dt
        h.pane!.move(p.raw); busy = 5
        // A finger that has come to rest on the glass is a child falling asleep over it.
        if (idle > 1.5) { lift(); doing = 'shutting'; glass = false }
      }
    }
    // Off the glass, and the head is yours again.
    if (busy && !p.down && !finger && !h.pane?.on(p.raw, false)) busy = 0
    h.still = glass || busy > 0
    if (!finger) { if (p.touched) { h.at.copy(p.at); h.touched = true } } else if (doing === 'rolling') { d.subVectors(p.raw, last); h.touched = true; h.at.set(clamp(h.at.x - d.x * 0.9, -1, 1), clamp(h.at.y - d.y * 0.9, -1, 1)); busy = 0 }
    last.copy(p.raw)
    if (inside && !meant && (finger ? doing === 'rolling' : was.distanceTo(p.raw) > 0.025)) meant = 1e-6
    if (meant) meant = Math.min(1, meant + dt / 1.4)
    pull = 0.2 + 0.8 * smooth(meant, 0, 1)
    if (h.touched && !h.still) h.look.copy(h.at).multiplyScalar(pull)
  }, 10)
  return h
}
