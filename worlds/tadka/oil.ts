// The oil: a shallow layer that sloshes, convects in cells, carries heat and colour. Lives in the frame of the pan.
import * as THREE from 'three/webgpu'
import { clamp, random, smooth } from '@core/feel'
import { bowl, CURVE, DEPTH, R } from './dims'

export const N = 96
export const SIZE = 0.19
export const DX = SIZE / N
const HALF = SIZE / 2
const CELLS = N * N

export interface OilSample { level: number; depth: number; u: number; v: number; t: number }

const rnd = random('oil')
const bed = new Float32Array(CELLS)
const h = new Float32Array(CELLS)
const u = new Float32Array(CELLS)
const v = new Float32Array(CELLS)
const psi = new Float32Array(CELLS)
const lap = new Float32Array(CELLS)
const cu = new Float32Array(CELLS)
const cv = new Float32Array(CELLS)
const temp = new Float32Array(CELLS)
const haldi = new Float32Array(CELLS)
const mirch = new Float32Array(CELLS)
const froth = new Float32Array(CELLS)
const buffers = Array.from({ length: 5 }, () => new Float32Array(CELLS))
const eta = new Float32Array(CELLS)
const flame = new Float32Array(CELLS)
const from = new Int16Array(N)
const to = new Int16Array(N)
const inside = new Uint8Array(CELLS)
const span = new Int16Array(N * 2)

for (let j = 0; j < N; j++) {
  from[j] = N
  to[j] = -1
  for (let i = 0; i < N; i++) {
    const x = (i + 0.5) * DX - HALF
    const z = (j + 0.5) * DX - HALF
    const r = Math.hypot(x, z)
    const k = j * N + i
    bed[k] = r < R ? bowl(r) : DEPTH
    inside[k] = r < R ? 1 : 0
    if (r < R + DX && i > 0 && i < N - 1 && j > 0 && j < N - 1) { from[j] = Math.min(from[j], i); to[j] = Math.max(to[j], i) }
    // Twenty-four little flames heat a ring, not a disc.
    flame[k] = Math.exp(-(((r - 0.03) / 0.017) ** 2)) * (1 + 0.35 * Math.cos(Math.atan2(z, x) * 12)) + 0.25 * Math.exp(-((r / 0.05) ** 2))
  }
}

const waves = new Uint16Array(CELLS * 4)
const stains = new Uint8Array(CELLS * 4)
const waveTex = new THREE.DataTexture(waves, N, N, THREE.RGBAFormat, THREE.HalfFloatType)
const stainTex = new THREE.DataTexture(stains, N, N, THREE.RGBAFormat, THREE.UnsignedByteType)
for (let k = 0; k < CELLS; k++) waves[k * 4 + 2] = THREE.DataUtils.toHalfFloat(-0.01 * 16)
for (const t of [waveTex, stainTex]) { t.minFilter = t.magFilter = THREE.LinearFilter; t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping; t.needsUpdate = true }

/** How far the surface textures scale their numbers. Shaders divide by these. */
export const LEVEL_SCALE = 16

export const oil = {
  waveTex, stainTex,
  /** Mean temperature, degrees. */
  t: 30,
  /** Cubic metres in the pan. */
  volume: 0,
  /** 0 fresh gold, 1 bitter brown. */
  brown: 0,
  /** Convection strength for sound and picture, 0..1. */
  shimmer: 0,
  /** What left over the lip during the last step, and where, in the frame of the pan. */
  spilled: 0,
  spillX: 0,
  spillZ: 0,
  /** Water boiling off right now, set by the food. */
  cooling: 0,
}

/** Volume of a level pool whose shoreline sits at this radius. */
export function volumeAt(r: number) {
  const level = bowl(r)
  return Math.PI * r * r * level - (2 * Math.PI * level * r * r) / (CURVE + 2)
}

