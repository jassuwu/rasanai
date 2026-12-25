import * as THREE from 'three/webgpu'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'

const KEEP = ['position', 'normal', 'uv'] as const

/** Everything in `root` that never moves on its own, joined into one mesh per material. `apart` stays as it is. */
export function fuse(root: THREE.Object3D, apart: readonly THREE.Object3D[] = []) {
  root.updateMatrixWorld(true)
  const home = root.matrixWorld.clone().invert(), out = new Set(apart)
  const sets = new Map<string, { like: THREE.Mesh; parts: THREE.BufferGeometry[]; was: THREE.Mesh[] }>()
  const walk = (o: THREE.Object3D) => {
    if (out.has(o) || o.userData.apart || (!o.visible && o !== root)) return
    for (const c of o.children) walk(c)
    const m = o as THREE.Mesh
    if (!m.isMesh || (m as any).isInstancedMesh || (m as any).isSkinnedMesh || Array.isArray(m.material) || m.morphTargetInfluences || !KEEP.every((k) => m.geometry.attributes[k])) return
    const key = [m.material.uuid, m.layers.mask, m.castShadow, m.receiveShadow, m.renderOrder].join()
    let s = sets.get(key)
    if (!s) sets.set(key, (s = { like: m, parts: [], was: [] }))
    const g = new THREE.BufferGeometry()
    for (const k of KEEP) {
      const a = m.geometry.attributes[k], v = new Float32Array(a.count * a.itemSize)
      for (let i = 0; i < a.count; i++) for (let n = 0; n < a.itemSize; n++) v[i * a.itemSize + n] = a.getComponent(i, n)
      g.setAttribute(k, new THREE.BufferAttribute(v, a.itemSize))
    }
    g.setIndex(m.geometry.index ? Array.from(m.geometry.index.array) : Array.from({ length: g.attributes.position.count }, (_, i) => i))
    g.applyMatrix4(new THREE.Matrix4().multiplyMatrices(home, m.matrixWorld))
    s.parts.push(g)
    s.was.push(m)
  }
  walk(root)
  for (const s of sets.values()) {
    if (s.parts.length < 2) continue
    const m = new THREE.Mesh(mergeGeometries(s.parts), s.like.material)
    m.layers.mask = s.like.layers.mask
    m.castShadow = s.like.castShadow; m.receiveShadow = s.like.receiveShadow; m.renderOrder = s.like.renderOrder
    for (const o of s.was) o.removeFromParent()
    root.add(m)
  }
}
