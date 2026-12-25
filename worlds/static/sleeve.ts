import * as THREE from 'three/webgpu'
import type { Hand } from '@core/hand'
import { asBaked, type Baked } from './scan'

/** A pyjama sleeve pushed up to the elbow, cut to whatever arm it is given. */
export function sleeve(hand: Hand, b: Baked) {
  const g = hand.mesh.geometry
  const pos = g.attributes.position
  const SPOKES = 72
  const from = 0.246
  const to = 0.36
  const centre = new THREE.Vector2()
  let n = 0
  for (let i = 0; i < pos.count; i++) if (pos.getZ(i) > from - 0.02) { centre.x += pos.getX(i); centre.y += pos.getY(i); n++ }
  centre.multiplyScalar(1 / Math.max(1, n))
  const reach = (z0: number, z1: number) => {
    const r = new Float32Array(SPOKES)
    for (let i = 0; i < pos.count; i++) {
      const z = pos.getZ(i)
      if (z < z0 || z > z1) continue
      const x = pos.getX(i) - centre.x
      const y = pos.getY(i) - centre.y
      const a = Math.round(((Math.atan2(y, x) / (Math.PI * 2) + 1) % 1) * SPOKES) % SPOKES
      r[a] = Math.max(r[a], Math.hypot(x, y))
    }
    for (let k = 0; k < SPOKES; k++) if (!r[k]) r[k] = 0.045
    return r.map((_, k) => { let s = 0; for (let d = -4; d <= 4; d++) s += r[(k + d + SPOKES) % SPOKES]; return s / 9 })
  }
  const near = reach(from - 0.012, from + 0.025)
  const far = reach(0.29, 0.34)

  // profile, from the skin outward: under the roll, round it, then two more turns of cloth going up the arm
  const profile: [number, number][] = [[0.012, 1.0], [0.002, 2.2], [-0.003, 4.6], [-0.002, 7.6], [0.004, 9.6], [0.014, 10.2], [0.024, 9.4], [0.03, 7.4], [0.033, 6.8], [0.037, 8.2], [0.047, 9.2], [0.058, 8.2], [0.066, 6.6], [0.08, 7.8], [0.1, 8.8], [0.13, 11], [0.17, 13]]
  const P: number[] = [], U: number[] = [], I: number[] = []
  profile.forEach(([dz, out], i) => {
    for (let k = 0; k <= SPOKES; k++) {
      const a = (k / SPOKES) * Math.PI * 2
      const t = Math.min(1, dz / (to - from))
      const base = near[k % SPOKES] * (1 - t) + far[k % SPOKES] * t
      const crease = Math.sin(a * 5 + i * 0.9) * 0.0011 + Math.sin(a * 11 + i * 2.1) * 0.0006 + Math.sin(a * 2 + 0.7) * 0.0016
      const r = base + out * 0.00062 + crease * Math.min(1, out / 5)
      P.push(centre.x + Math.cos(a) * r, centre.y + Math.sin(a) * r, from + dz + Math.sin(a * 2 + 1) * 0.004 + Math.sin(a * 3 + i) * 0.0012)
      U.push(b.sleeve[0] + (k / SPOKES) * b.sleeve[2], b.sleeve[1] + (i / (profile.length - 1)) * b.sleeve[3])
      if (i && k < SPOKES) { const q = i * (SPOKES + 1) + k; const w = q - SPOKES - 1; I.push(w, w + 1, q, w + 1, q + 1, q) }
    }
  })
  const s = new THREE.BufferGeometry()
  s.setAttribute('position', new THREE.Float32BufferAttribute(P, 3))
  s.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2))
  s.setIndex(I)
  s.computeVertexNormals()
  const mesh = new THREE.Mesh(asBaked(s), b.scan.props)
  mesh.castShadow = mesh.receiveShadow = true

  // the arm bone was bound somewhere other than the wrist's own frame: undo that once
  const bone = hand.mesh.skeleton.bones[0]
  mesh.applyMatrix4(hand.mesh.skeleton.boneInverses[0])
  bone.add(mesh)
  return mesh
}
