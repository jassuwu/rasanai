import { MeshBVH } from 'three-mesh-bvh'
import { THREE } from './fbx.ts'

/** Unindexed triangles, metres, bind pose. Three corners per triangle, everything else follows corners. */
export interface Soup {
  n: number
  pos: Float32Array
  nor: Float32Array
  uv: Float32Array
  ji: Uint16Array
  jw: Float32Array
  morph: Record<string, Float32Array>
}

export function pick(s: Soup, tris: number[], morphs: string[]): Soup {
  const n = tris.length * 3
  const take = (a: any, k: number) => {
    const o = new a.constructor(n * k)
    tris.forEach((t, i) => o.set(a.subarray(t * 3 * k, (t * 3 + 3) * k), i * 3 * k))
    return o
  }
  return { n, pos: take(s.pos, 3), nor: take(s.nor, 3), uv: take(s.uv, 2), ji: take(s.ji, 4), jw: take(s.jw, 4), morph: Object.fromEntries(morphs.map((m) => [m, take(s.morph[m], 3)])) }
}

export function weld(pos: Float32Array): Uint32Array {
  const ids = new Map<string, number>()
  const out = new Uint32Array(pos.length / 3)
  for (let i = 0; i < out.length; i++) {
    const k = `${Math.round(pos[i * 3] * 2e4)},${Math.round(pos[i * 3 + 1] * 2e4)},${Math.round(pos[i * 3 + 2] * 2e4)}`
    let id = ids.get(k)
    if (id === undefined) ids.set(k, (id = ids.size))
    out[i] = id
  }
  return out
}

/** angle weighted normals over welded corners, one per corner */
export function smooth(pos: Float32Array, id: Uint32Array): Float32Array {
  let top = 0
  for (const v of id) if (v > top) top = v
  const acc = new Float64Array((top + 1) * 3)
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), ab = new THREE.Vector3(), ac = new THREE.Vector3(), n = new THREE.Vector3()
  for (let t = 0; t < id.length; t += 3) {
    a.fromArray(pos, t * 3); b.fromArray(pos, t * 3 + 3); c.fromArray(pos, t * 3 + 6)
    n.crossVectors(ab.subVectors(b, a), ac.subVectors(c, a))
    if (n.lengthSq() < 1e-18) continue
    n.normalize()
    const p = [a, b, c]
    for (let k = 0; k < 3; k++) {
      const w = ab.subVectors(p[(k + 1) % 3], p[k]).angleTo(ac.subVectors(p[(k + 2) % 3], p[k]))
      const o = id[t + k] * 3
      acc[o] += n.x * w; acc[o + 1] += n.y * w; acc[o + 2] += n.z * w
    }
  }
  const out = new Float32Array(id.length * 3)
  for (let i = 0; i < id.length; i++) {
    const o = id[i] * 3
    const l = Math.hypot(acc[o], acc[o + 1], acc[o + 2]) || 1
    out[i * 3] = acc[o] / l; out[i * 3 + 1] = acc[o + 1] / l; out[i * 3 + 2] = acc[o + 2] / l
  }
  return out
}

