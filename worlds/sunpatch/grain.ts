// Noise that is worked out once. The boards ask for it seven times a pixel, and a picture answers far quicker than the sum does.
import * as THREE from 'three/webgpu'
import { texture, vec2 } from 'three/tsl'
import { random } from '@core/feel'

/** Gradient noise on a square of `cells` that joins up with itself, at any whole number of samples a cell. */
function field(seed: string, cells: number) {
  const rnd = random(seed)
  const gx = new Float32Array(cells * cells), gy = new Float32Array(cells * cells)
  for (let i = 0; i < gx.length; i++) {
    // The twelve edges of a cube, seen from above: the same slopes that solid noise has where it is cut on a whole number.
    const edge = rnd.int(0, 2), a = rnd.chance(0.5) ? 0.982 : -0.982, b = rnd.chance(0.5) ? 0.982 : -0.982
    gx[i] = edge === 2 ? 0 : a; gy[i] = edge === 1 ? 0 : b
  }
  const ease = (t: number) => t * t * t * (t * (t * 6 - 15) + 10)
  return (x: number, y: number) => {
    const ix = Math.floor(x), iy = Math.floor(y), fx = x - ix, fy = y - iy, u = ease(fx), v = ease(fy)
    const x0 = ix % cells, x1 = (ix + 1) % cells, r0 = (iy % cells) * cells, r1 = ((iy + 1) % cells) * cells
    const a = r0 + x0, b = r0 + x1, c = r1 + x0, d = r1 + x1
    const p = gx[a] * fx + gy[a] * fy, q = gx[b] * (fx - 1) + gy[b] * fy
    const r = gx[c] * fx + gy[c] * (fy - 1), s = gx[d] * (fx - 1) + gy[d] * (fy - 1)
    return (p + (q - p) * u) * (1 - v) + (r + (s - r) * u) * v
  }
}

function tile(size: number, format: THREE.PixelFormat, channels: number, at: (x: number, y: number, c: number) => number) {
  const data = new Uint8Array(size * size * channels)
  for (let y = 0, i = 0; y < size; y++) for (let x = 0; x < size; x++) for (let c = 0; c < channels; c++) data[i++] = Math.max(0, Math.min(255, Math.round(at(x / size, y / size, c) * 255)))
  const t = new THREE.DataTexture(data, size, size, format)
  t.wrapS = t.wrapT = THREE.RepeatWrapping
  t.magFilter = THREE.LinearFilter
  t.minFilter = THREE.LinearMipmapLinearFilter
  t.generateMipmaps = true
  t.anisotropy = 2
  t.needsUpdate = true
  return t
}

const CELLS = 32
let soft: THREE.DataTexture | null = null, fine: THREE.DataTexture | null = null

/** Smooth noise, about -0.7..0.7, one bump to a unit. Four that have nothing to do with each other: r, g, b, a. */
export const noise = (x: any, y: any, which: 'r' | 'g' | 'b' | 'a') => {
  if (!soft) { const f = ['r', 'g', 'b', 'a'].map((c) => field('soft ' + c, CELLS)); soft = tile(256, THREE.RGBAFormat, 4, (u, v, c) => f[c](u * CELLS, v * CELLS) * 0.5 + 0.5) }
  return (texture(soft, vec2(x, y).div(CELLS)) as any)[which].mul(2).sub(1)
}

/** Grains of dust on 10 cm of floor, 0..1. From far off it is as grey as the grains come to, and does not swarm. */
export const grains = (x: any, y: any) => {
  if (!fine) {
    const small = field('small', 96), large = field('large', 33), s = (a: number, b: number, v: number) => { const t = Math.max(0, Math.min(1, (v - a) / (b - a))); return t * t * (3 - 2 * t) }
    fine = tile(512, THREE.RedFormat, 1, (u, v) => s(0.16, 0.42, small(u * 96, v * 96) * (large(u * 33, v * 33) + 0.6)))
  }
  return (texture(fine, vec2(x, y).div(0.1067)) as any).r
}
