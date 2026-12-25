// Boards, slabs and rails with real edges. UVs are metres, so one texture scale serves a whole house.
import * as THREE from 'three/webgpu'
import { attribute, float, mix, mx_noise_float, normalMap, positionWorld, smoothstep, texture, uniform, uv } from 'three/tsl'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { catalog, maps } from '@core/assets'
import { random } from '@core/feel'

export interface SlabOptions {
  /** Edge radius. Nothing in a house is sharp. */
  r?: number
  at?: [number, number, number]
  rot?: [number, number, number]
  /** Which way the grain runs: along x, y or z of the piece. */
  grain?: 'x' | 'y' | 'z'
  /** Brightness of this one piece against its neighbours. */
  tone?: number
  /** Extra cuts, so that `warp` has something to bend. */
  cuts?: [number, number, number]
  warp?: (p: THREE.Vector3, half: THREE.Vector3) => void
  /** Keep texture continuous across pieces instead of giving each its own. */
  still?: boolean
}

const rnd = random('stair-kit')
const V = new THREE.Vector3()
const I = new THREE.Vector3()
const N = new THREE.Vector3()
const E = new THREE.Euler()
const M = new THREE.Matrix4()

export function slab(w: number, h: number, d: number, o: SlabOptions = {}) {
  const r = Math.min(o.r ?? 0.004, w / 2.1, h / 2.1, d / 2.1)
  const cuts = o.cuts ?? [1, 1, 1]
  const size = [w, h, d]
  const lines = size.map((s, k) => {
    const out = [0, r * 0.42, r]
    for (let i = 1; i < cuts[k]; i++) out.push(r + ((s - 2 * r) * i) / cuts[k])
    out.push(s - r, s - r * 0.42, s)
    return out.map((x) => x - s / 2)
  })
  const pos: number[] = [], nor: number[] = [], uvs: number[] = [], idx: number[] = []
  const half = new THREE.Vector3(w / 2, h / 2, d / 2)
  const grain = 'xyz'.indexOf(o.grain ?? 'x')
  const ou = o.still ? 0 : rnd() * 3, ov = o.still ? 0 : rnd() * 3
  for (let axis = 0; axis < 3; axis++) for (const side of [-1, 1]) {
    const a = (axis + 1) % 3, b = (axis + 2) % 3
    const la = lines[a], lb = lines[b]
    const base = pos.length / 3
    // the grain runs along u wherever a face can show it
    const along = a === grain ? a : b === grain ? b : a
    const other = along === a ? b : a
    for (const y of lb) for (const x of la) {
      V.setComponent(axis, (side * size[axis]) / 2)
      V.setComponent(a, x)
      V.setComponent(b, y)
      I.set(Math.max(-half.x + r, Math.min(half.x - r, V.x)), Math.max(-half.y + r, Math.min(half.y - r, V.y)), Math.max(-half.z + r, Math.min(half.z - r, V.z)))
      N.copy(V).sub(I)
      if (N.lengthSq() < 1e-14) { N.set(0, 0, 0); N.setComponent(axis, side) } else N.normalize()
      const u = V.getComponent(along) + (axis === grain ? V.getComponent(axis) : 0), v = V.getComponent(other) + axis * 0.37
      V.copy(I).addScaledVector(N, r)
      if (o.warp) o.warp(V, half)
      pos.push(V.x, V.y, V.z); nor.push(N.x, N.y, N.z); uvs.push(u + ou, v + ov)
    }
    const nx = la.length, ny = lb.length
    for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
      const p = base + j * nx + i
      if (side > 0) idx.push(p, p + 1, p + nx, p + 1, p + nx + 1, p + nx)
      else idx.push(p, p + nx, p + 1, p + 1, p + nx, p + nx + 1)
    }
  }
  return finish(pos, nor, uvs, idx, o)
}

function finish(pos: number[], nor: number[], uvs: number[], idx: number[], o: SlabOptions) {
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3))
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2))
  g.setIndex(idx)
  if (o.warp) g.computeVertexNormals()
  return dress(g, o)
}

