import * as THREE from 'three/webgpu'
import { clamp, damp, drift, smooth, spring, spring3 } from '@core/feel'
import type { Pointer } from '@core/pointer'
import { reducedMotion, type Stage } from '@core/stage'
import { EYE } from './dims.ts'
import type { Rail } from './rail.ts'

/**
 * Your own body, which is the whole controller. The pointer is where you are looking, but looking is done with a neck
 * and a back, and the back has someone on it. So position is free and speed is not.
 */
export interface You {
  /** Metres your right shoulder is away from its rest: what they feel. */
  shoulder: THREE.Vector3
  /** Metres your chest has moved, for the coat. */
  chest: THREE.Vector3
  /** How abruptly the shoulder is moving just now, 0 still .. 1 a proper jerk. Only what is your own doing. */
  rough: number
  /** The same, from the train, after your body has soaked up what it can. */
  jolted: number
  /** 0..1, chest full of air. */
  air: number
  /** Seconds you have been holding your breath. */
  held: number
  /** 1 from the moment you have to let it go, fading. */
  gasp: number
  gaze: THREE.Vector2
  /** Seconds since you last moved on purpose. */
  still: number
  /** 0..1 slow lean of attention into the picture. */
  drawn: number
  roll: number
  yaw: number
  pitch: number
  fov: number
  /** Weight arrives, or shifts. World push in m/s on the shoulder. */
  push(x: number, y: number, z: number): void
  /** Constant load on that shoulder, 0..1. */
  load: number
  /** The phone's own idea of how much it was moved, added to the pointer's. */
  phone: { rough: number; x: number; y: number; on: boolean }
  /** Extra turn towards them while something happens there. */
  drawTo: number
  /** 0..1, a glance down at your own arm. */
  glanceDown: number
  /** 0..1, turned round to look at them. */
  turn: number
  /** World: between the eyes of whoever you turn round to. */
  face: THREE.Vector3
  step(dt: number, t: number): void
  aim(camera: THREE.PerspectiveCamera): void
  on: { exhale: ((k: number) => void)[]; inhale: ((k: number) => void)[] }
}

