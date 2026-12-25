// Small carpentry: bevelled blocks with sensible UVs in metres, piles that merge by material, painted canvases.
import * as THREE from 'three/webgpu'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'

function rail(len: number, r: number, step: number) {
  const L = len / 2
  const inner = len - 2 * r
  const n = Math.max(1, Math.ceil(inner / step))
  const mid = Array.from({ length: n + 1 }, (_, i) => -L + r + (inner * i) / n)
  return r > 0 ? [-L, -L + r * 0.35, ...mid, L - r * 0.35, L] : mid
}

/** A box with rounded edges and enough vertices to carry baked light. Centred, or standing on y 0. */
export function block(w: number, h: number, d: number, r = 0.004, step = 0.16, stand = false) {
  const size = [w, h, d]
  r = Math.min(r, w / 2 - 1e-5, h / 2 - 1e-5, d / 2 - 1e-5)
  const pos: number[] = [], nor: number[] = [], uv: number[] = [], idx: number[] = []
  const p = [0, 0, 0], c = [0, 0, 0]
  for (let axis = 0; axis < 3; axis++) for (const side of [1, -1]) {
    const a = (axis + 1) % 3, b = (axis + 2) % 3
    const A = rail(size[a], r, step), B = rail(size[b], r, step)
    const base = pos.length / 3
    for (const y of B) for (const x of A) {
      p[axis] = (side * size[axis]) / 2; p[a] = x; p[b] = y
      let l = 0
      for (let k = 0; k < 3; k++) { const m = size[k] / 2 - r; c[k] = Math.min(m, Math.max(-m, p[k])); l += (p[k] - c[k]) ** 2 }
      l = Math.sqrt(l) || 1
      for (let k = 0; k < 3; k++) {
        const n = r > 0 ? (p[k] - c[k]) / l : k === axis ? side : 0
        nor.push(n)
        pos.push(r > 0 ? c[k] + n * r : p[k])
      }
      const q = pos.slice(-3)
      if (axis === 0) uv.push(q[2] * -side, q[1]); else if (axis === 1) uv.push(q[0], q[2] * -side); else uv.push(q[0] * side, q[1])
    }
    const W = A.length
    for (let j = 0; j < B.length - 1; j++) for (let i = 0; i < W - 1; i++) {
      const o = base + j * W + i
      if (side > 0) idx.push(o, o + 1, o + W, o + 1, o + W + 1, o + W); else idx.push(o, o + W, o + 1, o + 1, o + W, o + W + 1)
    }
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3))
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
  g.setIndex(idx)
  if (stand) g.translate(0, h / 2, 0)
  return g
}

export function rod(a: THREE.Vector3, b: THREE.Vector3, r: number, seg = 8, step = 0.3) {
  const d = b.clone().sub(a)
  const l = d.length()
  const g = new THREE.CylinderGeometry(r, r, l, seg, Math.max(1, Math.ceil(l / step)))
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize()))
  g.translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2)
  return g
}
/** Profiles may be drawn in either direction; the outside always ends up outside. */
export function lathe(pts: [number, number][], seg = 32) {
  let climb = 0
  for (let i = 1; i < pts.length; i++) climb += (pts[i][1] - pts[i - 1][1]) * (pts[i][0] + pts[i - 1][0])
  const line = climb < 0 ? [...pts].reverse() : pts
  return new THREE.LatheGeometry(line.map(([x, y]) => new THREE.Vector2(x, y)), seg)
}
export const hose = (pts: THREE.Vector3[], r: number, seg = 24, round = 6) => new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), seg, r, round)