export function fill(volume: number) {
  let lo = 0.001, hi = R
  for (let n = 0; n < 40; n++) { const m = (lo + hi) / 2; if (volumeAt(m) < volume) lo = m; else hi = m }
  const level = volume <= 0 ? -1 : bowl(lo)
  for (let k = 0; k < CELLS; k++) h[k] = inside[k] ? Math.max(0, level - bed[k]) : 0
  open()
  u.fill(0); v.fill(0); haldi.fill(0); mirch.fill(0); froth.fill(0)
  aboard.haldi = aboard.mirch = aboard.froth = false
  oil.volume = volume
}

/** Adds oil at a point, for refilling. */
export function add(volume: number, x: number, z: number, radius = 0.006) {
  const s = weigh(x, z, radius)
  if (s <= 0) return
  const a = volume / (DX * DX) / s
  each(x, z, radius, (k, w) => { h[k] += a * w })
  open()
  oil.volume += volume
}

const at = { i0: 0, i1: 0, j0: 0, j1: 0 }
function box(x: number, z: number, r: number) {
  at.i0 = Math.max(1, Math.floor((x + HALF - r) / DX)); at.i1 = Math.min(N - 2, Math.ceil((x + HALF + r) / DX))
  at.j0 = Math.max(1, Math.floor((z + HALF - r) / DX)); at.j1 = Math.min(N - 2, Math.ceil((z + HALF + r) / DX))
}
/** A round bump is a row times a column, so a stamp needs twenty exponentials and not four hundred. */
const gx = new Float32Array(N), gz = new Float32Array(N), wx = new Float32Array(N), wz = new Float32Array(N)
function bumpAt(x: number, z: number, r: number, wide = 0) {
  const k = 1 / (r * r)
  for (let i = at.i0; i <= at.i1; i++) { const d = (i + 0.5) * DX - HALF - x; gx[i] = Math.exp(-d * d * k); if (wide) wx[i] = Math.exp(-d * d * k * wide) }
  for (let j = at.j0; j <= at.j1; j++) { const d = (j + 0.5) * DX - HALF - z; gz[j] = Math.exp(-d * d * k); if (wide) wz[j] = Math.exp(-d * d * k * wide) }
}
function stamp(f: Float32Array, x: number, z: number, amount: number, r: number, most: number) {
  box(x, z, r * 2)
  bumpAt(x, z, r)
  for (let j = at.j0; j <= at.j1; j++) for (let i = at.i0, a = amount * gz[j]; i <= at.i1; i++) {
    const k = j * N + i
    if (inside[k]) f[k] = Math.min(most, f[k] + a * gx[i])
  }
}
function weigh(x: number, z: number, r: number) {
  let s = 0
  each(x, z, r, (_, w) => { s += w })
  return s
}
function each(x: number, z: number, r: number, f: (k: number, w: number) => void) {
  box(x, z, r * 2)
  for (let j = at.j0; j <= at.j1; j++) for (let i = at.i0; i <= at.i1; i++) {
    const k = j * N + i
    if (!inside[k]) continue
    const dx = (i + 0.5) * DX - HALF - x, dz = (j + 0.5) * DX - HALF - z
    f(k, Math.exp(-(dx * dx + dz * dz) / (r * r)))
  }
}

/** Pushes the surface down (or up) at a point and raises a ring around it, so that nothing is lost. */
export function poke(x: number, z: number, amount: number, r = 0.004) {
  box(x, z, r * 2.6)
  bumpAt(x, z, r, 0.35)
  let up = 0, down = 0
  for (let j = at.j0; j <= at.j1; j++) for (let i = at.i0; i <= at.i1; i++) {
    if (h[j * N + i] < 0.0008) continue
    down += gx[i] * gz[j]; up += wx[i] * wz[j]
  }
  if (up < 1e-4) return
  const ring = down / up
  for (let j = at.j0; j <= at.j1; j++) for (let i = at.i0; i <= at.i1; i++) {
    const k = j * N + i
    if (h[k] >= 0.0008) h[k] = Math.max(0.0004, h[k] + amount * (gx[i] * gz[j] - ring * wx[i] * wz[j]))
  }
}

