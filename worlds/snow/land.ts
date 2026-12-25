// The shape of the ground, written once and evaluated twice: with numbers for the feet, with nodes for the picture.
import * as THREE from 'three/webgpu'
import { random } from '@core/feel'
import { cos, exp, float, sin, smoothstep, texture, vec2 } from './tsl.ts'

export const CABIN = { x: 2.6, z: 52 }
export const DOOR = { x: 0, z: 46.6 }
export const POND = { x: 19, z: -6, rx: 15, rz: 10.5, level: -0.62 }
export const TREE = { x: -11.5, z: 6 }
/** Where the open field ends and the firs begin, centred here. */
export const FIELD = { x: 0, z: -8, r: 66 }
/** Direction to the sun, on the ground. The gap in the firs is cut along it. */
export const SUN_AZIMUTH = 0.84

interface Ops<T> { n(v: number): T; add(a: T, b: T): T; mul(a: T, b: T): T; sin(a: T): T; cos(a: T): T; exp(a: T): T }
const J: Ops<number> = { n: (v) => v, add: (a, b) => a + b, mul: (a, b) => a * b, sin: Math.sin, cos: Math.cos, exp: Math.exp }
const G: Ops<any> = { n: (v) => float(v), add: (a, b) => a.add(b), mul: (a, b) => a.mul(b), sin, cos, exp }

function shape<T>(m: Ops<T>, x: T, z: T): T {
  const k = (a: T, v: number) => m.mul(a, m.n(v))
  const wave = (fx: number, fz: number, p: number, a: number) => k(m.sin(m.add(m.add(k(x, fx), k(z, fz)), m.n(p))), a)
  const bump = (cx: number, cz: number, sx: number, sz: number, a: number) => {
    const u = k(m.add(x, m.n(-cx)), 1 / sx), v = k(m.add(z, m.n(-cz)), 1 / sz)
    return k(m.exp(k(m.add(m.mul(u, u), m.mul(v, v)), -1)), a)
  }
  let h = wave(0.051, 0.023, 1.3, 0.34)
  h = m.add(h, wave(-0.034, 0.071, 0.4, 0.3))
  h = m.add(h, wave(0.13, 0.092, 2.2, 0.11))
  h = m.add(h, wave(-0.171, 0.155, 5.1, 0.07))
  h = m.add(h, wave(0.31, -0.27, 0.9, 0.035))
  h = m.add(h, bump(-58, -46, 34, 40, 8.5))
  h = m.add(h, bump(60, -92, 46, 34, 6))
  h = m.add(h, bump(-96, 30, 40, 60, 7))
  h = m.add(h, bump(TREE.x, TREE.z, 9, 8, 0.75))
  h = m.add(h, bump(CABIN.x, CABIN.z, 12, 9, 0.35))
  // The pond is level: pull everything inside toward one height, with a bank around it.
  const u = k(m.add(x, m.n(-POND.x)), 1 / POND.rx), v = k(m.add(z, m.n(-POND.z)), 1 / POND.rz)
  const r2 = m.add(m.mul(u, u), m.mul(v, v))
  const flat = m.exp(k(m.mul(m.mul(r2, r2), r2), -0.9))
  return m.add(m.mul(h, m.add(m.n(1), k(flat, -1))), k(flat, POND.level))
}

export const ground = (x: number, z: number) => shape(J, x, z)
export const groundNode = (p: any) => shape(G, p.x, p.y)

export function pondness(x: number, z: number) {
  const u = (x - POND.x) / POND.rx, v = (z - POND.z) / POND.rz
  return u * u + v * v
}

// ---------- the skin of the snow: soft lumps from what lies underneath, a little wind

const N = 512
export const SKIN = 5.4
/** The drifts repeat over this many skins, turned so that they lie across the sun. */
const WIDE = 4.7, TURN = 0.7
const data = new Float32Array(N * N)

