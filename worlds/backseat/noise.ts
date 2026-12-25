import * as THREE from 'three/webgpu'
import { texture } from 'three/tsl'
import { random } from '@core/feel'

type N = any
const SIZE = 256

/** Smooth noise that repeats after `cells` cells, about -0.7 to 0.7. */
function tiling(cells: number, seed: string) {
  const r = random(seed), a = Float32Array.from({ length: cells * cells }, () => r() * 6.283)
  const at = (i: number, j: number, x: number, y: number) => { const t = a[((j + cells) % cells) * cells + ((i + cells) % cells)]; return Math.cos(t) * x + Math.sin(t) * y }
  const s = (t: number) => t * t * t * (t * (t * 6 - 15) + 10)
  return (u: number, v: number) => {
    const x = u * cells, y = v * cells, i = Math.floor(x), j = Math.floor(y), fx = x - i, fy = y - j, sx = s(fx), sy = s(fy)
    const top = at(i, j, fx, fy) * (1 - sx) + at(i + 1, j, fx - 1, fy) * sx, low = at(i, j + 1, fx, fy - 1) * (1 - sx) + at(i + 1, j + 1, fx - 1, fy - 1) * sx
    return top * (1 - sy) + low * sy
  }
}

/**
 * One tile of unevenness for everything in this world. Working noise out in every shader made each of them slow to compile.
 * r: plain, 16 cells. g: plain, another. b: cloudy, 8 cells and finer. a: fine, 32 cells.
 */
const tile = (() => {
  const plain = tiling(16, 'plain'), other = tiling(16, 'other'), c1 = tiling(8, 'c1'), c2 = tiling(16, 'c2'), c3 = tiling(32, 'c3'), c4 = tiling(64, 'c4'), fine = tiling(32, 'fine')
  const d = new Uint8Array(SIZE * SIZE * 4)
  const put = (i: number, v: number) => { d[i] = Math.max(0, Math.min(255, Math.round((v * 0.7 + 0.5) * 255))) }
  for (let y = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++) {
    const u = x / SIZE, v = y / SIZE, i = (y * SIZE + x) * 4
    put(i, plain(u, v)); put(i + 1, other(u, v)); put(i + 2, c1(u, v) + c2(u, v) * 0.5 + c3(u, v) * 0.25 + c4(u, v) * 0.125); put(i + 3, fine(u, v))
  }
  const t = new THREE.DataTexture(d, SIZE, SIZE, THREE.RGBAFormat)
  t.wrapS = t.wrapT = THREE.RepeatWrapping
  t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter
  t.generateMipmaps = true
  t.needsUpdate = true
  return t
})()

const open = (v: N): N => v.sub(0.5).div(0.7)
/** `p` counts in cells of the noise. */
export const noise = (p: N): N => open((texture(tile, p.div(16)) as N).r)
export const noise2 = (p: N): N => open((texture(tile, p.div(16)) as N).g)
export const cloudy = (p: N): N => open((texture(tile, p.div(8)) as N).b)
/** Where the shader may not know how fast `p` changes: inside a light. */
export const noiseFlat = (p: N): N => open((texture(tile, p.div(16)) as N).level(1).r)
/** The same, where only some of the pixels ask: under an eyelid. */
export const flat = { plain: (p: N): N => open((texture(tile, p.div(16)) as N).level(0).r), other: (p: N): N => open((texture(tile, p.div(16)) as N).level(0).g) }
