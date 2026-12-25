// Somebody on a sofa who can get up. Looks where the pointer is, turns further when it is held at the edge, and
// knows one walk: round the table, out of the door, to the railing.
import * as THREE from 'three/webgpu'
import type { Head } from '@core/camera'
import { clamp, damp, smooth } from '@core/feel'
import type { Pointer } from '@core/pointer'
import { reducedMotion, type Stage } from '@core/stage'
import { RAIL, SEAT } from './plan.ts'

const steps = [SEAT, [0.36, 1.42, 1.5], [1.08, 1.56, 1.12], [1.2, 1.57, 0.2], [0.9, 1.57, -1.3], [0.8, 1.57, -2.45], RAIL].map((v) => (v instanceof THREE.Vector3 ? v.clone() : new THREE.Vector3(...(v as [number, number, number]))))
const path = new THREE.CatmullRomCurve3(steps, false, 'centripetal')
const LENGTH = path.getLength()

export interface Body {
  /** 0 on the sofa, 1 at the railing. */
  readonly s: number
  readonly walking: boolean
  /** Metres walked, for whoever puts the feet down. */
  readonly walked: number
  heading: number
  go(to: 0 | 1): void
  /** Bend towards something with both hands, or null to sit back up. */
  stoop(eye: THREE.Vector3 | null, at?: THREE.Vector3, quick?: number): void
  readonly stooped: number
  /** Metres per second. */
  pace: number
  step(dt: number): void
  /** Look somewhere now. For tests and for waking up. */
  set(s: number, heading?: number, pitch?: number): void
}

export function body(st: Stage, p: Pointer, h: Head): Body {
  let s = 0, to = 0, v = 0, walked = 0
  let heading = 0, tilt = 0, turn = 0
  let stoop = 0, want = 0, bend = 3.2
  const bendEye = new THREE.Vector3(), bendAt = new THREE.Vector3()
  const at = new THREE.Vector3(), ahead = new THREE.Vector3(), dir = new THREE.Vector3()
  let inside = true
  document.addEventListener('pointerleave', () => { inside = false })
  document.addEventListener('pointerenter', () => { inside = true })
  let px = 0, py = 0, dragged = 0, glide = 0
  p.on('down', () => { px = p.raw.x; py = p.raw.y })
  p.on('move', () => {
    if (p.type === 'mouse' || !p.down || want) return
    // a finger drags the view instead, and lets it glide
    const k = innerWidth / innerHeight
    const d = (p.raw.x - px) * k * 1.5
    heading += d; dragged += d
    tilt = clamp(tilt - (p.raw.y - py) * 0.75, -0.95, 1.05)
    px = p.raw.x; py = p.raw.y
  })
  const b: Body = {
    get s() { return s },
    get walking() { return Math.abs(v) > 0.05 },
    get walked() { return walked },
    get heading() { return heading }, set heading(x) { heading = x },
    get stooped() { return stoop },
    pace: 0.95,
    go(x) { if (!want) to = x },
    stoop(eye, look, quick = 3.2) { want = eye ? 1 : 0; bend = quick; if (eye) bendEye.copy(eye); if (look) bendAt.copy(look) },
    set(x, a = 0, up = 0) { s = to = x; v = glide = 0; heading = a; tilt = up; stoop = want },
    step(dt) {
      // edges of the screen turn the body, so that the whole room can be looked at without locking the pointer
      const mouse = p.type === 'mouse'
      const edge = mouse && inside && p.touched && !want ? Math.sign(p.at.x) * clamp((Math.abs(p.at.x) - 0.62) / 0.38) ** 1.5 : 0
      turn = damp(turn, edge * 1.5 * st.steer, 5, dt)
      heading -= turn * dt
      if (p.down && !mouse) glide = damp(glide, clamp(dragged / Math.max(dt, 1e-3), -3.5, 3.5), 18, dt)
      else { heading += glide * dt; glide = damp(glide, 0, reducedMotion ? 30 : 5, dt) }
      dragged = 0
      h.follow = mouse ? 1 - stoop * 0.82 : 0
      if (mouse) tilt = damp(tilt, 0, 1, dt)

      const left = (to - s) * LENGTH
      const most = b.pace * clamp(Math.abs(left) / 0.55, 0.12, 1)
      v = Math.abs(left) < 0.004 ? 0 : damp(v, Math.sign(left) * most, 4, dt)
      if (Math.abs(v * dt) >= Math.abs(left)) { s = to; v = 0 } else s = clamp(s + (v * dt) / LENGTH)
      walked += Math.abs(v) * dt
      path.getPointAt(s, at)
      if (Math.abs(v) > 0.05) {
        // the head turns into the walk and, at either end, back to what there is to see
        const f = clamp(s + (0.75 * Math.sign(v)) / LENGTH)
        path.getPointAt(f, ahead)
        const k = smooth(s, 0.03, 0.2) * smooth(1 - s, 0.06, 0.24)
        const along = k > 0 ? Math.atan2(-(ahead.x - at.x), -(ahead.z - at.z)) : 0
        let off = along * k - heading
        off = Math.atan2(Math.sin(off), Math.cos(off))
        heading += off * (1 - Math.exp(-dt * (0.6 + 2.2 * Math.abs(v)) * (0.35 + 0.65 * k)))
      } else {
        // nobody can look through their own back forever: sitting turns less far than standing
        const far = s < 0.5 ? 2.5 : 2.9
        if (Math.abs(heading) > far) heading = damp(heading, Math.sign(heading) * far, 6, dt)
      }
      if (!reducedMotion) {
        const beat = (walked / 0.62) * Math.PI
        const k = clamp(Math.abs(v) / 0.9)
        at.y += -Math.abs(Math.sin(beat)) * 0.022 * k + 0.012 * k
        at.x += Math.cos(heading) * Math.sin(beat) * 0.013 * k; at.z -= Math.sin(heading) * Math.sin(beat) * 0.013 * k
      }
      stoop = damp(stoop, want, bend, dt)
      if (stoop < 0.002 && !want) stoop = 0
      const e = stoop * stoop * (3 - 2 * stoop)
      dir.set(-Math.sin(heading) * Math.cos(tilt), Math.sin(tilt) - 0.035, -Math.cos(heading) * Math.cos(tilt))
      h.eye.copy(at).lerp(bendEye, e)
      h.target.copy(at).add(dir)
      if (e > 0) h.target.lerp(bendAt, e)
      h.sway = 0.9 + 0.3 * s
    },
  }
  return b
}