function buildSkin() {
  // Sum of periodic cosines with random phases: tiles perfectly and has exact slopes.
  let s = 20261
  const rnd = () => { s = (Math.imul(s, 1103515245) + 12345) >>> 0; return s / 4294967296 }
  const waves: [number, number, number, number][] = []
  for (let i = 0; i < 90; i++) {
    const f = Math.pow(2, 0.4 + rnd() * 4.9)
    const a = rnd() * Math.PI * 2
    const kx = Math.round(Math.cos(a) * f), kz = Math.round(Math.sin(a) * f * 1.35)
    if (!kx && !kz) continue
    const len = Math.hypot(kx, kz)
    waves.push([kx, kz, rnd() * 6.283, (0.62 + rnd() * 0.6) * Math.pow(len, -1.42)])
  }
  const half = new Uint16Array(N * N * 4)
  const to = THREE.DataUtils.toHalfFloat
  const w = (Math.PI * 2) / N
  const cx = new Float32Array(N), sx = new Float32Array(N)
  const hs = data, dx = new Float32Array(N * N), dz = new Float32Array(N * N)
  for (const [kx, kz, p, amp] of waves) {
    for (let i = 0; i < N; i++) { cx[i] = Math.cos(w * kx * i + p); sx[i] = Math.sin(w * kx * i + p) }
    for (let j = 0; j < N; j++) {
      const c = Math.cos(w * kz * j), q = Math.sin(w * kz * j)
      for (let i = 0; i < N; i++) {
        const o = j * N + i
        hs[o] += amp * (cx[i] * c - sx[i] * q)
        const d = -amp * (sx[i] * c + cx[i] * q) * ((Math.PI * 2) / SKIN)
        dx[o] += d * kx
        dz[o] += d * kz
      }
    }
  }
  let peak = 0
  for (const v of hs) peak = Math.max(peak, Math.abs(v))
  for (let o = 0; o < N * N; o++) {
    hs[o] /= peak
    half[o * 4] = to(hs[o]); half[o * 4 + 1] = to(dx[o] / peak); half[o * 4 + 2] = to(dz[o] / peak); half[o * 4 + 3] = to(1)
  }
  return tiled(half, N)
}
export const skinTexture = buildSkin()

// Where the wind has been: low drifts, long across the wind and short along it, no two alike. The sun stands so low that
// this is all that tells snow from paper.
const M = 256
const drifts = new Float32Array(M * M)
function buildDrifts() {
  const rnd = random('wind'), T = Math.PI * 2, half = new Uint16Array(M * M * 4), to = THREE.DataUtils.toHalfFloat
  const cx = new Float32Array(M), sx = new Float32Array(M)
  let sum = 0
  for (let i = 0; i < 64; i++) {
    const f = 3 * Math.pow(7, rnd()), a = rnd.normal() * 0.5, kx = Math.round(Math.cos(a) * f), kz = Math.round(Math.sin(a) * f)
    if (!kx && !kz) continue
    const amp = Math.pow(Math.hypot(kx, kz), -0.85), p = rnd() * T
    for (let q = 0; q < M; q++) { const t = (T * kx * q) / M + p; cx[q] = Math.cos(t) * amp; sx[q] = Math.sin(t) * amp }
    for (let j = 0; j < M; j++) { const c = Math.cos((T * kz * j) / M), q = Math.sin((T * kz * j) / M), o = j * M; for (let x = 0; x < M; x++) drifts[o + x] += cx[x] * c - sx[x] * q }
  }
  for (const v of drifts) sum += v * v
  const k = 0.082 / Math.sqrt(sum / (M * M))
  for (let j = 0; j < M; j++) for (let i = 0; i < M; i++) {
    // Some of the field was sheltered. Crests are rounder than hollows are deep.
    const u = (i / M) * T, v = (j / M) * T, open = 0.62 + 0.38 * Math.sin(u + 2 * v + 0.6 + 0.9 * Math.sin(2 * u - v)), h = drifts[j * M + i] * k
    drifts[j * M + i] = open * (h - 1.6 * h * Math.abs(h)) + 0.022 * Math.sin(u + v) + 0.014 * Math.sin(2 * u - v + 2)
  }
  const at = (i: number, j: number) => drifts[((j + M) % M) * M + ((i + M) % M)], g = M / (2 * SKIN * WIDE)
  for (let j = 0; j < M; j++) for (let i = 0; i < M; i++) {
    const o = (j * M + i) * 4
    half[o] = to(at(i, j)); half[o + 1] = to((at(i + 1, j) - at(i - 1, j)) * g); half[o + 2] = to((at(i, j + 1) - at(i, j - 1)) * g); half[o + 3] = to(1)
  }
  return tiled(half, M)
}

