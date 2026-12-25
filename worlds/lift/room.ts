import * as THREE from 'three/webgpu'
import { file } from '@core/files'

/** The empty car as the walls and the lamps' light see it, photographed once by `_study/bake.ts`. Six faces, shared exponent. */
export const FACE = 128
const N = FACE * FACE

export async function room() {
  const packed = new Uint32Array(await (await fetch(file(import.meta.env.BASE_URL + 'worlds/lift/car.bin'))).arrayBuffer())
  if (packed.length !== N * 6) throw new Error('lift: car.bin is not a photograph of a car')
  const half = THREE.DataUtils.toHalfFloat, one = half(1)
  const faces = Array.from({ length: 6 }, (_, f) => {
    const out = new Uint16Array(N * 4)
    for (let i = 0; i < N; i++) {
      const v = packed[f * N + i], k = 2 ** ((v >>> 27) - 24)
      out[i * 4] = half((v & 511) * k); out[i * 4 + 1] = half(((v >>> 9) & 511) * k); out[i * 4 + 2] = half(((v >>> 18) & 511) * k); out[i * 4 + 3] = one
    }
    return new THREE.DataTexture(out, FACE, FACE, THREE.RGBAFormat, THREE.HalfFloatType)
  })
  const t = new THREE.CubeTexture(faces as any)
  t.type = THREE.HalfFloatType
  t.format = THREE.RGBAFormat
  t.colorSpace = THREE.NoColorSpace
  t.generateMipmaps = true
  t.minFilter = THREE.LinearMipmapLinearFilter
  t.magFilter = THREE.LinearFilter
  t.needsUpdate = true
  return t
}