/** Cold or hot things change the oil around them. */
export function warm(x: number, z: number, degrees: number, r = 0.008) { stamp(temp, x, z, degrees, r, 1e3) }
export function foam(x: number, z: number, amount: number, r = 0.005) { aboard.froth = true; stamp(froth, x, z, amount, r, 1.4) }
export function dye(which: 'haldi' | 'mirch', x: number, z: number, amount: number, r = 0.006) {
  aboard[which] = true
  stamp(which === 'haldi' ? haldi : mirch, x, z, amount, r, 3)
}

const bil = { k: 0, a: 0, b: 0, c: 0, d: 0 }
function locate(x: number, z: number) {
  const fx = clamp((x + HALF) / DX - 0.5, 0, N - 1.001), fz = clamp((z + HALF) / DX - 0.5, 0, N - 1.001)
  const i = fx | 0, j = fz | 0
  const sx = fx - i, sz = fz - j
  bil.k = j * N + i
  bil.a = (1 - sx) * (1 - sz); bil.b = sx * (1 - sz); bil.c = (1 - sx) * sz; bil.d = sx * sz
}
const read = (f: Float32Array) => f[bil.k] * bil.a + f[bil.k + 1] * bil.b + f[bil.k + N] * bil.c + f[bil.k + N + 1] * bil.d

/** Pan-frame position in, surface height, depth, flow and heat out. */
export function sampleOil(x: number, z: number, out: OilSample) {
  locate(x, z)
  const level = read(eta)
  out.level = level
  out.depth = level - bowl(Math.min(R, Math.hypot(x, z)))
  out.u = read(u) + read(cu)
  out.v = read(v) + read(cv)
  out.t = oil.t + read(temp)
  return out
}

/** Oil through the faces k-1 | k and k-N | k during one small step. Zero outside the wet part. */
const qx = new Float32Array(CELLS), qz = new Float32Array(CELLS)
/** How much of its speed a face keeps. The depth hardly changes within a frame, so once a frame is enough. */
const keepU = new Float32Array(CELLS), keepV = new Float32Array(CELLS)
const DRY = 2e-5
function rub(dt: number) {
  // Hot oil runs like water, cold oil like syrup.
  const nu = 3 * dt * (3.5e-6 + 7e-5 * Math.exp(-(oil.t - 30) / 38)), one = 1 + dt * 0.35
  qx.fill(0); qz.fill(0)
  for (let j = 1; j < N - 1; j++) for (let k = j * N + span[j * 2], end = j * N + span[j * 2 + 1]; k <= end; k++) {
    const here = h[k], left = h[k - 1], back = h[k - N], hu = here > left ? here : left, hv = here > back ? here : back
    keepU[k] = 1 / (one + nu / (hu * hu + 2e-7)); keepV[k] = 1 / (one + nu / (hv * hv + 2e-7))
  }
}
function flow(dt: number, gx: number, gn: number, gz: number) {
  const f = dt / DX, limit = 0.42 / f
  const c = dt * gn / DX, px = dt * gx, pz = dt * gz
  let fastest = 0
  for (let j = 1; j < N - 1; j++) {
    for (let k = j * N + span[j * 2], end = j * N + span[j * 2 + 1]; k <= end; k++) {
      // Nothing leaves a dry cell, so oil climbs the iron only when it is pushed.
      const l = k - 1, b = k - N, here = h[k], left = h[l], back = h[b]
      if (here < DRY && left < DRY && back < DRY) { u[k] = v[k] = qx[k] = qz[k] = 0; continue }
      const s = bed[k] + here
      let uu = (u[k] - c * (s - bed[l] - left) + px) * keepU[k], vv = (v[k] - c * (s - bed[b] - back) + pz) * keepV[k]
      const fromU = uu > 0 ? left : here, fromV = vv > 0 ? back : here
      uu = fromU < DRY ? 0 : uu > limit ? limit : uu < -limit ? -limit : uu
      vv = fromV < DRY ? 0 : vv > limit ? limit : vv < -limit ? -limit : vv
      u[k] = uu; v[k] = vv
      qx[k] = uu * f * fromU; qz[k] = vv * f * fromV
      const a = uu < 0 ? -uu : uu, d = vv < 0 ? -vv : vv
      if (a > fastest) fastest = a
      if (d > fastest) fastest = d
    }
  }
  // Four faces that each take less than a quarter cannot empty a cell. Only a real shake needs the slow look.
  if (fastest * f > 0.25) hold()
  const rim = reach > R - DX
  for (let j = 1; j < N - 1; j++) {
    for (let k = j * N + span[j * 2], end = j * N + span[j * 2 + 1]; k <= end; k++) {
      const next = h[k] + qx[k] - qx[k + 1] + qz[k] - qz[k + N]
      if (!rim || inside[k]) { h[k] = next > 0 ? next : 0; continue }
      h[k] = 0
      if (next > 0) {
        const i = k - j * N
        oil.spilled += next * DX * DX
        oil.spillX += ((i + 0.5) * DX - HALF) * next * DX * DX
        oil.spillZ += ((j + 0.5) * DX - HALF) * next * DX * DX
      }
    }
  }
}
/** No cell can give away more than it has. Without this a hard shake makes oil out of nothing. */
function hold() {
  for (let j = 1; j < N - 1; j++) for (let k = j * N + span[j * 2], end = j * N + span[j * 2 + 1]; k <= end; k++) {
    const out = Math.max(0, -qx[k]) + Math.max(0, qx[k + 1]) + Math.max(0, -qz[k]) + Math.max(0, qz[k + N])
    if (out <= h[k]) continue
    const f = h[k] / out
    if (qx[k] < 0) qx[k] *= f
    if (qx[k + 1] > 0) qx[k + 1] *= f
    if (qz[k] < 0) qz[k] *= f
    if (qz[k + N] > 0) qz[k + N] *= f
  }
}