export function you(st: Stage, p: Pointer, rail: Rail): You {
  const calm = reducedMotion ? 0.35 : 1
  const gx = spring(0, 0.85, 0.12), gy = spring(0, 0.85, 0.12)
  const torso = spring3(new THREE.Vector3(), 0.95, 0.42)
  const hit = spring3(new THREE.Vector3(), 1.9, 0.5)
  const sag = spring(0, 0.8, 0.2)
  const rollS = spring(0, 0.7, 0.25)
  const dip = spring(0, 2.1, 0.45)
  let phase = 0.4, draw = 0, touchX = 0, touchY = 0, was = new THREE.Vector2(), fresh = true, twitch = 0
  const wantX = { v: 0 }, wantY = { v: 0 }
  p.on('down', () => {
    if (p.type === 'touch') { was.copy(p.raw); touchX = wantX.v; touchY = wantY.v }
    // even deciding to press is a small movement of the arm they are lying on
    twitch = Math.max(twitch, 0.16)
  })
  window.addEventListener('keydown', (e) => { if (!e.repeat && !['KeyM', 'Escape', 'Tab', 'ShiftLeft', 'MetaLeft', 'ControlLeft', 'AltLeft'].includes(e.code)) twitch = Math.max(twitch, 0.22) })
  const y: You = {
    shoulder: new THREE.Vector3(), chest: new THREE.Vector3(), rough: 0, jolted: 0, air: 0, held: 0, gasp: 0, gaze: new THREE.Vector2(), still: 0, drawn: 0,
    roll: 0, yaw: 0, pitch: 0, fov: 56, load: 0, phone: { rough: 0, x: 0, y: 0, on: false }, drawTo: 0, glanceDown: 0, turn: 0, face: new THREE.Vector3(0.44, 1.2, -0.06),
    push(x, yy, z) { hit.velocity.x += x; hit.velocity.y += yy; hit.velocity.z += z; dip.velocity += yy * 1.1; rollS.velocity += yy * 1.6 },
    on: { exhale: [], inhale: [] },
    step(dt, t) {
      // --- where you want to look
      if (p.type === 'touch') {
        if (p.down) { wantX.v = clamp(touchX - (p.raw.x - was.x) * 0.8, -1, 1); wantY.v = clamp(touchY - (p.raw.y - was.y) * 0.8, -1, 1) }
      } else if (p.touched) { wantX.v = p.at.x * st.steer; wantY.v = p.at.y * st.steer }
      if (fresh) { fresh = false; gx.set(wantX.v); gy.set(wantY.v) }
      gx.target = wantX.v + y.phone.x; gy.target = wantY.v + y.phone.y
      // Alone you look about as anybody does. With a head on your shoulder the same look takes its time.
      gx.hz = gy.hz = 1.35 - 0.5 * y.load
      gx.step(dt); gy.step(dt)
      y.gaze.set(gx.value, gy.value)

      // --- how it felt: slow is free, and it costs more the faster it is
      const moving = p.type === 'touch' && !p.down ? 0 : p.speed
      const free = 0.2
      // A flick is over before a thumb has got far, so what there is of it counts for more.
      const jerk = Math.max(0, moving - free) * (p.type === 'touch' ? 1 + 2.5 * smooth(moving, 0.7, 1.4) : 1)
      twitch = damp(twitch, 0, 7, dt)
      y.rough = damp(y.rough, clamp(jerk * 0.7 + twitch + y.phone.rough + Math.abs(p.wheel) * 0.25, 0, 3), 16, dt)
      y.still = y.rough > 0.03 ? 0 : y.still + dt

      // --- breath. Hold to hold it; you can, for a while.
      const holding = p.down && p.held > 0.22 && y.gasp < 0.4
      if (holding) {
        y.held += dt
        if (y.held > 9) { y.gasp = 1; y.held = 0; for (const f of y.on.exhale) f(1) }
      } else {
        if (y.held > 1.5) { y.gasp = Math.max(y.gasp, clamp(y.held / 9) * 0.7); for (const f of y.on.exhale) f(clamp(y.held / 9)) }
        y.held = 0
      }
      y.gasp = damp(y.gasp, 0, 0.7, dt)
      const pace = (Math.PI * 2) / (3.9 - y.gasp * 1.7)
      const from = phase
      if (!holding) phase += dt * pace
      const cyc = phase % (Math.PI * 2), old = from % (Math.PI * 2)
      if (!holding && old < Math.PI * 0.5 && cyc >= Math.PI * 0.5) for (const f of y.on.exhale) f(0.3 + y.gasp * 0.5)
      if (!holding && old > cyc) for (const f of y.on.inhale) f(0.3 + y.gasp * 0.4)
      const deep = 1 + y.gasp * 1.6
      const lung = holding ? Math.sin(from) * 0.3 + 0.62 : Math.sin(phase) * deep
      y.air = damp(y.air, lung, holding ? 2.2 : 8, dt)

      // --- the train moves the seat, the seat moves you
      const soft = holding ? 0.55 : 1
      const counter = y.gaze.x
      torso.target.set(-rail.pull * 0.018 * soft + counter * 0.026 - y.turn * 0.07, 0, rail.curve * 0.016 * soft - Math.abs(counter) * 0.004)
      torso.step(dt); hit.step(dt)
      sag.target = y.load; sag.step(dt)
      rollS.target = -rail.pull * 0.016 * soft - y.load * 0.02 + counter * -0.012
      rollS.step(dt)
      dip.target = 0; dip.step(dt)
      const breathe = y.air * 0.0036 * (0.6 + 0.4 * calm)
      const s = y.shoulder
      s.set(
        torso.value.x + hit.value.x + drift(t * 0.21, 11) * 0.0011,
        torso.value.y + hit.value.y + breathe + (rail.bounce * 0.55 + rail.shiver * 0.16) * soft - sag.value * 0.011 + y.gaze.y * 0.004 + drift(t * 0.17, 12) * 0.0009,
        torso.value.z + hit.value.z + y.air * 0.0014 + drift(t * 0.19, 13) * 0.0011,
      )
      y.chest.set(s.x * 0.8, s.y * 0.75, s.z)
      // What of the train is left over once your body has given with it. Leaning slowly against a long pull helps.
      const fight = Math.abs(rail.pull + counter * 1.1) - Math.abs(rail.pull)
      const raw = Math.abs(rail.shiver) * 26 + Math.max(0, Math.abs(rail.pull) - 0.55 + clamp(fight, -0.5, 0.35)) * 0.22 + Math.max(0, Math.abs(rail.curve) - 0.42) * 0.2
      y.jolted = damp(y.jolted, raw * soft, raw > y.jolted ? 20 : 3, dt)

      // --- attention: stay and the picture comes a little closer by itself
      draw = damp(draw, smooth(y.still, 5, 26), 0.35, dt)
      y.drawn = draw
      const wide = st.camera.aspect
      const base = wide > 1.2 ? 56 : wide > 0.8 ? 60 : 70
      y.fov = base - draw * 7 * (0.7 + 0.3 * calm)
      // On a tall screen you have to turn to have them in the picture at all.
      const lean = wide > 1.2 ? 0.1 : wide > 0.8 ? 0.2 : 0.3
      const reach = wide > 1.2 ? 0.42 : 0.5
      // With nobody lying on it your neck goes further round that way.
      const far = y.gaze.x > 0 ? 0.3 * (1 - clamp(y.load)) : 0
      y.yaw = -Math.min(TURN, lean + y.gaze.x * (reach + far) + y.drawTo * 0.13 + y.glanceDown * 0.04) + drift(t * 0.13, 14) * 0.006 * calm
      y.pitch = -0.31 + y.gaze.y * (y.gaze.y > 0 ? 0.36 : 0.42) - y.drawTo * 0.03 - y.glanceDown * 0.2 * (1 - clamp(-y.gaze.y)) + drift(t * 0.16, 15) * 0.0045 * calm + breathe * 0.9
      y.roll = rollS.value * calm + drift(t * 0.11, 16) * 0.004 * calm
    },
    aim(cam) {
      const s = y.shoulder
      e.set(y.pitch + dip.value * 1.5 + rail.shiver * 0.35 * calm, y.yaw, y.roll)
      cam.position.copy(EYE)
      cam.position.x += s.x * 0.92 + y.gaze.x * 0.016
      cam.position.y += s.y * 0.8 + dip.value * 0.35
      cam.position.z += s.z * 0.9 - Math.max(0, -y.gaze.y) * 0.05
      let fov = y.fov
      const k = smooth(y.turn)
      if (k > 0) {
        // Nobody looks at a face from this near without leaning away from it first, and then it is all they see.
        const tall = cam.aspect < 0.8, close = tall ? 50 : cam.aspect < 1.2 ? 45 : 40
        fov += (close - fov) * k
        cam.position.x -= BACK.x * k; cam.position.y += BACK.y * k; cam.position.z += BACK.z * k
        // Their eyes a third from the top, and a little beside the middle, so that the window has room too.
        const half = Math.tan((fov * Math.PI) / 360)
        to.copy(y.face).sub(cam.position)
        const yaw = Math.atan2(-to.x, -to.z) + Math.atan(half * cam.aspect * (tall ? 0.02 : 0.13)) - y.gaze.x * 0.05
        const pitch = Math.atan2(to.y, Math.hypot(to.x, to.z)) - Math.atan(half * 0.5) + y.gaze.y * 0.04
        e.x += (pitch - e.x) * k; e.y += (yaw - e.y) * k
      }
      cam.quaternion.setFromEuler(e)
      if (Math.abs(cam.fov - fov) > 0.002) { cam.fov = fov; cam.updateProjectionMatrix() }
    },
  }
  return y
}
const e = new THREE.Euler(0, 0, 0, 'YXZ'), to = new THREE.Vector3()
/** How far you lean away to look at them: left, up and into the seat. */
const BACK = new THREE.Vector3(0.075, 0.012, 0.07)
/** As far round as you can look at somebody who sits against your arm. */
const TURN = 1.08
