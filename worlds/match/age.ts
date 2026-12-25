// What years do to a room, and what remembering does to it: every material here gets the same dust, and the same faint
// blue trace where a match has already shown it.
import * as THREE from 'three/webgpu'
import * as TSL from 'three/tsl'
import { flameAt, seeping } from './gleam'
import { ROOM } from './light'

// The graph types cannot follow a shader this loose, so they are left out of it.
const { attribute, cameraViewMatrix, float, Fn, materialColor, materialReference, materialRoughness, mix, normalView, normalViewGeometry, normalWorld, normalWorldGeometry, positionView, positionWorld, smoothstep, texture, texture3D, uniform, vec2, vec3, vec4, luminance } = TSL as any

export const HALF = { x: 2.7, z: 3.2 }
export const HEIGHT = 2.75
export const GRID = { x: 72, y: 40, z: 84 }
export const BOX_MIN = new THREE.Vector3(-2.88, -0.1, -3.36)
export const BOX_SIZE = new THREE.Vector3(5.76, 3.0, 6.72)

/** What has been seen, 0..1 per cell, straight from the browser's own store. */
export const seen = new THREE.Data3DTexture(new Uint8Array(GRID.x * GRID.y * GRID.z), GRID.x, GRID.y, GRID.z)
seen.format = THREE.RedFormat
seen.type = THREE.UnsignedByteType
seen.minFilter = seen.magFilter = THREE.LinearFilter
seen.unpackAlignment = 1
seen.needsUpdate = true

/** How strongly the remembered room shows. */
export const uTrace = uniform(0)
export const uDust = uniform(1)
/** Footprints in the dust, drawn from above over the whole floor. */
export const prints = new THREE.CanvasTexture(Object.assign(document.createElement('canvas'), { width: 1024, height: 1216 }))
prints.colorSpace = THREE.NoColorSpace
prints.flipY = false
prints.anisotropy = 4

export const DUST = vec3(0.30, 0.265, 0.215)
let grime: THREE.Texture | null = null
export function setGrime(t: THREE.Texture) { grime = t }

const trace = /*@__PURE__*/ Fn(([albedo]: any) => {
  const at = positionWorld.add(normalWorldGeometry.mul(0.05)).sub(vec3(BOX_MIN)).div(vec3(BOX_SIZE))
  const known = (texture3D(seen, at, 0) as any).r
  // No light falls here. It is drawn from the eye: what faces you is plain, what turns away is lost.
  const facing = normalView.z.clamp(0, 1)
  const form = facing.mul(0.8).add(0.12).mul(luminance(albedo).pow(0.65).mul(1.1).add(0.05))
  // what is right in front of you is the part you can doubt most
  const off = smoothstep(0.4, 3.2, positionView.z.negate()).mul(0.6).add(0.4)
  return vec3(0.40, 0.475, 0.66).mul(form).mul(off).mul(smoothstep(0.02, 0.9, known)).mul(uTrace)
})

export interface AgeOptions { dust?: number; color?: any; roughness?: any; floor?: boolean }

/** How much dust lies on what faces up. */
function settled(amount: any, floor: boolean) {
  const cloud: any = grime ? (texture(grime, positionWorld.xz.mul(0.62).add(positionWorld.y.mul(0.31))) as any).r : float(0.5)
  const up = smoothstep(0.35, 0.95, normalWorld.y)
  let k: any = up.mul(smoothstep(0.12, 0.62, cloud).mul(0.55).add(0.3)).mul(amount).mul(uDust)
  if (floor) {
    const p = (texture(prints, vec2(positionWorld.x.div(HALF.x * 2).add(0.5), positionWorld.z.div(HALF.z * 2).add(0.5))) as any).r
    k = k.mul(p.mul(0.82).oneMinus())
  }
  return k.clamp(0, 0.92)
}
function weathered(base: any, rough: any, amount: any, floor = false) {
  const k = settled(amount, floor).toVar()
  const color = vec4(mix(base.rgb, DUST, k), base.a)
  return { color, rough: mix(float(rough), float(0.96), k), light: trace(color.rgb) }
}

// One graph for nearly everything, so that a hundred materials come to a handful of programs. What differs between them
// is read from the material itself.
let common: ReturnType<typeof weathered> | null = null