const warmA = new Float32Array(N), warmB = new Float32Array(N), warmC = new Float32Array(N), warmD = new Float32Array(N)
function convect(dt: number, time: number) {
  const heat = smooth(oil.t, 78, 190)
  oil.shimmer = heat
  // Swift-Hohenberg: the plain equation for convection cells. Below the threshold it dies away by itself.
  // Pushed harder than this, the cells join up into stripes. The square term keeps them round.
  const r = Math.min(0.35, -0.22 + heat * 0.78)
  const step = 0.034
  // The iron is never heated evenly. Where it is cooler for a moment the cells die, and new ones come up in other sizes.
  for (let i = 0; i < N; i++) {
    const x = (i + 0.5) * DX - HALF
    warmA[i] = 0.6 * heat * Math.sin(x * 118 + time * 0.9); warmB[i] = Math.sin(x * 71 - time * 0.63 + 2)
    warmC[i] = 0.6 * heat * Math.cos(x * 95 - time * 0.77 + 1); warmD[i] = Math.cos(x * 139 + time * 0.51 + 4)
  }
  const kick = 0.05 + heat * 0.5
  for (let n = 0; n < 2; n++) {
    for (let j = 2; j < N - 2; j++) for (let i = span[j * 2], end = span[j * 2 + 1]; i <= end; i++) {
      const k = j * N + i
      // Nine points, not five: on five the cells line up with the grid, and so does everything that floats on them.
      lap[k] = (4 * (psi[k - 1] + psi[k + 1] + psi[k - N] + psi[k + N]) + psi[k - N - 1] + psi[k - N + 1] + psi[k + N - 1] + psi[k + N + 1] - 14 * psi[k]) / 6
    }
    for (let j = 2; j < N - 2; j++) for (let i = span[j * 2], end = span[j * 2 + 1]; i <= end; i++) {
      const k = j * N + i
      if (h[k] < 0.0006) { psi[k] *= 0.8; continue }
      const p = psi[k]
      const b = (4 * (lap[k - 1] + lap[k + 1] + lap[k - N] + lap[k + N]) + lap[k - N - 1] + lap[k - N + 1] + lap[k + N - 1] + lap[k + N + 1] - 14 * lap[k]) / 6
      psi[k] = clamp(p + step * ((r + warmA[i] * warmB[j] + warmC[j] * warmD[i]) * p - b + 0.8 * p * p - p * p * p), -1.6, 1.6)
    }
  }
  // Plumes rise where they like; without them the cells would freeze into wallpaper.
  const plumes = Math.floor(kick * 14 + rnd())
  for (let n = 0; n < plumes; n++) {
    const a = rnd() * 6.283, d = Math.sqrt(rnd()) * 0.05
    const i = Math.floor((Math.cos(a) * d + HALF) / DX), j = Math.floor((Math.sin(a) * d + HALF) / DX)
    const k = j * N + i, s = (rnd() - 0.42) * kick
    psi[k] += s; psi[k + 1] += s * 0.6; psi[k - 1] += s * 0.6; psi[k + N] += s * 0.6; psi[k - N] += s * 0.6
  }
  // Surface flow runs away from the hot crowns, plus a slow wandering of the whole pool.
  const wx = Math.sin(time * 0.31) * 0.6 + Math.sin(time * 0.83 + 1) * 0.4, wz = Math.cos(time * 0.27 + 2) * 0.6 + Math.sin(time * 0.71 + 4) * 0.4
  const turn = Math.sin(time * 0.17) * 0.9
  const speed = heat * 0.0115
  for (let j = 1; j < N - 1; j++) for (let i = span[j * 2], end = span[j * 2 + 1]; i <= end; i++) {
    const k = j * N + i
    if (h[k] < 0.0006) { cu[k] = cv[k] = 0; continue }
    const x = (i + 0.5) * DX - HALF, z = (j + 0.5) * DX - HALF
    cu[k] = -(psi[k + 1] - psi[k - 1]) * 0.013 * heat + (wx * 0.6 - z * 22 * turn) * speed
    cv[k] = -(psi[k + N] - psi[k - N]) * 0.013 * heat + (wz * 0.6 + x * 22 * turn) * speed
  }
}

