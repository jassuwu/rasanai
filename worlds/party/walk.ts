import * as THREE from 'three/webgpu'
import { clamp, damp, smooth, spring, spring3 } from '@core/feel'
import type { Head } from '@core/camera'
import { reducedMotion } from '@core/stage'
import { ROOM } from './plan'
import { OUT } from './beyond'

export type Spot = 'mid' | 'door' | 'sink' | 'bath' | 'read' | 'out'
interface Place { eye: [number, number, number]; look: [number, number, number]; fov: number; sway: number }
export const SPOTS: Record<Spot, Place> = {
  mid: { eye: [0.1, 1.44, 0.66], look: [-0.03, 0.9, -1.35], fov: 52, sway: 1.1 },
  door: { eye: [0.2, 1.48, -0.6], look: [0.38, 1.23, -1.35], fov: 54, sway: 1.1 },
  sink: { eye: [-0.45, 1.5, -0.5], look: [-0.49, 1.225, -1.35], fov: 61, sway: 0.9 },
  bath: { eye: [0.02, 1.02, 0.6], look: [-0.06, 0.86, -1.35], fov: 47, sway: 0.7 },
  read: { eye: [0.4, 1.45, -0.86], look: [0.45, 1.4, -1.35], fov: 40, sway: 0.7 },
  out: { eye: [0.6, 1.5, -2.2], look: [0.66, 1.38, -5.4], fov: 54, sway: 1.5 },
}

