import * as THREE from 'three/webgpu'
import { abs, attribute, float, mix, normalMap, positionLocal, smoothstep, uniform, uniformTexture, uv, vec2, vec3, dot } from 'three/tsl'
import { noise } from './noise.ts'

type N = any

/** What a thing is made of. Lengths in metres. */
export interface Stuff {
  color: string
  /** Picture, and how it is used: `colour` 1 takes its colours, 0 only its light and dark; then gain and bias. */
  map?: THREE.Texture; tile?: number; colour?: number; gain?: number; bias?: number
  normal?: THREE.Texture; bumps?: number; bump?: number
  /** Unevenness of hands, sun and years: spots per metre, and how much. */
  spots?: number; age?: number
  rough?: number; grain?: number; spec?: number; metal?: number
  sheen?: { color: string; rough: number; amount: number }
  /** The ring on the ceiling where the damp got in. */
  stain?: number
  /** Plain cloth at the edges of the bench, woven cloth in the middle. */
  middle?: number
  /** How much of the soft light it takes. */
  lit?: number
  /** Marks of shoes and buckets on a wall that stands on this height. */
  foot?: number
}
interface Worn { base: THREE.Vector4; a: THREE.Vector4; b: THREE.Vector4; c: THREE.Vector4; d: THREE.Vector4; sheen: THREE.Vector4; map: THREE.Texture; normal: THREE.Texture }

const flat = (r: number, g: number, b: number) => { const t = new THREE.DataTexture(new Uint8Array([r, g, b, 255]), 1, 1, THREE.RGBAFormat); t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.needsUpdate = true; return t }
const WHITE = flat(255, 255, 255), LEVEL = flat(128, 128, 255)

function worn(s: Stuff): Worn {
  const c = new THREE.Color(s.color), h = new THREE.Color(s.sheen?.color ?? '#000000').multiplyScalar(s.sheen?.amount ?? 0)
  return {
    base: new THREE.Vector4(c.r, c.g, c.b, s.middle ?? 0),
    a: new THREE.Vector4(1 / (s.tile ?? 1), 1 / (s.bumps ?? s.tile ?? 1), s.normal ? (s.bump ?? 1) : 0, s.map ? (s.colour ?? 0) : 0),
    b: new THREE.Vector4(s.map ? (s.gain ?? 1) : 0, s.map ? (s.bias ?? 0) : 1, s.spots ?? 1, s.age ?? 0),
    c: new THREE.Vector4(s.rough ?? 0.9, s.grain ?? 0, s.spec ?? 0.5, s.metal ?? 0),
    d: new THREE.Vector4(s.stain ?? 0, 0, (s.lit ?? 1) / Math.PI, s.foot ?? -1000),
    sheen: new THREE.Vector4(h.r, h.g, h.b, s.sheen?.rough ?? 0.5),
    map: s.map ?? WHITE, normal: s.normal ?? LEVEL,
  }
}
/** Says what a mesh is made of. Meshes made of the same thing can share one `Dressed`. */
export type Dressed = Worn
export const dress = worn
export function put<T extends THREE.Mesh>(m: T, material: THREE.Material, what: Dressed): T { m.material = material; m.userData.worn = what; return m }

/**
 * One material for a whole car, and another for a whole house. What differs from thing to thing is a handful of numbers and
 * two pictures, looked up per mesh; the shader is the same, so it is compiled once.
 */