/** Places a geometry and gives it the attributes every merged piece must share. */
export function dress(g: THREE.BufferGeometry, o: SlabOptions = {}) {
  if (!g.index) g.setIndex([...Array(g.attributes.position.count).keys()])
  for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(k)) g.deleteAttribute(k)
  const tone = o.tone ?? 1 + (rnd() - 0.5) * 0.16
  g.setAttribute('tone', new THREE.Float32BufferAttribute(new Float32Array(g.attributes.position.count).fill(tone), 1))
  if (o.rot || o.at) {
    M.makeRotationFromEuler(E.set(...(o.rot ?? [0, 0, 0]), 'YXZ'))
    if (o.at) M.setPosition(...o.at)
    g.applyMatrix4(M)
  }
  return g
}

/** A shape pushed along a path of points: rails, skirting, pipes, architrave. The shape is in metres, x right and y up. */
export function sweep(shape: [number, number][], path: THREE.Vector3[], o: SlabOptions & { closed?: boolean; caps?: boolean } = {}) {
  const pos: number[] = [], uvs: number[] = [], idx: number[] = []
  const up = new THREE.Vector3(0, 1, 0), fwd = new THREE.Vector3(), right = new THREE.Vector3(), top = new THREE.Vector3()
  const n = shape.length
  // counter-clockwise, or the thing is inside out
  if (shape.reduce((sum, a, i) => { const b = shape[(i + 1) % n]; return sum + a[0] * b[1] - b[0] * a[1] }, 0) < 0) shape = shape.slice().reverse()
  // a path that stands up somewhere has no upright of its own, so its frame is carried along instead
  const steep = path.some((p, i) => i > 0 && Math.abs(V.copy(p).sub(path[i - 1]).normalize().y) > 0.98)
  let run = 0
  const round: number[] = [0]
  for (let i = 0; i < n; i++) { const a = shape[i], b = shape[(i + 1) % n]; round.push(round[i] + Math.hypot(a[0] - b[0], a[1] - b[1])) }
  const ou = rnd() * 3
  path.forEach((p, i) => {
    const a = path[Math.max(0, i - 1)], b = path[Math.min(path.length - 1, i + 1)]
    fwd.copy(b).sub(a).normalize()
    if (steep && i) right.addScaledVector(fwd, -right.dot(fwd)).normalize()
    else if (Math.abs(fwd.y) > 0.98) right.set(1, 0, 0)
    else right.crossVectors(fwd, up).normalize()
    top.crossVectors(right, fwd).normalize()
    if (i) run += p.distanceTo(path[i - 1])
    for (let k = 0; k <= n; k++) {
      const s = shape[k % n]
      V.copy(p).addScaledVector(right, s[0]).addScaledVector(top, s[1])
      pos.push(V.x, V.y, V.z); uvs.push(run + ou, round[k])
    }
  })
  const row = n + 1
  for (let i = 0; i < path.length - 1; i++) for (let k = 0; k < n; k++) {
    const p = i * row + k
    idx.push(p, p + row, p + 1, p + 1, p + row, p + row + 1)
  }
  if (o.caps !== false) for (const [end, flip] of [[0, false], [path.length - 1, true]] as const) {
    const base = pos.length / 3
    const c = path[end]
    pos.push(c.x, c.y, c.z); uvs.push(0, 0)
    for (let k = 0; k <= n; k++) { const p = (end * row + k) * 3; pos.push(pos[p], pos[p + 1], pos[p + 2]); uvs.push(shape[k % n][0], shape[k % n][1]) }
    for (let k = 0; k < n; k++) idx.push(base, ...(flip ? [base + 2 + k, base + 1 + k] : [base + 1 + k, base + 2 + k]))
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2))
  g.setIndex(idx)
  g.computeVertexNormals()
  return dress(g, { tone: o.tone ?? 1 })
}

export const circle = (r: number, n = 14, sx = 1, sy = 1): [number, number][] => Array.from({ length: n }, (_, i) => { const a = (-i / n) * Math.PI * 2; return [Math.cos(a) * r * sx, Math.sin(a) * r * sy] })
/** A worn wooden handrail: flat-bottomed, round-backed, with a groove for the fingers. */
export const RAIL: [number, number][] = [[-0.018, -0.026], [-0.02, -0.012], [-0.027, 0], [-0.0285, 0.012], [-0.023, 0.024], [-0.012, 0.031], [0, 0.033], [0.012, 0.031], [0.023, 0.024], [0.0285, 0.012], [0.027, 0], [0.02, -0.012], [0.018, -0.026]].reverse() as [number, number][]