/** Where you stand and which way you face. Bodies start slowly, carry on a little, and put a foot down to stop. */
export function walker(h: Head, onStep: (hard: number, wood: boolean) => void) {
  const eye = spring3(new THREE.Vector3(...SPOTS.mid.eye), 0.62), yaw = spring(0, 0.8), pitch = spring(0, 0.9), fov = spring(SPOTS.mid.fov, 0.6)
  let spot: Spot = 'mid', turn = 0, tilt = 0, nod = 0, lean = 0, wander = 0, aside = 0, sinceStep = 0, foot = 1
  const dir = (p: Place) => { const x = p.look[0] - p.eye[0], y = p.look[1] - p.eye[1], z = p.look[2] - p.eye[2]; return { yaw: Math.atan2(-x, -z), pitch: Math.atan2(y, Math.hypot(x, z)) } }
  const start = dir(SPOTS.mid); yaw.set(start.yaw); pitch.set(start.pitch)
  let readAt: THREE.Vector3 | null = null, toLift = 0, toHurry = 1
  const last = eye.value.clone()
  const w = {
    get spot() { return spot },
    get turn() { return turn }, get yaw() { return yaw.value },
    eye: eye.value, speed: 0,
    /** How far the door has swung, in radians. You lean over to look through a crack, and step back from a wide one. */
    swing: 0,
    /** Radians your head goes down to look at what your hands are doing, or up. */
    nod: 0,
    /** Metres you lean in to reach something. */
    lean: 0,
    /** 0 .. 1: you are holding your breath, and nothing sways. */
    hush: 0,
    /** Metres your shoulders have come down. */
    sink: 0,
    /** Which way somebody else would like you to look, in radians, or nobody. */
    toward: null as number | null,
    go(to: Spot, at?: THREE.Vector3) {
      readAt = to === 'read' ? at?.clone() ?? null : null
      if (to === spot && to !== 'read') { turn = 0; tilt = 0; return }
      spot = to; turn = 0; tilt = 0
      // turn the short way round
      const a = dir(SPOTS[to]).yaw; while (a - yaw.value > Math.PI) yaw.value += Math.PI * 2; while (a - yaw.value < -Math.PI) yaw.value -= Math.PI * 2
    },
    /** Turns you to somebody at x,z, and `lift` radians up. */
    face(x: number, z: number, lift: number, hurry: number) { w.toward = Math.atan2(eye.value.x - x, eye.value.z - z); toLift = lift; toHurry = hurry },
    look(dx: number, dy: number) { turn += dx; tilt = clamp(tilt + dy, -0.95, 0.75); if (spot !== 'out') turn = clamp(turn, -3.6, 3.6) },
    /** Radians further round, taken slowly. `null` stays where you have got to. */
    peer(to: number | null) { aside = reducedMotion ? 0 : to ?? wander },
    /** Slides you along inside the party without leaving the floor. */
    drift(x: number, z: number) { if (spot === 'out') { SPOTS.out.eye[0] = clamp(SPOTS.out.eye[0] + x, OUT.x0 + 0.5, OUT.x1 - 0.5); SPOTS.out.eye[2] = clamp(SPOTS.out.eye[2] + z, OUT.z0 + 1.4, ROOM.z0 - 0.65) } },
    cut() { const p = SPOTS[spot]; eye.set(new THREE.Vector3(...p.eye)); const d = dir(p); yaw.set(d.yaw + turn); pitch.set(d.pitch + tilt); fov.set(p.fov); last.copy(eye.value) },
    step(dt: number, beat: number) {
      const p = SPOTS[spot], d = dir(p)
      eye.target.set(...p.eye); if (spot === 'door') { const peek = smooth(w.swing, 0.02, 0.2) * (1 - 0.45 * smooth(w.swing, 0.5, 1.2)), back = Math.sin(Math.min(w.swing, 1.57)); eye.target.x -= 0.27 * peek; eye.target.z += 0.2 * back; eye.target.y += 0.03 * peek; d.pitch += 0.19 * smooth(w.swing, 0.25, 1) }
      if (spot === 'out' && innerWidth < innerHeight) eye.target.z = Math.min(eye.target.z + 0.25, ROOM.z0 - 0.6)
      if (readAt && spot === 'read') { eye.target.set(clamp(readAt.x - 0.02, -0.9, 0.95), readAt.y + 0.05, Math.max(readAt.z + 0.36, -1.1)); d.yaw = 0; d.pitch = -0.12 }
      if (w.toward !== null) { const q = w.toward - d.yaw - turn - wander; turn = damp(turn, turn + Math.atan2(Math.sin(q), Math.cos(q)), toHurry * 1.6, dt); tilt = damp(tilt, toLift - d.pitch, toHurry * 1.6, dt) }
      eye.hz = spot === 'out' ? 0.42 : 0.62
      eye.step(dt)
      nod = damp(nod, w.nod, 3.5, dt); lean = damp(lean, w.lean, 4, dt)
      wander = damp(wander, aside, 0.9, dt); yaw.target = d.yaw + turn + wander; pitch.target = clamp(d.pitch + tilt + nod, -1.3, 1.1); yaw.step(dt); pitch.step(dt)
      fov.target = p.fov * (innerWidth < innerHeight ? 1.32 : 1); fov.step(dt)
      const moved = Math.hypot(eye.value.x - last.x, eye.value.z - last.z); w.speed = damp(w.speed, moved / Math.max(dt, 1e-4), 10, dt); last.copy(eye.value)
      sinceStep += moved
      if (sinceStep > 0.52 || (sinceStep > 0.24 && w.speed < 0.12)) { onStep(clamp(w.speed * 0.9, 0.25, 1), eye.value.z < ROOM.z0 - 0.05); h.nudge(0.012 * foot, -0.055 * clamp(w.speed), 0); foot = -foot; sinceStep = 0 }
      if (w.speed < 0.02) sinceStep = Math.min(sinceStep, 0.1)
      h.eye.copy(eye.value); h.eye.z -= lean; h.eye.y -= lean * 0.25 + w.sink
      // out there you cannot help it: your knees know where one is
      if (spot === 'out' && !reducedMotion) { const b = beat % 1; h.eye.y -= 0.014 * Math.pow(1 - b, 2) * clamp(1 - w.speed); h.eye.x += Math.sin(beat * Math.PI * 0.5) * 0.012 }
      const c = Math.cos(pitch.value)
      h.target.set(h.eye.x - Math.sin(yaw.value) * c, h.eye.y + Math.sin(pitch.value), h.eye.z - Math.cos(yaw.value) * c)
      h.fov = fov.value; h.sway = p.sway * (1 - 0.94 * w.hush)
      h.cut()
    },
  }
  return w
}
export type Walker = ReturnType<typeof walker>
