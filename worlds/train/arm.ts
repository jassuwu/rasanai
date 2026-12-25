import * as THREE from 'three/webgpu'
import type { BoneName, Person } from '@core/people'
import { clamp } from '@core/feel'
import { HZ, type Wave } from './waves.ts'

/**
 * Puts a recorded wave on somebody's arm. The wrist goes exactly where the stranger's wrist went, the palm faces
 * where theirs faced, each finger bends as much as theirs did. Body space: metres, +Z ahead, +X the person's own left.
 */
type Side = 'L' | 'R'
const FINGERS = ['thumb', 'index', 'middle', 'ring', 'little'] as const
/** Landmark indices: knuckle, two joints, tip. */
const CHAIN = [[1, 2, 3, 4], [5, 6, 7, 8], [9, 10, 11, 12], [13, 14, 15, 16], [17, 18, 19, 20]] as const

export interface HandShape { along: THREE.Vector3; palm: THREE.Vector3; curl: number[] }
const v = () => new THREE.Vector3()
const a = v(), b = v(), c = v(), d = v(), e = v(), f = v(), g = v()
const q1 = new THREE.Quaternion(), q2 = new THREE.Quaternion(), q3 = new THREE.Quaternion()
const m1 = new THREE.Matrix4(), m2 = new THREE.Matrix4()

const point = (h: ArrayLike<number>, at: number, i: number, to: THREE.Vector3) => to.set(h[at + i * 3], h[at + i * 3 + 1], h[at + i * 3 + 2])

/** Reads the shape of a hand out of 21 landmarks. `side` is which hand it was. */
export function shape(h: ArrayLike<number>, at: number, side: Side, out: HandShape) {
  point(h, at, 0, a)
  point(h, at, 9, b); out.along.subVectors(b, a).normalize()
  point(h, at, 5, b); point(h, at, 17, c)
  out.palm.crossVectors(d.subVectors(c, b), out.along).normalize()
  if (side === 'R') out.palm.negate()
  for (let i = 0; i < 5; i++) {
    const [k, p, m, t] = CHAIN[i]
    point(h, at, k, a); point(h, at, p, b); point(h, at, m, c); point(h, at, t, d)
    const length = a.distanceTo(b) + b.distanceTo(c) + c.distanceTo(d)
    // Straight is 1. A fist brings the tip back to a third of that.
    out.curl[i] = clamp((0.985 - a.distanceTo(d) / Math.max(1e-4, length)) / (i ? 0.6 : 0.4))
  }
  return out
}

/** Where the wave is at a moment, between its frames. Loops back and forth so it never jumps. */
export function sampleWave(w: Wave, t: number, out: { x: number; y: number; hand: Float32Array | null }) {
  const span = w.frames - 1
  let k = (t * HZ) % (span * 2)
  if (k > span) k = span * 2 - k
  const i = Math.min(span - 1, Math.floor(k)), s = k - i
  out.x = w.wrist[i * 2] * (1 - s) + w.wrist[i * 2 + 2] * s
  out.y = w.wrist[i * 2 + 1] * (1 - s) + w.wrist[i * 2 + 3] * s
  if (w.hand && out.hand) for (let j = 0; j < 63; j++) out.hand[j] = w.hand[i * 63 + j] * (1 - s) + w.hand[i * 63 + 63 + j] * s
}

