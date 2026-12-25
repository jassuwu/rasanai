// Turns 25 joint positions into a skeleton whose zero pose is a flat hand with straight fingers.
import type { JointSpec } from '../../src/core/hand/asset.ts'
import { FINGERS } from '../../src/core/hand/types.ts'
import { type Q4, type V3, cross, fromBasis, mul, norm, qaxis, qinv, qmul, qnorm, qrot, sub } from './math.ts'

const D = Math.PI / 180
const bone = { thumb: ['metacarpal', 'phalanx-proximal', 'phalanx-distal', 'tip'], other: ['metacarpal', 'phalanx-proximal', 'phalanx-intermediate', 'phalanx-distal', 'tip'] }
export const jointName = (f: string, i: number) => (f === 'thumb' ? `thumb-${bone.thumb[i]}` : `${f}-finger-${bone.other[i]}`)

export interface RigInput {
  /** root-space positions by WebXR name, wrist at the origin */
  at: Record<string, V3>
  /** direction the nail faces, per finger, root space */
  dorsal: Record<string, V3>
  /** roll in degrees each finger has when straight, so that a fist converges on the heel of the thumb */
  roll: Record<string, number>
  /** direction from wrist to elbow */
  arm?: V3
}

/** z runs back along the bone, y faces the nail side, x is the hinge */
export function frame(dir: V3, dorsal: V3): Q4 {
  const z = mul(norm(dir), -1), x = norm(cross(dorsal, z))
  return fromBasis(x, cross(z, x), z)
}

export function buildJoints(r: RigInput): JointSpec[] {
  const out: JointSpec[] = []
  const push = (j: JointSpec) => out.push(j) - 1
  const I: Q4 = [0, 0, 0, 1]
  push({ name: 'forearm', parent: -1, kind: 'arm', p: [0, 0, 0], q: r.arm ? frame(mul(r.arm, -1), [0, 1, 0]) : I })
  const wrist = push({ name: 'wrist', parent: -1, kind: 'fixed', p: [0, 0, 0], q: I })
  for (const f of FINGERS) {
    const n = f === 'thumb' ? 4 : 5
    const pts = Array.from({ length: n }, (_, i) => r.at[jointName(f, i)])
    let parent = wrist
    const quats: Q4[] = []
    for (let i = 0; i < n; i++) {
      const dir = i < n - 1 ? sub(pts[i + 1], pts[i]) : sub(pts[i], pts[i - 1])
      const q = frame(dir, r.dorsal[f])
      quats.push(q)
      const j: JointSpec = { name: jointName(f, i), parent, finger: f, i, p: pts[i], q, kind: 'fixed' }
      const first = f === 'thumb' ? 0 : 1
      if (i === 0) j.kind = f === 'thumb' ? 'thumb' : 'meta'
      else if (i === n - 1) { j.kind = 'tip'; j.trim = I }
      else if (i === first) { j.kind = 'knuckle'; j.base = qaxis([0, 0, 1], r.roll[f] * D) }
      else j.kind = 'hinge'
      if (j.kind === 'hinge') {
        // strip the flexion about x out of the bind rotation, keep the small sideways set of the real joint
        const local = qmul(qinv(quats[i - 1]), q), d = qrot(local, [0, 0, -1])
        const flex = Math.atan2(-d[1], -d[2])
        j.trim = qnorm(qmul(local, qaxis([1, 0, 0], flex)))
      }
      parent = push(j)
    }
  }
  return out
}

/** Extra joints that turn half as far as a hinge. Skin around the joint rides on them and keeps its volume. */
export function addHalves(joints: JointSpec[], pairs: [child: string, parent?: string][]) {
  for (const [n, u] of pairs) {
    const of = joints.findIndex((j) => j.name === n), c = joints[of], up = u ? joints.findIndex((j) => j.name === u) : c.parent
    joints.push({ name: `${n}-half`, parent: up, up, kind: 'half', of, p: c.p, q: c.q, finger: c.finger })
  }
}

/** bind-pose angles, handy for authoring poses */
export function restAngles(joints: JointSpec[]) {
  const out: Record<string, number[]> = {}
  for (const j of joints) {
    if (j.kind !== 'knuckle' && j.kind !== 'hinge') continue
    const up = joints[j.parent]
    const local = j.kind === 'knuckle' ? qmul(qinv(j.base as Q4), j.q as Q4) : qmul(qinv(j.trim as Q4), qmul(qinv(up.q as Q4), j.q as Q4))
    const d = qrot(local, [0, 0, -1])
    out[j.name] = [Math.atan2(-d[1], -d[2]) / D, Math.asin(-d[0]) / D].map((x) => +x.toFixed(1))
  }
  const t = joints.find((j) => j.kind === 'thumb')!, d = qrot(t.q as Q4, [0, 0, -1]), y = qrot(t.q as Q4, [0, 1, 0])
  const az = Math.atan2(-d[0], -d[2]), el = Math.asin(-d[1])
  const noRoll = qmul(qaxis([0, 1, 0], az), qaxis([1, 0, 0], -el))
  const l = qrot(qinv(noRoll), y)
  out.thumb = [az / D, el / D, Math.atan2(-l[0], l[1]) / D].map((x) => +x.toFixed(1))
  return out
}
