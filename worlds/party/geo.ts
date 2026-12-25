import * as THREE from 'three/webgpu'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { dress, isCoat, stuff, stuffOut, type Coat } from './mats'

/** UVs in metres, projected along whichever axis the face points to. */
export function metric(g: THREE.BufferGeometry, scale = 1) {
  const p = g.attributes.position, n = g.attributes.normal
  const uv = new Float32Array(p.count * 2)
  for (let i = 0; i < p.count; i++) {
    const ax = Math.abs(n.getX(i)), ay = Math.abs(n.getY(i)), az = Math.abs(n.getZ(i))
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i)
    if (ax >= ay && ax >= az) { uv[i * 2] = z * scale; uv[i * 2 + 1] = y * scale }
    else if (ay >= az) { uv[i * 2] = x * scale; uv[i * 2 + 1] = z * scale }
    else { uv[i * 2] = x * scale; uv[i * 2 + 1] = y * scale }
  }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2))
  return g
}

/** A box with softened edges. Nothing in a house has a perfect edge. */
export function slab(w: number, h: number, d: number, r = 0.004, seg = 2) {
  return metric(new RoundedBoxGeometry(w, h, d, seg, Math.min(r, w / 2.01, h / 2.01, d / 2.01)))
}

/** A flat panel on a wall, with uv equal to its real place on that wall so that tiles run on across the pieces. */
export function panel(x0: number, x1: number, y0: number, y1: number, sx = 1, sy = 1) {
  const g = new THREE.PlaneGeometry(x1 - x0, y1 - y0, sx, sy)
  g.translate((x0 + x1) / 2, (y0 + y1) / 2, 0)
  const p = g.attributes.position, uv = g.attributes.uv
  for (let i = 0; i < p.count; i++) uv.setXY(i, p.getX(i), p.getY(i))
  return g
}

export type Ring = (a: number) => [x: number, y: number, z: number]

/** Skins a stack of closed rings. `a` runs 0..1 round the ring. */
export function loft(rings: Ring[], sides = 64, o: { capStart?: boolean; capEnd?: boolean; flip?: boolean } = {}) {
  const pos: number[] = [], uv: number[] = [], idx: number[] = []
  const n = sides + 1
  for (let j = 0; j < rings.length; j++) for (let i = 0; i <= sides; i++) {
    const [x, y, z] = rings[j](i === sides ? 0 : i / sides)
    pos.push(x, y, z)
    uv.push(i / sides, j / (rings.length - 1))
  }
  for (let j = 0; j < rings.length - 1; j++) for (let i = 0; i < sides; i++) {
    const a = j * n + i, b = a + 1, c = a + n, d = c + 1
    if (o.flip) idx.push(a, c, b, b, c, d); else idx.push(a, b, c, b, d, c)
  }
  const cap = (j: number, up: boolean) => {
    let cx = 0, cy = 0, cz = 0
    for (let i = 0; i < sides; i++) { cx += pos[(j * n + i) * 3]; cy += pos[(j * n + i) * 3 + 1]; cz += pos[(j * n + i) * 3 + 2] }
    const c = pos.length / 3
    pos.push(cx / sides, cy / sides, cz / sides); uv.push(0.5, 0.5)
    for (let i = 0; i < sides; i++) { const a = j * n + i, b = a + 1; if (up !== !!o.flip) idx.push(c, a, b); else idx.push(c, b, a) }
  }
  if (o.capStart) cap(0, false)
  if (o.capEnd) cap(rings.length - 1, true)
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
  g.setIndex(idx)
  g.computeVertexNormals()
  // close the seam
  const N = g.attributes.normal
  for (let j = 0; j < rings.length; j++) {
    const a = j * n, b = a + sides
    const x = N.getX(a) + N.getX(b), y = N.getY(a) + N.getY(b), z = N.getZ(a) + N.getZ(b), l = Math.hypot(x, y, z) || 1
    N.setXYZ(a, x / l, y / l, z / l); N.setXYZ(b, x / l, y / l, z / l)
  }
  return g
}

/** A superellipse ring: k 2 is an ellipse, larger goes square. Different depth in front and behind if asked. */
export function oval(cx: number, y: number, cz: number, rx: number, rz: number, k = 2, back = rz): Ring {
  return (a) => {
    const t = a * Math.PI * 2, c = Math.cos(t), s = Math.sin(t)
    const e = 2 / k
    return [cx + Math.sign(c) * Math.pow(Math.abs(c), e) * rx, y, cz + Math.sign(s) * Math.pow(Math.abs(s), e) * (s < 0 ? back : rz)]
  }
}

