// CC0 library under public/lib. Add to it with `bun tools/get.ts`; browse docs/ASSETS.md.
import * as THREE from 'three/webgpu'
import { normalMap, texture, uv, vec2, vec3 } from 'three/tsl'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js'
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js'
import { catalog } from './assets.gen'
import { picture } from './picture.ts'
import { file } from './files.ts'

export { catalog }
export type { HdriInfo, ModelInfo, SurfaceInfo } from './assets.gen'

export interface MapsOptions {
  repeat?: number | [number, number]
  /** radians */
  rotate?: number
  /** also load the height map (surfaces only; set displacementScale yourself, it is in metres) */
  displacement?: boolean
}
export interface SurfaceOptions extends Omit<MapsOptions, 'displacement'> {
  tint?: string
  /** multiplies the roughness map */
  roughness?: number
  /** normal map strength */
  normal?: number
}
export interface Maps {
  map: THREE.Texture
  normalMap: THREE.Texture
  roughnessMap: THREE.Texture
  aoMap: THREE.Texture
  metalnessMap?: THREE.Texture
  displacementMap?: THREE.Texture
}

const ANISOTROPY = 8
const base = `${import.meta.env?.BASE_URL ?? '/'}lib/`

const missing = (kind: 'model' | 'surface' | 'hdri', id: string, cause?: unknown) =>
  new Error(`@core/assets: ${kind} "${id}" is not installed (or failed to load). Run: bun tools/get.ts ${kind} ${id}`, { cause })

/** one shared promise per key; a failure is forgotten so that installing and retrying works */
function cached<T>(store: Map<string, Promise<T>>, key: string, make: () => Promise<T>): Promise<T> {
  let hit = store.get(key)
  if (!hit) {
    hit = make()
    store.set(key, hit)
    hit.catch(() => store.delete(key))
  }
  return hit
}

// ---------- models ----------

const gltf = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder)
const models = new Map<string, Promise<THREE.Group>>()

function toNodeMaterial(source: THREE.Material): THREE.Material {
  const Cls =
    source.type === 'MeshPhysicalMaterial' ? THREE.MeshPhysicalNodeMaterial
    : source.type === 'MeshStandardMaterial' ? THREE.MeshStandardNodeMaterial
    : source.type === 'MeshBasicMaterial' ? THREE.MeshBasicNodeMaterial
    : null
  if (!Cls) return source
  // same field-by-field copy the renderer itself does, done up front so worlds can add nodes
  const target = new Cls() as any
  for (const key in source) target[key] = (source as any)[key]
  return target
}

async function loadModel(id: string): Promise<THREE.Group> {
  const scene = (await gltf.loadAsync(file(`${base}models/${id}.glb`)).catch((e) => { throw missing('model', id, e) })).scene
  const made = new Map<THREE.Material, THREE.Material>()
  const convert = (m: THREE.Material) => {
    let n = made.get(m)
    if (!n) {
      n = toNodeMaterial(m)
      for (const value of Object.values(n)) if (value?.isTexture) value.anisotropy = ANISOTROPY
      made.set(m, n)
    }
    return n
  }
  scene.traverse((o) => {
    const mesh = o as THREE.Mesh
    if (mesh.isMesh) mesh.material = Array.isArray(mesh.material) ? mesh.material.map(convert) : convert(mesh.material)
  })
  scene.name = id
  return scene
}

/** A fresh clone (geometry and materials shared). 1 unit = 1 m, centred, standing on y=0. */
export async function model(id: string, o: { shadows?: boolean } = {}): Promise<THREE.Group> {
  const clone = (await cached(models, id, () => loadModel(id))).clone(true)
  const shadows = o.shadows ?? true
  clone.traverse((child) => {
    const mesh = child as THREE.Mesh
    if (!mesh.isMesh) return
    mesh.receiveShadow = shadows
    // glass would otherwise throw a solid shadow
    mesh.castShadow = shadows && !(mesh.material as THREE.Material).transparent
  })
  return clone
}

