// Where the cook looks. The view goes to what the hands are doing, and it waits for the hand: it never runs away from a reach.
import * as THREE from 'three/webgpu'
import { head, type Head } from '@core/camera'
import { clamp, damp, lerp, smooth } from '@core/feel'
import type { Pointer } from '@core/pointer'
import type { Stage } from '@core/stage'
import { DAL_Y, pan, POT, TALL } from './dims'
import { byKind, events } from './food'
import { oil } from './oil'
import { did, type Play } from './play'

const V = THREE.Vector3
/** Everything you can touch is in this one: pan, tin, plate, can, knob, and the near side of the pot. */
export const WIDE = TALL ? { eye: new V(0.034, 0.8, 0.75), at: new V(0.034, -0.02, 0.11) } : { eye: new V(0.098, 0.448, 0.52), at: new V(0.098, 0.022, -0.036) }
/** Bent over the pan. */
const CLOSE = TALL ? { eye: new V(0.03, 0.63, 0.55), at: new V(0.028, 0.02, 0.085) } : { eye: new V(0.03, 0.315, 0.262), at: new V(0.026, 0.045, 0) }
/** A small lean toward the tin, added. */
const BOX = { eye: new V(0.035, -0.045, -0.03), at: new V(0.05, -0.012, 0.012) }
const POTV = TALL ? { eye: new V(-0.23, 0.72, 0.5), at: new V(-0.235, 0.1, -0.04) } : { eye: new V(-0.332, 0.604, 0.435), at: new V(-0.238, 0.15, -0.06) }

export interface Eyes {
  head: Head
  /** Pops since this lot of seeds went in. */
  popsSeen: number
  /** Set by the study scripts to look at one thing from close by. */
  study: { on: boolean; eye: THREE.Vector3; at: THREE.Vector3 }
  update(dt: number, t: number): void
}

export function eyes(st: Stage, p: Pointer, hands: Play, tin: THREE.Vector3): Eyes {
  const h = head(st, p, { eye: WIDE.eye.clone(), target: WIDE.at.clone(), yaw: 0.04, pitch: 0.025, lean: 0.003, sway: 0.9 })
  const a = new V(), focusAt = new V()
  let patience = 0, stung = 0
  const e: Eyes = {
    head: h, popsSeen: 0, study: { on: false, eye: new V(), at: new V() },
    update(dt, t) {
      const at = hands.attention, study = e.study
      let raw = 0, all = 0
      for (const s of byKind.rai) if (s.alive && s.inPan) { all++; if (!s.popped) raw++ }
      if (!all) e.popsSeen = 0
      // Waiting makes you lean in, and the popping holds you there until most of them have gone.
      const waiting = all > 0 && raw > all * 0.2 && oil.volume > 0 && at.pan > 0.3 ? 1 : 0
      patience = damp(patience, waiting, waiting ? (e.popsSeen ? 1.3 : 0.24) : at.pan > 0.3 ? 0.25 : 1.6, dt)
      const close = at.pan * (1 - at.pot) * (0.3 + 0.7 * patience)
      const box = TALL ? 0 : at.box * (1 - close)
      h.eye.copy(WIDE.eye).lerp(CLOSE.eye, close).addScaledVector(BOX.eye, box).lerp(POTV.eye, at.pot)
      h.target.copy(WIDE.at).lerp(CLOSE.at, close).addScaledVector(BOX.at, box).lerp(POTV.at, at.pot)
      // On the way up the eyes follow the pan. Over the pot they have both.
      h.target.y += hands.lifted * 0.6 * (1 - at.pot)
      // The head moves round what it looks at instead of turning away from it: depth, and nothing slides from under the hand.
      const sway = (p.type === 'touch' ? 0.3 : 1) * st.steer
      h.eye.x += p.at.x * 0.026 * sway; h.eye.y += p.at.y * 0.012 * sway
      h.follow = p.type === 'touch' ? 0.3 : 1
      // A window dragged narrow still has to hold both the pan and the dabba.
      h.fov = 2 * Math.atan(Math.tan(TALL ? 0.462 : Math.PI / 10) * clamp((TALL ? 0.46 : 1.5) / (innerWidth / innerHeight), TALL ? 0.72 : 1, 1.9)) * 57.2958
      if (study.on) { h.eye.copy(study.eye); h.target.copy(study.at); h.follow = 0 }
      for (const v of events) {
        if (v.what === 'pop') {
          if (++e.popsSeen === 1) { h.nudge(v.x * 0.12, 0.03, 0.06); h.shake(0.14) } else h.nudge((v.x - pan.pos.x) * 0.06, 0.005 * v.power, 0.009 * v.power)
        }
        if (v.what === 'spit') {
          hands.flinch(a.set(v.x, v.y, v.z), v.power)
          if (v.power > 0.6) h.nudge(0, 0.004, 0.012)
        }
      }
      if (did.flinched > 0.2 && t - stung > 1.2) { stung = t; h.nudge(0.02, 0.05, 0.13); h.shake(0.22 * Math.min(1, did.flinched)) }
      did.flinched = 0
      if (did.clank) h.shake(did.clank * 0.14)
      focusAt.copy(pan.pos); focusAt.y += 0.014
      focusAt.lerp(a.copy(tin).setY(tin.y + 0.03), Math.max(at.box, hands.overTin * 0.8) * (1 - at.pan * 0.6)).lerp(a.set(POT.x, DAL_Y, POT.z), at.pot * 0.7)
      const d = focusAt.distanceTo(st.camera.position)
      if (study.on) { st.look({ focus: study.eye.distanceTo(study.at), focusRange: 0.4 }); return }
      st.look({ focus: damp(st.grade.focus, d, 7, dt), focusRange: 0.1 + d * lerp(0.24, 0.15, smooth(close, 0, 1)), bokeh: 0.55 })
    },
  }
  return e
}
