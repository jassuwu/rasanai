// Skeleton and forward kinematics. Everything is solved in root space first so the reach solver can
// ask where a fingertip will be before any matrix is touched.
import * as THREE from 'three/webgpu'
import type { Asset, JointSpec } from './asset'
import { slot } from './poses'
import type { Side } from './types'

const RAD = Math.PI / 180
const X = new THREE.Vector3(1, 0, 0), Y = new THREE.Vector3(0, 1, 0), Z = new THREE.Vector3(0, 0, 1)
const qa = new THREE.Quaternion(), qb = new THREE.Quaternion(), va = new THREE.Vector3()
/** how far each metacarpal folds in when the palm cups, degrees */
const CUP = { thumb: 0, index: 0, middle: 1.5, ring: 7, pinky: 13 }

export interface Rig {
  bones: THREE.Bone[]
  skeleton: THREE.Skeleton
  /** root-space joint positions and orientations of the current pose */
  P: THREE.Vector3[]
  Q: THREE.Quaternion[]
  index: Map<string, number>
  /** orientation of the forearm in root space, set before solve() */
  arm: THREE.Quaternion
  solve(dof: Float32Array): void
  /** copy the solved pose to the bones */
  apply(): void
}

export function makeRig(asset: Asset, side: Side, host: THREE.Object3D): Rig {
  const J = asset.joints, n = J.length, s = side === 'left' ? -1 : 1
  const rest = J.map((j) => new THREE.Quaternion().fromArray(j.q))
  const restInv = rest.map((q) => q.clone().invert())
  const local = J.map((j) => {
    const p = new THREE.Vector3().fromArray(j.p)
    return j.parent < 0 ? p : p.sub(va.fromArray(J[j.parent].p)).applyQuaternion(restInv[j.parent])
  })
  const trim = J.map((j) => new THREE.Quaternion().fromArray(j.trim ?? [0, 0, 0, 1]))
  // orientation of a straight finger relative to the metacarpal it hangs from
  const knuckle = J.map((j) => (j.kind === 'knuckle' ? restInv[j.parent].clone().multiply(new THREE.Quaternion().fromArray(j.base!)) : null))

  const bones = J.map((j) => { const b = new THREE.Bone(); b.name = j.name; return b })
  J.forEach((j, i) => (j.parent < 0 ? host : bones[j.parent]).add(bones[i]))
  const inverses = J.map((j, i) => new THREE.Matrix4().compose(new THREE.Vector3().fromArray(j.p), rest[i], new THREE.Vector3(1, 1, 1)).invert())
  const skeleton = new THREE.Skeleton(bones, inverses)

  const P = J.map((j) => new THREE.Vector3().fromArray(j.p)), Q = rest.map((q) => q.clone())
  const arm = new THREE.Quaternion()

  const orient = (j: JointSpec, i: number, dof: Float32Array) => {
    const q = Q[i], up = j.parent < 0 ? null : Q[j.parent]
    switch (j.kind) {
      case 'arm': q.copy(arm); break
      case 'fixed': q.copy(rest[i]); break
      case 'meta':
        q.copy(rest[i])
        if (j.finger !== 'thumb') q.multiply(qa.setFromAxisAngle(X, -CUP[j.finger!] * dof[slot.cup] * RAD))
        break
      case 'thumb': // absolute: swing out, drop below the palm, then roll the pad round
        q.setFromAxisAngle(Y, s * dof[0] * RAD)
          .multiply(qa.setFromAxisAngle(X, -dof[1] * RAD))
          .multiply(qa.setFromAxisAngle(Z, s * dof[2] * RAD))
        break
      case 'knuckle': {
        const k = slot[j.finger as 'index']
        q.copy(up!).multiply(knuckle[i]!).multiply(qa.setFromAxisAngle(Y, s * dof[k + 3] * RAD)).multiply(qa.setFromAxisAngle(X, -dof[k] * RAD))
        break
      }
      case 'hinge': {
        const k = j.finger === 'thumb' ? 2 + j.i! : slot[j.finger as 'index'] + j.i! - 1
        q.copy(up!).multiply(trim[i]).multiply(qa.setFromAxisAngle(X, -dof[k] * RAD))
        break
      }
      case 'tip': q.copy(up!).multiply(trim[i]); break
    }
  }

  const solve = (dof: Float32Array) => {
    for (let i = 0; i < n; i++) {
      const j = J[i]
      if (j.kind === 'half') continue
      orient(j, i, dof)
      if (j.parent >= 0) P[i].copy(local[i]).applyQuaternion(Q[j.parent]).add(P[j.parent])
    }
    for (let i = 0; i < n; i++) {
      const j = J[i]
      if (j.kind !== 'half') continue
      // share the bend, measured from each side's bind pose so the rest shape is untouched
      const c = j.of!, up = j.up!
      qa.copy(Q[up]).multiply(restInv[up])
      qb.copy(Q[c]).multiply(restInv[c])
      Q[i].copy(qa.slerp(qb, 0.5)).multiply(rest[i])
      P[i].copy(P[c])
    }
  }

  const apply = () => {
    for (let i = 0; i < n; i++) {
      const p = J[i].parent, b = bones[i]
      if (p < 0) { b.quaternion.copy(Q[i]); b.position.copy(P[i]); continue }
      qa.copy(Q[p]).invert()
      b.quaternion.copy(qa).multiply(Q[i])
      b.position.copy(P[i]).sub(P[p]).applyQuaternion(qa)
    }
  }
  return { bones, skeleton, P, Q, index: new Map(J.map((j, i) => [j.name, i])), arm, solve, apply }
}