/** Which of the passengers are on board. An empty field needs no carrying. */
const aboard = { haldi: false, mirch: false, froth: false }
function carry(dt: number, burner: number) {
  const s = dt / DX
  const cool = Math.exp(-dt * 0.9), fade = Math.exp(-dt * 7.5)
  const heat = burner * dt * 9, most = N - 2.001
  const [A, B, C, D, E] = buffers
  const { haldi: yellow, mirch: red, froth: foamy } = aboard
  let left = 0
  for (let j = 1; j < N - 1; j++) for (let i = span[j * 2], end = span[j * 2 + 1]; i <= end; i++) {
    const k = j * N + i
    if (h[k] < 2e-4) { A[k] = temp[k] * 0.98; B[k] = haldi[k]; C[k] = mirch[k]; D[k] = froth[k] * fade; E[k] = psi[k]; continue }
    let fx = i - (u[k] + cu[k]) * s, fz = j - (v[k] + cv[k]) * s
    fx = fx < 1 ? 1 : fx > most ? most : fx; fz = fz < 1 ? 1 : fz > most ? most : fz
    const a = fx | 0, b = fz | 0, q = b * N + a, sx = fx - a, sz = fz - b
    const wd = sx * sz, wb = sx - wd, wc = sz - wd, wa = 1 - sx - wc
    A[k] = ((temp[q] * wa + temp[q + 1] * wb + temp[q + N] * wc + temp[q + N + 1] * wd) * 0.8 + (temp[k - 1] + temp[k + 1] + temp[k - N] + temp[k + N]) * 0.05) * cool + heat * (flame[k] - 0.55)
    // The cells drift with the oil they are made of. Left where they were, they would only stand there and breathe.
    E[k] = psi[q] * wa + psi[q + 1] * wb + psi[q + N] * wc + psi[q + N + 1] * wd
    if (yellow) B[k] = haldi[q] * wa + haldi[q + 1] * wb + haldi[q + N] * wc + haldi[q + N + 1] * wd
    if (red) C[k] = mirch[q] * wa + mirch[q + 1] * wb + mirch[q + N] * wc + mirch[q + N + 1] * wd
    if (foamy) { const d = (froth[q] * wa + froth[q + 1] * wb + froth[q + N] * wc + froth[q + N + 1] * wd) * fade; D[k] = d; if (d > left) left = d }
  }
  temp.set(A); psi.set(E)
  if (yellow) haldi.set(B)
  if (red) mirch.set(C)
  if (foamy) { froth.set(D); if (left < 1e-3) { froth.fill(0); D.fill(0); aboard.froth = false } }
}

