import * as THREE from 'three/webgpu'
import type { Person } from '@core/people'

const x = new THREE.Vector3(), y = new THREE.Vector3(), z = new THREE.Vector3(), v = new THREE.Vector3(), m = new THREE.Matrix4(), q0 = new THREE.Quaternion(), q1 = new THREE.Quaternion()

/** Turns a bone about a line in the world, from wherever the clip has left it. */
export function tip(b: THREE.Bone, axis: THREE.Vector3, by: number) { b.parent!.getWorldQuaternion(q0).invert(); b.quaternion.premultiply(q1.setFromAxisAngle(v.copy(axis).applyQuaternion(q0), by)) }

/**
 * Lays a hand with its fingers along `along` and its palm towards `palm`, both in the world; `k` 0..1 is how much of that.
 * The bones of a palm never move against each other, so three of them say which way it faces now.
 */
export function lay(p: Person, s: 'L' | 'R', along: THREE.Vector3, palm: THREE.Vector3, k: number) {
  const b = p.bone(`hand${s}`)
  x.copy(p.bone(`middle1${s}`).position).normalize(); v.copy(p.bone(`little1${s}`).position).sub(p.bone(`index1${s}`).position)
  y.crossVectors(v, x).normalize(); if (s === 'R') y.negate(); z.crossVectors(x, y)
  q1.setFromRotationMatrix(m.makeBasis(x, y, z)).invert()
  x.copy(along).normalize(); y.copy(palm).addScaledVector(x, -palm.dot(x)).normalize(); z.crossVectors(x, y)
  q1.premultiply(q0.setFromRotationMatrix(m.makeBasis(x, y, z))); b.parent!.getWorldQuaternion(q0)
  b.quaternion.slerp(q1.premultiply(q0.invert()), k)
}
