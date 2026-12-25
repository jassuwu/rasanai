// Everything that can be dropped into the oil. One rigid solver, one temperature per item; colour, bubbles, sound and
// smoke are all read from here.
import { Quaternion, Vector3 } from 'three/webgpu'
import { clamp, random, smooth } from '@core/feel'
import { bowl, bowlSlope, COUNTER, DAL_R, DAL_Y, DEPTH, pan, POT, POT_H, POT_R, R, STOVE, WALL, WALL_Z } from './dims'
import { foam, levelAt, oil, poke, sampleOil, warm, type OilSample } from './oil'

export const KINDS = ['rai', 'jeera', 'urad', 'patta', 'mirch', 'lasun'] as const
export type Kind = (typeof KINDS)[number]

export interface Spec {
  cap: number
  /** Sphere centres in the item's own frame, x along its length. */
  parts: [number, number, number][]
  radius: number
  density: number
  /** Seconds to reach the heat of the oil once dry. */
  lag: number
  /** Bubbles per second at the start, in 180 degree oil. */
  boil: number
  /** Seconds the water lasts in 180 degree oil. */
  wet: number
  /** Browning speed once dry. */
  toast: number
  /** Metres. */
  bubble: number
  chill: number
}

export const SPECS: Record<Kind, Spec> = {
  rai: { cap: 230, parts: [[0, 0, 0]], radius: 0.00135, density: 1130, lag: 1.5, boil: 5, wet: 30, toast: 0.045, bubble: 0.00035, chill: 0.05 },
  jeera: { cap: 90, parts: [[-0.0019, 0, 0], [0.0019, 0, 0]], radius: 0.00105, density: 940, lag: 1.0, boil: 34, wet: 4.5, toast: 0.085, bubble: 0.00055, chill: 0.1 },
  urad: { cap: 90, parts: [[0, 0, 0]], radius: 0.0018, density: 1080, lag: 2.2, boil: 20, wet: 7, toast: 0.06, bubble: 0.0006, chill: 0.12 },
  patta: { cap: 26, parts: [[-0.0125, 0, 0], [-0.004, 0, 0.0045], [-0.004, 0, -0.0045], [0.005, 0, 0.0035], [0.005, 0, -0.0035], [0.0135, 0, 0]], radius: 0.0013, density: 700, lag: 0.5, boil: 420, wet: 3.0, toast: 0.014, bubble: 0.0011, chill: 1.6 },
  mirch: { cap: 7, parts: [[-0.021, 0, 0.0015], [-0.0085, 0, -0.001], [0.0045, 0, -0.0012], [0.0165, 0, 0.0012], [0.026, 0, 0.004]], radius: 0.0044, density: 520, lag: 1.8, boil: 85, wet: 7, toast: 0.045, bubble: 0.0008, chill: 1.4 },
  lasun: { cap: 18, parts: [[-0.0036, 0, 0], [0.0036, 0, 0.0008], [0, 0, -0.0022]], radius: 0.0026, density: 1060, lag: 3.2, boil: 130, wet: 13, toast: 0.05, bubble: 0.0009, chill: 0.9 },
}

const rnd = random('food')
const COUNT = KINDS.reduce((n, k) => n + SPECS[k].cap, 0)
const POINTS = KINDS.reduce((n, k) => n + SPECS[k].cap * SPECS[k].parts.length, 0)

export interface Body {
  kind: Kind
  index: number
  first: number
  n: number
  alive: boolean
  born: number
  c: Vector3
  q: Quaternion
  spin: Vector3
  t: number
  water: number
  /** 0 raw, 0.5 just right, 1 dark, above that burnt. */
  brown: number
  /** Mustard only: steam pressure inside the husk against what this husk can hold. */
  pressure: number
  holds: number
  popped: number
  /** Seconds since it last did something violent. */
  since: number
  inPan: boolean
  /** Went over with the tadka. */
  inPot: boolean
  inOil: number
  acc: number
  size: number
  /** Fingers still hold it. */
  held: boolean
  /** Chilli swells, leaf crisps. */
  puff: number
  seed: number
  fell: number
}

