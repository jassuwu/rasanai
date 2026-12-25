// The one thing that happens this morning. Twenty steps out the door falls to behind you, and the sun starts to clear the
// wood. If you turn round to see what that was, there it all is: smoke, a lit window, and the way you came, in the first sun.
import * as THREE from 'three/webgpu'
import { clamp, smooth } from '@core/feel'
import type { Light } from './light.ts'
import { HOUSE, type Place } from './place.ts'
import type { Sound } from './sound.ts'

/** Radians above the horizon: when you open the door, after the hint, in the full first sun, and a quarter of an hour on. */
const DAWN = 0.074, HINT = 0.022, FIRST = 0.022, LATER = 0.076, RISING = 13 * 60
const STEPS = 20

export interface MorningHooks {
  /** The door has just fallen to. */
  clack(at: { x: number; y: number; z: number }): void
  /** Five seconds later you still have your back to it. */
  ask(): void
  /** You have turned round, and the light has reached the trees by the house. */
  thaw(): void
}

export function morning(li: Light, pl: Place, so: Sound, on: MorningHooks) {
  const ahead = new THREE.Vector3(), at = { x: 0, y: 0, z: HOUSE.front }
  let held = false, falling = false, since = -1, asked = false, seen = false, idle = 0, hint = 0, first = 0, last = 0, frame = 0, out = 0
  li.setSun(DAWN)
  /** 0..1: how far the first sun has come. */
  const gold = () => 0.6 * smooth(hint, 0, 1) + 0.4 * smooth(first, 0, 1)
  function sun() {
    last = out
    const later = smooth(out, 0, RISING)
    li.setSun(DAWN + HINT * smooth(hint, 0, 1) + FIRST * smooth(first, 0, 1) + LATER * later, gold() * (1 - 0.75 * later))
  }
  return {
    get gold() { return gold() }, get seen() { return seen }, get shut() { return since >= 0 },
    /** `steps` since the porch, `d` metres from the door, `free` when you are on your feet. */
    update(dt: number, cam: THREE.Camera, steps: number, d: number, free: boolean, still: boolean) {
      if (held) return
      out += dt; frame++
      ahead.set(0, 0, -1).applyQuaternion(cam.quaternion)
      const off = Math.atan2(HOUSE.x - cam.position.x, HOUSE.front - cam.position.z) - Math.atan2(ahead.x, ahead.z)
      const facing = free && d > 4 && Math.abs(Math.atan2(Math.sin(off), Math.cos(off))) < 0.6 && Math.abs(ahead.y) < 0.75
      if (since < 0 && !falling && (facing || (free && d > 6 && steps >= STEPS))) { falling = true; pl.open(0) }
      if (falling && !HOUSE.open) { falling = false; since = 0; at.y = HOUSE.floor + 1; so.shut(at); on.clack(at) }
      if (since >= 0) {
        since += dt
        if (facing) seen = true
        if (since > 5 && !seen && !asked && free) { asked = true; on.ask() }
      }
      // Whoever only stands on the porch and looks gets the sunrise as well.
      idle = still && steps < 3 ? idle + dt : 0
      if (idle > 24) seen = true
      const was = hint + first
      if (since >= 0 || idle > 18) hint = clamp(hint + dt / 6)
      if (seen) { if (first < 0.55 && first + dt / 8 >= 0.55) on.thaw(); first = clamp(first + dt / 8) }
      // The wood's shadow is drawn anew each time the sun moves: often while you can see it climb, else hardly ever.
      if (hint + first !== was ? frame % 3 === 0 : out - last > 2) sun()
    },
    /** For pictures: hold it here, 0 before anything has happened, 1 full first sun. */
    show(v: number) { held = true; hint = first = v; if (HOUSE.open) pl.open(0); sun() },
  }
}
