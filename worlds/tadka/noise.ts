// Noise read from small tables made once at the start, instead of worked out again for every pixel of every material,
// and a bump that takes its height from a formula (three's own only knows textures, and quietly does nothing here).
import * as THREE from 'three/webgpu'
import { cross, dFdx, dFdy, dot, faceDirection, float, floor, Fn, fract, normalize, normalViewGeometry, positionView, sin, texture, texture3D, vec2, vec3 } from 'three/tsl'
import { random } from '@core/feel'

type Call = (...a: any[]) => any
const rnd = random('noise')

const FLAT = 256
const flat = new Uint8Array(FLAT * FLAT)
for (let i = 0; i < flat.length; i++) flat[i] = Math.floor(rnd() * 256)
const flatTex = new THREE.DataTexture(flat, FLAT, FLAT, THREE.RedFormat)
flatTex.minFilter = flatTex.magFilter = THREE.LinearFilter
flatTex.wrapS = flatTex.wrapT = THREE.RepeatWrapping
flatTex.needsUpdate = true

/** A tiling block of numbers, `f` called with positions from 0 to `period`. */
function block(size: number, period: number, f: (x: number, y: number, z: number) => number) {
  const d = new Uint16Array(size ** 3), step = period / size
  for (let z = 0, k = 0; z < size; z++) for (let y = 0; y < size; y++) for (let x = 0; x < size; x++, k++) d[k] = THREE.DataUtils.toHalfFloat(f((x + 0.5) * step, (y + 0.5) * step, (z + 0.5) * step))
  const t = new THREE.Data3DTexture(d, size, size, size)
  t.format = THREE.RedFormat
  t.type = THREE.HalfFloatType
  t.minFilter = t.magFilter = THREE.LinearFilter
  t.wrapS = t.wrapT = t.wrapR = THREE.RepeatWrapping
  t.unpackAlignment = 1
  t.needsUpdate = true
  return t
}

const P = 10
const lean = Uint8Array.from({ length: P ** 3 }, () => Math.floor(rnd() * 16))
const slope = (h: number, x: number, y: number, z: number) => { const a = h < 8 ? x : y, b = h < 4 ? y : h === 12 || h === 14 ? x : z; return (h & 1 ? -a : a) + (h & 2 ? -b : b) }
const ease = (t: number) => t * t * t * (t * (t * 6 - 15) + 10)
const perlinTex = block(50, P, (x, y, z) => {
  const i = Math.floor(x), j = Math.floor(y), k = Math.floor(z), a = x - i, b = y - j, c = z - k, u = ease(a), v = ease(b), w = ease(c)
  let s = 0
  for (let q = 0; q < 8; q++) {
    const dx = q & 1, dy = (q >> 1) & 1, dz = q >> 2
    s += slope(lean[((k + dz) % P) * P * P + ((j + dy) % P) * P + ((i + dx) % P)], a - dx, b - dy, c - dz) * (dx ? u : 1 - u) * (dy ? v : 1 - v) * (dz ? w : 1 - w)
  }
  return s * 0.982
})

const W = 6
const seat = Float32Array.from({ length: W ** 3 * 3 }, () => rnd())
const worleyTex = block(48, W, (x, y, z) => {
  const i = Math.floor(x), j = Math.floor(y), k = Math.floor(z)
  let best = 9
  for (let c = k - 1; c <= k + 1; c++) for (let b = j - 1; b <= j + 1; b++) for (let a = i - 1; a <= i + 1; a++) {
    const q = ((((c + W) % W) * W + ((b + W) % W)) * W + ((a + W) % W)) * 3
    const dx = a + seat[q] - x, dy = b + seat[q + 1] - y, dz = c + seat[q + 2] - z, d = dx * dx + dy * dy + dz * dz
    if (d < best) best = d
  }
  return Math.sqrt(best)
})

export const hash21: Call = Fn(([p]: any) => fract(sin(dot(p, vec2(127.1, 311.7))).mul(43758.5453)))
/** 0..1, one unit per cell. */
export const noise2: Call = Fn(([p]: any) => {
  const i: any = floor(p), f: any = fract(p)
  return (texture(flatTex, i.add(f.mul(f).mul(float(3).sub(f.mul(2)))).add(0.5).div(FLAT)) as any).level(0).r
})
export const fbm2: Call = Fn(([p]: any) => noise2(p).mul(0.53).add(noise2(p.mul(2.13).add(7.7)).mul(0.29)).add(noise2(p.mul(4.31).add(3.1)).mul(0.18)))
/** -1..1 around zero. */
export const perlin = (p: any): any => (texture3D(perlinTex, vec3(p).div(P)) as any).level(0).r
/** Distance to the nearest of a crowd of scattered points. */
export const worley = (p: any): any => (texture3D(worleyTex, vec3(p).div(W)) as any).level(0).r

/** Relief in metres, straight from the numbers, on top of the mesh's own normal or of another view normal. */
export const bump = (height: any, on: any = normalize(normalViewGeometry).mul(faceDirection)): any => Fn(() => {
  const h: any = float(height).toVar(), n: any = vec3(on).toVar()
  const px: any = dFdx(positionView), py: any = dFdy(positionView)
  const a: any = cross(py, n), b: any = cross(n, px), area: any = dot(px, a)
  return normalize(area.abs().mul(n).sub(a.mul(dFdx(h)).add(b.mul(dFdy(h))).mul(area.sign())))
})()