const x = new Float32Array(POINTS * 3)
const v = new Float32Array(POINTS * 3)
const o = new Float32Array(POINTS * 3)
const rad = new Float32Array(POINTS)
const owner = new Int16Array(POINTS)
const next = new Int16Array(POINTS)
const HASH = 4096
const heads = new Int16Array(HASH)

export const bodies: Body[] = []
export const byKind = {} as Record<Kind, Body[]>
{
  let p = 0
  for (const kind of KINDS) {
    byKind[kind] = []
    for (let i = 0; i < SPECS[kind].cap; i++) {
      const b: Body = {
        kind, index: i, first: p, n: SPECS[kind].parts.length, alive: false, born: 0, c: new Vector3(0, -9, 0), q: new Quaternion(), spin: new Vector3(),
        t: 28, water: 1, brown: 0, pressure: 0, holds: 1, popped: 0, since: 9, inPan: false, inPot: false, inOil: 0, acc: 0, size: 1, held: false, puff: 0, seed: rnd(), fell: 0,
      }
      for (let k = 0; k < b.n; k++) owner[p + k] = bodies.length
      p += b.n
      bodies.push(b)
      byKind[kind].push(b)
    }
  }
}

/** What happened during the last step. Sound, splashes and the hand listen to this. */
export interface Event { what: 'pop' | 'drop' | 'tink' | 'spit' | 'land'; kind: Kind; x: number; y: number; z: number; power: number }
export const events: Event[] = []
const say = (what: Event['what'], b: Body, power: number) => { if (events.length < 90) events.push({ what, kind: b.kind, x: b.c.x, y: b.c.y, z: b.c.z, power }) }

export interface Birth { x: number; z: number; r: number; hot: number; kind: Kind }
/** Bubbles born this frame, in the frame of the pan. */
export const births: Birth[] = []
let birthPool: Birth[] = Array.from({ length: 1400 }, () => ({ x: 0, z: 0, r: 0, hot: 0, kind: 'rai' as Kind }))

export const totals = {
  /** Real number of bubbles born this frame, even those too many to draw. */
  bubbles: 0, violent: 0, steam: 0, smoke: 0, steamX: 0, steamZ: 0,
  popsWaiting: 0, inOil: 0,
}

const q1 = new Quaternion(), v1 = new Vector3(), v2 = new Vector3(), v3 = new Vector3(), g1 = new Vector3()
const s1: OilSample = { level: 0, depth: 0, u: 0, v: 0, t: 0 }

function place(b: Body) {
  const parts = SPECS[b.kind].parts
  for (let k = 0; k < b.n; k++) {
    v1.set(parts[k][0], parts[k][1], parts[k][2]).multiplyScalar(b.size).applyQuaternion(b.q).add(b.c)
    const p = (b.first + k) * 3
    x[p] = o[p] = v1.x; x[p + 1] = o[p + 1] = v1.y; x[p + 2] = o[p + 2] = v1.z
    rad[b.first + k] = SPECS[b.kind].radius * b.size
  }
}

/** A fresh item. Reuses the oldest one that already left the pan when the kind runs out. */
export function spawn(kind: Kind, at: Vector3, velocity: Vector3, time: number, held = false): Body | null {
  const list = byKind[kind]
  let b = list.find((c) => !c.alive)
  if (!b) {
    for (const c of list) if (!c.held && !c.inPan && !c.inPot && (!b || c.born < b.born)) b = c
    if (!b) for (const c of list) if (!c.held && c.popped && (!b || c.born < b.born)) b = c
    if (!b) for (const c of list) if (!c.held && c.inPot && (!b || c.born < b.born)) b = c
    if (!b) return null
  }
  b.alive = true; b.born = time; b.held = held; b.inPan = false; b.inPot = false; b.inOil = 0; b.t = 28; b.water = 1; b.brown = 0; b.popped = 0
  b.pressure = 0; b.since = 9; b.acc = 0; b.puff = 0; b.fell = 0; b.seed = rnd()
  // A few husks are weak and a few are stubborn: that is why it is one, then three, then all.
  b.holds = Math.exp(rnd.normal() * 0.68) * 2.1 + 0.25
  b.size = kind === 'patta' ? rnd.range(0.78, 1.12) : kind === 'lasun' ? rnd.range(0.85, 1.3) : kind === 'mirch' ? rnd.range(0.88, 1.08) : clamp(1 + rnd.normal() * 0.09, 0.78, 1.25)
  b.c.copy(at)
  b.q.set(rnd.normal(), rnd.normal(), rnd.normal(), rnd.normal()).normalize()
  b.spin.set(rnd.normal(), rnd.normal(), rnd.normal()).multiplyScalar(4)
  place(b)
  for (let k = 0; k < b.n; k++) { const p = (b.first + k) * 3; v[p] = velocity.x; v[p + 1] = velocity.y; v[p + 2] = velocity.z }
  return b
}

