// Corrective shapes. Plain skinning pinches where a finger folds; each of these is the hand posed at its limit,
// relaxed the way flesh relaxes, and written back as an offset in the rest pose. Also tendons and knuckle heads.
import * as THREE from 'three/webgpu'
import type { Asset, JointSpec } from '../../src/core/hand/asset.ts'
import { DOF, slot } from '../../src/core/hand/poses.ts'
import { makeRig } from '../../src/core/hand/rig.ts'
import { FINGERS, type Finger } from '../../src/core/hand/types.ts'
import { type V3, add, cross, dot, len, mul, norm, smooth, sub } from './math.ts'
import { jointName } from './rigging.ts'
import type { Lap, Mesh } from './surface.ts'

export interface Drive { name: string; slot: number; from: number; to: number }
export interface Shape { name: string; position: Float32Array; normal: Float32Array }
const g2 = (x: number) => Math.exp(-x * x)

export function correctives(m: Mesh, lap: Lap, nor: ArrayLike<number>, joints: JointSpec[], skin: { skinIndex: ArrayLike<number>; skinWeight: ArrayLike<number> }, bind: Float32Array) {
  const V = m.weld.length, rig = makeRig({ joints } as Asset, 'right', new THREE.Object3D()), J = (n: string) => joints.findIndex((j) => j.name === n)
  const restInv = joints.map((j) => new THREE.Matrix4().compose(new THREE.Vector3().fromArray(j.p), new THREE.Quaternion().fromArray(j.q), new THREE.Vector3(1, 1, 1)).invert())
  const one = new THREE.Vector3(1, 1, 1)
  // one split vertex per welded point is enough for the maths
  const rep = new Uint32Array(m.points); m.weld.forEach((w, i) => (rep[w] = i))
  const restP = new Float64Array(m.points * 3); for (let w = 0; w < m.points; w++) for (let k = 0; k < 3; k++) restP[w * 3 + k] = m.pos[rep[w] * 3 + k]

  /** angle-free area normals, only where asked: enough to compare two shapes of the same mesh */
  const corner = Uint32Array.from(m.tri, (v) => m.weld[v])
  const localNormals = (P: Float64Array, on: Float64Array) => {
    const o = new Float64Array(m.points * 3)
    for (let i = 0; i < corner.length; i += 3) {
      const a = corner[i], b = corner[i + 1], c = corner[i + 2]; if (on[a] <= 0 && on[b] <= 0 && on[c] <= 0) continue
      const ux = P[b * 3] - P[a * 3], uy = P[b * 3 + 1] - P[a * 3 + 1], uz = P[b * 3 + 2] - P[a * 3 + 2], vx = P[c * 3] - P[a * 3], vy = P[c * 3 + 1] - P[a * 3 + 1], vz = P[c * 3 + 2] - P[a * 3 + 2]
      const x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx
      o[a * 3] += x; o[a * 3 + 1] += y; o[a * 3 + 2] += z; o[b * 3] += x; o[b * 3 + 1] += y; o[b * 3 + 2] += z; o[c * 3] += x; o[c * 3 + 1] += y; o[c * 3 + 2] += z
    }
    for (let i = 0; i < o.length; i += 3) { const l = Math.hypot(o[i], o[i + 1], o[i + 2]) || 1; o[i] /= l; o[i + 1] /= l; o[i + 2] /= l }
    return o
  }
  const all = new Float64Array(m.points).fill(1), W0 = localNormals(restP, all)

  const smoothed = (src: Float64Array, n: number, on: Float64Array) => {
    let a = Float64Array.from(src), b = Float64Array.from(src)
    const live = Uint32Array.from(on.keys()).filter((i) => on[i] > 0)
    for (let it = 0; it < n; it++) {
      for (let q = 0; q < live.length; q++) {
        const i = live[q]
        let x = 0, y = 0, z = 0, W = 0
        for (let e = lap.start[i]; e < lap.start[i + 1]; e++) { const t = lap.to[e], w = lap.w[e]; x += a[t * 3] * w; y += a[t * 3 + 1] * w; z += a[t * 3 + 2] * w; W += w }
        const s = 0.6 / W, k = 0.4; b[i * 3] = a[i * 3] * k + x * s; b[i * 3 + 1] = a[i * 3 + 1] * k + y * s; b[i * 3 + 2] = a[i * 3 + 2] * k + z * s
      }
      ;[a, b] = [b, a]
    }
    return a
  }

  /** bone matrices, then each point's own blended matrix */
  const posed = (dof: Float32Array) => {
    rig.arm.setFromAxisAngle(new THREE.Vector3(1, 0, 0), 0); rig.solve(dof)
    const M = joints.map((_, i) => new THREE.Matrix4().compose(rig.P[i], rig.Q[i], one).multiply(restInv[i]).elements)
    const at = new Float64Array(m.points * 12), out = new Float64Array(m.points * 3)
    for (let w = 0; w < m.points; w++) {
      const i = rep[w]
      for (let k = 0; k < 4; k++) { const s = skin.skinWeight[i * 4 + k]; if (!s) continue; const e = M[skin.skinIndex[i * 4 + k]]; for (let c = 0; c < 4; c++) for (let r = 0; r < 3; r++) at[w * 12 + c * 3 + r] += e[c * 4 + r] * s }
      for (let r = 0; r < 3; r++) out[w * 3 + r] = at[w * 12 + r] * restP[w * 3] + at[w * 12 + 3 + r] * restP[w * 3 + 1] + at[w * 12 + 6 + r] * restP[w * 3 + 2] + at[w * 12 + 9 + r]
    }
    return { at, out }
  }
  const turn = (at: Float64Array, w: number) => { // the rotation inside a blended matrix
    const x = norm([at[w * 12], at[w * 12 + 1], at[w * 12 + 2]]), y0: V3 = [at[w * 12 + 3], at[w * 12 + 4], at[w * 12 + 5]], y = norm(sub(y0, mul(x, dot(x, y0))))
    return [x, y, cross(x, y)] as [V3, V3, V3]
  }
  const fwd = (R: [V3, V3, V3], v: V3): V3 => add(add(mul(R[0], v[0]), mul(R[1], v[1])), mul(R[2], v[2])), back = (R: [V3, V3, V3], v: V3): V3 => [dot(R[0], v), dot(R[1], v), dot(R[2], v)]

  const shapes: Shape[] = [], drives: Drive[] = []
  { const { out } = posed(bind); let e = 0; for (let i = 0; i < out.length; i++) e = Math.max(e, Math.abs(out[i] - restP[i])); if (e > 3e-4) console.warn('bind pose is off by', e) }
  const write = (name: string, at: Float64Array, lbs: Float64Array, target: Float64Array, on: Float64Array) => {
    const G2 = localNormals(target, on), position = new Float32Array(V * 3), normal = new Float32Array(V * 3)
    for (let i = 0; i < V; i++) {
      const w = m.weld[i]; if (on[w] <= 0) continue
      const A = at.subarray(w * 12, w * 12 + 12), d: V3 = [0, 1, 2].map((k) => target[w * 3 + k] - lbs[w * 3 + k]) as V3
      // undo the blended matrix exactly, so the vertex shader lands on the target
      const a: V3 = [A[0], A[1], A[2]], b: V3 = [A[3], A[4], A[5]], c: V3 = [A[6], A[7], A[8]], det = dot(a, cross(b, c)) || 1e-9
      position.set([dot(d, cross(b, c)) / det, dot(d, cross(c, a)) / det, dot(d, cross(a, b)) / det], i * 3)
      const R = turn(at, w), n0: V3 = [nor[i * 3], nor[i * 3 + 1], nor[i * 3 + 2]], g0: V3 = [W0[w * 3], W0[w * 3 + 1], W0[w * 3 + 2]], g = back(R, [G2[w * 3], G2[w * 3 + 1], G2[w * 3 + 2]])
      const n1 = norm(add(n0, sub(g, g0))), f = Math.min(1, on[w] * 1.5); normal.set(mul(sub(n1, n0), f), i * 3)
    }
    shapes.push({ name, position, normal })
  }

  interface Fold { name: string; at: number; reach: number; dof: [number, number][]; by: number; to: number; passes: number; contact?: number; extra?: (p: V3, n: V3, w: number) => number; core?: number }
  const make = (f: Fold) => {
    const dof = Float32Array.from(bind); for (const [s, v] of f.dof) dof[s] = v
    const { at, out: lbs } = posed(dof), C = joints[f.at].p as V3, on = new Float64Array(m.points)
    for (let w = 0; w < m.points; w++) on[w] = smooth(f.reach, f.reach * (f.core ?? 0.5), len(sub([restP[w * 3], restP[w * 3 + 1], restP[w * 3 + 2]], C)))
    // relax the pose, but carry the sculpted detail along with it
    const s0 = smoothed(restP, f.passes, on), s1 = smoothed(lbs, f.passes, on), target = Float64Array.from(lbs)
    for (let w = 0; w < m.points; w++) { if (on[w] <= 0) continue; const d = fwd(turn(at, w), [restP[w * 3] - s0[w * 3], restP[w * 3 + 1] - s0[w * 3 + 1], restP[w * 3 + 2] - s0[w * 3 + 2]]); for (let k = 0; k < 3; k++) target[w * 3 + k] += (s1[w * 3 + k] + d[k] - lbs[w * 3 + k]) * on[w] }
    if (f.contact !== undefined) {
      // the two halves of a folded finger meet on the plane that halves the bend, and push flesh out sideways
      const c = f.at, up = joints[c].parent, P = rig.P[c].toArray() as V3, z = new THREE.Vector3(0, 0, -1)
      const b = z.clone().applyQuaternion(rig.Q[c]).toArray() as V3, a = z.clone().applyQuaternion(rig.Q[up]).toArray() as V3, n = norm(add(a, b)), X = new THREE.Vector3(1, 0, 0).applyQuaternion(rig.Q[c]).toArray() as V3
      const inv = new THREE.Quaternion().fromArray(joints[c].q).invert(), v = new THREE.Vector3(), before = Float64Array.from(target)
      for (let w = 0; w < m.points; w++) {
        if (on[w] <= 0.05) continue
        v.fromArray(restP, w * 3).sub(new THREE.Vector3().fromArray(C)).applyQuaternion(inv); if (v.y > 0.001) continue
        const side = -v.z - f.contact >= 0 ? 1 : -1, p: V3 = [target[w * 3], target[w * 3 + 1], target[w * 3 + 2]], h = dot(sub(p, P), n) * side
        const gap = 0.00012, need = gap + 0.0012 - h; if (need <= 0) continue
        const push = h < gap ? gap - h : 0, soft = (need * need) / 0.0052 * (h < gap ? 0 : 1), x = dot(sub(p, P), X), out = Math.min(0.0011, push * 0.4) * Math.tanh(x / 0.003)
        for (let k = 0; k < 3; k++) target[w * 3 + k] += n[k] * side * (push + soft * 0.3) + X[k] * out
      }
      const t2 = smoothed(target, 2, on); for (let i = 0; i < target.length; i++) target[i] = t2[i] * 0.5 + target[i] * 0.5
      void before
    }
    if (f.extra) for (let w = 0; w < m.points; w++) {
      const p: V3 = [restP[w * 3], restP[w * 3 + 1], restP[w * 3 + 2]], n: V3 = [W0[w * 3], W0[w * 3 + 1], W0[w * 3 + 2]], h = f.extra(p, n, w)
      if (Math.abs(h) < 1e-6) continue; if (on[w] <= 0) on[w] = 0.01; const o = fwd(turn(at, w), n); for (let k = 0; k < 3; k++) target[w * 3 + k] += o[k] * h
    }
    // extras can reach outside the relaxed zone; the normals there have to follow too
    if (f.extra) for (let w = 0; w < m.points; w++) if (on[w] > 0 && on[w] < 1) { const d = Math.hypot(target[w * 3] - lbs[w * 3], target[w * 3 + 1] - lbs[w * 3 + 1], target[w * 3 + 2] - lbs[w * 3 + 2]); if (d > 2e-5) on[w] = Math.max(on[w], 0.7) }
    write(f.name, at, lbs, target, on); drives.push({ name: f.name, slot: f.by, from: bind[f.by], to: f.to })
  }

  /** cord along the back of the hand from the wrist to a knuckle, height in metres */
  const cord = (f: Finger, high: number) => {
    const K = joints[J(jointName(f, 1))].p as V3, W: V3 = [K[0] * 0.28 - 0.001, 0, -0.012]
    return (p: V3, n: V3) => {
      const dx = K[0] - W[0], dz = K[2] - W[2], L2 = dx * dx + dz * dz, t = ((p[0] - W[0]) * dx + (p[2] - W[2]) * dz) / L2
      if (t < -0.1 || t > 1.15 || n[1] < 0.2) return 0
      const d = Math.hypot(p[0] - (W[0] + dx * t), p[2] - (W[2] + dz * t)), along = smooth(0.12, 0.5, t) * smooth(1.1, 0.88, t)
      return high * along * smooth(0.2, 0.6, n[1]) * (g2(d / 0.0021) - 0.34 * g2(d / 0.0055))
    }
  }
  const limbs = FINGERS.slice(1) as Exclude<Finger, 'thumb'>[]
  for (const f of limbs) {
    const s = slot[f], K = joints[J(jointName(f, 1))].p as V3, size = f === 'pinky' ? 0.8 : 1
    make({ name: `${f}.pip`, at: J(jointName(f, 2)), reach: 0.019 * size, dof: [[s + 1, 96], [s + 2, 40]], by: s + 1, to: 96, passes: 14, contact: 0 })
    make({ name: `${f}.dip`, at: J(jointName(f, 3)), reach: 0.012 * size, dof: [[s + 2, 58]], by: s + 2, to: 58, passes: 7, contact: 0 })
    const drop = cord(f, -0.0008)
    make({ name: `${f}.mcp`, at: J(jointName(f, 1)), reach: 0.034 * size, dof: [[s, 84]], by: s, to: 84, passes: 22,
      extra: (p, n) => { const d = Math.hypot(p[0] - K[0], (p[2] - K[2] - 0.001) * 0.9); return drop(p, n) + smooth(0.1, 0.6, n[1]) * (0.0016 * g2(d / 0.0072) - 0.0005 * g2(d / 0.014)) * size } })
    const lift = cord(f, f === 'pinky' ? 0.0009 : 0.0013)
    make({ name: `${f}.lift`, at: J(jointName(f, 1)), reach: 0, dof: [], by: s, to: -14, passes: 0, extra: lift })
  }
  make({ name: 'thumb.ip', at: J(jointName('thumb', 2)), reach: 0.019, dof: [[4, 66]], by: 4, to: 66, passes: 12, contact: 0 })
  make({ name: 'thumb.mcp', at: J(jointName('thumb', 1)), reach: 0.026, dof: [[3, 46]], by: 3, to: 46, passes: 14 })
  make({ name: 'thumb.fold', at: J(jointName('thumb', 0)), reach: 0.062, core: 0.75, dof: [[0, 28], [1, 44], [2, 64]], by: 1, to: 44, passes: 60 })
  make({ name: 'thumb.wide', at: J(jointName('thumb', 0)), reach: 0.062, core: 0.75, dof: [[0, 62], [1, 6], [2, 22]], by: 0, to: 62, passes: 60 })
  return { shapes, drives }
}