const m4 = new THREE.Matrix4(), eul = new THREE.Euler(), quat = new THREE.Quaternion(), one = new THREE.Vector3(1, 1, 1)
/** Collects geometry per material and hands back one mesh each. */
export class Pile {
  private parts = new Map<THREE.Material, THREE.BufferGeometry[]>()
  constructor(public name: string, private tinted = false) {}
  add(mat: THREE.Material, g: THREE.BufferGeometry, x = 0, y = 0, z = 0, ry = 0, rx = 0, rz = 0, tint?: THREE.Color) {
    if (ry || rx || rz) g.applyMatrix4(m4.compose(new THREE.Vector3(x, y, z), quat.setFromEuler(eul.set(rx, ry, rz, 'YXZ')), one))
    else if (x || y || z) g.translate(x, y, z)
    if (this.tinted) {
      const n = g.attributes.position.count
      const c = new Float32Array(n * 3)
      const t = tint ?? new THREE.Color(1, 1, 1)
      for (let i = 0; i < n; i++) c.set([t.r, t.g, t.b], i * 3)
      g.setAttribute('color', new THREE.BufferAttribute(c, 3))
    }
    const list = this.parts.get(mat) ?? []
    list.push(g.index ? g : indexed(g))
    this.parts.set(mat, list)
    return this
  }
  done() {
    const group = new THREE.Group()
    group.name = this.name
    for (const [mat, list] of this.parts) {
      const keep = this.tinted ? ['position', 'normal', 'uv', 'color'] : ['position', 'normal', 'uv']
      // cloth among the walls: where it hangs from and which way it swings. Everything else in the pile stands still
      if (list.some((g) => g.attributes.hang)) { keep.push('hang'); for (const g of list) if (!g.attributes.hang) g.setAttribute('hang', new THREE.BufferAttribute(new Int8Array(g.attributes.position.count * 4), 4, true)) }
      for (const g of list) for (const k of Object.keys(g.attributes)) if (!keep.includes(k)) g.deleteAttribute(k)
      const mesh = new THREE.Mesh(mergeGeometries(list)!, mat)
      mesh.castShadow = mesh.receiveShadow = true
      mesh.name = this.name
      group.add(mesh)
    }
    return group
  }
}
function indexed(g: THREE.BufferGeometry) {
  const n = g.attributes.position.count
  g.setIndex(Array.from({ length: n }, (_, i) => i))
  return g
}

export function canvas(w: number, h: number, draw: (x: CanvasRenderingContext2D, w: number, h: number) => void, srgb = true) {
  const c = document.createElement('canvas')
  c.width = w; c.height = h
  draw(c.getContext('2d')!, w, h)
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace
  t.anisotropy = 8
  t.wrapS = t.wrapT = THREE.RepeatWrapping
  return t
}

/** Cuts long edges in half until none is longer than `max` metres, so that a surface can carry light. */
export function finer(g: THREE.BufferGeometry, max: number, scale: number) {
  const names = ['position', 'normal', 'uv'].filter((k) => g.attributes[k])
  const data: Record<string, number[]> = {}
  for (const k of names) { const a = g.attributes[k], d: number[] = []; for (let i = 0; i < a.count; i++) for (let c = 0; c < a.itemSize; c++) d.push(a.getComponent(i, c)); data[k] = d }
  const P = data.position
  const len = (a: number, b: number) => Math.hypot(P[a * 3] - P[b * 3], P[a * 3 + 1] - P[b * 3 + 1], P[a * 3 + 2] - P[b * 3 + 2]) * scale
  const mids = new Map<number, number>()
  const mid = (a: number, b: number) => {
    const key = Math.min(a, b) * 1e7 + Math.max(a, b)
    let m = mids.get(key)
    if (m === undefined) { m = P.length / 3; for (const k of names) { const n = g.attributes[k].itemSize; for (let c = 0; c < n; c++) data[k].push((data[k][a * n + c] + data[k][b * n + c]) / 2) } mids.set(key, m) }
    return m
  }
  const n = g.index ? g.index.count : g.attributes.position.count
  const todo: number[] = [], done: number[] = []
  for (let i = 0; i < n; i++) todo.push(g.index ? g.index.getX(i) : i)
  while (todo.length) {
    const c = todo.pop()!, b = todo.pop()!, a = todo.pop()!
    const ab = len(a, b), bc = len(b, c), ca = len(c, a)
    const top = Math.max(ab, bc, ca)
    if (top <= max) { done.push(a, b, c); continue }
    if (top === ab) { const m = mid(a, b); todo.push(a, m, c, m, b, c) } else if (top === bc) { const m = mid(b, c); todo.push(b, m, a, m, c, a) } else { const m = mid(c, a); todo.push(c, m, b, m, a, b) }
  }
  const out = new THREE.BufferGeometry()
  for (const k of names) out.setAttribute(k, new THREE.Float32BufferAttribute(data[k], g.attributes[k].itemSize))
  out.setIndex(done)
  return out
}

/** A scan with its vertices unpacked to floats: packed four different ways, one material needs four pipelines. */
export function unpacked(g: THREE.BufferGeometry) {
  const out = new THREE.BufferGeometry(), p = g.attributes.position, n = p.count
  for (const [k, size] of [['position', 3], ['normal', 3], ['uv', 2]] as const) {
    // the clock's glass comes without uvs
    const a = g.attributes[k] ?? p, d = new Float32Array(n * size)
    for (let i = 0; i < n; i++) for (let c = 0; c < size; c++) d[i * size + c] = a.getComponent(i, c)
    out.setAttribute(k, new THREE.BufferAttribute(d, size))
  }
  out.setIndex(g.index)
  return out
}
