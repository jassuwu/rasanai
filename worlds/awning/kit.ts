import * as THREE from 'three/webgpu'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'

const m = new THREE.Matrix4()
const q = new THREE.Quaternion()
const e = new THREE.Euler()
const s = new THREE.Vector3(1, 1, 1)
const p = new THREE.Vector3()

/** Collects loose pieces and turns them into one mesh per material, because a street is hundreds of small things. */
export class Kit {
  private parts = new Map<THREE.Material, THREE.BufferGeometry[]>()
  /** Everything added goes through this first: set it to a house's own frame. */
  frame = new THREE.Matrix4()

  add(material: THREE.Material, geometry: THREE.BufferGeometry, x = 0, y = 0, z = 0, ry = 0, rx = 0, rz = 0) {
    let g = geometry.index ? geometry.toNonIndexed() : geometry.clone()
    for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal' && k !== 'uv') g.deleteAttribute(k)
    g.applyMatrix4(m.compose(p.set(x, y, z), q.setFromEuler(e.set(rx, ry, rz)), s))
    g.applyMatrix4(this.frame)
    let list = this.parts.get(material)
    if (!list) this.parts.set(material, (list = []))
    list.push(g)
    return g
  }

  build(o: { cast?: boolean; receive?: boolean } = {}) {
    const group = new THREE.Group()
    for (const [material, list] of this.parts) {
      const mesh = new THREE.Mesh(mergeGeometries(list), material)
      mesh.castShadow = (o.cast ?? true) && !material.userData.glow
      mesh.receiveShadow = o.receive ?? true
      mesh.name = material.name
      group.add(mesh)
      for (const g of list) g.dispose()
    }
    this.parts.clear()
    return group
  }
}

/** A box whose edges have been touched by people: small bevels catch the light. UVs are in metres. */
export function block(w: number, h: number, d: number, r = 0.008, seg = 1) {
  r = Math.min(r, w / 2.01, h / 2.01, d / 2.01)
  const shape = new THREE.Shape()
  const x = w / 2 - r, y = h / 2 - r
  shape.moveTo(-x, -y); shape.lineTo(x, -y); shape.lineTo(x, y); shape.lineTo(-x, y); shape.closePath()
  const g = new THREE.ExtrudeGeometry(shape, { depth: d - 2 * r, bevelEnabled: true, bevelSize: r, bevelThickness: r, bevelSegments: seg, steps: 1 })
  g.translate(0, 0, -(d - 2 * r) / 2)
  return boxUV(g)
}

/** Projects UVs from the three axes in metres, so that scanned surfaces keep their real scale. */
export function boxUV(g: THREE.BufferGeometry, scale = 1) {
  const out = g.index ? g.toNonIndexed() : g
  const pos = out.attributes.position, nor = out.attributes.normal, uv = new Float32Array(pos.count * 2)
  for (let i = 0; i < pos.count; i++) {
    const nx = Math.abs(nor.getX(i)), ny = Math.abs(nor.getY(i)), nz = Math.abs(nor.getZ(i))
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i)
    if (nz >= nx && nz >= ny) { uv[i * 2] = x; uv[i * 2 + 1] = y } else if (nx >= ny) { uv[i * 2] = z; uv[i * 2 + 1] = y } else { uv[i * 2] = x; uv[i * 2 + 1] = z }
    uv[i * 2] *= scale; uv[i * 2 + 1] *= scale
  }
  out.setAttribute('uv', new THREE.BufferAttribute(uv, 2))
  return out
}

/** A round bar between two points. */
export function bar(a: THREE.Vector3, b: THREE.Vector3, r: number, sides = 10) {
  const d = b.clone().sub(a)
  const g = new THREE.CylinderGeometry(r, r, d.length(), sides, 1)
  g.applyQuaternion(q.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize()))
  g.translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2)
  return g
}

export function tube(points: THREE.Vector3[], r: number, sides = 8, steps = 24, closed = false) {
  return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points, closed), steps, r, sides, closed)
}

/** A wall with real openings in it, so windows have reveals. Holes are [x, y, w, h] from the lower left corner. */
export function wall(w: number, h: number, holes: number[][], depth = 0.24, top?: (x: number) => number) {
  const shape = new THREE.Shape()
  shape.moveTo(0, 0); shape.lineTo(w, 0)
  shape.lineTo(w, top ? top(w) : h); shape.lineTo(0, top ? top(0) : h); shape.closePath()
  for (const [x, y, a, b] of holes) {
    const path = new THREE.Path()
    path.moveTo(x, y); path.lineTo(x, y + b); path.lineTo(x + a, y + b); path.lineTo(x + a, y); path.closePath()
    shape.holes.push(path)
  }
  const g = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: false })
  g.translate(0, 0, -depth)
  return boxUV(g)
}

/**
 * Found models each come described a little differently: one is cut out by its picture, one has two sides, one is of a
 * finer class. None of it can be seen here, and every difference is one more big shader to wait for on a first visit.
 */
export function alike<T extends THREE.Object3D>(root: T): T {
  root.traverse((o) => {
    const mesh = o as THREE.Mesh, m = mesh.material as THREE.MeshStandardMaterial & { isMeshPhysicalMaterial?: boolean }
    if (!mesh.isMesh || Array.isArray(mesh.material)) return
    // lamp glass, which would be drawn twice, back and front, with a shader for each
    if (m.transparent) m.forceSinglePass = true
    if (!m.map || m.transparent) return
    let to = m
    if (m.isMeshPhysicalMaterial) {
      to = new THREE.MeshStandardNodeMaterial() as unknown as typeof m
      to.name = m.name
      to.color.copy(m.color); to.normalScale.copy(m.normalScale)
      for (const k of ['map', 'normalMap', 'roughnessMap', 'metalnessMap'] as const) to[k] = m[k]
      to.roughness = m.roughness; to.metalness = m.metalness
      mesh.material = to
    }
    to.side = THREE.DoubleSide
    to.alphaTest = 0.3
    to.emissiveMap = null; to.emissive.setScalar(0)
    mesh.receiveShadow = true
  })
  return root
}
