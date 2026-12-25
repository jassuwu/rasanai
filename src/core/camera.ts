import { Euler, Quaternion, Vector3 } from 'three/webgpu'
import { drift, spring, spring3 } from './feel.ts'
import type { Pointer } from './pointer.ts'
import { reducedMotion, type Stage } from './stage.ts'

/** A head on a neck: it looks where the pointer goes, late and heavy, and it never stops breathing. */
export interface Head {
  /** Where the eyes are and what they face when the pointer is centred. Animate these freely. */
  eye: Vector3
  target: Vector3
  /** Radians the pointer may turn the head. */
  yaw: number
  pitch: number
  /** 0 off, 1 seated person, 2 standing and tired. */
  sway: number
  roll: number
  fov: number
  /** How fast the head follows the pointer, in turns a second. 1.3 is there in half a second. Rooms you look around in want 2. */
  quick: number
  /** Metres the eyes shift with the pointer: parallax, the cheapest depth cue there is. */
  lean: number
  nudge(x: number, y: number, z: number): void
  shake(amount: number): void
  /** Jump there now instead of travelling. */
  cut(): void
  /** Turn this off while a drag means something else. */
  follow: number
}

export function head(stage: Stage, pointer: Pointer | null, o: Partial<Omit<Head, 'nudge' | 'shake' | 'cut'>> & { eye: Vector3; target: Vector3 }): Head {
  const yaw = spring(0, o.quick ?? 1.3)
  const pitch = spring(0, o.quick ?? 1.3)
  const eye = spring3(o.eye, 1.1)
  const target = spring3(o.target, 1.1)
  const fov = spring(o.fov ?? stage.camera.fov, 0.8)
  const roll = spring(0, 0.7)
  const kick = spring3(new Vector3(), 2.4, 0.55)
  const q = new Quaternion()
  const e = new Euler(0, 0, 0, 'YXZ')
  const right = new Vector3()
  const up = new Vector3()
  let trauma = 0
  const calm = reducedMotion ? 0.25 : 1
  const h: Head = {
    eye: o.eye, target: o.target, yaw: o.yaw ?? 0.35, pitch: o.pitch ?? 0.2, sway: o.sway ?? 1, roll: o.roll ?? 0, fov: o.fov ?? stage.camera.fov,
    lean: o.lean ?? 0.03, quick: o.quick ?? 1.3, follow: o.follow ?? 1,
    nudge(x, y, z) { kick.velocity.x += x; kick.velocity.y += y; kick.velocity.z += z },
    shake(a) { trauma = Math.min(1, trauma + a) },
    cut() { eye.set(h.eye); target.set(h.target); fov.set(h.fov); roll.set(h.roll) },
  }
  stage.tick((dt, t) => {
    const px = pointer ? pointer.at.x * h.follow * stage.steer : 0
    const py = pointer ? pointer.at.y * h.follow * stage.steer : 0
    yaw.target = -px * h.yaw
    pitch.target = py * h.pitch
    yaw.hz = pitch.hz = h.quick
    yaw.step(dt)
    pitch.step(dt)
    eye.target.copy(h.eye)
    target.target.copy(h.target)
    eye.step(dt)
    target.step(dt)
    fov.target = h.fov
    roll.target = h.roll
    fov.step(dt)
    roll.step(dt)
    kick.step(dt)
    trauma = Math.max(0, trauma - dt * 1.4)
    const s = h.sway * calm
    const j = trauma * trauma * calm
    const cam = stage.camera
    cam.position.copy(eye.value)
    cam.up.set(0, 1, 0)
    cam.lookAt(target.value)
    right.set(1, 0, 0).applyQuaternion(cam.quaternion)
    up.set(0, 1, 0).applyQuaternion(cam.quaternion)
    const breath = Math.sin(t * 1.45) * 0.0016 * s
    cam.position.addScaledVector(right, -yaw.value * (h.lean / Math.max(0.05, h.yaw)) + drift(t * 0.31, 1) * 0.004 * s)
    cam.position.addScaledVector(up, breath + drift(t * 0.27, 2) * 0.003 * s)
    cam.position.add(kick.value)
    e.set(
      pitch.value + drift(t * 0.23, 3) * 0.0045 * s + breath * 0.8 + drift(t * 19, 4) * 0.03 * j,
      yaw.value + drift(t * 0.19, 5) * 0.006 * s + drift(t * 17, 6) * 0.03 * j,
      roll.value + drift(t * 0.17, 7) * 0.003 * s + drift(t * 15, 8) * 0.02 * j,
    )
    cam.quaternion.multiply(q.setFromEuler(e))
    if (Math.abs(cam.fov - fov.value) > 0.001) { cam.fov = fov.value; cam.updateProjectionMatrix() }
  }, 90)
  h.cut()
  return h
}
