// Everything that stands still, once more, as one plain shape that only throws shadows. The flame draws its shadows six
// ways every frame, and from 130 pieces of furniture with rounded edges that cost more than the rest of the picture.
import * as THREE from 'three/webgpu'
import { PLATE_IN, PLATE_OUT } from './plan.ts'

/** Nothing further off than this can throw a shadow anybody sees. */
const ROOM = new THREE.Box3(new THREE.Vector3(-4, -2.6, -6), new THREE.Vector3(5, 5, 4))

export function shade(things: Iterable<THREE.Object3D>) {
  const solid: number[] = [], thin: number[] = []
  const v = new THREE.Vector3(), box = new THREE.Box3(), size = new THREE.Vector3(), whole = new THREE.Matrix4(), one = new THREE.Matrix4()
  const add = (g: THREE.BufferGeometry, m: THREE.Matrix4, out: number[]) => {
    const p = g.attributes.position, index = g.index, n = index ? index.count : p.count
    const at = new Float32Array(p.count * 3)
    box.makeEmpty()
    for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i).applyMatrix4(m); box.expandByPoint(v); v.toArray(at, i * 3) }
    if (!box.intersectsBox(ROOM)) return
    // The further from where a flame can stand, the rounder the corners may be. What lies beside it keeps every edge.
    const d = Math.min(box.distanceToPoint(PLATE_IN), box.distanceToPoint(PLATE_OUT))
    const cell = d < 0.5 && box.getSize(size).length() < 0.5 ? 0.002 : Math.min(0.04, Math.max(0.008, 0.016 * d))
    const first = new Map<number, number>(), as = new Uint32Array(p.count)
    for (let i = 0; i < p.count; i++) {
      const k = Math.floor(at[i * 3] / cell + 4096) + Math.floor(at[i * 3 + 1] / cell + 4096) * 8192 + Math.floor(at[i * 3 + 2] / cell + 4096) * 67108864
      const seen = first.get(k)
      if (seen === undefined) first.set(k, i)
      as[i] = seen ?? i
    }
    const flip = m.determinant() < 0
    for (let i = 0; i < n; i += 3) {
      const a = as[index ? index.getX(i) : i], b = as[index ? index.getX(i + 1) : i + 1], c = as[index ? index.getX(i + 2) : i + 2]
      if (a === b || b === c || a === c) continue
      let near = true
      for (let k = 0; k < 3 && near; k++) {
        const x = at[a * 3 + k], y = at[b * 3 + k], z = at[c * 3 + k], lo = ROOM.min.getComponent(k), hi = ROOM.max.getComponent(k)
        near = !((x < lo && y < lo && z < lo) || (x > hi && y > hi && z > hi))
      }
      if (!near) continue
      for (const j of flip ? [a, c, b] : [a, b, c]) out.push(at[j * 3], at[j * 3 + 1], at[j * 3 + 2])
    }
  }
  for (const o of things) {
    o.updateWorldMatrix(true, true)
    o.traverseVisible((x: any) => {
      if (!x.isMesh || x.userData.quiet) return
      const out = [x.material].flat()[0].side === THREE.DoubleSide ? thin : solid
      if (!x.isInstancedMesh) add(x.geometry, x.matrixWorld, out)
      else for (let i = 0; i < x.count; i++) { x.getMatrixAt(i, one); add(x.geometry, whole.multiplyMatrices(x.matrixWorld, one), out) }
    })
  }
  const group = new THREE.Group()
  for (const [list, side] of [[solid, THREE.FrontSide], [thin, THREE.DoubleSide]] as const) {
    if (!list.length) continue
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(list), 3))
    const mesh = new THREE.Mesh(g, new THREE.MeshBasicNodeMaterial({ side }))
    mesh.name = 'shade'
    mesh.castShadow = true
    mesh.layers.set(2)
    group.add(mesh)
  }
  return group
}