export function carryTo(b: Body, at: Vector3, q?: Quaternion) {
  b.c.copy(at)
  if (q) b.q.copy(q)
  place(b)
  for (let k = 0; k < b.n * 3; k++) v[b.first * 3 + k] = 0
}
export function letGo(b: Body, velocity: Vector3) {
  b.held = false
  for (let k = 0; k < b.n; k++) { const p = (b.first + k) * 3; v[p] = velocity.x; v[p + 1] = velocity.y; v[p + 2] = velocity.z }
}
export function remove(b: Body) { b.alive = false; b.c.set(0, -9, 0); b.held = false; b.inPan = false; b.inPot = false }
export function clearPan() { for (const b of bodies) if (b.alive && b.inPan) remove(b) }
export const inPan = (kind?: Kind) => { let n = 0; for (const b of bodies) if (b.alive && b.inPan && (!kind || b.kind === kind)) n++; return n }

function kick(b: Body, vx: number, vy: number, vz: number, twist = 0) {
  for (let k = 0; k < b.n; k++) {
    const p = (b.first + k) * 3
    v[p] += vx; v[p + 1] += vy; v[p + 2] += vz
    if (twist && b.n > 1) { v[p] += (rnd() - 0.5) * twist; v[p + 1] += (rnd() - 0.5) * twist; v[p + 2] += (rnd() - 0.5) * twist }
  }
}

function shove(at: Vector3, power: number, reach: number, except: Body) {
  for (const b of bodies) {
    if (!b.alive || b === except || b.held) continue
    const dx = b.c.x - at.x, dy = b.c.y - at.y, dz = b.c.z - at.z
    const d = Math.hypot(dx, dy, dz)
    if (d > reach || d < 1e-5) continue
    const k = (power * (1 - d / reach)) / d / Math.sqrt(b.n)
    kick(b, dx * k, Math.abs(dy) * k + power * 0.25 * (1 - d / reach), dz * k)
  }
}

const hashOf = (a: number, b: number, c: number) => ((Math.imul(a, 73856093) ^ Math.imul(b, 19349663) ^ Math.imul(c, 83492791)) >>> 0) & (HASH - 1)
const CELL = 0.0068

function collidePairs() {
  heads.fill(-1)
  for (const b of bodies) {
    if (!b.alive) continue
    for (let k = b.first; k < b.first + b.n; k++) {
      const p = k * 3
      const c = hashOf(Math.floor(x[p] / CELL), Math.floor(x[p + 1] / CELL), Math.floor(x[p + 2] / CELL))
      next[k] = heads[c]; heads[c] = k
    }
  }
  for (const b of bodies) {
    if (!b.alive) continue
    for (let k = b.first; k < b.first + b.n; k++) {
      const p = k * 3
      const ix = Math.floor(x[p] / CELL), iy = Math.floor(x[p + 1] / CELL), iz = Math.floor(x[p + 2] / CELL)
      // Its own cell and half of the neighbours. The other half finds this one.
      for (let n = 13; n < 27; n++) {
        for (let m = heads[hashOf(ix + ((n / 9) | 0) - 1, iy + (((n / 3) | 0) % 3) - 1, iz + (n % 3) - 1)]; m >= 0; m = next[m]) {
          if (owner[m] === owner[k] || (n === 13 && m < k)) continue
          const s = m * 3
          const dx = x[s] - x[p], dy = x[s + 1] - x[p + 1], dz = x[s + 2] - x[p + 2]
          const want = rad[k] + rad[m]
          const dd = dx * dx + dy * dy + dz * dz
          if (dd >= want * want || dd < 1e-12) continue
          const other = bodies[owner[m]]
          if (b.held || other.held) continue
          const dist = Math.sqrt(dd)
          // Heavier things give way less.
          const wa = 1 / (rad[k] * rad[k] * b.n), wb = 1 / (rad[m] * rad[m] * other.n)
          const f = ((want - dist) / dist) * 0.9 / (wa + wb)
          x[p] -= dx * f * wa; x[p + 1] -= dy * f * wa; x[p + 2] -= dz * f * wa
          x[s] += dx * f * wb; x[s + 1] += dy * f * wb; x[s + 2] += dz * f * wb
        }
      }
    }
  }
}

