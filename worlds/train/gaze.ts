import { Euler, Vector3 } from 'three/webgpu'
import { clamp, damp, drift, smooth, spring } from '@core/feel'
import type { Pointer } from '@core/pointer'
import { reducedMotion, type Stage } from '@core/stage'
import { EYE } from './plan.ts'

/** Tall screens see less to the side, so they see more in all. Degrees, for a width over height. */
export const wide = (a: number) => (a > 1.35 ? 42 : a > 0.9 ? 42 + (1.35 - a) * 28 : 55 + (0.9 - a) * 14)

/**
 * The visitor's head. Most of the time it looks up the line and lets things pass. When somebody answers, it does what
 * eyes do at a railway: it takes hold of that one face and turns with it, and for half a second the train stands still.
 */
export function gaze(st: Stage, p: Pointer) {
  const calm = reducedMotion ? 0.25 : 1
  const yaw = spring(0.47, 0.42), pitch = spring(0.03, 0.42)
  const mx = spring(0, 1.15), my = spring(0, 1.15)
  const hold = spring(0, 1.7), fov = spring(42, 0.9)
  const kx = spring(0, 2.1, 0.5), ky = spring(0, 2.6, 0.5), kr = spring(0, 1.6, 0.55), kz = spring(0, 1.4, 0.4)
  const e = new Euler(0, 0, 0, 'YXZ')
  let target: (() => Vector3 | null) | null = null
  const last = new Vector3()
  let lockYaw = 0, lockPitch = 0
  let rough = 0
  const g = {
    /** Where the head wants to be when nothing asks for it. */
    yaw: 0.47, pitch: 0.03, fov: 42,
    /** Degrees the eye narrows by when it has hold of somebody. */
    zoom: 18,
    /** Radians a face is kept to the left of its usual place, clear of the visitor's own hand. */
    beside: 0,
    /** 0..1, how much the pointer turns the head. A waving hand must not: then the head goes back to `keep` and stays. */
    follow: 1,
    keep: { x: 0, y: 0 } as { readonly x: number; readonly y: number },
    /** 0..1, how much the air is shaking the visitor. */
    buffet: 0,
    get holding() { return hold.value },
    /** Follow whatever this returns until it returns null. */
    take(f: () => Vector3 | null) { target = f },
    kick(x: number, y: number, roll: number, back = 0) { kx.kick(x * calm); ky.kick(y * calm); kr.kick(roll * calm); kz.kick(back * calm) },
    wide: 42,
    /** Where it rests. On a tall screen a little nearer the sun, or the sun would hang just outside. */
    home: 0.47,
  }
  st.resize((w, h) => { const a = w / h; g.wide = wide(a); g.home = 0.47 - clamp(1 - a, 0, 0.6) * 0.26 })
  let follow = 1
  st.tick((dt, t) => {
    follow = damp(follow, g.follow, g.follow < follow ? 14 : 4, dt)
    const loose = 1 - Math.exp(-dt * 40 * follow * follow), firm = 1 - Math.exp(-dt * 6 * (1 - follow))
    // An arrow that is held looks that way. Left and right in turn is a wave.
    const aside = ((p.keys.has('ArrowRight') ? 1 : 0) - (p.keys.has('ArrowLeft') ? 1 : 0)) * 0.9
    // While the title is up the hand is on its way to the button, not looking round.
    const to = (at: { readonly x: number; readonly y: number }, more: number, k: number) => {
      mx.target += (-clamp(at.x + more, -1, 1) * 0.58 * st.steer - mx.target) * k
      my.target += (at.y * 0.2 * st.steer - my.target) * k
    }
    to(p.at, aside, loose); to(g.keep, 0, firm)
    yaw.target = g.yaw; pitch.target = g.pitch
    yaw.step(dt); pitch.step(dt); mx.step(dt); my.step(dt)
    let free = clamp(yaw.value + mx.value, -0.95, 1.38), up = clamp(pitch.value + my.value, -0.42, 0.42)

    const at = target?.() ?? null
    if (at) {
      last.copy(at)
      const a = Math.atan2(-at.x, -at.z), b = Math.atan2(at.y - EYE, Math.hypot(at.x, at.z))
      // Held almost still, a little left of the middle: the face has to be sharp for the half second it is there.
      lockYaw = a - clamp(a * 0.06, -0.06, 0.06) + 0.035 - g.beside
      lockPitch = b * 0.72 + 0.02
    } else target = null
    hold.target = at ? (reducedMotion ? 0.3 : 1) : 0
    // A head turns to somebody, it is not pulled; and it is slower still to give them up.
    hold.hz = at ? 1.1 : 0.5
    const k = smooth(clamp(hold.step(dt)))
    free += (lockYaw - free) * k
    up += (lockPitch - up) * k
    fov.target = g.fov + (g.wide - 42) - (reducedMotion ? 3 : g.zoom) * (at ? 1 : 0)
    fov.hz = at ? 1.1 : 0.5
    fov.step(dt); kx.step(dt); ky.step(dt); kr.step(dt); kz.step(dt)

    rough = damp(rough, g.buffet, 6, dt)
    const j = rough * rough * calm
    const breath = Math.sin(t * 1.45)
    const cam = st.camera
    cam.position.set(
      drift(t * 0.31, 1) * 0.006 * calm - Math.sin(free - 0.47) * 0.05 + kx.value * 0.4 + drift(t * 7, 12) * 0.006 * j,
      EYE + breath * 0.0022 * calm + drift(t * 0.27, 2) * 0.004 * calm + ky.value * 0.3 + drift(t * 9, 13) * 0.004 * j,
      kz.value,
    )
    e.set(
      up + drift(t * 0.23, 3) * 0.005 * calm + breath * 0.0012 * calm + ky.value + drift(t * 11, 14) * 0.0036 * j,
      free + drift(t * 0.19, 5) * 0.007 * calm + kx.value + drift(t * 10, 15) * 0.0036 * j,
      drift(t * 0.17, 7) * 0.004 * calm + kr.value + drift(t * 8, 16) * 0.004 * j,
    )
    cam.quaternion.setFromEuler(e)
    if (Math.abs(cam.fov - fov.value) > 0.002) { cam.fov = fov.value; cam.updateProjectionMatrix() }
    cam.updateMatrixWorld()
  }, 90)
  return g
}
export type Gaze = ReturnType<typeof gaze>
