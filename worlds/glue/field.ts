// The map everything on the palm shares. The hand's bind pose seen from the front of the palm: x across, z along
// the fingers, metres. Glue thickness, the print, the give of the skin and the film's own coordinates all live here.

export const MAP = { x0: -0.085, z0: -0.2, w: 0.18, h: 0.2208 }
export const CELL = 0.0006
export const GW = Math.round(MAP.w / CELL)
export const GH = Math.round(MAP.h / CELL)

export const gx = (x: number) => (x - MAP.x0) / CELL - 0.5
export const gz = (z: number) => (z - MAP.z0) / CELL - 0.5

export function sampleGrid(g: Float32Array, x: number, z: number) {
  const fx = Math.min(GW - 1.001, Math.max(0, gx(x))), fz = Math.min(GH - 1.001, Math.max(0, gz(z)))
  const i = fx | 0, j = fz | 0, a = fx - i, b = fz - j, o = j * GW + i
  return (g[o] * (1 - a) + g[o + 1] * a) * (1 - b) + (g[o + GW] * (1 - a) + g[o + GW + 1] * a) * b
}

/** Exact distance in metres to the edge of a shape on the map, negative inside. */
export function distances(inside: (i: number) => boolean): Float32Array {
  const n = GW * GH
  const a = new Float32Array(n), b = new Float32Array(n)
  for (let i = 0; i < n; i++) { const s = inside(i); a[i] = s ? 0 : 1e9; b[i] = s ? 1e9 : 0 }
  edt(a); edt(b)
  for (let i = 0; i < n; i++) a[i] = (Math.sqrt(a[i]) - Math.sqrt(b[i])) * CELL + (a[i] > 0 ? -0.5 : 0.5) * CELL
  return a
}

function edt(f: Float32Array) {
  const m = Math.max(GW, GH)
  const v = new Int32Array(m), z = new Float64Array(m + 1), line = new Float64Array(m)
  const pass = (n: number, at: (q: number) => number) => {
    let k = 0
    v[0] = 0; z[0] = -Infinity; z[1] = Infinity
    for (let q = 0; q < n; q++) line[q] = f[at(q)]
    for (let q = 1; q < n; q++) {
      let s = 0
      for (;;) { const p = v[k]; s = (line[q] + q * q - (line[p] + p * p)) / (2 * q - 2 * p); if (s <= z[k] && k > 0) k--; else break }
      if (s <= z[k]) { v[k] = q; z[k + 1] = Infinity } else { k++; v[k] = q; z[k] = s; z[k + 1] = Infinity }
    }
    k = 0
    for (let q = 0; q < n; q++) { while (z[k + 1] < q) k++; const d = q - v[k]; f[at(q)] = d * d + line[v[k]] }
  }
  for (let x = 0; x < GW; x++) pass(GH, (q) => q * GW + x)
  for (let y = 0; y < GH; y++) pass(GW, (q) => y * GW + q)
}

/** Value noise with smooth derivatives; `s` is the size of a feature in metres. */
export function noise2(x: number, z: number, s: number, seed = 0) {
  const u = x / s + 1000.5, v = z / s + 1000.5
  const i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j
  const p = a * a * a * (a * (a * 6 - 15) + 10), q = b * b * b * (b * (b * 6 - 15) + 10)
  const h = (i: number, j: number) => {
    let k = Math.imul(i ^ Math.imul(j, 668265263) ^ Math.imul(seed + 17, 374761393), 1274126177)
    k = Math.imul(k ^ (k >>> 13), 1103515245)
    return ((k ^ (k >>> 16)) >>> 0) / 2147483648 - 1
  }
  return (h(i, j) * (1 - p) + h(i + 1, j) * p) * (1 - q) + (h(i, j + 1) * (1 - p) + h(i + 1, j + 1) * p) * q
}
export const fbm = (x: number, z: number, s: number, seed = 0) =>
  noise2(x, z, s, seed) * 0.55 + noise2(x, z, s * 0.47, seed + 5) * 0.3 + noise2(x, z, s * 0.21, seed + 11) * 0.15