/** Keeps a sphere out of the iron, the stove and the counter. Returns how hard it hit. */
function collideWorld(b: Body, k: number, h: number): number {
  const p = k * 3
  const r = rad[k]
  let hit = 0
  v1.set(x[p] - pan.pos.x, x[p + 1] - pan.pos.y, x[p + 2] - pan.pos.z).applyQuaternion(pan.inv)
  const d = Math.hypot(v1.x, v1.z)
  if (d < R + 0.02 && v1.y < DEPTH + 0.02 && v1.y > -0.02) {
    if (v1.y > DEPTH + r * 0.5) b.inPan = d < R
    const ro = Math.min(d, R)
    const slope = bowlSlope(ro), cos = 1 / Math.sqrt(1 + slope * slope)
    const nx = d > 1e-6 ? (-slope * cos * v1.x) / d : 0, nz = d > 1e-6 ? (-slope * cos * v1.z) / d : 0
    const sd = (v1.y - bowl(ro)) * cos
    let push = 0, px = nx, py = cos, pz = nz
    if (d >= R - 0.001 && v1.y > DEPTH - 0.004) {
      const rr = R + WALL / 2
      const cx = d - rr, cy = v1.y - DEPTH
      const l = Math.hypot(cx, cy) || 1e-6
      push = r + WALL / 2 - l
      px = (cx / l) * (v1.x / d); pz = (cx / l) * (v1.z / d); py = cy / l
    } else if (b.inPan) push = r - sd
    else if (sd < 0 && sd > -0.03) { push = r + WALL + sd; px = -nx; py = -cos; pz = -nz }
    if (push > 0) {
      v2.set(px, py, pz).applyQuaternion(pan.q)
      x[p] += v2.x * push; x[p + 1] += v2.y * push; x[p + 2] += v2.z * push
      const mx = x[p] - o[p] - pan.vel.x * h, my = x[p + 1] - o[p + 1] - pan.vel.y * h, mz = x[p + 2] - o[p + 2] - pan.vel.z * h
      const mn = mx * v2.x + my * v2.y + mz * v2.z
      const tx = mx - v2.x * mn, ty = my - v2.y * mn, tz = mz - v2.z * mn
      const tl = Math.hypot(tx, ty, tz)
      // Oiled iron is slippery, dry iron is not.
      const mu = b.inOil > 0.2 ? 0.12 : 0.42
      const f = tl > 1e-9 ? Math.min(1, (mu * push) / tl + 0.012) : 0
      x[p] -= tx * f; x[p + 1] -= ty * f; x[p + 2] -= tz * f
      hit = Math.max(hit, push / h)
      if (b.n === 1) roll(b, v2, tx / h, ty / h, tz / h, r)
    }
  } else if (v1.y > DEPTH + 0.02) b.inPan = d < R
  else b.inPan = false
  const ex = x[p] - POT.x, ez = x[p + 2] - POT.z, ed = Math.hypot(ex, ez)
  if (ed < POT_R + 0.006 && x[p + 1] < POT.y + POT_H + 0.004) {
    if (x[p + 1] > POT.y + POT_H - 0.004) b.inPot = ed < POT_R - 0.002
    const edge = b.inPot ? DAL_R - r : POT_R + 0.004 + r
    if (b.inPot ? ed > edge : ed < edge) { const k = edge / Math.max(ed, 1e-5); x[p] = POT.x + ex * k; x[p + 2] = POT.z + ez * k }
    if (b.inPot && x[p + 1] < DAL_Y - 0.012) x[p + 1] = DAL_Y - 0.012
  } else if (x[p + 1] > POT.y + POT_H + 0.004) b.inPot = ed < POT_R - 0.002 && !b.inPan
  const onStove = x[p] > STOVE.x0 && x[p] < STOVE.x1 && x[p + 2] > STOVE.z0 && x[p + 2] < STOVE.z1
  const floor = onStove ? 0.001 : x[p + 2] < 0.42 ? COUNTER : -2
  if (x[p + 1] < floor + r) {
    const push = floor + r - x[p + 1]
    if (push < 0.03) {
      x[p + 1] += push
      const tx = x[p] - o[p], tz = x[p + 2] - o[p + 2]
      const f = Math.min(1, (0.35 * push) / (Math.hypot(tx, tz) + 1e-9) + 0.03)
      x[p] -= tx * f; x[p + 2] -= tz * f
      hit = Math.max(hit, push / h)
      if (b.n === 1) roll(b, v2.set(0, 1, 0), tx / h, 0, tz / h, r)
    }
  }
  if (x[p + 2] < WALL_Z + r) x[p + 2] = WALL_Z + r
  return hit
}

