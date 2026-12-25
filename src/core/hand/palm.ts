import * as THREE from 'three/webgpu'
import type { Asset } from './asset'
import type { Rig } from './rig'
import type { PalmPatch } from './types'

const m = new THREE.Matrix4(), v = new THREE.Vector3(), o = new THREE.Vector3(), t = new THREE.Vector3()

/** Palmar skin of the palm and the insides of the fingers, welded, in bind pose. */
export function palmPatch(asset: Asset, rig: Rig, mesh: THREE.SkinnedMesh, root: THREE.Object3D): PalmPatch {
  const g = asset.geometry, pos = g.attributes.position, nor = g.attributes.normal
  const si = g.attributes.skinIndex, sw = g.attributes.skinWeight, idx = g.index!
  const skin = g.groups[0], J = asset.joints
  const armish = J.map((j) => j.kind === 'arm')
  const inside = (i: number) => {
    let arm = 0
    for (let k = 0; k < 4; k++) if (armish[si.getComponent(i, k)]) arm += sw.getComponent(i, k)
    if (arm > 0.35) return false
    // palmar relative to the bone that owns the vertex, so the turned thumb is judged by its own pad
    const b = J[si.getX(i)]
    v.set(0, -1, 0).applyQuaternion(rest(b.q))
    return v.dot(t.fromBufferAttribute(nor, i)) > 0.12
  }
  const keep = new Int32Array(pos.count).fill(-1), key = new Map<string, number>(), out: number[] = [], tris: number[] = []
  const id = (i: number) => {
    if (keep[i] >= 0) return keep[i]
    // weld across texture seams
    const k = `${Math.round(pos.getX(i) * 2e5)},${Math.round(pos.getY(i) * 2e5)},${Math.round(pos.getZ(i) * 2e5)}`
    let w = key.get(k)
    if (w === undefined) { w = out.length; out.push(i); key.set(k, w) }
    return (keep[i] = w)
  }
  for (let f = skin.start; f < skin.start + skin.count; f += 3) {
    const a = idx.getX(f), b = idx.getX(f + 1), c = idx.getX(f + 2)
    if (inside(a) && inside(b) && inside(c)) tris.push(id(a), id(b), id(c))
  }
  const n = out.length, P = new Float32Array(n * 3), N = new Float32Array(n * 3), UV = new Float32Array(n * 2)
  const SI = new Uint8Array(n * 4), SW = new Float32Array(n * 4)
  // seen from below the palm is nearly flat, so a planar projection is close to unstretched
  let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9
  out.forEach((i) => { x0 = Math.min(x0, pos.getX(i)); x1 = Math.max(x1, pos.getX(i)); z0 = Math.min(z0, pos.getZ(i)); z1 = Math.max(z1, pos.getZ(i)) })
  const scale = Math.max(x1 - x0, z1 - z0)
  out.forEach((i, w) => {
    for (let k = 0; k < 3; k++) { P[w * 3 + k] = pos.getComponent(i, k); N[w * 3 + k] = nor.getComponent(i, k) }
    UV[w * 2] = (pos.getX(i) - x0) / scale; UV[w * 2 + 1] = (z1 - pos.getZ(i)) / scale
    for (let k = 0; k < 4; k++) { SI[w * 4 + k] = si.getComponent(i, k); SW[w * 4 + k] = sw.getComponent(i, k) }
  })
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.BufferAttribute(P, 3))
  geometry.setAttribute('normal', new THREE.BufferAttribute(N, 3))
  geometry.setAttribute('uv', new THREE.BufferAttribute(UV, 2))
  geometry.setAttribute('skinIndex', new THREE.BufferAttribute(SI, 4))
  geometry.setAttribute('skinWeight', new THREE.BufferAttribute(SW, 4))
  geometry.setIndex(tris)

  const morphs = (g.morphAttributes.position ?? []).map((a) => {
    const at: number[] = []
    out.forEach((i, w) => { if (a.getX(i) || a.getY(i) || a.getZ(i)) at.push(w) })
    return { a, at: Int32Array.from(at) }
  })
  const tmp = new Float32Array(n * 3), mats = J.map(() => new THREE.Matrix4()), inv = new THREE.Matrix4()
  return {
    geometry, scale,
    follow(position, normal, space = 'root') {
      tmp.set(P)
      const w = mesh.morphTargetInfluences
      if (w) morphs.forEach(({ a, at }, k) => {
        const s = w[k]
        if (s > 1e-3) for (let j = 0; j < at.length; j++) {
          const q = at[j], i = out[q]
          tmp[q * 3] += s * a.getX(i); tmp[q * 3 + 1] += s * a.getY(i); tmp[q * 3 + 2] += s * a.getZ(i)
        }
      })
      if (space === 'root') inv.copy(root.matrixWorld).invert(); else inv.identity()
      for (let j = 0; j < mats.length; j++) mats[j].multiplyMatrices(rig.bones[j].matrixWorld, rig.skeleton.boneInverses[j]).premultiply(inv)
      for (let i = 0; i < n; i++) {
        m.elements.fill(0)
        for (let k = 0; k < 4; k++) {
          const s = SW[i * 4 + k]
          if (s) for (let e = 0, b = mats[SI[i * 4 + k]].elements; e < 16; e++) m.elements[e] += s * b[e]
        }
        o.fromArray(tmp, i * 3).applyMatrix4(m).toArray(position, i * 3)
        if (normal) v.fromArray(N, i * 3).transformDirection(m).toArray(normal, i * 3)
      }
    },
  }
}

const rq = new THREE.Quaternion()
const rest = (q: number[]) => rq.fromArray(q)
