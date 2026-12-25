import * as THREE from 'three/webgpu'
import { diffuseColor, positionGeometry } from 'three/tsl'
import { hand, type Hand, type HandPose, type SkinTone, type Sleeve } from '@core/hand'
import { damp } from '@core/feel'
import grips from './grips.json'
import { STEEL } from './tumbler.ts'
import type { Shape } from './vessel.ts'
import { FRONT, TOP, own, sunside } from './place.ts'

export interface Grip {
  /** Where on the cup, metres up from its base. */
  height: number
  /** Turn of the hand about the cup: 0 is square on from the side, positive comes round toward the holder. */
  turn: number
  /** How the fingers slope across the cup. */
  slope: number
  /** From the wrist to the middle of the hold, and the gap from bone to wall. */
  along: number
  gap: number
}
export const HOLD: Grip = { height: 0.062, turn: 0.25, slope: 0.14, along: 0.08, gap: 0.022 }
/** A hot glass is held high, by as little of the hand as will do it. */
export const SIP: Grip = { height: 0.026, turn: -0.12, slope: 0.16, along: 0.092, gap: 0.027 }

const q1 = new THREE.Quaternion(), q2 = new THREE.Quaternion(), v1 = new THREE.Vector3(), Y = new THREE.Vector3(0, 1, 0), Z = new THREE.Vector3(0, 0, 1)
const FOREARM = 0.285

/** Puts the wrist where a hand must be to hold this cup. The cup is the master: tea leaves from the lip, not from the hand. */
export function seat(h: Hand, cup: THREE.Object3D, shape: Shape, grip: Grip) {
  const s = h.side === 'right' ? 1 : -1
  const r = shape.bottom + ((shape.top - shape.bottom) * grip.height) / shape.height
  q1.setFromAxisAngle(Z, -s * Math.PI / 2).premultiply(q2.setFromAxisAngle(Y, -s * grip.turn))
  q1.multiply(q2.setFromAxisAngle(Y, s * grip.slope))
  h.root.quaternion.copy(cup.quaternion).multiply(q1)
  v1.set(0, -(r + grip.gap), -grip.along).applyQuaternion(h.root.quaternion)
  h.root.position.set(0, grip.height, 0).applyQuaternion(cup.quaternion).add(cup.position).sub(v1)
}

const OPEN: HandPose = { thumb: { out: 52, drop: 22, roll: 44, mcp: 4, ip: 2 }, index: { mcp: 16, pip: 14, dip: 8, spread: 5 }, middle: { mcp: 18, pip: 16, dip: 9, spread: 0 }, ring: { mcp: 21, pip: 18, dip: 10, spread: -4 }, pinky: { mcp: 24, pip: 18, dip: 10, spread: -9 }, cup: 0.3, wrist: 6 }

/** On its way: neither a fist nor a fan. */
const HALF: HandPose = { thumb: { out: 34, drop: 24, roll: 52, mcp: 12, ip: 12 }, index: { mcp: 30, pip: 34, dip: 18, spread: 2 }, middle: { mcp: 36, pip: 38, dip: 20, spread: 0 }, ring: { mcp: 40, pip: 42, dip: 22, spread: -2 }, pinky: { mcp: 42, pip: 44, dip: 24, spread: -4 }, cup: 0.4, wrist: 4 }

export type Thing = 'steel' | 'glass'
export interface Holder {
  hand: Hand
  /** Where the elbow really is: at the end of the forearm as it is drawn, which comes after the wish. */
  elbow: THREE.Vector3
  /** 1 is holding it, 0 is let go and drawn back. */
  near: number
  thing: Thing
  /** Closes on, or opens from, whatever it is at. */
  hold(on: boolean, thing?: Thing, seconds?: number): void
  /** Loose, as it travels. */
  half(seconds: number): void
  update(dt: number, cup: THREE.Object3D, home?: (elbow: THREE.Vector3, wrist: THREE.Vector3) => void): void
}

export async function holder(o: { side: 'left' | 'right'; glass: Shape; skin?: SkinTone; sleeve?: Sleeve; only?: Thing; back?: THREE.Vector3; bare?: number }): Promise<Holder> {
  const h = await hand({ side: o.side, skin: o.skin ?? 'brown', sleeve: o.sleeve ?? 'none', pose: 'grip' })
  const s = o.side === 'right' ? 1 : -1
  const elbow = new THREE.Vector3(), joint = new THREE.Vector3()
  h.elbow = elbow
  const forearm = h.root.getObjectByName('forearm')
  // the arm stops inside the sleeve, or its elbow comes out through the wool
  ;(h.material as THREE.MeshPhysicalNodeMaterial).maskNode = (positionGeometry as any).z.lessThan(own(o.bare ?? 0.195))
  ;(h.material as THREE.MeshPhysicalNodeMaterial).emissiveNode = sunside((diffuseColor as any).rgb)
  h.skin.goosebumps.value = 0.4
  const poses = grips[o.side] as Record<Thing, HandPose>
  h.pose(OPEN, 0)
  h.snap()
  h.life = 0.22
  // which way the hand comes from when it is not holding anything
  const away = o.back ?? new THREE.Vector3(s * 0.05, -0.2, 0.4)
  let up = 0
  let near = 0
  const me: Holder = {
    hand: h, elbow: joint, near: 0, thing: o.only ?? 'steel',
    hold(on, thing = me.thing, seconds = 0.26) { me.thing = thing; h.pose(on ? poses[thing] : OPEN, seconds) },
    half(seconds) { h.pose(HALF, seconds) },
    update(dt, cup, home) {
      near = me.near
      seat(h, cup, me.thing === 'steel' ? STEEL : o.glass, me.thing === 'steel' ? HOLD : SIP)
      const k = 1 - near
      // first clear of the wall, then back along the arm: nothing ever slides through steel
      const clear = Math.min(1, k * 5)
      v1.set(0, 0.034 * clear, 0.012 * clear).applyQuaternion(h.root.quaternion)
      h.root.position.add(v1).addScaledVector(away, k * k)
      // and over the counter, not up through it
      if (k > 0 && !o.back) h.root.position.y = Math.max(h.root.position.y, TOP + 0.055 - Math.max(0, h.root.position.z - FRONT - 0.03) * 1.6)
      if (home) home(elbow, h.root.position)
      else {
        up = damp(up, h.root.position.y - 1.1, 9, Math.max(dt, 1e-3))
        elbow.set(s * (0.31 + Math.max(0, up) * 0.05), 0.97 + up * 0.72, 0.42 - Math.max(0, up) * 0.06)
      }
      // a forearm has one length, wherever the elbow would like to be
      h.root.getWorldPosition(v1)
      elbow.sub(v1).clampLength(0, FOREARM).add(v1)
      h.update(dt)
      if (forearm) joint.copy(Z).applyQuaternion(forearm.getWorldQuaternion(q1)).multiplyScalar(elbow.distanceTo(v1)).add(v1)
      else joint.copy(elbow)
    },
  }
  return me
}
