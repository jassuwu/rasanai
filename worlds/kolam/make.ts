// Small joinery: boxes with worn edges, turned brass, bent tube, and texture coordinates in metres.
import * as THREE from 'three/webgpu'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'

/** Replaces uv with metres along the face, so every surface texture keeps its real scale. */
export function metric(g: THREE.BufferGeometry, shift = 0) {
  const p = g.attributes.position, n = g.attributes.normal
  const uv = new Float32Array(p.count * 2)
  for (let i = 0; i < p.count; i++) {
    const nx = Math.abs(n.getX(i)), ny = Math.abs(n.getY(i)), nz = Math.abs(n.getZ(i))
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i)
    if (ny >= nx && ny >= nz) { uv[i * 2] = x + shift; uv[i * 2 + 1] = z }
    else if (nx >= nz) { uv[i * 2] = z + shift; uv[i * 2 + 1] = y }
    else { uv[i * 2] = x + shift; uv[i * 2 + 1] = y }
  }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2))
  return g
}

/** A box from corner to corner, edges rounded by `r`, sagging and leaning a little like things that were made by hand. */
export function block(a: [number, number, number], b: [number, number, number], r = 0.012, o: { wear?: number; seed?: number; segments?: number } = {}) {
  const w = b[0] - a[0], h = b[1] - a[1], d = b[2] - a[2]
  let g: THREE.BufferGeometry = new RoundedBoxGeometry(w, h, d, o.segments ?? 3, Math.min(r, w / 2.01, h / 2.01, d / 2.01))
  g.translate((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2)
  if (o.wear) {
    const p = g.attributes.position, s = o.seed ?? 1
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), y = p.getY(i), z = p.getZ(i)
      const k = o.wear
      p.setXYZ(i, x + Math.sin(z * 5.1 + s) * k, y + Math.sin(z * 3.3 + x * 4 + s * 2) * k * 0.7, z + Math.sin(x * 6 + y * 4 + s) * k)
    }
    g.computeVertexNormals()
  }
  g = metric(g, (o.seed ?? 0) * 0.37)
  return g
}

/** Turned on a lathe: [radius, height] in mm. */
export function turned(profile: [number, number][], segments = 40, soft = false) {
  let p = profile.map(([r, y]) => new THREE.Vector2(Math.max(r, 0.0001) / 1000, y / 1000))
  // brass is cast in clay and filed by hand: its beads are round, not cut
  if (soft) p = new THREE.CatmullRomCurve3(p.map((v) => new THREE.Vector3(v.x, v.y, 0)), false, 'centripetal').getPoints(profile.length * 6).map((v) => new THREE.Vector2(Math.max(v.x, 0.0000001), v.y))
  return new THREE.LatheGeometry(p, segments)
}

export function tube(points: [number, number, number][], r: number, o: { closed?: boolean; along?: number; round?: number; tension?: number } = {}) {
  const c = new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p)), o.closed ?? false, 'catmullrom', o.tension ?? 0.5)
  return new THREE.TubeGeometry(c, o.along ?? Math.max(8, points.length * 8), r, o.round ?? 10, o.closed ?? false)
}
export function rod(a: [number, number, number], b: [number, number, number], r: number, round = 10) {
  const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b)
  const g = new THREE.CylinderGeometry(r, r, A.distanceTo(B), round, 1)
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), B.clone().sub(A).normalize()))
  g.translate((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2)
  return g
}

export function merged(list: THREE.BufferGeometry[]) {
  const flat = list.map((g) => {
    const x = g.index ? g.toNonIndexed() : g
    for (const name of Object.keys(x.attributes)) if (!['position', 'normal', 'uv'].includes(name)) x.deleteAttribute(name)
    return x
  })
  return mergeGeometries(flat)!
}

export function solid(g: THREE.BufferGeometry | THREE.BufferGeometry[], m: THREE.Material, shadows = true) {
  const mesh = new THREE.Mesh(Array.isArray(g) ? merged(g) : g, m)
  mesh.castShadow = mesh.receiveShadow = shadows
  return mesh
}
