// The turn. Someone who has given a line and then stays quite still is taken down to the ground, and a guest comes.
import * as THREE from 'three/webgpu'
import { clamp, damp } from '@core/feel'
import type { Pointer } from '@core/pointer'
import type { Ants } from './ants'
import type { Flour } from './flour'

export interface Still {
  /** 0 sitting up .. 1 cheek to the ground */
  low: number
  eye: THREE.Vector3
  target: THREE.Vector3
  /** where to look sharp */
  focus: THREE.Vector3
  state: 'up' | 'waiting' | 'tasting' | 'leaving'
  /** false while the day is going by: nobody is called any more */
  open: boolean
  /** a new morning */
  forget(): void
  /** remember where flour fell, so the guest can be shown to it */
  gave(x: number, z: number): void
  update(dt: number): void
  /** seconds of stillness it takes */
  patience: number
}

export function makeStill(pointer: Pointer, ants: Ants, flour: Flour): Still {
  const given: { x: number; z: number }[] = []
  let guest: ReturnType<Ants['invite']> = null
  let quiet = 0, moved = 0, lastX = 0, lastY = 0
  const spot = new THREE.Vector3(), ant = new THREE.Vector3()
  const s: Still = {
    low: 0, eye: new THREE.Vector3(), target: new THREE.Vector3(), focus: new THREE.Vector3(), state: 'up', patience: 6.5, open: true,
    forget() { given.length = 0; quiet = 0 },
    gave(x, z) { given.push({ x, z }); if (given.length > 400) given.splice(0, 100) },
    update(dt) {
      moved = damp(moved, 0, 1.2, dt) + Math.hypot(pointer.raw.x - lastX, pointer.raw.y - lastY)
      lastX = pointer.raw.x; lastY = pointer.raw.y
      // a breath of the hand is allowed; meaning to move is not
      if (pointer.down || moved > 0.035) {
        if (s.state !== 'up') { ants.freeze(); guest?.release(); guest = null; s.state = 'up' }
        quiet = 0
      } else quiet += dt
      if (!s.open && s.state === 'up') quiet = Math.min(quiet, s.patience - 3)
      if (s.state === 'up' && quiet > s.patience && given.length > 14) {
        const g = choose()
        guest = g && ants.invite(g.x, g.z)
        if (g && guest) { spot.set(g.x, 0, g.z); s.state = 'waiting'; ant.copy(spot) }
        else quiet = s.patience - 2
      }
      if (guest) {
        const at = guest.state()
        s.state = at === 'coming' ? 'waiting' : at === 'tasting' ? 'tasting' : 'leaving'
        // the look waits by the line, then goes with it a little way
        const follow = at === 'leaving' ? 0.8 : at === 'tasting' ? 1 : 0.12
        ant.x = damp(ant.x, spot.x + (guest.ant.x - spot.x) * follow, 1.6, dt); ant.z = damp(ant.z, spot.z + (guest.ant.z - spot.z) * follow, 1.6, dt)
        if (at === 'gone' || (at === 'leaving' && Math.hypot(guest.ant.x - spot.x, guest.ant.z - spot.z) > 0.16)) { guest.release(); guest = null; s.state = 'up'; quiet = s.patience - 1.5 }
      }
      const down = s.state !== 'up' || (quiet > s.patience - 2 && s.low > 0.2)
      s.low = damp(s.low, down ? 1 : 0, down ? 0.42 : 1.5, dt)
      s.focus.set(ant.x, 0.002, ant.z)
      // down the street into the dawn, so the light comes through the crest of the line
      s.target.set(ant.x + 0.002, 0.0105, ant.z)
      s.eye.set(ant.x + 0.014, 0.0225, ant.z + 0.112)
    },
  }
  return s

  /** A place on the line that is still thick, and not hard against an earlier one. */
  function choose() {
    let best: { x: number; z: number } | null = null, score = -1
    for (let i = 0; i < 26; i++) {
      const g = given[Math.floor(Math.random() * given.length)]
      const q = clamp(flour.amount(g.x, g.z), 0, 1.4) - Math.hypot(g.x + 0.05, g.z - 0.1) * 0.8 - Math.hypot(g.x - spot.x, g.z - spot.z) * 0.3
      if (q > score) { score = q; best = g }
    }
    return best
  }
}