/** One piece of a kit (a single sapling, one facade module), centred and standing on y=0. Names: catalog.models[id].parts */
export async function part(id: string, name: string, o: { shadows?: boolean } = {}): Promise<THREE.Group> {
  const set = await model(id, o)
  const node = set.getObjectByName(THREE.PropertyBinding.sanitizeNodeName(name))
  if (!node) throw new Error(`@core/assets: model "${id}" has no part "${name}". It has: ${set.children.map((c) => c.name).join(', ')}`)
  set.updateMatrixWorld(true)
  const box = new THREE.Box3().setFromObject(node)
  node.matrixWorld.decompose(node.position, node.quaternion, node.scale)
  node.position.x -= (box.min.x + box.max.x) / 2
  node.position.y -= box.min.y
  node.position.z -= (box.min.z + box.max.z) / 2
  const group = new THREE.Group()
  group.name = name
  group.add(node)
  return group
}

// ---------- surfaces ----------

const images = new Map<string, Promise<THREE.Texture>>()
const variants = new Map<string, Promise<THREE.Texture>>()

function tile(id: string, name: 'diff' | 'nor' | 'arm' | 'disp', o: MapsOptions): Promise<THREE.Texture> {
  const path = `${id}/${name}`
  const [rx, ry] = typeof o.repeat === 'number' ? [o.repeat, o.repeat] : (o.repeat ?? [1, 1])
  const rotate = o.rotate ?? 0
  return cached(variants, `${path}|${rx},${ry},${rotate}`, async () => {
    const image = await cached(images, path, () =>
      picture(`${base}surfaces/${path}.webp`).catch((e) => { throw missing('surface', id, e) }))
    // clones share the decoded image
    const t = image.clone()
    t.name = path
    t.colorSpace = name === 'diff' ? THREE.SRGBColorSpace : THREE.NoColorSpace
    t.wrapS = t.wrapT = THREE.RepeatWrapping
    t.anisotropy = ANISOTROPY
    t.repeat.set(rx, ry)
    t.rotation = rotate
    t.needsUpdate = true
    return t
  })
}

/** Textures for your own material. `arm` is one image: AO in r, roughness in g, metalness in b. */
export async function maps(id: string, o: MapsOptions = {}): Promise<Maps> {
  const [map, nor, arm, disp] = await Promise.all([
    tile(id, 'diff', o),
    tile(id, 'nor', o),
    tile(id, 'arm', o),
    o.displacement && catalog.surfaces[id]?.displacement !== false ? tile(id, 'disp', o) : undefined,
  ])
  const out: Maps = { map, normalMap: nor, roughnessMap: arm, aoMap: arm }
  if (catalog.surfaces[id]?.metal !== false) out.metalnessMap = arm
  if (disp) out.displacementMap = disp
  return out
}

/** A new material each call (safe to edit); the textures behind it are shared. */
export async function surface(id: string, o: SurfaceOptions = {}): Promise<THREE.MeshPhysicalNodeMaterial> {
  const m = await maps(id, { repeat: o.repeat, rotate: o.rotate })
  const material = new THREE.MeshPhysicalNodeMaterial({
    map: m.map,
    normalMap: m.normalMap,
    roughnessMap: m.roughnessMap,
    aoMap: m.aoMap,
    metalnessMap: m.metalnessMap ?? null,
    metalness: m.metalnessMap ? 1 : 0,
    roughness: o.roughness ?? 1,
  })
  material.name = id
  if (o.tint) material.color.set(o.tint)
  const strength = o.normal ?? 1
  material.normalScale.set(strength, strength)
  if (o.rotate) {
    // turning the picture has to turn the normals with it
    const n = texture(m.normalMap, uv()).xyz.mul(2).sub(1)
    const c = Math.cos(o.rotate), s = Math.sin(o.rotate)
    const turned = vec3(n.x.mul(c).sub(n.y.mul(s)), n.x.mul(s).add(n.y.mul(c)), n.z)
    material.normalNode = normalMap(turned.mul(0.5).add(0.5), vec2(strength))
  }
  return material
}

// ---------- hdri ----------

const hdr = new HDRLoader()
const skies = new Map<string, Promise<THREE.DataTexture>>()

/** Equirectangular, mapping set: use as scene.environment and/or scene.background. */
export function hdri(id: string): Promise<THREE.DataTexture> {
  return cached(skies, id, async () => {
    const t = await hdr.loadAsync(file(`${base}hdri/${id}.hdr`)).catch((e) => { throw missing('hdri', id, e) })
    t.mapping = THREE.EquirectangularReflectionMapping
    t.name = id
    return t
  })
}
