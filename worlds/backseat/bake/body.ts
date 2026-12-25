// The child under the blanket, as a handful of capsules, and the blanket, dropped on them once and kept.
import { capsule, smin, type Sdf } from './sdf.ts'
import { all } from './car.ts'
import { join, type Mesh } from './mesher.ts'

export const EYE = [-0.43, 0.64, 0.74]

export const child: Sdf = (x, y, z) => {
  const c = (a: number[], b: number[], r: number) => capsule(x, y, z, a[0], a[1], a[2], b[0], b[1], b[2], r)
  let d = c([-0.33, 0.475, 0.64], [-0.31, 0.475, 0.80], 0.075)
  d = smin(d, c([-0.28, 0.46, 0.71], [-0.02, 0.425, 0.69], 0.088), 0.06)
  d = smin(d, c([-0.02, 0.425, 0.65], [0.22, 0.585, 0.575], 0.054), 0.05)
  d = smin(d, c([0.22, 0.585, 0.575], [0.43, 0.395, 0.6], 0.043), 0.03)
  d = smin(d, c([-0.02, 0.42, 0.76], [0.25, 0.45, 0.83], 0.056), 0.05)
  d = smin(d, c([0.25, 0.45, 0.83], [0.5, 0.40, 0.72], 0.045), 0.03)
  d = smin(d, c([0.44, 0.38, 0.6], [0.52, 0.445, 0.575], 0.034), 0.03)
  d = smin(d, c([-0.32, 0.5, 0.6], [-0.13, 0.5, 0.56], 0.04), 0.03)
  d = smin(d, c([-0.13, 0.5, 0.56], [-0.27, 0.565, 0.62], 0.034), 0.02)
  return d
}