export function stuff(light: N, o: { side?: THREE.Side; house?: boolean } = {}): THREE.MeshPhysicalNodeMaterial {
  const mine = (k: 'base' | 'a' | 'b' | 'c' | 'd' | 'sheen'): N => (uniform(new THREE.Vector4()) as N).onObjectUpdate(({ object }: any) => object.userData.worn[k])
  const base = mine('base'), a = mine('a'), b = mine('b'), c = mine('c'), d = mine('d'), sheen = mine('sheen')
  const picture = (k: 'map' | 'normal'): N => (uniformTexture(k === 'map' ? WHITE : LEVEL) as N).onObjectUpdate(({ object }: any) => object.userData.worn[k])
  const at: N = uv(), map: N = picture('map').sample(at.mul(a.x)).toVar(), p: N = positionLocal
  const lum: N = dot(map.rgb, vec3(0.3, 0.55, 0.15))
  const uneven: N = noise(at.mul(b.z)).mul(b.w).add(1)
  let tone: N
  if (o.house) {
    const scuff: N = smoothstep(0.35, 0.02, at.y.sub(d.w)).mul(noise(at.mul(vec2(7, 22))).mul(0.5).add(0.5)).mul(0.4)
    tone = base.rgb.mul(mix(vec3(lum), map.rgb, a.w).mul(b.x).add(b.y)).mul(uneven).mul(float(1).sub(scuff)).mul(attribute('color', 'vec3'))
  } else {
    const seam: N = smoothstep(0.075, 0.077, abs(p.x)).mul(smoothstep(0.565, 0.563, abs(p.x)))
    const r: N = p.xz.sub(vec2(0.24, 0.72)).length().add(noise(at.mul(14)).mul(0.012))
    const ring: N = smoothstep(0.0035, 0, abs(r.sub(0.075))).mul(0.1).add(smoothstep(0.075, 0.05, r).mul(0.04))
    tone = base.rgb.mul(mix(vec3(lum), map.rgb, a.w.mul(mix(float(1), seam, base.w))).mul(b.x).add(b.y)).mul(uneven).mul(float(1).sub(ring.mul(d.x)))
  }
  tone = tone.toVar()
  const m = new THREE.MeshPhysicalNodeMaterial({ side: o.side ?? THREE.FrontSide })
  // Walls throw their shadow from the outside face, or light creeps in at every corner. The car throws it from the far side of things, or the ceiling has stripes.
  m.shadowSide = o.house ? THREE.DoubleSide : THREE.BackSide
  m.colorNode = tone
  m.normalNode = normalMap(picture('normal').sample(at.mul(a.y)), vec2(a.z))
  m.roughnessNode = c.x.add(lum.sub(0.5).mul(c.y)).clamp(0.04, 1)
  m.metalnessNode = c.w
  ;(m as any).specularIntensityNode = c.z
  m.sheenNode = sheen.rgb
  m.sheenRoughnessNode = sheen.w
  m.emissiveNode = tone.mul(light).mul(d.z)
  if (o.side === THREE.DoubleSide && o.house) { m.opacityNode = map.a; m.alphaTest = 0.4 } // leaves
  return m
}

/** Things that shine by themselves: a picture times the colour that `userData.shine()` gives. */
export const shine = (side: THREE.Side = THREE.DoubleSide) => {
  const m = new THREE.MeshBasicNodeMaterial({ side })
  const c: N = (uniform(new THREE.Vector3()) as N).onObjectUpdate(({ object }: any) => object.userData.shine())
  const map: N = (uniformTexture(WHITE) as N).onObjectUpdate(({ object }: any) => object.userData.map ?? WHITE)
  m.colorNode = map.sample(uv()).rgb.mul(c)
  m.fog = false
  return m
}
export function shining(g: THREE.BufferGeometry, material: THREE.Material, colour: () => THREE.Vector3, map?: THREE.Texture) {
  const m = new THREE.Mesh(g, material)
  m.userData.shine = colour; m.userData.map = map
  return m
}

/** Same attributes, same formats, always an index: then it can be drawn by a pipeline that exists. */
export function plain(g: THREE.BufferGeometry, turn?: THREE.Matrix3): THREE.BufferGeometry {
  const n = g.attributes.position.count, out = new THREE.BufferGeometry(), v = new THREE.Vector2()
  const copy = (name: string, size: number, or: number) => {
    const from = g.attributes[name], a = new Float32Array(n * size).fill(or)
    if (from) for (let i = 0; i < n; i++) { a[i * size] = from.getX(i); a[i * size + 1] = from.getY(i); if (size > 2) a[i * size + 2] = from.getZ(i) }
    out.setAttribute(name, new THREE.BufferAttribute(a, size))
  }
  copy('position', 3, 0); copy('normal', 3, 0); copy('uv', 2, 0); copy('color', 3, 1)
  if (turn) { const u = out.attributes.uv; for (let i = 0; i < n; i++) { v.set(u.getX(i), u.getY(i)).applyMatrix3(turn); u.setXY(i, v.x, v.y) } }
  if (g.index) out.setIndex(new THREE.BufferAttribute(n > 65535 ? new Uint32Array(g.index.array) : new Uint16Array(g.index.array), 1))
  else { const ix = n > 65535 ? new Uint32Array(n) : new Uint16Array(n); for (let i = 0; i < n; i++) ix[i] = i; out.setIndex(new THREE.BufferAttribute(ix, 1)) }
  out.computeBoundingSphere()
  return out
}