/** Dust on what faces up, less where it has been handled or walked on, and the blue trace. */
export function age<T extends THREE.Material>(material: T, o: AgeOptions = {}): T {
  const m = material as any
  if (m.userData.aged || !m.isMeshStandardNodeMaterial) return material
  m.userData.aged = true
  m.dust = o.dust ?? 1
  const special = o.color || o.roughness || o.floor
  common ??= weathered(materialColor, materialRoughness, materialReference('dust', 'float'))
  const w = special ? weathered(o.color ? vec4(o.color) : materialColor, o.roughness ?? materialRoughness, float(m.dust), o.floor) : common
  // a surface that brings its own graph keeps it underneath
  const own = !special && (m.colorNode || m.roughnessNode) ? weathered(m.colorNode ? vec4(m.colorNode) : materialColor, m.roughnessNode ?? materialRoughness, float(m.dust)) : w
  m.colorNode = own.color
  m.roughnessNode = own.rough
  m.emissiveNode = m.userData.seeps ? own.light.add(seeping(own.color.rgb)) : own.light
  return material
}

const plains = new Map<string, THREE.Material>()
/** Anything with one flat colour and no picture on it can be drawn with everything else like it. Colour and roughness move into the vertices. */
export function plain(m: any): { material: THREE.Material; tint: [number, number, number, number] } | null {
  if (!m.isMeshPhysicalNodeMaterial || m.transparent || m.metalness > 0 || m.map || m.normalMap || m.normalNode || m.roughnessMap || m.sheen > 0 || m.clearcoat > 0 || m.vertexColors || m.userData.keep) return null
  // thin paper with a light behind it glows, deeper in its colour
  const thin = !!m.userData.thin, kind = m.side + (thin ? 'thin' : '')
  let shared = plains.get(kind)
  if (!shared) {
    const p = new THREE.MeshPhysicalNodeMaterial({ metalness: 0, side: m.side }) as any
    const tint = attribute('tint', 'vec4')
    // the last number carries both: whole part the dust in tenths, the rest the roughness
    const behind = thin ? cameraViewMatrix.transformDirection(flameAt.sub(positionWorld)).dot(normalView).lessThan(0) : null
    if (thin) p.normalNode = behind.select(normalView.negate(), normalView)
    const w = weathered(thin ? vec4(behind.select(tint.rgb.mul(tint.rgb).mul(1.7), tint.rgb), 1) : vec4(tint.rgb, 1), tint.w.fract(), tint.w.floor().mul(0.1))
    p.colorNode = w.color; p.roughnessNode = w.rough; p.emissiveNode = w.light
    p.name = 'plain'
    plains.set(kind, (shared = p))
  }
  return { material: shared!, tint: [m.color.r, m.color.g, m.color.b, Math.round((m.dust ?? 1) * 10) + Math.min(0.98, m.roughness)] }
}

/** Everything in the room passes through here once, on its way into the scene. */
export function settle<T extends THREE.Object3D>(o: T, options: AgeOptions = {}): T {
  o.traverse((c) => {
    const mesh = c as THREE.Mesh
    c.layers.enable(ROOM)
    if (!mesh.isMesh) return
    mesh.receiveShadow = true
    const list = Array.isArray(mesh.material) ? mesh.material : [mesh.material]
    for (const m of list) if (!m.transparent) age(m, options)
  })
  return o
}

/** Things in your own hands are known by touch, so they keep the same faint outline even before any light. `skin` is known more
 *  softly: the grain of it goes, or a hand looks carved. */
export const uTouch = uniform(0.06)
export function touched<T extends THREE.Material>(material: T, albedo?: any, polished = false, skin = false): T {
  const m = material as any
  const a = albedo ?? (m.colorNode ? (m.colorNode as any).rgb : (materialColor as any).rgb)
  const facing = normalView.z.clamp(0, 1)
  const soft = mix(normalViewGeometry.normalize(), normalView, 0.4).normalize().toVar()
  const over = soft.dot(vec3(-0.34, 0.62, 0.71)).mul(0.5).add(0.5)
  const flesh = vec3(0.42, 0.52, 0.80).mul(over.pow(2.8).mul(0.68).add(soft.z.clamp(0, 1).mul(0.13)).add(0.015)).mul(luminance(a).pow(0.55).mul(0.62).add(0.012))
  const plain = skin ? flesh : vec3(0.42, 0.53, 0.84).mul(facing.mul(facing).mul(0.8).add(0.06)).mul(luminance(a).pow(0.8).add(0.012))
  // a nail is the one smooth thing on a hand, so it keeps a small light of its own
  const glint = normalView.dot(vec3(-0.22, 0.60, 0.77)).clamp(0, 1).pow(26).mul(0.34)
  const glow = (polished ? plain.mul(1.5).add(vec3(0.58, 0.68, 0.94).mul(glint)) : plain).mul(uTouch)
  m.emissiveNode = m.emissiveNode ? m.emissiveNode.add(glow) : glow
  return material
}