/** Draws the shoreline a little way up the dry iron, so the shader can cut it per pixel. */
const bare = new Int32Array(CELLS), edge = new Float32Array(CELLS)
function shore() {
  let sum = 0, wet = 0, dry = 0
  eta.fill(-0.01)
  for (let j = 1; j < N - 1; j++) for (let k = j * N + span[j * 2], end = j * N + span[j * 2 + 1]; k <= end; k++) {
    if (h[k] > 3e-4) { sum += eta[k] = bed[k] + h[k]; wet++ } else bare[dry++] = k
  }
  if (!wet) return
  const mean = sum / wet
  for (let n = 0; n < dry; n++) eta[bare[n]] = NaN
  for (let pass = 0; pass < 4 && dry; pass++) {
    for (let n = 0; n < dry; n++) {
      const k = bare[n]
      let s = 0, m = 0, q = eta[k - 1]
      if (q > 0) { s += q; m++ }
      q = eta[k + 1]; if (q > 0) { s += q; m++ }
      q = eta[k - N]; if (q > 0) { s += q; m++ }
      q = eta[k + N]; if (q > 0) { s += q; m++ }
      edge[n] = m ? s / m : NaN
    }
    let left = 0
    for (let n = 0; n < dry; n++) { const k = bare[n], e = edge[n]; if (e === e) eta[k] = e; else bare[left++] = k }
    dry = left
  }
  for (let n = 0; n < dry; n++) eta[bare[n]] = Math.min(mean, bed[bare[n]] - 0.0012)
}

const half = THREE.DataUtils.toHalfFloat
function publish() {
  // Over the hot middle of a cell the surface sinks, and it stands up where two cells meet. So the light gathers into a net.
  const relief = -1.25 * oil.shimmer * (0.00009 + 0.00009 * smooth(oil.t, 165, 235)) / DX
  const g = 0.5 / DX
  for (let j = 1; j < N - 1; j++) for (let i = span[j * 2], end = span[j * 2 + 1]; i <= end; i++) {
    const k = j * N + i, o = k * 4
    const sx = (eta[k + 1] - eta[k - 1]) * g + (psi[k + 1] - psi[k - 1]) * relief
    const sz = (eta[k + N] - eta[k - N]) * g + (psi[k + N] - psi[k - N]) * relief
    waves[o] = half(clamp(sx, -1.5, 1.5)); waves[o + 1] = half(clamp(sz, -1.5, 1.5))
    waves[o + 2] = half(eta[k] * LEVEL_SCALE); waves[o + 3] = half(psi[k] * oil.shimmer)
    stains[o] = Math.min(255, haldi[k] * 85); stains[o + 1] = Math.min(255, mirch[k] * 85)
    stains[o + 2] = Math.min(255, froth[k] * 180); stains[o + 3] = clamp(128 + temp[k] * 3, 0, 255)
  }
  waveTex.needsUpdate = true
  stainTex.needsUpdate = true
}