/** One round of curved (PN style) subdivision. Hard and open edges stay straight, blendshapes are re-derived. */
export function tessellate(s: Soup, amount = 0.75): Soup {
  const id = weld(s.pos)
  const tri = s.n / 3
  const face = new Float32Array(tri * 3)
  const u = new THREE.Vector3(), v = new THREE.Vector3()
  const edge = new Map<string, number>() // key -> first face, then crease factor as -(1+f)
  for (let t = 0; t < tri; t++) {
    const o = t * 9
    u.set(s.pos[o + 3] - s.pos[o], s.pos[o + 4] - s.pos[o + 1], s.pos[o + 5] - s.pos[o + 2])
    v.set(s.pos[o + 6] - s.pos[o], s.pos[o + 7] - s.pos[o + 1], s.pos[o + 8] - s.pos[o + 2])
    u.cross(v).normalize().toArray(face, t * 3)
  }
  const key = (a: number, b: number) => (a < b ? `${a},${b}` : `${b},${a}`)
  for (let t = 0; t < tri; t++) for (let k = 0; k < 3; k++) {
    const e = key(id[t * 3 + k], id[t * 3 + ((k + 1) % 3)])
    const g = edge.get(e)
    if (g === undefined) edge.set(e, t)
    else if (g >= 0) {
      const d = face[g * 3] * face[t * 3] + face[g * 3 + 1] * face[t * 3 + 1] + face[g * 3 + 2] * face[t * 3 + 2]
      const f = Math.min(1, Math.max(0, (d - 0.35) / 0.4))
      edge.set(e, -(1 + f))
    }
  }
  const bend = (a: number, b: number) => { const g = edge.get(key(id[a], id[b])); return (g !== undefined && g < 0 ? -g - 1 : 0) * amount }

  const n = s.n * 4
  const out: Soup = { n, pos: new Float32Array(n * 3), nor: new Float32Array(n * 3), uv: new Float32Array(n * 2), ji: new Uint16Array(n * 4), jw: new Float32Array(n * 4), morph: {} }
  // corner layout per source triangle: A AB CA | AB B BC | CA BC C | AB BC CA ; pairs (i,i) are plain corners
  const lay: [number, number][] = [[0, 0], [0, 1], [2, 0], [0, 1], [1, 1], [1, 2], [2, 0], [1, 2], [2, 2], [0, 1], [1, 2], [2, 0]]
  const each = (f: (o: number, a: number, b: number) => void) => { for (let t = 0; t < tri; t++) for (let k = 0; k < 12; k++) f(t * 12 + k, t * 3 + lay[k][0], t * 3 + lay[k][1]) }
  const curved = (pos: Float32Array, nor: Float32Array) => {
    const o3 = new Float32Array(n * 3)
    each((o, a, b) => {
      if (a === b) { o3.set(pos.subarray(a * 3, a * 3 + 3), o * 3); return }
      const w = bend(a, b)
      let da = 0, db = 0
      for (let k = 0; k < 3; k++) { const h = (pos[b * 3 + k] - pos[a * 3 + k]) / 2; da += h * nor[a * 3 + k]; db -= h * nor[b * 3 + k] }
      for (let k = 0; k < 3; k++) o3[o * 3 + k] = (pos[a * 3 + k] + pos[b * 3 + k]) / 2 - (w * (da * nor[a * 3 + k] + db * nor[b * 3 + k])) / 2
    })
    return o3
  }
  const base = smooth(s.pos, id)
  out.pos = curved(s.pos, base)
  each((o, a, b) => {
    let l = 0
    for (let k = 0; k < 3; k++) { const x = s.nor[a * 3 + k] + s.nor[b * 3 + k]; out.nor[o * 3 + k] = x; l += x * x }
    l = Math.sqrt(l) || 1
    for (let k = 0; k < 3; k++) out.nor[o * 3 + k] /= l
    for (let k = 0; k < 2; k++) out.uv[o * 2 + k] = (s.uv[a * 2 + k] + s.uv[b * 2 + k]) / 2
    const w = new Map<number, number>()
    for (const c of [a, b]) for (let k = 0; k < 4; k++) if (s.jw[c * 4 + k] > 0) w.set(s.ji[c * 4 + k], (w.get(s.ji[c * 4 + k]) ?? 0) + s.jw[c * 4 + k])
    const best = [...w].sort((x, y) => y[1] - x[1]).slice(0, 4)
    const sum = best.reduce((x, y) => x + y[1], 0) || 1
    best.forEach(([j, x], k) => { out.ji[o * 4 + k] = j; out.jw[o * 4 + k] = x / sum })
  })
  const moved = new Float32Array(s.pos.length)
  for (const [name, d] of Object.entries(s.morph)) {
    for (let i = 0; i < moved.length; i++) moved[i] = s.pos[i] + d[i]
    const p = curved(moved, smooth(moved, id))
    for (let i = 0; i < p.length; i++) p[i] = Math.abs(p[i] - out.pos[i]) < 2e-6 ? 0 : p[i] - out.pos[i]
    out.morph[name] = p
  }
  return out
}

export interface Packed {
  count: number
  index: Uint32Array
  pos: Float32Array
  nor: Float32Array
  tan: Float32Array
  uv: Float32Array
  ji: Uint16Array
  jw: Float32Array
  morph: Record<string, { pos: Float32Array; nor: Float32Array }>
}

