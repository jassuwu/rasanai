// Somebody standing in the dark: a slow neck, a breath, careful feet.
import * as THREE from 'three/webgpu'
import { clamp, damp, drift, spring } from '@core/feel'
import { reducedMotion } from '@core/stage'
import { HALF } from './age'

export interface Block { x: number; z: number; w: number; d: number }

export function body(camera: THREE.PerspectiveCamera) {
  const yaw = spring(0, 1.5)
  const pitch = spring(0, 1.7)
  const roll = spring(0, 1.1)
  const fov = spring(camera.fov, 0.9)
  const kick = { p: spring(0, 3.2, 0.5), y: spring(0, 3.2, 0.5), z: spring(0, 2.6, 0.45) }
  const e = new THREE.Euler(0, 0, 0, 'YXZ')
  const calm = reducedMotion ? 0.25 : 1
  let speed = 0
  let stride = 0
  let lean = 0
  const b = {
    x: 0.35, z: 2.05, turn: 0.1, tall: 1.5,
    /** What the pointer asks of the neck, on top of `turn`. */
    lookYaw: 0, lookPitch: 0,
    fov: camera.fov, sway: 1,
    walk: 0,
    blocks: [] as Block[],
    /** 0..1, over something you do not want your face in. */
    over: 0,
    kick,
    onStep: null as null | ((x: number, z: number, r: number, left: boolean) => void),
    get yaw() { return yaw.value },
    get pitch() { return pitch.value },
    get speed() { return speed },
    /** 0..1, how far you are bent over whatever stopped you. */
    get lean() { return lean },
    cut() { yaw.set(b.turn + b.lookYaw); pitch.set(b.lookPitch) },
    update(dt: number, t: number) {
      yaw.target = b.turn + b.lookYaw
      pitch.target = b.lookPitch
      yaw.step(dt); pitch.step(dt)
      fov.target = b.fov
      fov.step(dt)
      kick.p.step(dt); kick.y.step(dt); kick.z.step(dt)
      speed = damp(speed, b.walk, b.walk > speed ? 2.4 : 6, dt)
      let stopped = 0
      if (Math.abs(speed) > 0.01 && dt > 0) {
        const s = speed * dt
        let x = b.x - Math.sin(yaw.value) * s
        let z = b.z - Math.cos(yaw.value) * s
        x = clamp(x, -HALF.x + 0.34, HALF.x - 0.34)
        z = clamp(z, -HALF.z + 0.34, HALF.z - 0.34)
        // slide along furniture instead of stopping at it
        for (const k of b.blocks) {
          const dx = x - k.x, dz = z - k.z, ox = k.w / 2 + 0.2 - Math.abs(dx), oz = k.d / 2 + 0.2 - Math.abs(dz)
          if (ox > 0 && oz > 0) { if (ox < oz) x += Math.sign(dx) * ox; else z += Math.sign(dz) * oz }
        }
        const went = Math.hypot(x - b.x, z - b.z)
        if (b.walk > 0.2) stopped = clamp(1.25 - (went / Math.abs(s)) * 1.5)
        b.x = x
        b.z = z
        const before = Math.floor(stride)
        stride += went / 0.43
        if (Math.floor(stride) !== before) {
          const left = Math.floor(stride) % 2 === 0
          const side = left ? -0.075 : 0.075
          b.onStep?.(x + Math.cos(yaw.value) * side, z - Math.sin(yaw.value) * side, yaw.value, left)
        }
      }
      // stopped by something and still wanting to go on: bend over it
      lean = damp(lean, stopped * clamp(speed / 0.4), stopped ? 2 : 2.6, dt)
      const ahead = lean * (0.3 - 0.17 * b.over)
      const gait = Math.sin(stride * Math.PI * 2 * 0.5)
      const lift = Math.abs(Math.sin(stride * Math.PI))
      const s = b.sway * calm
      const amount = clamp(speed / 0.6) * calm
      roll.target = -gait * 0.006 * amount
      roll.step(dt)
      const breath = Math.sin(t * 1.35) * 0.0022 * s
      camera.position.set(
        b.x + Math.cos(yaw.value) * (gait * 0.012 * amount + drift(t * 0.29, 1) * 0.005 * s) + Math.sin(yaw.value) * (kick.z.value - ahead),
        b.tall + breath + (lift - 0.5) * 0.014 * amount + drift(t * 0.23, 2) * 0.003 * s + kick.y.value - lean * 0.15,
        b.z - Math.sin(yaw.value) * (gait * 0.012 * amount) + Math.cos(yaw.value) * (kick.z.value - ahead),
      )
      e.set(pitch.value + kick.p.value + breath * 0.7 + drift(t * 0.21, 3) * 0.0045 * s, yaw.value + drift(t * 0.17, 5) * 0.006 * s, roll.value + drift(t * 0.15, 7) * 0.003 * s)
      camera.quaternion.setFromEuler(e)
      if (Math.abs(camera.fov - fov.value) > 0.0005) { camera.fov = fov.value; camera.updateProjectionMatrix() }
      camera.updateMatrixWorld()
    },
  }
  return b
}
export type Body = ReturnType<typeof body>