function roll(b: Body, n: Vector3, tx: number, ty: number, tz: number, r: number) {
  v3.set(n.y * tz - n.z * ty, n.z * tx - n.x * tz, n.x * ty - n.y * tx).divideScalar(r)
  b.spin.lerp(v3, 0.35)
}

/** Pulls the spheres of one item back into its shape. Müller's rotation extraction, two rounds are plenty. */
function shape(b: Body) {
  const parts = SPECS[b.kind].parts
  let cx = 0, cy = 0, cz = 0
  for (let k = 0; k < b.n; k++) { const p = (b.first + k) * 3; cx += x[p]; cy += x[p + 1]; cz += x[p + 2] }
  cx /= b.n; cy /= b.n; cz /= b.n
  let rx = 0, ry = 0, rz = 0
  for (const q of parts) { rx += q[0]; ry += q[1]; rz += q[2] }
  rx /= b.n; ry /= b.n; rz /= b.n
  for (let round = 0; round < 2; round++) {
    let wx = 0, wy = 0, wz = 0, s = 1e-9
    for (let k = 0; k < b.n; k++) {
      const p = (b.first + k) * 3
      v1.set(parts[k][0] - rx, parts[k][1] - ry, parts[k][2] - rz).multiplyScalar(b.size).applyQuaternion(b.q)
      const ax = x[p] - cx, ay = x[p + 1] - cy, az = x[p + 2] - cz
      wx += v1.y * az - v1.z * ay; wy += v1.z * ax - v1.x * az; wz += v1.x * ay - v1.y * ax
      s += v1.x * ax + v1.y * ay + v1.z * az
    }
    const inv = 1 / (Math.abs(s) + 1e-9)
    wx *= inv; wy *= inv; wz *= inv
    const w = Math.hypot(wx, wy, wz)
    if (w < 1e-6) break
    const a = Math.min(w, 1)
    b.q.premultiply(q1.setFromAxisAngle(v2.set(wx / w, wy / w, wz / w), a)).normalize()
  }
  for (let k = 0; k < b.n; k++) {
    const p = (b.first + k) * 3
    v1.set(parts[k][0] - rx, parts[k][1] - ry, parts[k][2] - rz).multiplyScalar(b.size).applyQuaternion(b.q)
    x[p] = cx + v1.x; x[p + 1] = cy + v1.y; x[p + 2] = cz + v1.z
  }
  v1.set(rx, ry, rz).multiplyScalar(b.size).applyQuaternion(b.q)
  b.c.set(cx - v1.x, cy - v1.y, cz - v1.z)
}