export function blanket(): { cloth: Mesh; hem: Mesh } {
  const NU = 118, NV = 88
  const W = 1.16, H = 0.92
  const du = W / (NU - 1), dv = H / (NV - 1)
  const n = NU * NV
  const P = new Float64Array(n * 3), Q = new Float64Array(n * 3)
  const id = (i: number, j: number) => i + NU * j
  let seed = 7
  const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647 }
  for (let j = 0; j < NV; j++) for (let i = 0; i < NU; i++) {
    const u = i / (NU - 1), v = j / (NV - 1), k = id(i, j) * 3
    // Thrown on, not laid: skewed, with slack in it.
    P[k] = Q[k] = -0.37 + u * 1.03 + 0.05 * (v - 0.5) * (u - 0.3)
    P[k + 1] = Q[k + 1] = 0.745 + 0.012 * Math.sin(u * 23 + v * 6) + 0.01 * Math.sin(v * 19 - u * 7) + 0.004 * rnd()
    P[k + 2] = Q[k + 2] = 0.965 - v * 0.78 - 0.04 * u
  }
  // Coarse field of the car, or this would take all night.
  const h = 0.0125, lo = [-0.72, 0.1, 0.0], dims = [116, 72, 90]
  const G = new Float32Array(dims[0] * dims[1] * dims[2])
  for (let k = 0; k < dims[2]; k++) for (let j = 0; j < dims[1]; j++) for (let i = 0; i < dims[0]; i++) {
    const x = lo[0] + i * h, y = lo[1] + j * h, z = lo[2] + k * h
    G[i + dims[0] * (j + dims[1] * k)] = smin(all(x, y, z), child(x, y, z), 0.02)
  }
  const field = (x: number, y: number, z: number) => {
    const a = Math.min(Math.max((x - lo[0]) / h, 0), dims[0] - 1.001), b = Math.min(Math.max((y - lo[1]) / h, 0), dims[1] - 1.001), c = Math.min(Math.max((z - lo[2]) / h, 0), dims[2] - 1.001)
    const i = Math.floor(a), j = Math.floor(b), k = Math.floor(c), u = a - i, v = b - j, w = c - k
    const g = (p: number, q: number, r: number) => G[i + p + dims[0] * (j + q + dims[1] * (k + r))]
    return (g(0, 0, 0) * (1 - u) + g(1, 0, 0) * u) * (1 - v) * (1 - w) + (g(0, 1, 0) * (1 - u) + g(1, 1, 0) * u) * v * (1 - w) + (g(0, 0, 1) * (1 - u) + g(1, 0, 1) * u) * (1 - v) * w + (g(0, 1, 1) * (1 - u) + g(1, 1, 1) * u) * v * w
  }
  const links: number[] = [], rest: number[] = [], stiff: number[] = []
  const tie = (a: number, b: number, l: number, s: number) => { links.push(a, b); rest.push(l); stiff.push(s) }
  for (let j = 0; j < NV; j++) for (let i = 0; i < NU; i++) {
    if (i < NU - 1) tie(id(i, j), id(i + 1, j), du, 1)
    if (j < NV - 1) tie(id(i, j), id(i, j + 1), dv, 1)
    if (i < NU - 1 && j < NV - 1) { const l = Math.hypot(du, dv); tie(id(i, j), id(i + 1, j + 1), l, 0.35); tie(id(i + 1, j), id(i, j + 1), l, 0.35) }
    // Wool does not crease tightly.
    if (i < NU - 3) tie(id(i, j), id(i + 3, j), du * 3, 0.12)
    if (j < NV - 3) tie(id(i, j), id(i, j + 3), dv * 3, 0.12)
  }
  const thick = 0.007
  const STEPS = 420
  // Two fistfuls of hem pulled up to the chin.
  const grips = [{ i: 0, j: Math.round(NV * 0.36), to: [-0.33, 0.615, 0.645] }, { i: 2, j: Math.round(NV * 0.47), to: [-0.325, 0.6, 0.6] }]
  for (let s = 0; s < STEPS; s++) {
    const cool = Math.max(0.0, 1 - s / STEPS)
    for (let k = 0; k < n * 3; k += 3) {
      for (let a = 0; a < 3; a++) {
        const v = (P[k + a] - Q[k + a]) * 0.965
        Q[k + a] = P[k + a]
        P[k + a] += v + (a === 1 ? -9.8 * 0.00005 : 0)
      }
      P[k] += 0.00004 * Math.sin(s * 0.13 + P[k + 2] * 30) * cool
    }
    for (let it = 0; it < 9; it++) {
      for (let l = 0; l < rest.length; l++) {
        const a = links[l * 2] * 3, b = links[l * 2 + 1] * 3
        const x = P[b] - P[a], y = P[b + 1] - P[a + 1], z = P[b + 2] - P[a + 2]
        const d = Math.sqrt(x * x + y * y + z * z) || 1e-9
        const g = ((d - rest[l]) / d) * 0.5 * stiff[l]
        P[a] += x * g; P[a + 1] += y * g; P[a + 2] += z * g
        P[b] -= x * g; P[b + 1] -= y * g; P[b + 2] -= z * g
      }
      const pull = Math.min(1, s / 120)
      for (const g of grips) for (let dj = -4; dj <= 4; dj++) for (let di = 0; di < 4; di++) {
        const k = id(g.i + di, g.j + dj) * 3, w = 0.12 * pull * Math.exp(-(dj * dj) / 9 - di * 0.4)
        const spread = 0.35
        P[k] += (g.to[0] + di * du * 0.8 - P[k]) * w; P[k + 1] += (g.to[1] - Math.abs(dj) * 0.003 + 0.004 * Math.sin(dj * 2.2) - P[k + 1]) * w; P[k + 2] += (g.to[2] - dj * dv * spread - P[k + 2]) * w
      }
    }
    const e = h * 0.7
    for (let k = 0; k < n * 3; k += 3) {
      const x = P[k], y = P[k + 1], z = P[k + 2]
      const d = field(x, y, z) - thick
      if (d >= 0) continue
      let gx = field(x + e, y, z) - field(x - e, y, z), gy = field(x, y + e, z) - field(x, y - e, z), gz = field(x, y, z + e) - field(x, y, z - e)
      const l = Math.hypot(gx, gy, gz) || 1
      gx /= l; gy /= l; gz /= l
      const push = Math.min(-d, 0.012)
      P[k] += gx * push; P[k + 1] += gy * push; P[k + 2] += gz * push
      // Friction: wool on cloth barely slides.
      const vx = P[k] - Q[k], vy = P[k + 1] - Q[k + 1], vz = P[k + 2] - Q[k + 2]
      const vn = vx * gx + vy * gy + vz * gz
      const f = 0.55
      Q[k] += (vx - gx * vn) * f; Q[k + 1] += (vy - gy * vn) * f; Q[k + 2] += (vz - gz * vn) * f
    }
  }
  // Twice as fine, with a cubic, then normals from the finished surface.
  const F = 2, MU = (NU - 1) * F + 1, MV = (NV - 1) * F + 1
  const cub = (a: number, b: number, c: number, d: number, t: number) => b + 0.5 * t * (c - a + t * (2 * a - 5 * b + 4 * c - d + t * (3 * (b - c) + d - a)))
  const pos = new Float32Array(MU * MV * 3), nor = new Float32Array(MU * MV * 3), uv = new Float32Array(MU * MV * 2)
  const cl = (i: number, m: number) => Math.min(Math.max(i, 0), m - 1)
  for (let j = 0; j < MV; j++) for (let i = 0; i < MU; i++) {
    const fi = i / F, fj = j / F, i0 = Math.floor(fi), j0 = Math.floor(fj), tu = fi - i0, tv = fj - j0
    for (let a = 0; a < 3; a++) {
      const row = [0, 0, 0, 0]
      for (let q = -1; q < 3; q++) { const jj = cl(j0 + q, NV); row[q + 1] = cub(P[id(cl(i0 - 1, NU), jj) * 3 + a], P[id(cl(i0, NU), jj) * 3 + a], P[id(cl(i0 + 1, NU), jj) * 3 + a], P[id(cl(i0 + 2, NU), jj) * 3 + a], tu) }
      pos[(i + MU * j) * 3 + a] = cub(row[0], row[1], row[2], row[3], tv)
    }
    uv[(i + MU * j) * 2] = fi * du; uv[(i + MU * j) * 2 + 1] = fj * dv
  }
  const at = (i: number, j: number) => (cl(i, MU) + MU * cl(j, MV)) * 3
  for (let j = 0; j < MV; j++) for (let i = 0; i < MU; i++) {
    const a = at(i - 1, j), b = at(i + 1, j), c = at(i, j - 1), d = at(i, j + 1), k = at(i, j)
    const ux = pos[b] - pos[a], uy = pos[b + 1] - pos[a + 1], uz = pos[b + 2] - pos[a + 2], vx = pos[d] - pos[c], vy = pos[d + 1] - pos[c + 1], vz = pos[d + 2] - pos[c + 2]
    let x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx
    const l = Math.hypot(x, y, z) || 1
    nor[k] = x / l; nor[k + 1] = y / l; nor[k + 2] = z / l
  }
  const index: number[] = []
  for (let j = 0; j < MV - 1; j++) for (let i = 0; i < MU - 1; i++) { const a = i + MU * j, b = a + 1, c = a + MU, d = c + 1; index.push(a, b, c, b, d, c) }
  const cloth: Mesh = { position: pos, normal: nor, uv, index: new Uint32Array(index) }
  // Satin binding folded over every edge.
  const edges: number[][] = [
    Array.from({ length: MV }, (_, j) => MU * j), Array.from({ length: MV }, (_, j) => MU * j + MU - 1),
    Array.from({ length: MU }, (_, i) => i), Array.from({ length: MU }, (_, i) => MU * (MV - 1) + i),
  ]
  const inward = [1, -1, MU, -MU]
  const hem = join(edges.map((list, e) => {
    const p: number[] = [], nn: number[] = [], t: number[] = [], ix: number[] = []
    const ring = 9
    let run = 0
    list.forEach((v, q) => {
      if (q) { const w = list[q - 1]; run += Math.hypot(pos[v * 3] - pos[w * 3], pos[v * 3 + 1] - pos[w * 3 + 1], pos[v * 3 + 2] - pos[w * 3 + 2]) }
      const N = [nor[v * 3], nor[v * 3 + 1], nor[v * 3 + 2]]
      for (let s = 0; s < ring; s++) {
        const k = s / (ring - 1), an = Math.PI * k
        const depth = Math.abs(k - 0.5) * 2 * 3.6
        const i0 = Math.min(3, Math.floor(depth)), f = depth - i0
        const a = v + inward[e] * i0, b = v + inward[e] * (i0 + 1)
        const side = Math.cos(an)
        const lift = 0.0036 * side + 0.0006 * side * Math.sin(run * 260 + s)
        for (let c = 0; c < 3; c++) p.push(pos[a * 3 + c] * (1 - f) + pos[b * 3 + c] * f + N[c] * lift)
        nn.push(N[0] * side, N[1] * side, N[2] * side); t.push(run, k * 0.08)
        if (q < list.length - 1 && s < ring - 1) { const A = q * ring + s, B = A + ring; if (e === 0 || e === 3) ix.push(A, B, A + 1, A + 1, B, B + 1); else ix.push(A, A + 1, B, A + 1, B + 1, B) }
      }
    })
    const P2 = new Float32Array(p), N2 = new Float32Array(P2.length)
    for (let i = 0; i < ix.length; i += 3) {
      const [a, b, c] = [ix[i] * 3, ix[i + 1] * 3, ix[i + 2] * 3]
      const ux = P2[b] - P2[a], uy = P2[b + 1] - P2[a + 1], uz = P2[b + 2] - P2[a + 2], vx = P2[c] - P2[a], vy = P2[c + 1] - P2[a + 1], vz = P2[c + 2] - P2[a + 2]
      const x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx
      for (const v of [a, b, c]) { N2[v] += x; N2[v + 1] += y; N2[v + 2] += z }
    }
    for (let i = 0; i < N2.length; i += 3) { const l = Math.hypot(N2[i], N2[i + 1], N2[i + 2]) || 1; N2[i] /= l; N2[i + 1] /= l; N2[i + 2] /= l }
    void nn
    return { position: P2, normal: N2, uv: new Float32Array(t), index: new Uint32Array(ix) }
  }))
  return { cloth, hem }
}
if (import.meta.main) {
  const { save } = await import('./io.ts')
  const t = performance.now()
  const b = blanket()
  save('blanket', b.cloth)
  save('hem', b.hem)
  console.log('blanket', b.cloth.index.length / 3, 'hem', b.hem.index.length / 3, Math.round(performance.now() - t) + 'ms')
}
