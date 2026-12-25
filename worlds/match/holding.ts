// How two hands hold a box and a match. Directions are in the space of the thing held (box) or of the eyes (match).
import * as THREE from 'three/webgpu'
import type { Hand } from '@core/hand'
import { turnTo, type Grip } from './hands'
import { BOX, MATCH, type Match } from './things'

type Dir = [number, number, number]
const V = () => new THREE.Vector3()
const X = new THREE.Vector3(1, 0, 0)

export function holding(right: Hand, left: Hand, grips: { box: Grip; stick: Grip }, stick: Match) {
  const LEFT = { at: [-0.012, 0, 0.003] as Dir, across: [0.05, -1, -0.28] as Dir, along: [0.9, 0.05, -0.42] as Dir }
  const RIGHT = {
    pick: { along: [-0.70, -0.70, -0.12] as Dir, across: [0, 0.05, -1] as Dir },
    // `roll` turns the stick in the pinch, about the line from thumb to finger: in line with the hand to strike with, stood up out of it to see by
    strike: { point: [-0.75, 0.3, -0.55] as Dir, across: [0.3, -0.6, -0.7] as Dir, roll: 0.12 },
    carry: { point: [-0.22, 0.90, -0.36] as Dir, across: [0, 0.3, -0.95] as Dir, roll: 0.75 },
    /** Reaching down to a candle from the side, so that the hand is never over the flame. */
    dip: { point: [-0.88, -0.28, -0.38] as Dir, across: [0.3, -0.6, -0.7] as Dir, roll: 0.12 },
  }
  const inHand: Grip = { across: grips.stick.across, along: V(), mid: grips.stick.mid, gap: 0 }
  const x = V(), y = V(), z = V()
  let roll = 9
  const stickInHand = new THREE.Quaternion()
  const matchQ = new THREE.Quaternion(), goalQ = new THREE.Quaternion(), q = new THREE.Quaternion(), m4 = new THREE.Matrix4()
  const a = V(), b = V(), t = V(), u = V(), at = V(), pinch = V()

  const h = {
    LEFT, RIGHT, matchQ,
    /** How the stick lies in the pinch. Fingers can roll it while they hold it. */
    seat(to: number) {
      if (to === roll) return
      roll = to
      x.copy(grips.stick.across).normalize()
      y.copy(grips.stick.along).addScaledVector(x, -grips.stick.along.dot(x)).normalize().applyAxisAngle(x, roll)
      inHand.along.copy(y)
      z.copy(y).negate()
      stickInHand.setFromRotationMatrix(m4.makeBasis(x, y.crossVectors(z, x), z))
    },
    /** Thumb on the label, fingers underneath, the hand coming in from the left. */
    box(boxAt: THREE.Vector3, boxQ: THREE.Quaternion, lag: number) {
      turnTo(grips.box, t.set(...LEFT.across).applyQuaternion(boxQ), u.set(...LEFT.along).applyQuaternion(boxQ), q)
      at.set(...LEFT.at).applyQuaternion(boxQ).add(boxAt).sub(t.copy(grips.box.mid).applyQuaternion(q))
      left.place(at, q, lag)
    },
    /** Before it is taken: fingers waiting by the open end, then down on the tail of the stick once the tray is out. */
    reach(boxAt: THREE.Vector3, boxQ: THREE.Quaternion, tray: number, loose: number, ready: number, low: number, lean: { x: number; y: number }) {
      stick.root.position.set(tray + loose + BOX.w / 2 - 0.0025 - (MATCH.long - MATCH.hold), -BOX.h / 2 + 0.0034, 0.004).applyQuaternion(boxQ).add(boxAt)
      stick.root.quaternion.copy(boxQ).multiply(q.setFromAxisAngle(t.set(0, 1, 0), Math.PI / 2 + 0.07 + loose * 9))
      at.set(BOX.w / 2 + tray + 0.022, 0.012, 0.004).applyQuaternion(boxQ).add(boxAt)
      t.copy(stick.root.position).addScaledVector(u.set(0, 1, 0).applyQuaternion(boxQ), 0.004)
      at.lerp(t, ready)
      // the fingers answer before anything is touched
      at.x += lean.x * 0.006 * (1 - ready)
      at.y += lean.y * 0.005 * (1 - ready)
      at.y -= low
      turnTo(grips.stick, t.set(...RIGHT.pick.across).applyQuaternion(boxQ), u.set(...RIGHT.pick.along).applyQuaternion(boxQ), q)
      right.place(at.sub(t.copy(grips.stick.mid).applyQuaternion(q)), q, 0.05)
    },
    /** Moves the hand so that the head of the match lands on `goal` with the stick lying along `way`. All in the room. */
    aim(goal: THREE.Vector3, way: THREE.Vector3, across: THREE.Vector3, lag: number) {
      way.normalize()
      across.addScaledVector(way, -across.dot(way))
      turnTo(inHand, across, way, q)
      at.copy(goal).addScaledVector(way, -MATCH.hold).sub(t.copy(grips.stick.mid).applyQuaternion(q))
      right.place(at, q, lag)
    },
    /** The stick goes where the pinch goes. */
    carry(dt: number, ease: number, bend: number) {
      right.tip('thumb', a)
      right.tip('index', b)
      pinch.copy(a).lerp(b, 0.5)
      goalQ.copy(right.root.quaternion).multiply(stickInHand).multiply(q.setFromAxisAngle(X, bend))
      matchQ.slerp(goalQ, 1 - Math.exp(-dt * ease))
      stick.root.position.copy(pinch)
      stick.root.quaternion.copy(matchQ)
      stick.root.updateMatrixWorld(true)
    },
  }
  h.seat(RIGHT.strike.roll)
  return h
}