/** share vertices, add tangents (+green up) and blendshape normals */
export function pack(s: Soup): Packed {
  const id = weld(s.pos)
  const seen = new Map<string, number>()
  const from: number[] = []
  const index = new Uint32Array(s.n)
  for (let i = 0; i < s.n; i++) {
    const k = `${id[i]}|${Math.round(s.nor[i * 3] * 60)},${Math.round(s.nor[i * 3 + 1] * 60)},${Math.round(s.nor[i * 3 + 2] * 60)}|${Math.round(s.uv[i * 2] * 8192)},${Math.round(s.uv[i * 2 + 1] * 8192)}`
    let v = seen.get(k)
    if (v === undefined) { seen.set(k, (v = from.length)); from.push(i) }
    index[i] = v
  }
  const count = from.length
  const take = (a: any, k: number) => { const o = new a.constructor(count * k); from.forEach((i, v) => o.set(a.subarray(i * k, i * k + k), v * k)); return o }
  const T = new Float64Array(count * 3), B = new Float64Array(count * 3)
  for (let t = 0; t < s.n; t += 3) {
    const p = (c: number, k: number) => s.pos[(t + c) * 3 + k]
    const du1 = s.uv[(t + 1) * 2] - s.uv[t * 2], dv1 = s.uv[(t + 1) * 2 + 1] - s.uv[t * 2 + 1]
    const du2 = s.uv[(t + 2) * 2] - s.uv[t * 2], dv2 = s.uv[(t + 2) * 2 + 1] - s.uv[t * 2 + 1]
    const det = du1 * dv2 - du2 * dv1
    if (Math.abs(det) < 1e-12) continue
    const g = Math.sign(det)
    for (let k = 0; k < 3; k++) {
      const e1 = p(1, k) - p(0, k), e2 = p(2, k) - p(0, k)
      for (let c = 0; c < 3; c++) { T[index[t + c] * 3 + k] += g * (e1 * dv2 - e2 * dv1); B[index[t + c] * 3 + k] += g * (e2 * du1 - e1 * du2) }
    }
  }
  const nor = take(s.nor, 3) as Float32Array
  const tan = new Float32Array(count * 4)
  const n = new THREE.Vector3(), x = new THREE.Vector3(), b = new THREE.Vector3()
  for (let v = 0; v < count; v++) {
    n.fromArray(nor, v * 3); x.fromArray(T as any, v * 3); b.fromArray(B as any, v * 3)
    x.addScaledVector(n, -n.dot(x))
    if (x.lengthSq() < 1e-20) x.set(1, 0, 0).addScaledVector(n, -n.x)
    x.normalize().toArray(tan, v * 4)
    // v runs down the picture and green points up it
    tan[v * 4 + 3] = n.clone().cross(x).dot(b) < 0 ? 1 : -1
  }
  const base = smooth(s.pos, id)
  const moved = new Float32Array(s.pos.length)
  const morph: Packed['morph'] = {}
  for (const [name, d] of Object.entries(s.morph)) {
    for (let i = 0; i < moved.length; i++) moved[i] = s.pos[i] + d[i]
    const m = smooth(moved, id)
    for (let i = 0; i < m.length; i++) { m[i] -= base[i]; if (Math.abs(m[i]) < 4e-3) m[i] = 0 }
    morph[name] = { pos: take(d, 3), nor: take(m, 3) }
  }
  return { count, index, pos: take(s.pos, 3), nor, tan, uv: take(s.uv, 2), ji: take(s.ji, 4), jw: take(s.jw, 4), morph }
}

const trees = new WeakMap<Float32Array, MeshBVH>()
export function tree(a: Float32Array) {
  let t = trees.get(a)
  if (!t) trees.set(a, (t = new MeshBVH(new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(a, 3)))))
  return t
}

/** Sky visibility and thickness per vertex, in the bind pose. */
export function occlusion(p: { count: number; pos: Float32Array; nor: Float32Array }, solid: Float32Array, flesh: Float32Array, reach = 0.3, rays = 56, lift: (i: number) => number = () => 0.0012): { ao: Float32Array; thick: Float32Array } {
  const bvh = tree(solid), inside = tree(flesh)
  const dirs = Array.from({ length: rays }, (_, i) => { const z = Math.sqrt(1 - (i + 0.5) / rays), r = Math.sqrt(1 - z * z), a = i * 2.39996; return new THREE.Vector3(Math.cos(a) * r, Math.sin(a) * r, z) })
  const ao = new Float32Array(p.count), thick = new Float32Array(p.count)
  const ray = new THREE.Ray(), n = new THREE.Vector3(), v = new THREE.Vector3(), q = new THREE.Quaternion(), z = new THREE.Vector3(0, 0, 1)
  for (let i = 0; i < p.count; i++) {
    v.fromArray(p.pos, i * 3); n.fromArray(p.nor, i * 3).normalize(); q.setFromUnitVectors(z, n)
    ray.origin.copy(v).addScaledVector(n, lift(i))
    let s = 0
    for (const d of dirs) {
      ray.direction.copy(d).applyQuaternion(q)
      const h = bvh.raycastFirst(ray, THREE.DoubleSide, 0, reach)
      s += h ? (h.distance / reach) ** 0.7 : 1
    }
    ao[i] = s / rays
    ray.origin.copy(v).addScaledVector(n, -0.0008)
    let th = 0
    for (let k = 0; k < 6; k++) { ray.direction.copy(dirs[Math.floor((k * rays) / 12)]).applyQuaternion(q).negate(); const h = inside.raycastFirst(ray, THREE.DoubleSide, 0, 0.03); th += h ? h.distance / 0.03 : 1 }
    thick[i] = th / 6
  }
  return { ao, thick }
}
