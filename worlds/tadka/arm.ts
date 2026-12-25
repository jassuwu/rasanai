// The hand model ends just past the elbow. Reaching across a stove shows that end, so here the arm goes on: what lies beyond
// the elbow is drawn out, more the further up it is. The forearm that you look at keeps its shape.
import * as THREE from 'three/webgpu'
import type { Hand } from '@core/hand'

const FROM = 0.2, MORE = 17

export function longer(h: Hand) {
  const seen = new Set<THREE.BufferGeometry>()
  h.root.traverse((o) => {
    const g = (o as THREE.SkinnedMesh).isSkinnedMesh ? (o as THREE.SkinnedMesh).geometry : null
    if (!g || seen.has(g) || g.userData.longer) return
    seen.add(g); g.userData.longer = true
    const at = g.attributes.position as THREE.BufferAttribute, n = g.attributes.normal as THREE.BufferAttribute, v = new THREE.Vector3()
    for (let i = 0; i < at.count; i++) {
      const past = at.getZ(i) - FROM
      if (past <= 0) continue
      at.setZ(i, FROM + past + MORE * past * past)
      v.fromBufferAttribute(n, i); v.z /= 1 + 2 * MORE * past; v.normalize()
      n.setXYZ(i, v.x, v.y, v.z)
    }
    at.needsUpdate = n.needsUpdate = true
  })
}