export function arm(p: Person, side: Side) {
  const name = (n: string) => p.bone(`${n}${side}` as BoneName)
  const bones = { shoulder: name('shoulder'), arm: name('arm'), forearm: name('forearm'), hand: name('hand') }
  const { skeleton } = p.mesh
  /** The bind pose, in body space. */
  const rest = (bone: THREE.Bone) => {
    const i = skeleton.bones.indexOf(bone)
    const at = v(), q = new THREE.Quaternion(), s = v()
    m1.copy(p.mesh.bindMatrixInverse).multiply(m2.copy(skeleton.boneInverses[i]).invert()).decompose(at, q, s)
    return { at, q }
  }
  const R = { arm: rest(bones.arm), forearm: rest(bones.forearm), hand: rest(bones.hand) }
  const mid = rest(name('middle1')), index = rest(name('index1')), little = rest(name('little1'))
  const restAlong = v().subVectors(mid.at, R.hand.at).normalize()
  const restPalm = v().crossVectors(d.subVectors(little.at, index.at), restAlong).normalize()
  if (side === 'R') restPalm.negate()
  const l1 = R.arm.at.distanceTo(R.forearm.at), l2 = R.forearm.at.distanceTo(R.hand.at)
  const armDir = v().subVectors(R.forearm.at, R.arm.at).normalize(), foreDir = v().subVectors(R.hand.at, R.forearm.at).normalize()
  const fingers = FINGERS.map((n, i) => [1, 2, 3].map((j) => {
    const bone = name(`${n}${j}`)
    const r = rest(bone)
    const parent = rest(bone.parent as THREE.Bone)
    const local = parent.q.clone().invert().multiply(r.q)
    const across = v().crossVectors(restAlong, restPalm).normalize()
    const axis = (i === 0 ? restPalm.clone().multiplyScalar(side === 'L' ? 1 : -1).addScaledVector(across, 0.8).normalize() : across).applyQuaternion(r.q.clone().invert())
    return { bone, local, axis, most: i === 0 ? [0.3, 0.6, 0.7][j - 1] : [1.25, 1.5, 0.95][j - 1] }
  }))
  const inBody = (bone: THREE.Object3D, q: THREE.Quaternion, at: THREE.Vector3) => {
    q.identity(); at.set(0, 0, 0)
    for (let o: THREE.Object3D | null = bone; o && o !== p.root; o = o.parent) { q.premultiply(o.quaternion); at.applyQuaternion(o.quaternion).add(o.position) }
  }
  const basis = (m: THREE.Matrix4, x: THREE.Vector3, hint: THREE.Vector3) => {
    e.copy(x).normalize(); f.copy(hint).addScaledVector(e, -hint.dot(e)).normalize()
    return m.makeBasis(e, f, g.crossVectors(e, f))
  }
  const shoulderAt = v(), shoulderQ = new THREE.Quaternion(), knee = v(), end = v(), dir = v(), bend = v()
  const saved = [new THREE.Quaternion(), new THREE.Quaternion(), new THREE.Quaternion()]
  const kept = fingers.map((l) => l.map(() => new THREE.Quaternion()))

  return {
    side,
    reach: l1 + l2,
    /** Shoulder joint in body space, as the body stands now. */
    shoulder(out: THREE.Vector3) { inBody(bones.arm, q1, out); return out },
    /** Call after person.update(). `amount` 0..1 blends from whatever the arm was doing. */
    solve(wrist: THREE.Vector3, pole: THREE.Vector3, hand: HandShape, amount: number) {
      if (amount <= 0) return
      saved[0].copy(bones.arm.quaternion); saved[1].copy(bones.forearm.quaternion); saved[2].copy(bones.hand.quaternion)
      fingers.forEach((l, i) => l.forEach((x, j) => kept[i][j].copy(x.bone.quaternion)))
      inBody(bones.arm, q1, shoulderAt)
      inBody(bones.shoulder, shoulderQ, a)
      dir.subVectors(wrist, shoulderAt)
      const far = clamp(dir.length(), Math.abs(l1 - l2) + 0.02, (l1 + l2) * 0.995)
      dir.normalize()
      bend.copy(pole).addScaledVector(dir, -pole.dot(dir)).normalize()
      const cos = clamp((l1 * l1 + far * far - l2 * l2) / (2 * l1 * far), -1, 1)
      knee.copy(shoulderAt).addScaledVector(dir, l1 * cos).addScaledVector(bend, l1 * Math.sqrt(1 - cos * cos))
      end.copy(shoulderAt).addScaledVector(dir, far)
      // upper arm, forearm, hand, each in body space, written back as local turns
      const armQ = q1.setFromUnitVectors(armDir, a.subVectors(knee, shoulderAt).normalize()).multiply(R.arm.q)
      bones.arm.quaternion.copy(q2.copy(shoulderQ).invert()).multiply(armQ)
      const armBody = saved3.copy(armQ)
      const handQ = q3.setFromRotationMatrix(basis(m1, hand.along, hand.palm).multiply(basis(m2, restAlong, restPalm).transpose())).multiply(R.hand.q)
      const foreQ = q1.setFromUnitVectors(foreDir, b.subVectors(end, knee).normalize()).multiply(R.forearm.q)
      // Half of the hand's roll belongs to the forearm, or the wrist wrings like a cloth.
      twist(foreQ, handQ, b, R.forearm.q, R.hand.q)
      bones.forearm.quaternion.copy(q2.copy(armBody).invert()).multiply(foreQ)
      bones.hand.quaternion.copy(q2.copy(foreQ).invert()).multiply(handQ)
      fingers.forEach((l, i) => l.forEach((x) => x.bone.quaternion.copy(x.local).multiply(q2.setFromAxisAngle(x.axis, hand.curl[i] * x.most))))
      if (amount < 1) {
        bones.arm.quaternion.copy(saved[0].slerp(bones.arm.quaternion, amount))
        bones.forearm.quaternion.copy(saved[1].slerp(bones.forearm.quaternion, amount))
        bones.hand.quaternion.copy(saved[2].slerp(bones.hand.quaternion, amount))
        fingers.forEach((l, i) => l.forEach((x, j) => x.bone.quaternion.copy(kept[i][j].slerp(x.bone.quaternion, amount))))
      }
    },
  }
}
export type Arm = ReturnType<typeof arm>
const saved3 = new THREE.Quaternion()
const r1 = new THREE.Quaternion(), r2 = new THREE.Quaternion()
function twist(fore: THREE.Quaternion, hand: THREE.Quaternion, axis: THREE.Vector3, foreRest: THREE.Quaternion, handRest: THREE.Quaternion) {
  // What the hand has turned beyond the forearm, measured from rest, around the forearm's own axis.
  r1.copy(hand).multiply(r2.copy(handRest).invert())
  r2.copy(fore).multiply(saved4.copy(foreRest).invert()).invert()
  r1.multiply(r2)
  const s = r1.x * axis.x + r1.y * axis.y + r1.z * axis.z
  let ang = 2 * Math.atan2(s, r1.w)
  if (ang > Math.PI) ang -= Math.PI * 2
  if (ang < -Math.PI) ang += Math.PI * 2
  fore.premultiply(r2.setFromAxisAngle(axis, clamp(ang * 0.55, -1.4, 1.4)))
}
const saved4 = new THREE.Quaternion()
