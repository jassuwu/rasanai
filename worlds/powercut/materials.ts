import * as THREE from 'three/webgpu'
import { dot, float, mix, mx_fractal_noise_float, mx_noise_float, normalMap, normalWorld, positionWorld, smoothstep, texture, uniform, uv, vec3 } from 'three/tsl'
import { catalog, maps } from '@core/assets'

const dot1 = (r: number, g: number, b: number, space: THREE.ColorSpace) => { const t = new THREE.DataTexture(new Uint8Array([r, g, b, 255]), 1, 1); t.colorSpace = space; t.minFilter = t.magFilter = THREE.LinearFilter; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.needsUpdate = true; return t }
/** Stand-ins for a map a thing does not have: with one, it shares its program with the things that do. */
export const WHITE = dot1(255, 255, 255, THREE.SRGBColorSpace), FULL = dot1(255, 255, 255, THREE.NoColorSpace), FLAT = dot1(128, 128, 255, THREE.NoColorSpace)

export const plain = (hex: string, roughness = 0.5, o: THREE.MeshPhysicalNodeMaterialParameters = {}) => new THREE.MeshPhysicalNodeMaterial({ color: hex, roughness, map: WHITE, ...o })

/** A scan with every map in place, so that all of them are one program. Glass keeps to its own. */
export function whole(m: any) {
  m.normalMap ??= FLAT
  if (m.transparent) return
  m.map ??= WHITE
  if (!m.roughnessMap) m.roughnessMap = m.metalnessMap = FULL
}

const luma = (c: any) => dot(c, vec3(0.2126, 0.7152, 0.0722))

/**
 * Any scanned surface repainted: the scan gives cracks, dents and dirt, the colour is ours.
 * UVs are metres, so scans keep their true size. Every number goes in as a uniform: written into the shader, each wall
 * would be a program of its own for a first visit to compile.
 */
export async function painted(id: string, hex: string, o: { depth?: number; roughness?: number; normal?: number; grime?: any; scale?: number; keep?: number; world?: boolean } = {}) {
  const size = catalog.surfaces[id].metres
  const m = await maps(id)
  const at = (o.world ? worldUv() : uv()).div(uniform(new THREE.Vector2(size[0], size[1]).divideScalar(o.scale ?? 1)))
  const scan = texture(m.map, at).rgb
  const mean: any = uniform(await average(m.map))
  const grey = luma(scan).div(mean)
  const mat = new THREE.MeshPhysicalNodeMaterial()
  const relief = mix(float(1), grey, uniform(o.depth ?? 0.8))
  let c: any = mix(vec3(relief), scan.div(mean), uniform(o.keep ?? 0)).mul(uniform(new THREE.Color(hex)))
  if (o.grime) c = c.mul(o.grime)
  mat.colorNode = c
  mat.roughnessNode = texture(m.roughnessMap, at).g.mul(uniform(o.roughness ?? 1)).clamp(0.05, 1)
  mat.normalNode = bump(m.normalMap, at, o.normal ?? 1)
  mat.userData.mean = hex
  mat.name = id + hex
  return mat
}
/** Facades: horizontal metres along whichever way the wall runs. */
const worldUv = () => {
  const n = normalWorld.abs()
  const p = positionWorld
  return n.y.greaterThan(0.7).select(p.xz, n.x.greaterThan(n.z).select(p.zy, p.xy))
}

export const bump = (t: THREE.Texture, at: any, k: number) => normalMap(texture(t, at), uniform(new THREE.Vector2(k, k)))

async function average(t: THREE.Texture) {
  const k = document.createElement('canvas')
  k.width = k.height = 16
  const x = k.getContext('2d', { willReadFrequently: true })!
  x.drawImage(t.image as any, 0, 0, 16, 16)
  const d = x.getImageData(0, 0, 16, 16).data
  const l = new THREE.Color()
  let s = 0
  for (let i = 0; i < 256; i++) { l.setRGB(d[i * 4] / 255, d[i * 4 + 1] / 255, d[i * 4 + 2] / 255, THREE.SRGBColorSpace); s += l.r * 0.2126 + l.g * 0.7152 + l.b * 0.0722 }
  return s / 256
}

/** Twenty years of hands, brooms and one leak. Multiplies the paint. */
export function lived(o: { floor?: number; seed?: number } = {}) {
  const p = positionWorld
  const s: any = uniform(o.seed ?? 0)
  const cloud = mx_fractal_noise_float(p.mul(vec3(1.3, 0.9, 1.3)).add(s), 3).mul(0.5).add(0.5)
  const low = smoothstep(0.55, 0.0, p.y.add(cloud.mul(0.25)))
  const rub = mx_noise_float(p.mul(vec3(5, 9, 5)).add(s.add(4))).mul(0.5).add(0.5)
  const streak = mx_noise_float(vec3(p.x.add(p.z).mul(7), p.y.mul(0.35), s)).mul(0.5).add(0.5)
  return mix(vec3(1), vec3(0.72, 0.68, 0.58), low.mul(rub).mul(0.75))
    .mul(mix(vec3(1), vec3(0.9, 0.88, 0.8), smoothstep(0.5, 0.85, cloud).mul(0.5)))
    .mul(mix(vec3(1), vec3(0.93, 0.91, 0.86), smoothstep(0.55, 0.9, streak).mul(0.4)))
}
export { luma }
