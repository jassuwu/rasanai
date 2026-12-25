import * as THREE from 'three/webgpu'
import { texture, vec2 } from 'three/tsl'
import { random } from '@core/feel'

const CELLS = 16
const N = 256

/** Soft noise out of a small picture: one lookup where computing it would take a page of shader. */
const grain = (() => {
  const r = random('grain')
  const data = new Uint8Array(N * N * 4)
  for (let k = 0; k < 4; k++) {
    const gx = new Float32Array(CELLS * CELLS), gy = new Float32Array(CELLS * CELLS)
    for (let i = 0; i < gx.length; i++) { const a = r() * Math.PI * 2; gx[i] = Math.cos(a); gy[i] = Math.sin(a) }
    const f = (t: number) => t * t * t * (t * (t * 6 - 15) + 10)
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const px = (x / N) * CELLS, py = (y / N) * CELLS
      const i = px | 0, j = py | 0
      const u = px - i, v = py - j
      const at = (a: number, b: number) => { const q = ((j + b) % CELLS) * CELLS + ((i + a) % CELLS); return gx[q] * (u - a) + gy[q] * (v - b) }
      const top = at(0, 0) + (at(1, 0) - at(0, 0)) * f(u)
      const low = at(0, 1) + (at(1, 1) - at(0, 1)) * f(u)
      data[(y * N + x) * 4 + k] = Math.max(0, Math.min(255, 127.5 + (top + (low - top) * f(v)) * 170))
    }
  }
  const t = new THREE.DataTexture(data, N, N)
  t.wrapS = t.wrapT = THREE.RepeatWrapping
  t.minFilter = THREE.LinearMipmapLinearFilter
  t.magFilter = THREE.LinearFilter
  t.generateMipmaps = true
  t.needsUpdate = true
  return t
})()

/** About -1..1, one bump per unit of `p`. `k` picks one of four unrelated fields. Inside a branch it has to be told the `level`. */
export const bumps = (p: any, k: 'r' | 'g' | 'b' | 'a' = 'r', level?: number): any => {
  const t: any = texture(grain, vec2(p).div(CELLS))
  return (level === undefined ? t : t.level(level))[k].sub(0.5).mul(2)
}