const SUBSTEPS = 3
export function stepFood(dt: number, time: number) {
  events.length = 0
  births.length = 0
  totals.bubbles = totals.violent = totals.steam = totals.smoke = totals.steamX = totals.steamZ = 0
  totals.popsWaiting = totals.inOil = 0
  heat(dt, time)
  const h = dt / SUBSTEPS
  // A cook who hurries tips the pan into the movement, and nothing flies out. Once it is tilted to pour, everything may slide.
  const level = 1 - 2 * (pan.q.x * pan.q.x + pan.q.z * pan.q.z)
  const cling = smooth(Math.hypot(pan.vel.x, pan.vel.z) + Math.hypot(pan.acc.x, pan.acc.z) * 0.06, 0.18, 0.6) * smooth(level, 0.72, 0.95) * Math.min(1, h * 38)
  for (let step = 0; step < SUBSTEPS; step++) {
    for (const b of bodies) {
      if (!b.alive || b.held) continue
      const spec = SPECS[b.kind]
      const boiling = clamp(b.acc)
      let wet = 0
      for (let k = b.first; k < b.first + b.n; k++) {
        const p = k * 3
        const r = rad[k]
        let ax = 0, ay = -9.81, az = 0
        g1.set(x[p] - pan.pos.x, x[p + 1] - pan.pos.y, x[p + 2] - pan.pos.z).applyQuaternion(pan.inv)
        if (b.inPan && oil.volume > 0 && g1.y < 0.05) {
          sampleOil(g1.x, g1.z, s1)
          const under = clamp((s1.level - g1.y + r) / (2 * r))
          if (under > 0 && s1.depth > 0.0003) {
            wet += under / b.n
            // Steam clings to a cooking seed and lifts it; a popped husk is mostly air.
            const lift = b.kind === 'rai' ? boiling * 0.62 : boiling * 0.35
            const rho = b.popped ? 640 : spec.density * (1 - lift)
            ay += (9.81 * under * 860) / rho
            const thick = 9 + 60 * Math.exp(-(oil.t - 30) / 40)
            const drag = Math.min(0.9, thick * under * h * (0.0016 / r) * 1.6)
            v1.set(s1.u, 0, s1.v).applyQuaternion(pan.q)
            v[p] += (v1.x + pan.vel.x - v[p]) * drag
            v[p + 1] += (pan.vel.y - v[p + 1]) * drag
            v[p + 2] += (v1.z + pan.vel.z - v[p + 2]) * drag
            const j = boiling * (b.kind === 'rai' ? 16 : b.kind === 'patta' ? 26 : 9)
            ax += (rnd() - 0.5) * j; az += (rnd() - 0.5) * j; ay += (rnd() - 0.5) * j
          }
        }
        if (b.inPot && x[p + 1] < DAL_Y + 0.0026 + r) {
          // Dal is thick: things settle into it and stay where they fell.
          const under = clamp((DAL_Y + (b.n > 2 ? 0.0026 : 0) - x[p + 1] + r) / (2 * r))
          ay += 9.81 * under * (b.kind === 'rai' ? 1.75 : 1.5)
          const k2 = Math.exp(-h * 16 * under)
          v[p] *= k2; v[p + 1] *= k2; v[p + 2] *= k2
        }
        v[p] += ax * h; v[p + 1] += ay * h; v[p + 2] += az * h
        if (cling > 0 && b.inPan && g1.y < 0.03) { v[p] += (pan.vel.x - v[p]) * cling; v[p + 2] += (pan.vel.z - v[p + 2]) * cling }
        if (b.kind === 'patta' && wet < 0.1) { const k2 = 1 - 2.6 * h; v[p] *= k2; v[p + 1] *= k2; v[p + 2] *= k2 }
        o[p] = x[p]; o[p + 1] = x[p + 1]; o[p + 2] = x[p + 2]
        x[p] += v[p] * h; x[p + 1] += v[p + 1] * h; x[p + 2] += v[p + 2] * h
      }
      const was = b.inOil
      b.inOil = wet
      if (was < 0.05 && wet >= 0.05) {
        const speed = Math.abs(v[b.first * 3 + 1])
        if (speed > 0.12) {
          say('drop', b, speed)
          v1.copy(b.c).sub(pan.pos).applyQuaternion(pan.inv)
          poke(v1.x, v1.z, -Math.min(0.0022, speed * rad[b.first] * 1.1), Math.max(0.0036, rad[b.first] * 2))
        }
      }
    }
    collidePairs()
    for (const b of bodies) {
      if (!b.alive || b.held) continue
      let hit = 0
      for (let k = b.first; k < b.first + b.n; k++) hit = Math.max(hit, collideWorld(b, k, h))
      if (b.n > 1) shape(b)
      else {
        b.c.set(x[b.first * 3], x[b.first * 3 + 1], x[b.first * 3 + 2])
        const w = b.spin.length()
        if (w > 0.01) b.q.premultiply(q1.setFromAxisAngle(v2.copy(b.spin).divideScalar(w), w * h)).normalize()
        b.spin.multiplyScalar(1 - Math.min(0.5, h * (b.inOil > 0.2 ? 5 : 1.2)))
      }
      if (hit > 0.16 && b.inOil < 0.2 && time - b.fell > 0.07) { b.fell = time; say(b.inPan ? 'tink' : 'land', b, hit) }
      const damp = 1 / h
      for (let k = b.first; k < b.first + b.n; k++) {
        const p = k * 3
        v[p] = clamp((x[p] - o[p]) * damp, -4, 4); v[p + 1] = clamp((x[p + 1] - o[p + 1]) * damp, -4, 4); v[p + 2] = clamp((x[p + 2] - o[p + 2]) * damp, -4, 4)
        if (hit > 0.2 && v[p + 1] > 0) v[p + 1] *= 0.55
      }
      if (b.c.y < -0.4) remove(b)
    }
  }
}

