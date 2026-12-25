import { PerspectiveCamera, Vector3 } from 'three/webgpu'
import type { Head } from '@core/camera'
import type { Pointer } from '@core/pointer'
import { clamp, damp, lerp, smooth } from '@core/feel'
import { reducedMotion } from '@core/stage'
import { PITCH } from './street.ts'

/** Where you are: 0 is kneeling at the wet slab, n is standing over the slab of n days ago. */
export function rig(h: Head, p: Pointer, o: { last: number; camera: { aspect: number; fov: number }; steer(): number }) {
  let at = 0, goal = 0, speed = 0, stride = 0, wake = 0, kneel = 1, up = 1, idle = 9, steady = 0
  /** Where on the slab the body leans to. It follows the hand between strokes and holds still during one. */
  const lean = new Vector3(0, 0, 0)
  /** The view as it will be once the head is down over the work. */
  const bent = new PerspectiveCamera(40, 1, 0.03, 10)
  const r = {
    get at() { return at },
    get goal() { return goal },
    get kneel() { return kneel },
    get walking() { return Math.abs(speed) > 0.05 },
    /** Before anyone has come in: low, back, looking down the street. */
    away: 1,
    /** Where the tool is, and whether it is in the concrete. */
    reach: new Vector3(),
    working: 0,
    /** 0 bent close over the work .. 1 sitting back on your heels. */
    get up() { return up },
    /** Seconds since the head came to rest over the work. */
    get steady() { return steady },
    /** They have made something, so they sit back to look at it sooner. */
    proud: false,
    bent,
    locked: false,
    go(n: number) { goal = clamp(n, 0, o.last) },
    onStep: null as null | ((hard: number, x: number, z: number) => void),
    tick(dt: number) {
      if (!r.locked) {
        const k = p.keys
        const push = (k.has('ArrowUp') || k.has('KeyW') ? 1 : 0) - (k.has('ArrowDown') || k.has('KeyS') ? 1 : 0)
        goal += push * dt * 1.5 + clamp(p.wheel, -3, 3) * 0.32
        if (push || p.wheel) wake = 0.5
        wake -= dt
        goal = clamp(goal, 0, o.last)
        // People stop in front of a slab, not between two.
        if (wake < 0 && Math.abs(goal - at) < 0.7) goal = damp(goal, Math.round(goal), 3, dt)
      }
      const want = clamp((goal - at) * 1.9, -2.1, 2.1)
      speed = damp(speed, want, 3.2, dt)
      at = clamp(at + speed * dt, 0, o.last)
      kneel = 1 - smooth(at, 0.02, 0.5)
      const tall = o.camera.aspect < 0.9 ? 1 : 0
      // Round the wet slab by the verge, then back on to the concrete.
      const round = smooth(at, 0.05, 0.45) * (1 - smooth(at, 0.85, 1.25))

      const busy = r.working > 0.5
      idle = p.down || p.still < 0.4 ? 0 : idle + dt
      const back = !busy && (!p.touched || idle > (r.proud ? 4.6 : 7) || r.away > 0.2)
      up = damp(up, back ? 1 : 0, back ? 1.7 : busy ? 4 : 2.6, dt)
      steady = up < 0.03 && r.away <= 0 ? steady + dt : 0
      if (busy) {
        // A long line pulls you along only when it runs out of view.
        const ex = p.at.x, ey = p.at.y, edge = (v: number) => Math.sign(v) * smooth(Math.abs(v), 0.7, 1)
        lean.x = clamp(lean.x + edge(ex) * dt * 0.3, -0.42, 0.42)
        lean.z = clamp(lean.z - edge(ey) * dt * 0.3, -0.46, 0.4)
      } else {
        const k = 1.9 * (1 - up * 0.7)
        lean.x = damp(lean.x, clamp(r.reach.x * 0.56, -0.42, 0.42) * o.steer(), k, dt)
        lean.z = damp(lean.z, clamp(r.reach.z * 0.6 + 0.03 + Math.min(0, r.reach.z + 0.66) * 0.9, -0.62, 0.4) * o.steer(), k, dt)
      }
      if (steady < 1) {
        bent.fov = 40 + tall * 20; bent.aspect = o.camera.aspect; bent.updateProjectionMatrix()
        bent.position.set(lean.x, 0.5, 0.62 + lean.z); bent.lookAt(lean.x, 0, lean.z - 0.04); bent.updateMatrixWorld()
      }
      const bx = lean.x * (1 - up * 0.45), bz = lean.z * (1 - up * 0.45)
      const z = at < 1 ? lerp(lerp(0.62 + bz, 1.36, up), -PITCH + 1.36, smooth(at, 0, 1)) : -at * PITCH + 1.36
      const eyeX = round * 0.95 + (1 - kneel) * (1 - round) * 0.12
      const bob = reducedMotion ? 0 : Math.abs(speed) * 0.011
      const before = stride
      stride += Math.abs(speed) * PITCH * dt / 0.7
      if (Math.floor(before) !== Math.floor(stride) && Math.abs(speed) > 0.12) r.onStep?.(clamp(Math.abs(speed) / 2 + 0.3), eyeX, z)
      const step = Math.sin(stride * Math.PI)
      h.eye.set(eyeX + bx * kneel + (Math.floor(stride) % 2 ? 1 : -1) * step * bob * 0.6, lerp(1.56, lerp(0.5, 0.98, up), kneel) + Math.abs(step) * bob * 1.4, z)
      const down = -at * PITCH
      // Bent over it there is only the slab. Sitting back, the name lies at the near end of the whole street.
      h.target.set(lerp(bx, 0.03, up) * kneel + round * 0.1, 0.12 * up * kneel, lerp(down - 0.12, lerp(bz - 0.04, -1.5, up), kneel))
      if (r.away > 0) {
        const a = smooth(r.away)
        h.eye.lerp(AWAY_EYE, a)
        h.target.lerp(AWAY_LOOK, a)
      }
      h.fov = lerp(lerp(44, lerp(40, 52, up), kneel), 38, r.away) + tall * lerp(12, lerp(20, 14, up), kneel)
      // Bent over the work the head stays still, or the hand would swim.
      const free = lerp(1, up, kneel)
      h.yaw = lerp(lerp(0.5, 0.12 * up, kneel), 0.2, r.away)
      h.pitch = lerp(lerp(0.34, 0.09 * up, kneel), 0.08, r.away)
      h.sway = lerp(1.3, 0.35 + 0.5 * free, kneel)
    },
  }
  return r
}
const AWAY_EYE = new Vector3(-0.3, 0.6, 1.62)
const AWAY_LOOK = new Vector3(0.12, 0.13, -1.1)
