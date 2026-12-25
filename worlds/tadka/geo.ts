// Small shape-making helpers. Everything edible or metal in this world is grown from these.
import * as THREE from 'three/webgpu'
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js'

type Surface = (u: number, v: number, out: THREE.Vector3) => void

/** A sheet over (u, v) in 0..1 with smooth normals taken from the function itself, so seams never show. */
export function sheet(nu: number, nv: number, f: Surface, flip = false): THREE.BufferGeometry {
  const pos = new Float32Array((nu + 1) * (nv + 1) * 3), nor = new Float32Array(pos.length), uv = new Float32Array((nu + 1) * (nv + 1) * 2)
  const p = new THREE.Vector3(), a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), d = new THREE.Vector3()
  const e = 1e-3
  let k = 0
  for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++, k++) {
    const u = i / nu, v = j / nv
    f(u, v, p)
    f(u + e, v, a); f(u - e, v, b); f(u, Math.min(1, v + e), c); f(u, Math.max(0, v - e), d)
    a.sub(b); c.sub(d)
    b.crossVectors(a, c)
    if (b.lengthSq() < 1e-22) { f(u, v < 0.5 ? v + 0.02 : v - 0.02, d); b.copy(p).sub(d); if (flip) b.negate() }
    b.normalize().multiplyScalar(flip ? -1 : 1)
    p.toArray(pos, k * 3); b.toArray(nor, k * 3)
    uv[k * 2] = u; uv[k * 2 + 1] = v
  }
  const index: number[] = []
  for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
    const q = j * (nu + 1) + i
    if (flip) index.push(q, q + nu + 1, q + 1, q + 1, q + nu + 1, q + nu + 2)
    else index.push(q, q + 1, q + nu + 1, q + 1, q + nu + 2, q + nu + 1)
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3))
  g.setAttribute('normal', new THREE.BufferAttribute(nor, 3))
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2))
  g.setIndex(index)
  return g
}

/** Turned on a lathe from [radius, height] points, corners rounded by splitting them. */
export function turned(points: [number, number][], segments = 96, round = 0.0008): THREE.BufferGeometry {
  const out: THREE.Vector2[] = []
  for (let i = 0; i < points.length; i++) {
    const p = new THREE.Vector2(...points[i])
    if (i === 0 || i === points.length - 1 || round <= 0) { out.push(p); continue }
    const a = new THREE.Vector2(...points[i - 1]).sub(p), b = new THREE.Vector2(...points[i + 1]).sub(p)
    const la = a.length(), lb = b.length()
    const bend = Math.abs(a.angle() - b.angle())
    if (Math.abs(bend - Math.PI) < 0.25) { out.push(p); continue }
    const d = Math.min(round, la * 0.45, lb * 0.45)
    a.multiplyScalar(d / la); b.multiplyScalar(d / lb)
    for (const t of [0, 0.25, 0.5, 0.75, 1]) {
      const s = 1 - t
      out.push(new THREE.Vector2(p.x + a.x * s * s + b.x * t * t, p.y + a.y * s * s + b.y * t * t))
    }
  }
  const g = new THREE.LatheGeometry(out, segments)
  return g
}

/** A round bar along a curve. */
export function rod(points: THREE.Vector3[], radius: number, segments = 48, sides = 12, closed = false) {
  return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points, closed, 'centripetal'), segments, radius, sides, closed)
}

/** A box whose edges catch the light. */
export function slab(w: number, h: number, d: number, bevel = 0.002, steps = 2): THREE.BufferGeometry {
  const s = new THREE.Shape()
  const x = w / 2 - bevel, z = d / 2 - bevel
  s.moveTo(-x, -z); s.lineTo(x, -z); s.lineTo(x, z); s.lineTo(-x, z); s.closePath()
  const g = new THREE.ExtrudeGeometry(s, { depth: h - bevel * 2, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelSegments: steps, curveSegments: 4 })
  g.rotateX(-Math.PI / 2)
  g.translate(0, bevel, 0)
  return g
}

export function join(...list: THREE.BufferGeometry[]) {
  const flat = list.map((g) => { const n = g.index ? g.toNonIndexed() : g; for (const k of Object.keys(n.attributes)) if (!['position', 'normal', 'uv'].includes(k)) n.deleteAttribute(k); return n })
  return mergeGeometries(flat)!
}

/**
 * Everything in a group that stands still and wears the same material becomes one mesh. It looks the same, and every mesh less is
 * script time saved in every frame. `apart` stays as it is: a pattern that turns round the middle of its own piece would move.
 */
export function fuse<T extends THREE.Object3D>(root: T, ...apart: THREE.Material[]): T {
  root.updateMatrixWorld(true)
  const home = root.matrixWorld.clone().invert(), same = new Map<string, THREE.Mesh[]>()
  root.traverse((o) => {
    const m = o as THREE.Mesh
    if (!m.isMesh || (m as any).isInstancedMesh || (m as any).isSkinnedMesh || !m.visible || Array.isArray(m.material) || apart.includes(m.material)) return
    const key = [m.material.uuid, m.castShadow, m.receiveShadow, m.renderOrder, Object.keys(m.geometry.attributes).sort().map((k) => k + m.geometry.attributes[k].itemSize), Object.keys(m.geometry.morphAttributes).length].join()
    same.set(key, [...(same.get(key) ?? []), m])
  })
  for (const list of same.values()) {
    if (list.length < 2) continue
    const pieces = list.map((m) => {
      const g = new THREE.BufferGeometry(), from = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry
      for (const k in from.attributes) { const a = from.attributes[k], n = new Float32Array(a.count * a.itemSize); for (let i = 0; i < a.count; i++) for (let c = 0; c < a.itemSize; c++) n[i * a.itemSize + c] = a.getComponent(i, c); g.setAttribute(k, new THREE.BufferAttribute(n, a.itemSize)) }
      return g.applyMatrix4(m.matrixWorld.clone().premultiply(home))
    })
    const one = new THREE.Mesh(mergeVertices(mergeGeometries(pieces)!, 1e-6), list[0].material)
    one.castShadow = list[0].castShadow; one.receiveShadow = list[0].receiveShadow; one.renderOrder = list[0].renderOrder
    for (const m of list) m.parent!.remove(m)
    root.add(one)
  }
  return root
}

/** Sends only the first `n` numbers of a changing buffer to the graphics card. */
export function send(a: THREE.BufferAttribute, n: number) {
  a.clearUpdateRanges()
  a.addUpdateRange(0, Math.min(n, a.array.length))
  a.needsUpdate = true
}