/** Only the wet part and a margin is worked on: a third of the bowl, most of the time. */
let reach = R + DX, deepest = 0
function wetSpan() {
  let far = 0
  deepest = 0
  for (let j = 0; j < N; j++) for (let i = span[j * 2]; i <= span[j * 2 + 1]; i++) {
    const d0 = h[j * N + i]
    if (d0 < 2e-5) continue
    if (d0 > deepest) deepest = d0
    const x = (i + 0.5) * DX - HALF, z = (j + 0.5) * DX - HALF
    const d = x * x + z * z
    if (d > far) far = d
  }
  reach = Math.min(R + DX, Math.sqrt(far) + DX * 5)
  spans()
}
function spans() {
  for (let j = 0; j < N; j++) {
    const z = (j + 0.5) * DX - HALF
    const w = reach * reach - z * z
    if (w <= 0 || to[j] < 0) { span[j * 2] = N; span[j * 2 + 1] = -1; continue }
    const n = Math.sqrt(w) / DX, m = HALF / DX - 0.5
    span[j * 2] = Math.max(from[j], Math.floor(m - n)); span[j * 2 + 1] = Math.min(to[j], Math.ceil(m + n))
  }
}
function open() { reach = R + DX; spans() }
open()

let shake = 0
/** `g` is what the oil feels: gravity minus the pan's own acceleration, in the frame of the pan. */
export function stepOil(dt: number, time: number, g: THREE.Vector3, burner: number) {
  oil.spilled = oil.spillX = oil.spillZ = 0
  // Approaches its ceiling the way a small pan on a home burner does: fast, then slower.
  const load = clamp(oil.volume / 6.5e-5, 0.35, 2)
  const gain = burner * 12 * (1 - (oil.t - 30) / 345)
  const loss = (oil.t - 30) * (0.0045 + (1 - burner) * 0.008)
  oil.t += ((gain - loss - oil.cooling) / load) * dt
  oil.brown = clamp(oil.brown + dt * 0.02 * smooth(oil.t, 215, 262) + dt * 0.0006 * smooth(oil.t, 170, 215))
  if (oil.volume > 1e-7) {
    wetSpan()
    // Close to smoking it trembles by itself.
    shake += dt * (4 + 130 * smooth(oil.t, 125, 215))
    while (shake > 1) {
      shake--
      const a = rnd() * 6.283, d = Math.sqrt(rnd()) * 0.05
      poke(Math.cos(a) * d, Math.sin(a) * d, (rnd() - 0.5) * 0.00011 * smooth(oil.t, 105, 215), 0.0036 + rnd() * 0.003)
    }
    // Deeper or heavier oil carries faster waves, and a wave may not skip a cell.
    let down = clamp(-g.y, 0.4, 19), ease = 1
    let n = clamp(Math.ceil((dt * Math.sqrt(down * deepest) * 1.6) / DX), 3, 14)
    // Oil that only stands there trembles a little slower than it should. Nobody can see it, and it is half the work.
    if (n > 3 && Math.hypot(g.x, g.z) < 0.5) { n = 3; ease = Math.min(1, ((n * DX) / (1.6 * dt)) ** 2 / (down * deepest)); down *= ease }
    rub(dt / n)
    for (let i = 0; i < n; i++) flow(dt / n, g.x * ease, down, g.z * ease)
    let total = 0
    for (let k = 0; k < CELLS; k++) total += h[k]
    total *= DX * DX
    oil.volume = Math.max(0, oil.volume - oil.spilled)
    if (oil.volume < 1.2e-6 && oil.spilled > 0) { oil.volume = 0; h.fill(0) } else if (total > 1e-9) {
      const k = clamp(oil.volume / total, 0.98, 1.02)
      for (let i = 0; i < CELLS; i++) h[i] *= k
    }
  }
  convect(dt, time)
  carry(dt, burner)
  shore()
  publish()
}

/** Where the surface is now, for things that only need height. */
export const levelAt = (x: number, z: number) => { locate(x, z); return read(eta) }
export const heatField = temp
/** For tests. */
export const fields = { h, psi, eta, u, v, temp }