export function lathe(profile: [number, number][], o: SlabOptions & { seg?: number } = {}) {
  return dress(new THREE.LatheGeometry(profile.map(([x, y]) => new THREE.Vector2(x, y)), o.seg ?? 20), o)
}
export function tube(r: number, h: number, o: SlabOptions & { seg?: number; top?: number } = {}) {
  return dress(new THREE.CylinderGeometry(o.top ?? r, r, h, o.seg ?? 16, 1), o)
}
export function quad(w: number, h: number, o: SlabOptions & { cuts2?: [number, number] } = {}) {
  const g = new THREE.PlaneGeometry(w, h, ...(o.cuts2 ?? [1, 1]))
  const u = g.attributes.uv as THREE.BufferAttribute
  for (let i = 0; i < u.count; i++) u.setXY(i, u.getX(i) * w, u.getY(i) * h)
  return dress(g, { tone: 1, ...o })
}

/** Collects pieces per material and turns each pile into one mesh. */
export function yard() {
  const piles = new Map<THREE.Material, THREE.BufferGeometry[]>()
  return {
    add(m: THREE.Material, ...g: THREE.BufferGeometry[]) { const p = piles.get(m); if (p) p.push(...g); else piles.set(m, [...g]) },
    build(into: THREE.Object3D, o: { cast?: boolean } = {}) {
      for (const [m, list] of piles) {
        const g = mergeGeometries(list, false)
        for (const x of list) x.dispose()
        const mesh = new THREE.Mesh(g, m)
        mesh.castShadow = o.cast !== false
        mesh.receiveShadow = true
        into.add(mesh)
      }
      piles.clear()
    },
  }
}
export type Yard = ReturnType<typeof yard>

export interface CoatOptions {
  tint?: string
  /** For scans that are darker than the thing they stand in for. */
  gain?: number
  rough?: number
  normal?: number
  /** Texture tiles bigger than life when below 1. */
  scale?: number
  turn?: boolean
  /** 0..1: how much dirt and damp clings, uneven over a metre or so. */
  age?: number
  sheen?: string
}

/** A scanned surface in metres, varied per piece and unevenly aged across the room. */
export async function coat(id: string, o: CoatOptions = {}) {
  const m = await maps(id)
  const info = catalog.surfaces[id] as any
  const tile = info.metres as [number, number]
  const s = o.scale ?? 1
  // every number a surface is made of is a uniform, so that all of them are one and the same shader
  const turn: any = uniform(o.turn ? 1 : 0), flat: any = uv()
  const at: any = mix(flat, flat.yx, turn)
  const p = at.mul(uniform(new THREE.Vector2(s / tile[0], s / tile[1])) as any)
  const mat = new THREE.MeshPhysicalNodeMaterial()
  mat.name = 'stair-' + id
  const tone: any = attribute('tone', 'float')
  const arm = texture(m.roughnessMap, p)
  const w: any = positionWorld
  const stain: any = mx_noise_float(w.mul(1.7)).mul(0.6).add(mx_noise_float(w.mul(6.3)).mul(0.4))
  const age = uniform(o.age ?? 0.35) as any
  const dirt = smoothstep(-0.1, 0.75, stain).mul(age)
  const tint = new THREE.Color(o.tint ?? '#ffffff').multiplyScalar(o.gain ?? 1)
  mat.colorNode = texture(m.map, p).rgb.mul(uniform(tint) as any).mul(tone).mul(float(1).sub(dirt.mul(0.5)))
  mat.roughnessNode = arm.g.mul(uniform(o.rough ?? 1) as any).add(dirt.mul(0.18)).clamp(0.06, 1)
  mat.aoNode = arm.r
  const n = texture(m.normalMap, p).xyz
  mat.normalNode = normalMap(mix(n, n.yxz, turn), uniform(new THREE.Vector2(o.normal ?? 1, o.normal ?? 1)) as any)
  mat.metalness = 0
  return mat
}

export interface Glow { mesh: THREE.Mesh; level: any }