function tiled(half: Uint16Array, n: number) {
  const t = new THREE.DataTexture(half, n, n, THREE.RGBAFormat, THREE.HalfFloatType)
  t.wrapS = t.wrapT = THREE.RepeatWrapping
  t.minFilter = THREE.LinearMipmapLinearFilter
  t.magFilter = THREE.LinearFilter
  t.generateMipmaps = true
  t.anisotropy = 8
  t.needsUpdate = true
  return t
}

function skinAt(data: Float32Array, N: number, u: number, v: number) {
  const x = (u - Math.floor(u)) * N - 0.5, y = (v - Math.floor(v)) * N - 0.5
  const i = Math.floor(x), j = Math.floor(y), a = x - i, b = y - j
  const g = (p: number, q: number) => data[((q + N) % N) * N + ((p + N) % N)]
  return (g(i, j) * (1 - a) + g(i + 1, j) * a) * (1 - b) + (g(i, j + 1) * (1 - a) + g(i + 1, j + 1) * a) * b
}

const FINE = 0.017, C = Math.cos(TURN), S = Math.sin(TURN)
const driftTexture = buildDrifts()
/** Drifts lie on the field, not on the ice. */
const lies = (x: number, z: number) => { const k = Math.min(1, Math.max(0, (pondness(x, z) - 0.85) / 0.7)); return k * k * (3 - 2 * k) }
/** Height of untouched snow. */
export const surface = (x: number, z: number) =>
  ground(x, z) + skinAt(data, N, x / SKIN, z / SKIN) * FINE + skinAt(drifts, M, (x * C - z * S) / (SKIN * WIDE), (x * S + z * C) / (SKIN * WIDE)) * lies(x, z)

/** Skin height and slope as nodes: x height, yz slope. `lod` is optional for the vertex stage. */
export function skinNode(p: any, lod?: any) {
  const q = vec2(p.x.mul(C).sub(p.y.mul(S)), p.x.mul(S).add(p.y.mul(C)))
  let a: any = texture(skinTexture, p.div(SKIN)), b: any = texture(driftTexture, q.div(SKIN * WIDE))
  if (lod) { a = a.level(lod); b = b.level(lod.sub(Math.log2((WIDE * N) / M)).max(0)) }
  const u = p.x.sub(POND.x).div(POND.rx), v = p.y.sub(POND.z).div(POND.rz), on = smoothstep(0.85, 1.55, u.mul(u).add(v.mul(v)))
  const bx = b.y.mul(C).add(b.z.mul(S)), bz = b.y.mul(-S).add(b.z.mul(C))
  return { height: a.x.mul(FINE).add(b.x.mul(on)), slope: vec2(a.y.mul(FINE).add(bx.mul(on)), a.z.mul(FINE).add(bz.mul(on))) }
}

/** The boards in front of the door. `y` is filled in by whoever builds them. */
export const PORCH = { x0: -1.16, x1: 1.46, z0: 47.55, z1: 53, y: 0 }
export const onPorch = (x: number, z: number) => x > PORCH.x0 && x < PORCH.x1 && z > PORCH.z0 && z < PORCH.z1
/** What a boot can stand on: the snow, or boards. */
export const tread = (x: number, z: number) => (onPorch(x, z) ? PORCH.y : surface(x, z))