let beat = 0
function heat(dt: number, time: number) {
  beat++
  let cooling = 0
  for (const b of bodies) {
    if (!b.alive || b.held) continue
    const spec = SPECS[b.kind]
    b.since += dt
    if (b.inPot) {
      b.t += (96 - b.t) * dt * 1.4
      b.acc *= Math.exp(-dt * 2)
      continue
    }
    if (b.inOil < 0.05) {
      b.t += (32 - b.t) * dt * 0.25
      b.acc *= Math.exp(-dt * 6)
      continue
    }
    totals.inOil++
    g1.copy(b.c).sub(pan.pos).applyQuaternion(pan.inv)
    sampleOil(g1.x, g1.z, s1)
    const T = s1.t
    // Water keeps an item near a hundred degrees until it has left. Then it browns.
    const drive = clamp((T - 98) / 85, 0, 1.8)
    const rate = drive * Math.pow(b.water, 0.55)
    b.water = Math.max(0, b.water - (rate * dt) / spec.wet)
    const ceiling = b.kind === 'rai' ? T : Math.min(T, 104 + (T - 104) * Math.pow(1 - b.water, 1.6))
    b.t += ((ceiling - b.t) * dt) / spec.lag
    b.brown += dt * spec.toast * Math.pow(2, (b.t - 172) / 17) * (b.t > 110 ? 1 : 0)
    b.puff += (smooth(b.t, 96, 150) - b.puff) * dt * 1.6
    cooling += spec.chill * drive * (b.water > 0.02 ? 1 : 0.1) * (b.since < 2 ? 2 : 1)
    let boil = rate * spec.boil
    if (b.kind === 'rai') {
      const hot = smooth(b.t, 128, 176)
      boil = b.popped ? 9 * Math.exp(-b.since * 0.8) : spec.boil * hot * (1 + 5 * smooth(b.pressure / b.holds, 0.55, 1))
      if (!b.popped) {
        b.pressure += dt * (Math.max(0, b.t - 146) / 24) ** 1.4 * 0.34
        if (b.pressure > b.holds * 0.5) totals.popsWaiting++
        if (b.pressure > b.holds * 0.7) {
          // Just before it goes it fizzes and spins on its own little jet.
          const k = smooth(b.pressure / b.holds, 0.7, 1)
          b.spin.x += rnd.normal() * 60 * k * dt * 8; b.spin.y += 220 * k * dt * (b.seed > 0.5 ? 1 : -1); b.spin.z += rnd.normal() * 60 * k * dt * 8
        }
        if (b.pressure > b.holds) pop(b)
      } else if (b.popped === 1 && b.since > 0.25 && rnd() < dt * 0.09 && b.water > 0.2) { b.popped = 2; hop(b, 0.4) }
    } else if (b.kind === 'patta') {
      // Rinse water under the leaf goes off like small shot.
      const angry = rate * (b.since > 0 ? Math.exp(-(1 - b.water) * 3.2) : 1)
      if (rnd() < dt * 9 * angry) { say('spit', b, 0.35 + rnd() * 0.65); hop(b, 0.12 + 0.2 * rnd()); totals.violent++ }
    } else if (rnd() < dt * rate * (b.kind === 'lasun' ? 0.5 : b.kind === 'mirch' ? 0.7 : 0.05)) say('spit', b, 0.1 + rnd() * 0.2)
    b.acc += (clamp(boil / (b.kind === 'rai' ? 24 : spec.boil)) - b.acc) * Math.min(1, dt * 9)

    const n = boil * dt * b.size * (0.6 + rnd() * 0.8)
    let whole = Math.floor(n + rnd())
    totals.bubbles += whole
    totals.steam += boil * spec.bubble * 1000 * dt
    totals.steamX += g1.x * boil * spec.bubble; totals.steamZ += g1.z * boil * spec.bubble
    const smoke = smooth(b.brown, 0.85, 1.5) * (b.t > 170 ? 1 : 0) * spec.radius * 400
    totals.smoke += smoke
    const parts = spec.parts
    while (whole-- > 0 && births.length < birthPool.length) {
      const bub = birthPool[births.length]
      const part = parts[Math.floor(rnd() * parts.length)]
      v1.set(part[0] + (rnd() - 0.5) * spec.radius * 3, 0, part[2] + (rnd() - 0.5) * spec.radius * 3).multiplyScalar(b.size).applyQuaternion(b.q).add(b.c).sub(pan.pos).applyQuaternion(pan.inv)
      const a = rnd() * 6.283
      const out = spec.radius * b.size * (0.7 + rnd() * 0.8)
      bub.x = v1.x + Math.cos(a) * out; bub.z = v1.z + Math.sin(a) * out
      bub.r = 1.35 * spec.bubble * Math.exp(rnd.normal() * 0.45) * (b.kind === 'patta' ? 0.55 + b.water * 0.75 : 1)
      bub.hot = drive; bub.kind = b.kind
      births.push(bub)
    }
    // Every third frame, three times as much: the oil cannot tell.
    if ((b.first + beat) % 3) continue
    if (boil > 8) foam(g1.x, g1.z, Math.min(0.9, boil * dt * 0.018), 0.003 + spec.radius * 1.4)
    if (rate > 0.05) warm(g1.x, g1.z, -rate * spec.chill * dt * 27, 0.007)
  }
  oil.cooling = Math.min(26, cooling)
  void time
}

