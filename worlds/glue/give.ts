// Skin gives before the glue does. A soft membrane over the palm map: each loaded bond pulls it up, and when the bond
// lets go it falls back past where it started and shivers still.
import * as THREE from 'three/webgpu'
import { MAP } from './field'

const C = 0.0022
const W = Math.ceil(MAP.w / C), H = Math.ceil(MAP.h / C)

export type Give = ReturnType<typeof makeGive>
export function makeGive() {
  const L = new Float32Array(W * H * 3), V = new Float32Array(W * H * 3), P = new Float32Array(W * H * 3), M = new Float32Array(W * H)
  const data = new Uint16Array(W * H * 4)
  const texture = new THREE.DataTexture(data, W, H, THREE.RGBAFormat, THREE.HalfFloatType)
  texture.magFilter = texture.minFilter = THREE.LinearFilter
  texture.needsUpdate = true
  const half = THREE.DataUtils.toHalfFloat
  let quiet = true
  let x0 = W, x1 = 0, z0 = H, z1 = 0
  return {
    texture, w: W, h: H,
    /** Pull on the skin at a map point toward an offset (hand space, metres). Call each frame, before step. */
    pull(x: number, z: number, dx: number, dy: number, dz: number, amount = 1) {
      const fx = (x - MAP.x0) / C - 0.5, fz = (z - MAP.z0) / C - 0.5
      const i = Math.floor(fx), j = Math.floor(fz)
      if (i < 1 || j < 1 || i > W - 3 || j > H - 3) return
      const a = fx - i, b = fz - j
      for (let k = 0; k < 4; k++) {
        const w = (k & 1 ? a : 1 - a) * (k & 2 ? b : 1 - b) * amount, o = (j + (k >> 1)) * W + i + (k & 1)
        P[o * 3] += dx * w; P[o * 3 + 1] += dy * w; P[o * 3 + 2] += dz * w; M[o] += w
      }
      if (i < x0) x0 = i; if (i > x1) x1 = i; if (j < z0) z0 = j; if (j > z1) z1 = j
      quiet = false
    },
    step(dt: number) {
      if (quiet) return
      const a0 = Math.max(1, x0 - 7), a1 = Math.min(W - 2, x1 + 8), b0 = Math.max(1, z0 - 7), b1 = Math.min(H - 2, z1 + 8)
      // The membrane is stiff: longer steps than this and it shakes itself apart.
      const n = Math.max(1, Math.ceil(dt * 240 - 0.01)), h = dt / n
      const k = 5200, spread = 9000, c = 26
      let most = 0
      for (let s = 0; s < n; s++) {
        for (let j = b0; j <= b1; j++) for (let i = a0; i <= a1; i++) {
          const o = j * W + i, q = o * 3, m = M[o]
          for (let d = 0; d < 3; d++) {
            const v = q + d
            const near = (L[v - 3] + L[v + 3] + L[v - W * 3] + L[v + W * 3]) * 0.25 - L[v]
            let f = near * spread - L[v] * k - V[v] * c
            if (m > 0.02) f += (P[v] / m - L[v]) * 26000 * Math.min(1, m)
            V[v] += f * h
          }
        }
        for (let j = b0; j <= b1; j++) for (let i = a0; i <= a1; i++) for (let d = 0, q = (j * W + i) * 3; d < 3; d++) { V[q + d] *= 1 - 0.02; L[q + d] += V[q + d] * h }
      }
      for (let j = b0; j <= b1; j++) for (let i = a0; i <= a1; i++) {
        const o = j * W + i, q = o * 3
        const e = Math.abs(L[q]) + Math.abs(L[q + 1]) + Math.abs(L[q + 2])
        if (e > most) most = e
        data[o * 4] = half(L[q]); data[o * 4 + 1] = half(L[q + 1]); data[o * 4 + 2] = half(L[q + 2])
      }
      texture.needsUpdate = true
      let busy = false
      for (let o = 0; o < M.length; o++) if (M[o] !== 0) { M[o] = 0; P[o * 3] = P[o * 3 + 1] = P[o * 3 + 2] = 0; busy = true }
      if (!busy && most < 2e-6) { quiet = true; L.fill(0); V.fill(0); data.fill(0); x0 = W; x1 = 0; z0 = H; z1 = 0 }
    },
    at(x: number, z: number, out: Float32Array): boolean {
      if (quiet) return false
      const fx = (x - MAP.x0) / C - 0.5, fz = (z - MAP.z0) / C - 0.5
      const i = Math.floor(fx), j = Math.floor(fz)
      if (i < 0 || j < 0 || i > W - 2 || j > H - 2) return false
      const a = fx - i, b = fz - j, o = (j * W + i) * 3
      for (let d = 0; d < 3; d++) out[d] = (L[o + d] * (1 - a) + L[o + 3 + d] * a) * (1 - b) + (L[o + W * 3 + d] * (1 - a) + L[o + W * 3 + 3 + d] * a) * b
      return true
    },
  }
}