export function lathe(points: [number, number][], sides = 48) {
  const g = new THREE.LatheGeometry(points.map(([x, y]) => new THREE.Vector2(Math.max(x, 0.0001), y)), sides)
  return g
}

/** Rounds the corners of a lathe profile so that rims catch the light. */
export function profile(points: [number, number, number?][], steps = 5): [number, number][] {
  const out: [number, number][] = []
  points.forEach(([x, y, r], i) => {
    const a = points[i - 1], b = points[i + 1]
    if (!r || !a || !b) { out.push([x, y]); return }
    const la = Math.hypot(a[0] - x, a[1] - y), lb = Math.hypot(b[0] - x, b[1] - y)
    const q = Math.min(r, la / 2.01, lb / 2.01)
    const p0 = [x + ((a[0] - x) / la) * q, y + ((a[1] - y) / la) * q], p1 = [x + ((b[0] - x) / lb) * q, y + ((b[1] - y) / lb) * q]
    for (let s = 0; s <= steps; s++) {
      const t = s / steps, u = 1 - t
      out.push([u * u * p0[0] + 2 * u * t * x + t * t * p1[0], u * u * p0[1] + 2 * u * t * y + t * t * p1[1]])
    }
  })
  return out
}

export function tube(points: THREE.Vector3[], r: number, seg = 40, sides = 14, closed = false) {
  return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points, closed, 'centripetal'), seg, r, sides, closed)
}

export function put(g: THREE.BufferGeometry, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) {
  return g.applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), new THREE.Vector3(1, 1, 1)))
}

export function merge(...g: THREE.BufferGeometry[]) {
  return mergeGeometries(g.map((x) => {
    const y = x.index ? x.toNonIndexed() : x
    for (const k of Object.keys(y.attributes)) if (!['position', 'normal', 'uv'].includes(k)) y.deleteAttribute(k)
    return y
  }))!
}

/** Give it a material, or a coat to be dressed in the shared one. */
export function mesh(g: THREE.BufferGeometry, m: THREE.Material | Coat, o: { cast?: boolean; receive?: boolean; name?: string } = {}) {
  const x = isCoat(m) ? new THREE.Mesh(dress(g, m), stuff) : new THREE.Mesh(g, m)
  x.castShadow = o.cast ?? true
  x.receiveShadow = o.receive ?? true
  if (o.name) x.name = o.name
  return x
}

/**
 * Fuses everything under `root` that wears the shared material and never moves into one mesh, or two: what throws a shadow
 * and what does not. Anything under one of `moving` is left alone.
 */
export function fuse(root: THREE.Object3D, moving: THREE.Object3D[], m: THREE.Material = stuff) {
  root.updateMatrixWorld(true)
  const inverse = root.matrixWorld.clone().invert(), at = new THREE.Matrix4(), piles: [THREE.BufferGeometry[], THREE.BufferGeometry[]] = [[], []], gone: THREE.Mesh[] = []
  const walk = (o: THREE.Object3D) => {
    if (moving.includes(o)) return
    const x = o as THREE.Mesh
    if (x.isMesh && x.material === stuff) {
      const g = x.geometry.index ? x.geometry.toNonIndexed() : x.geometry.clone()
      g.applyMatrix4(at.multiplyMatrices(inverse, x.matrixWorld))
      // a mirrored part would turn inside out
      if (x.matrixWorld.determinant() < 0) for (const a of Object.values(g.attributes)) for (let i = 0; i < a.count; i += 3) for (let k = 0; k < a.itemSize; k++) { const t = a.getComponent(i + 1, k); a.setComponent(i + 1, k, a.getComponent(i + 2, k)); a.setComponent(i + 2, k, t) }
      piles[x.castShadow ? 0 : 1].push(g); gone.push(x)
    }
    for (const c of o.children) walk(c)
  }
  walk(root)
  for (const x of gone) { x.geometry.dispose(); if (x.children.length) x.geometry = new THREE.BufferGeometry(); else x.removeFromParent() }
  piles.forEach((p, i) => { if (!p.length) return; const f = new THREE.Mesh(mergeGeometries(p)!, m); f.castShadow = i === 0; f.receiveShadow = true; f.name = 'fused'; root.add(f) })
  if (m !== stuff) for (const k of moving) k.traverse((o) => { const x = o as THREE.Mesh; if (x.isMesh && x.material === stuff) x.material = m })
}
void stuffOut