function hop(b: Body, power: number) {
  const a = rnd() * 6.283
  kick(b, Math.cos(a) * power * 0.4, power, Math.sin(a) * power * 0.4, power * 0.5)
}

function pop(b: Body) {
  b.popped = 1
  b.since = 0
  b.size *= 1.12
  rad[b.first] = SPECS.rai.radius * b.size
  // Most hop inside the pan; the odd one clears the rim and is found on the stove a day later.
  const power = clamp(0.78 * Math.exp(rnd.normal() * 0.34), 0.34, 1.75)
  const a = rnd() * 6.283, side = power * (0.12 + rnd() * 0.33)
  const p = b.first * 3
  v[p] = Math.cos(a) * side; v[p + 1] = power; v[p + 2] = Math.sin(a) * side
  b.spin.set(rnd.normal(), rnd.normal(), rnd.normal()).multiplyScalar(45)
  g1.copy(b.c).sub(pan.pos).applyQuaternion(pan.inv)
  poke(g1.x, g1.z, -0.0026 * power, 0.0042)
  shove(b.c, 0.22 * power, 0.011, b)
  say('pop', b, power)
  for (let n = 0; n < 7 && births.length < birthPool.length; n++) {
    const bub = birthPool[births.length]
    bub.x = g1.x + rnd.normal() * 0.0016; bub.z = g1.z + rnd.normal() * 0.0016; bub.r = 0.0005 + rnd() * 0.0007; bub.hot = 1; bub.kind = 'rai'
    births.push(bub)
  }
  totals.bubbles += 7
}

export const surfaceAt = levelAt
