// The camera is the head on top of the body, and nothing else moves it.
import * as THREE from 'three/webgpu'
import { damp, drift, spring } from '@core/feel'
import type { Pointer } from '@core/pointer'
import { reducedMotion, type Stage } from '@core/stage'
import type { Body } from './body.ts'

const UP = new THREE.Vector3(0, 1, 0)

export function eyes(st: Stage, p: Pointer, b: Body, fov: number) {
  const calm = reducedMotion ? 0.22 : 1
  const cam = st.camera
  const rest = new THREE.Vector3(), near = new THREE.Vector3()
  const gaze = new THREE.Vector3()
  const yaw = spring(0, 1.25)
  const pitch = spring(0, 1.25)
  const lookYaw = spring(0, 0.62, 0.1)
  const lookPitch = spring(-0.4, 0.8, 0.12)
  const nod = spring(0, 3.1, 0.52)
  const wide = spring(0, 2.6, 0.2)
  // what is left of a landing once it reaches the skull: a few shakes, gone in a fifth of a second
  const jar = spring(0, 11, 0.76)
  const sway = spring(0, 7.5, 0.7)
  // the trunk folds after the knees do, so the eyes go further down than the hips
  const sink = spring(0, 2.4, 0.75)
  // and what is left of a proper step: the whole head goes down with the weight and comes up again before the next one
  const heft = spring(0, 3.4, 0.35)
  const shift = spring(0, 2.6, 0.2)
  // The moment a foot is asked for, the weight goes to the other one. Every step alike, so that none of them gives itself away.
  b.onLift((foot) => { const away = foot ? 1 : -1; sway.velocity += 0.45 * away; shift.velocity -= 0.2 * away })
  b.onLand((c) => {
    if (!c.careful && Math.abs(c.surprise) < 0.05) heft.velocity += 0.2 + 0.62 * Math.min(1.2, c.speed)
    if (c.careful || Math.abs(c.surprise) < 0.05) return
    const hit = c.surprise > 0 ? 0.8 : Math.min(1.25, c.speed / 1.6)
    jar.velocity += hit * 1.9
    sway.velocity += hit * 0.75 * (c.foot ? 1 : -1)
  })
  const at = new THREE.Vector3()
  const e = new THREE.Euler(0, 0, 0, 'YXZ')
  let slow = 0
  let first = true
  const o = {
    /** World point the eyes drift to when the pointer rests. Set every frame. */
    gaze,
    /** Radians the pointer may add. Down is less: the gaze is already on the stairs, and below that is only your own lap. */
    yaw: 0.95, up: 0.62, down: 0.42,
    /** Somewhere the eyes are thrown for a moment, and how hard, 0..1. */
    snatch: new THREE.Vector3(), pull: 0,
    /** 0..1: how much of a smear the last fall left on the picture. */
    smear: 0,
    fov,
    /** Forward direction on the floor, for limbs. */
    heading: new THREE.Vector3(0, 0, -1),
    /** Where the chest points: shoulders follow the eyes most of the way round. */
    chest: new THREE.Vector3(0, 0, -1),
    eye: at,
    cut() { first = true },
    update(dt: number, t: number) {
      const D = b.head
      // Eyes and neck already take out most of a walk. They cannot take out a fall.
      if (first) slow = D.y
      const upset = b.missing || b.alarm > 0.55 ? 1 : 0
      slow = damp(slow, D.y, upset ? 9 : 5.5, dt)
      const keep = THREE.MathUtils.lerp(0.72, 1, upset) * calm
      const y = slow + (D.y - slow) * keep
      o.heading.set(-Math.sin(b.yaw), 0, -Math.cos(b.yaw))
      at.set(D.x, y + 0.075, D.z).addScaledVector(o.heading, 0.075)
      const breath = Math.sin(t * 1.5) * 0.0018 + Math.max(0, b.alarm - 0.2) * Math.sin(t * 5.2) * 0.0035
      sink.target = b.missing ? -0.09 * Math.min(1, b.air / 0.2) : 0
      sink.hz = b.missing ? 4 : 0.7
      sink.step(dt); jar.step(dt); sway.step(dt); heft.step(dt); shift.step(dt)
      at.y += breath + (sink.value + jar.value * 0.55 - heft.value) * calm
      at.x += Math.cos(b.yaw) * shift.value * calm
      at.z -= Math.sin(b.yaw) * shift.value * calm
      at.x += drift(t * 0.29, 1) * 0.004 * calm
      at.y += drift(t * 0.25, 2) * 0.003 * calm

      rest.copy(gaze).sub(at)
      if (o.pull > 0.001) {
        // as directions, because the hand is near and the floor is far
        rest.normalize().lerp(near.copy(o.snatch).sub(at).normalize(), o.pull)
      }
      lookYaw.hz = THREE.MathUtils.lerp(0.62, 2, o.pull * 1.6 > 1 ? 1 : o.pull * 1.6)
      lookPitch.hz = THREE.MathUtils.lerp(0.8, 2, o.pull * 1.6 > 1 ? 1 : o.pull * 1.6)
      const wantYaw = Math.atan2(-rest.x, -rest.z)
      const wantPitch = Math.atan2(rest.y, Math.hypot(rest.x, rest.z))
      if (first) { lookYaw.set(wantYaw); lookPitch.set(wantPitch) }
      lookYaw.target = lookYaw.value + Math.atan2(Math.sin(wantYaw - lookYaw.value), Math.cos(wantYaw - lookYaw.value))
      lookPitch.target = wantPitch
      // in a fall nobody is choosing where to look
      if (!b.missing) { lookYaw.step(dt); lookPitch.step(dt) }
      yaw.target = -p.at.x * o.yaw * st.steer
      pitch.target = p.at.y * (p.at.y < 0 ? o.down : o.up) * st.steer
      yaw.step(dt)
      pitch.step(dt)
      nod.target = -(b.lean - 0.035) * 0.8 * calm
      // the skull is heavy: a jolt upward throws the chin down
      nod.velocity -= THREE.MathUtils.clamp(D.ay - 6, 0, 40) * 0.052 * dt * 10 * calm
      nod.step(dt)
      wide.target = b.missing ? 1 : 0
      wide.hz = b.missing ? 2.2 : 1.2
      wide.step(dt)
      o.smear = reducedMotion ? 0 : wide.value

      cam.position.copy(at)
      e.set(
        THREE.MathUtils.clamp(lookPitch.value + pitch.value + nod.value + drift(t * 0.21, 3) * 0.006 * calm + breath * 0.5 - (jar.value * 0.5 + heft.value * 0.85) * calm, -1.35, 1.2),
        lookYaw.value + yaw.value + drift(t * 0.17, 5) * 0.007 * calm,
        (b.roll + sway.value) * calm + drift(t * 0.15, 7) * 0.004 * calm,
      )
      cam.quaternion.setFromEuler(e)
      const turn = b.yaw + Math.atan2(Math.sin(e.y - b.yaw), Math.cos(e.y - b.yaw)) * 0.75
      o.chest.set(-Math.sin(turn), 0, -Math.cos(turn))
      cam.up.copy(UP)
      const f = o.fov * (1 + wide.value * 0.13 * calm)
      if (Math.abs(cam.fov - f) > 0.002) { cam.fov = f; cam.updateProjectionMatrix() }
      cam.updateMatrixWorld()
      first = false
    },
  }
  return o
}
export type Eyes = ReturnType<typeof eyes>
