// Small modelling bench: lofts, sweeps and bevels. Everything returns plain indexed geometry with normals and uvs.
import * as THREE from 'three/webgpu'
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'

export const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z)

export function lathe(points: [number, number][], segments = 64, smoothness = 0) {
  let pts = points.map(([r, y]) => new THREE.Vector2(r, y))
  if (smoothness) pts = new THREE.SplineCurve(pts).getPoints(smoothness)
  return new THREE.LatheGeometry(pts, segments)
}

/** Stack of superellipses: `[y, half width, half depth, roundness (2 is an ellipse, 8 almost a box), z offset]`. */
export function loft(sections: [number, number, number, number, number?][], around = 72, smooth = 0) {
  let rows = sections.map((s) => [s[0], s[1], s[2], s[3], s[4] ?? 0])
  if (smooth) {
    const at = (k: number, i: number) => {
      const n = rows.length - 1, f = Math.min(n - 1e-6, k * n), a = Math.floor(f), t = f - a
      const p = (j: number) => rows[Math.max(0, Math.min(n, j))][i]
      const [w, x, y, z] = [p(a - 1), p(a), p(a + 1), p(a + 2)]
      return 0.5 * (2 * x + (y - w) * t + (2 * w - 5 * x + 4 * y - z) * t * t + (3 * x - w - 3 * y + z) * t * t * t)
    }
    const made: number[][] = []
    for (let i = 0; i <= smooth; i++) made.push([0, 1, 2, 3, 4].map((c) => at(i / smooth, c)))
    rows = made
  }
  const pos: number[] = [], uv: number[] = [], idx: number[] = []
  for (let r = 0; r < rows.length; r++) {
    const [y, w, d, n, oz] = rows[r]
    for (let i = 0; i <= around; i++) {
      const a = (i / around) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a)
      pos.push(Math.sign(c) * Math.abs(c) ** (2 / n) * w, y, Math.sign(s) * Math.abs(s) ** (2 / n) * d + oz)
      uv.push(i / around, r / (rows.length - 1))
    }
  }
  const w = around + 1
  for (let r = 0; r < rows.length - 1; r++) for (let i = 0; i < around; i++) {
    const a = r * w + i
    idx.push(a, a + w, a + 1, a + 1, a + w, a + w + 1)
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
  g.setIndex(idx)
  g.computeVertexNormals()
  // The seam would otherwise show as a crease.
  const N = g.attributes.normal
  for (let r = 0; r < rows.length; r++) {
    const a = r * w, b = a + around
    const v = new THREE.Vector3().fromBufferAttribute(N, a).add(new THREE.Vector3().fromBufferAttribute(N, b)).normalize()
    N.setXYZ(a, v.x, v.y, v.z); N.setXYZ(b, v.x, v.y, v.z)
  }
  return g
}

/** Wire along a list of points, with rounded ends left open. `radius` may vary along it. */
export function wire(points: THREE.Vector3[], radius: number | ((k: number) => number), sides = 6, closed = false) {
  const n = points.length, pos: number[] = [], nor: number[] = [], uv: number[] = [], idx: number[] = []
  const t = new THREE.Vector3(), u = new THREE.Vector3(), v = new THREE.Vector3(), prev = new THREE.Vector3()
  let along = 0
  for (let i = 0; i < n; i++) {
    const a = points[closed ? (i - 1 + n) % n : Math.max(0, i - 1)], b = points[closed ? (i + 1) % n : Math.min(n - 1, i + 1)]
    t.copy(b).sub(a).normalize()
    if (i === 0) { u.set(0, 0, 1); if (Math.abs(t.z) > 0.9) u.set(0, 1, 0); u.addScaledVector(t, -u.dot(t)).normalize() } else { u.copy(prev).addScaledVector(t, -prev.dot(t)).normalize(); along += points[i].distanceTo(points[i - 1]) }
    prev.copy(u)
    v.crossVectors(t, u)
    const r = typeof radius === 'number' ? radius : radius(i / (n - 1))
    for (let s = 0; s <= sides; s++) {
      const c = Math.cos((s / sides) * Math.PI * 2), d = Math.sin((s / sides) * Math.PI * 2)
      const nx = u.x * c + v.x * d, ny = u.y * c + v.y * d, nz = u.z * c + v.z * d
      nor.push(nx, ny, nz)
      pos.push(points[i].x + nx * r, points[i].y + ny * r, points[i].z + nz * r)
      uv.push(along, s / sides)
    }
  }
  const w = sides + 1, rows = closed ? n : n - 1
  for (let i = 0; i < rows; i++) for (let s = 0; s < sides; s++) {
    const a = i * w + s, b = ((i + 1) % n) * w + s
    idx.push(a, a + 1, b, a + 1, b + 1, b)
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3))
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
  g.setIndex(idx)
  return g
}

export const ring = (r: number, z: number, thick: number, segments = 128, sides = 8) =>
  wire(Array.from({ length: segments }, (_, i) => V(Math.cos((i / segments) * Math.PI * 2) * r, Math.sin((i / segments) * Math.PI * 2) * r, z)), thick, sides, true)

export function box(w: number, h: number, d: number, r = 0.004, seg = 3) {
  const g = new RoundedBoxGeometry(w, h, d, seg, Math.min(r, w / 2.01, h / 2.01, d / 2.01))
  return mergeVertices(g)
}

export function moved(g: THREE.BufferGeometry, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) {
  return g.applyMatrix4(new THREE.Matrix4().compose(V(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), V(1, 1, 1)))
}

export function join(list: THREE.BufferGeometry[]) {
  const clean = list.map((g) => {
    const c = new THREE.BufferGeometry()
    for (const k of ['position', 'normal', 'uv']) c.setAttribute(k, g.attributes[k] ?? new THREE.Float32BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2))
    c.setIndex(g.index ?? [...Array(g.attributes.position.count).keys()])
    return c
  })
  return mergeGeometries(clean)!
}

export function mesh(g: THREE.BufferGeometry, m: THREE.Material, cast = true, receive = true) {
  const o = new THREE.Mesh(g, m)
  o.castShadow = cast
  o.receiveShadow = receive
  return o
}

/** A picture drawn by hand in code. */
export function drawn(w: number, h: number, draw: (c: CanvasRenderingContext2D, w: number, h: number) => void, srgb = true) {
  const el = document.createElement('canvas')
  el.width = w; el.height = h
  draw(el.getContext('2d')!, w, h)
  const t = new THREE.CanvasTexture(el)
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace
  t.anisotropy = 8
  t.generateMipmaps = true
  t.minFilter = THREE.LinearMipmapLinearFilter
  return t
}
