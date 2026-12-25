// How much flesh light has to cross, and how sharply the surface turns: the two things soft skin shading needs to know.
import * as THREE from 'three'
import { MeshBVH } from 'three-mesh-bvh'
import type { Lap, Mesh } from './surface.ts'

export function thickness(m: Mesh, nor: Float64Array): Float64Array {
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.BufferAttribute(Float32Array.from(m.pos), 3)); g.setIndex(new THREE.BufferAttribute(Uint32Array.from(m.tri), 1))
  const bvh = new MeshBVH(g), ray = new THREE.Ray(), n = new THREE.Vector3(), t = new THREE.Vector3(), b = new THREE.Vector3()
  const out = new Float64Array(m.weld.length), dirs: [number, number, number][] = [[0, 0, 1]]
  for (const [r, c] of [[0.35, 4], [0.7, 6]]) for (let k = 0; k < c; k++) { const a = (k / c) * Math.PI * 2 + r; dirs.push([r * Math.cos(a), r * Math.sin(a), Math.sqrt(1 - r * r)]) }
  for (let i = 0; i < out.length; i++) {
    n.fromArray(nor, i * 3).negate(); t.set(n.y, n.z, n.x).cross(n).normalize(); b.crossVectors(n, t)
    let s = 0, w = 0
    for (const d of dirs) {
      ray.direction.set(0, 0, 0).addScaledVector(t, d[0]).addScaledVector(b, d[1]).addScaledVector(n, d[2]).normalize()
      ray.origin.fromArray(m.pos, i * 3).addScaledVector(n, 2e-4)
      const h = bvh.raycastFirst(ray, THREE.DoubleSide), l = h ? h.distance : 0.06
      s += d[2] / (l + 0.0008); w += d[2]
    }
    out[i] = w / s // harmonic mean: the thin way out dominates
  }
  return out
}

/** smooth a field over the welded surface */
export function blur(l: Lap, f: Float64Array, steps: number, amount = 0.5) {
  let a = f.slice(), b = new Float64Array(f.length)
  for (let s = 0; s < steps; s++) {
    for (let i = 0; i < a.length; i++) {
      let x = 0, w = 0; for (let k = l.start[i]; k < l.start[i + 1]; k++) { x += l.w[k] * a[l.to[k]]; w += l.w[k] }
      b[i] = a[i] + (w ? x / w - a[i] : 0) * amount
    }
    ;[a, b] = [b, a]
  }
  return a
}

/** signed mean curvature in 1/m, convex positive */
export function curvature(m: Mesh, l: Lap, nor: Float64Array) {
  const n = new Float64Array(m.points * 3), h = new Float64Array(m.points)
  m.weld.forEach((w, i) => n.set([nor[i * 3], nor[i * 3 + 1], nor[i * 3 + 2]], w * 3))
  for (let i = 0; i < m.points; i++) {
    let s = 0
    for (let k = l.start[i]; k < l.start[i + 1]; k++) { const j = l.to[k]; for (let d = 0; d < 3; d++) s += l.w[k] * (l.P[i * 3 + d] - l.P[j * 3 + d]) * n[i * 3 + d] }
    h[i] = s / Math.max(l.area[i], 1e-10) / 2
  }
  return h
}
export const spread = (m: Mesh, f: Float64Array) => Float64Array.from(m.weld, (w) => f[w])
export function gather(m: Mesh, f: Float64Array) { const o = new Float64Array(m.points); m.weld.forEach((w, i) => (o[w] = f[i])); return o }