/** Metres of snow lying on the ground, and how it behaves under a boot. */
export interface Snow { depth: number; crust: number; hard: boolean; board?: boolean }
const BOARD: Snow = { depth: 0.004, crust: 0, hard: true, board: true }
export function snowAt(x: number, z: number): Snow {
  if (onPorch(x, z)) return BOARD
  if (pondness(x, z) < 0.92) return { depth: 0.085, crust: 0.35, hard: true }
  const wind = Math.min(1, Math.max(0, (ground(x, z) - 0.7) / 3))
  // What slid off the roof lies in front of the door and has frozen over, so your first steps are the deepest.
  const d = Math.min(1, Math.max(0, (Math.hypot(x - DOOR.x, z - DOOR.z) - 2.6) / 2.8)), far = d * d * (3 - 2 * d)
  const depth = 0.2 + 0.05 * Math.sin(x * 0.21 + z * 0.13), crust = 0.55 + 0.45 * wind
  return { depth: 0.285 + (depth - 0.285) * far, crust: 0.9 + (crust - 0.9) * far, hard: false }
}

/** Solid things: circles the body cannot enter. A fir's boughs stop people (`skirt`), only its trunk stops a ball. */
export const solids: { x: number; z: number; r: number; skirt?: number }[] = []
/** Rails: nobody gets through them, from whichever side they came. */
export const walls: { ax: number; az: number; bx: number; bz: number }[] = []
export function stopAt(from: { x: number; y: number }, p: { x: number; y: number }, margin: number) {
  for (let i = 0; i < 4; i++) {
    let crossed = false
    for (const w of walls) {
      const dx = w.bx - w.ax, dz = w.bz - w.az, l = Math.hypot(dx, dz), nx = -dz / l, nz = dx / l
      const t = ((p.x - w.ax) * dx + (p.y - w.az) * dz) / (l * l), t0 = ((from.x - w.ax) * dx + (from.y - w.az) * dz) / (l * l)
      const was = (from.x - w.ax) * nx + (from.y - w.az) * nz, is = (p.x - w.ax) * nx + (p.y - w.az) * nz, at = t0 + (t - t0) * (was / (was - is))
      if (was * is < 0 && at > -0.02 && at < 1.02) {
        // The rail lies between here and there: back to the side you came from.
        const side = was < 0 ? -1 : 1, d = is * side
        p.x += nx * side * (margin - d); p.y += nz * side * (margin - d)
        crossed = true
      } else if (t < 0 || t > 1) {
        // Past its end there is only the end, and that is round.
        const ex = p.x - (t < 0 ? w.ax : w.bx), ez = p.y - (t < 0 ? w.az : w.bz), e = Math.hypot(ex, ez)
        if (e < margin && e > 1e-4) { p.x += (ex / e) * (margin - e); p.y += (ez / e) * (margin - e) }
      } else if (Math.abs(is) < margin) { const side = is < 0 ? -1 : 1, d = is * side; p.x += nx * side * (margin - d); p.y += nz * side * (margin - d) }
    }
    if (!crossed) return p
  }
  // Wedged where two rails meet: stay.
  p.x = from.x; p.y = from.y
  return p
}
/** No rail within this many metres. */
export const clearOf = (x: number, z: number, r: number) => walls.every((w) => { const dx = w.bx - w.ax, dz = w.bz - w.az, t = Math.min(1, Math.max(0, ((x - w.ax) * dx + (z - w.az) * dz) / (dx * dx + dz * dz))); return Math.hypot(x - w.ax - dx * t, z - w.az - dz * t) > r })
export function pushOut(p: { x: number; y: number }, margin = 0.22) {
  // Three rounds, because firs stand close enough to push you into each other.
  for (let i = 0; i < 3; i++) for (const s of solids) {
    const dx = p.x - s.x, dz = p.y - s.z, r = (s.skirt ?? s.r) + margin, d = dx * dx + dz * dz
    if (d < r * r && d > 1e-6) { const k = r / Math.sqrt(d); p.x = s.x + dx * k; p.y = s.z + dz * k }
  }
  const ex = p.x - FIELD.x, ez = p.y - FIELD.z, e = Math.hypot(ex, ez), edge = FIELD.r + 7
  if (e > edge) { p.x = FIELD.x + (ex / e) * edge; p.y = FIELD.z + (ez / e) * edge }
  return p
}
