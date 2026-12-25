// Inside, for as long as it takes to lift a latch. Warm lamp, cold window, and then the door.
import * as THREE from 'three/webgpu'
import { clamp, drift, smooth, spring } from '@core/feel'
import type { Pointer } from '@core/pointer'
import { coarse, type Stage } from '@core/stage'
import { PORCH } from './land.ts'
import type { Place } from './place.ts'
import type { Sound } from './sound.ts'
import { neckFor, pitchFor } from './walk.ts'

/** Where your eyes are when the walk takes over. */
export const OUT = 48.85

export function arrive(st: Stage, p: Pointer, pl: Place, so: Sound, o: { out(yaw: number, pitch: number, moved: boolean): void }) {
  const cam = st.camera, eul = new THREE.Euler(0, 0, 0, 'YXZ')
  // It ends just past the frame, at walking pace: the last step across the boards is already your own.
  const from = 50.95, to = OUT, WALK = 1.55, PACE = 1.02, EASE = 0.85, STEPS = 3
  const head = { yaw: spring(0, 1.8, 0.02), pitch: spring(0, 1.8, 0.02) }
  // The button that opens the door is low on the left. Your eyes only follow the pointer once it has left that spot.
  const rest = new THREE.Vector2()
  let moved = false
  let at = -1, latched = false, opened = false, step = 0, done = false, last = 0
  return {
    get done() { return done },
    begin() { at = 0; rest.copy(p.raw) },
    skip() { at = 99; pl.open(1.82) },
    update(dt: number, t: number) {
      if (done) return
      // Whoever is in a hurry gets out sooner.
      if (at >= 0) at += dt * (p.keys.has('KeyW') || p.keys.has('ArrowUp') || (p.down && at > 0.8) ? 1.45 : 1)
      if (at > 0.12 && !latched) { latched = true; so.latch() }
      if (at > 0.5 && !opened) { opened = true; pl.open(1.82); so.outside(1) }
      const turning = Math.abs(pl.door.value - last) / Math.max(dt, 1e-3)
      last = pl.door.value
      so.creak(at > 0.5 && at < 4 ? turning : 0)
      const w = Math.max(0, at - WALK), k = clamp((PACE * (w < EASE ? (w * w) / (2 * EASE) : w - EASE / 2)) / (from - to)), stride = k * STEPS
      if (Math.floor(stride + 0.25) > step) { step++; so.touch(step % 2, 0.55, 1) }
      const bob = smooth(k, 0, 0.1), s = stride * Math.PI
      cam.position.set(0.06 * (1 - k) + Math.sin(s) * 0.018 * bob + drift(t * 0.3, 1) * 0.004, PORCH.y + 1.605 - Math.abs(Math.sin(s)) * -0.022 * bob - 0.02 * bob + drift(t * 0.27, 2) * 0.003, from + (to - from) * k)
      const look = smooth(at, 0.1, 1.4)
      if (at >= 0 && !moved && p.raw.distanceTo(rest) > 0.02) moved = true
      // You can look about from the first moment, a little through the door and freely once you are through it.
      const free = 0.3 + 0.7 * smooth(k, 0.1, 0.8), mine = moved && !coarse
      head.yaw.target = mine ? neckFor(p.at.x) * free : 0; head.pitch.target = mine ? pitchFor(p.at.y) * free * (0.35 + 0.65 * k) : 0
      head.yaw.step(dt); head.pitch.step(dt)
      eul.set(head.pitch.value - 0.035 * (1 - look) - 0.05 * Math.sin(k * Math.PI) + drift(t * 0.23, 3) * 0.004, head.yaw.value + 0.02 * (1 - look) + drift(t * 0.19, 5) * 0.005 + 0.1 * smooth(k, 0.3, 1), Math.sin(s) * 0.006 * bob)
      cam.quaternion.setFromEuler(eul)
      cam.updateMatrixWorld()
      if (k >= 1) { done = true; so.creak(0); o.out(eul.y, eul.x, moved) }
    },
  }
}
