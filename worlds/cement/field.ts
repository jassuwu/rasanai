/**
 * The concrete itself: a height field with a yield stress, in millimetres, on the CPU.
 *
 * It runs here and not in a shader for one reason: every visitor must end up with the same slab. Everything below uses
 * only + - * / and sqrt, which JavaScript rounds identically on every machine, so a list of strokes replays to the same
 * bits everywhere. GPUs promise no such thing. No DOM, no three: the replay worker imports this file too.
 */
import { EPOCH_DAY, plate } from './plate.ts'

export const N = 2560
/** Slab side in mm. SIZE / N is exact in binary, which keeps the grid arithmetic clean. */
export const SIZE = 1400
export const DX = SIZE / N
const INV = N / SIZE
export const TILE = 32
export const TILES = N / TILE

/** 0 to 5 are frozen: slabs that are already written on replay through them. A better tool gets a new number: `hand` came after `palm`, `reed` after `stick` and `touch` after `finger`. */
export type ToolId = 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8
export const TOOL = { stick: 0, finger: 1, coin: 2, palm: 3, leaf: 4, bird: 5, hand: 6, reed: 7, touch: 8 } as const

/** Round-ended things that are dragged. Millimetres. */
interface Tip {
  r: number
  /** 0 flat broken end, 1 round. */
  round: number
  ring: number
  torn: number
  wet: number
  /** Its wall is read over two cells and its lip rises in lumps a thumb wide, where the first tools left the teeth of a comb. */
  even?: boolean
}
const TIPS: Record<number, Tip> = {
  0: { r: 5.2, round: 0.45, ring: 6, torn: 190, wet: 1 },
  1: { r: 7.6, round: 1, ring: 8, torn: 70, wet: 0.8 },
  2: { r: 1.5, round: 0.7, ring: 3.4, torn: 150, wet: 0.5 },
  5: { r: 0.9, round: 0.6, ring: 1.8, torn: 120, wet: 0.4 },
  7: { r: 5.2, round: 0.45, ring: 6, torn: 190, wet: 1, even: true },
  8: { r: 7.6, round: 1, ring: 8, torn: 70, wet: 0.8, even: true },
}

/** A flat thing pressed straight down: its underside in mm above its lowest point, 255 where there is nothing. */
export interface Stamp {
  w: number
  h: number
  /** mm per cell */
  cell: number
  under: Float32Array
  /** Distance outside the outline in mm, and the matching point inside it, both in cells. */
  out: Float32Array
  fromX: Float32Array
  fromY: Float32Array
  /** Only the hand has it: how high the flesh nearest by hangs, mm. */
  foot?: Float32Array
  torn: number
}

export interface Stone { x: number; y: number; z: number; r: number; ax: number; ay: number; sq: number; shade: number; moved: number }

// ---------- setting ----------

/** How soft it still is, 1 soup .. 0 stone, by the hour of the server's day. */
const SOFT = [[0, 1], [4, 0.97], [7, 0.86], [9, 0.72], [11, 0.58], [13, 0.5], [15, 0.4], [17, 0.3], [19, 0.2], [21, 0.12], [22.5, 0.06], [23.5, 0.02], [24, 0]]
export function softness(minute: number): number {
  const h = minute / 60
  for (let i = 1; i < SOFT.length; i++) {
    const a = SOFT[i - 1], b = SOFT[i]
    if (h <= b[0]) return a[1] + (b[1] - a[1]) * ((h - a[0]) / (b[0] - a[0]))
  }
  return 0
}

interface Mix { near: number; wide: number; rate: number; level: number; settle: number; crumb: number; keep: number; suck: number; soft: number }
export function mixAt(minute: number): Mix {
  const s = softness(minute)
  const f = 1 - s
  return {
    soft: s,
    near: 0.95 + 8.5 * f * f,
    wide: 0.3 + 2.9 * f * Math.sqrt(f),
    rate: 0.2 + 0.05 * s,
    level: s > 0.6 ? (s - 0.6) * 0.32 : 0,
    settle: Math.floor(6 + 40 * s * s),
    crumb: 0.2 + 1.1 * f,
    keep: 0.86 - 0.3 * f * f,
    suck: s * (1.3 - s) * 6.2,
  }
}

// ---------- repeatable noise ----------

function hash(x: number, y: number, seed: number): number {
  let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(seed, 1274126177)
  h = Math.imul(h ^ (h >>> 13), 1274126177)
  h = Math.imul(h ^ (h >>> 16), 2246822519)
  return ((h ^ (h >>> 13)) >>> 0) / 4294967296
}
const NT = 256
function tile(period: number, octaves: number, seed: number): Float32Array {
  const out = new Float32Array(NT * NT)
  let sum = 0
  for (let o = 0, p = period, a = 1; o < octaves; o++, p /= 2, a *= 0.55) {
    if (p < 1) break
    sum += a
    const cells = NT / p
    for (let y = 0; y < NT; y++) {
      const fy = y / p, iy = Math.floor(fy), ty = fy - iy, sy = ty * ty * (3 - 2 * ty)
      for (let x = 0; x < NT; x++) {
        const fx = x / p, ix = Math.floor(fx), tx = fx - ix, sx = tx * tx * (3 - 2 * tx)
        const x1 = (ix + 1) % cells, y1 = (iy + 1) % cells
        const a0 = hash(ix, iy, seed + o), b0 = hash(x1, iy, seed + o), c0 = hash(ix, y1, seed + o), d0 = hash(x1, y1, seed + o)
        out[y * NT + x] += a * (a0 + (b0 - a0) * sx + (c0 - a0 + (a0 - b0 - c0 + d0) * sx) * sy)
      }
    }
  }
  for (let i = 0; i < out.length; i++) out[i] = out[i] / sum
  return out
}
const crumbs = tile(8, 3, 11)
const waves = tile(128, 5, 23)
const grain = tile(4, 2, 47)
const lumps = tile(32, 3, 61)

function random(seed: number) {
  let s = seed >>> 0
  return () => {
    s = (s + 0x6d2b79f5) >>> 0
    let t = Math.imul(s ^ (s >>> 15), 1 | s)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

// ---------- the slab ----------

const BIN = 20
const BINS = SIZE / BIN

export interface SlabData { H: Float32Array; torn: Uint8Array; pool: Uint8Array; stones: Stone[]; bins: number[][] }
export interface Knock { x: number; y: number; size: number }

export class Slab {
  /** Paste level, mm. 0 is where the straightedge left it. */
  H: Float32Array = new Float32Array(N * N)
  /** 0 floated smooth .. 255 torn open. */
  torn: Uint8Array = new Uint8Array(N * N)
  /** Where bleed water gathers. How much of it there is depends on the hour, and is the shader's business. */
  pool: Uint8Array = new Uint8Array(N * N)
  stones: Stone[] = []
  bins: number[][] = []
  /** How lately each place was cut, 255 now .. 0 a while ago: water needs time to come back. Seen, never kept. */
  private fresh = new Uint8Array(N * N)
  private raw: number[] = []
  private isRaw = new Uint8Array(TILES * TILES)
  private owed = 0
  /** Stones the tool has touched since the last read: sound and feel come from here. */
  knocks: Knock[] = []
  /** Volume moved in the last call, mm3. */
  moved = 0
  /** Tiles that look different from what was last sent to be drawn. */
  stale = new Uint8Array(TILES * TILES)
  waiting = 0
  private mask = new Uint8Array(1)
  private weight = new Float32Array(1)
  private touched = new Uint8Array(TILES * TILES)
  private pending: number[] = []
  private left = 0
  private mix: Mix = mixAt(720)
  private sweep = 0
  private jiggle = 0

  constructor(readonly day: number, from?: SlabData) {
    if (from) {
      this.H = from.H; this.torn = from.torn; this.pool = from.pool; this.stones = from.stones; this.bins = from.bins
      this.mark(0, 0, N - 1, N - 1)
      return
    }
    const rnd = random(Math.imul(day + 7, 2654435761))
    this.floatFinish(rnd)
    for (let i = 0; i < BINS * BINS; i++) this.bins.push([])
    for (let i = 0; i < 6200; i++) {
      const r = 2 + 5.2 * rnd() * rnd() + rnd() * 0.8
      const c = rnd() * 2 - 1, s = Math.sqrt(1 - c * c) * (rnd() < 0.5 ? -1 : 1)
      const x = 12 + rnd() * (SIZE - 24), y = 12 + rnd() * (SIZE - 24)
      this.stones.push({ x, y, z: -(r * 0.9 + 1.4 + rnd() * rnd() * 14), r, ax: c, ay: s, sq: 0.62 + rnd() * 0.38, shade: Math.floor(rnd() * 255), moved: 0 })
      this.bins[Math.floor(y / BIN) * BINS + Math.floor(x / BIN)].push(i)
    }
    // Before going for tea they stamped the date. Slabs from before the first day carry nothing.
    if (day >= EPOCH_DAY) {
      const date = plate(day), [c, s] = [0.9998, 0.02 * (rnd() * 2 - 1)]
      this.mix = mixAt(700)
      const px = SIZE - 44 - date.w * date.cell * 0.5, py = SIZE - 58
      for (let d = 0.6; d < 3.1; d += 0.6) this.press(date, px, py, c, s, d)
      this.rest()
    }
    this.moved = 0
    this.mark(0, 0, N - 1, N - 1)
  }

  data(): SlabData { return { H: this.H, torn: this.torn, pool: this.pool, stones: this.stones, bins: this.bins } }

  /** What a steel float leaves: long shallow waves, the arcs of its edge, pinholes, a rounded margin along the boards. */
  private floatFinish(rnd: () => number) {
    const { H } = this
    const ox = Math.floor(rnd() * NT), oy = Math.floor(rnd() * NT)
    for (let y = 0; y < N; y++) {
      for (let x = 0; x < N; x++) {
        const a = waves[(((y >> 2) + oy) & 255) * NT + (((x >> 3) + ox) & 255)]
        const b = waves[(((x >> 1) + oy) & 255) * NT + (((y >> 1) + ox) & 255)]
        H[y * N + x] = (a - 0.5) * 1.5 + (b - 0.5) * 0.5
      }
    }
    for (let k = 0; k < 46; k++) {
      // One sweep of the arm: a thin ridge along a big circle.
      const R = 380 + rnd() * 420, side = rnd() < 0.5 ? -1 : 1
      const mx = rnd() * SIZE, my = rnd() * SIZE
      const cx = mx + side * R * 0.8, cy = my + R * 0.6
      const h = 0.07 + rnd() * 0.2, w = 1.1 + rnd() * 1.6, reach = 160 + rnd() * 260
      const x0 = Math.max(0, Math.floor((mx - reach) * INV)), x1 = Math.min(N - 1, Math.floor((mx + reach) * INV))
      const y0 = Math.max(0, Math.floor((my - reach) * INV)), y1 = Math.min(N - 1, Math.floor((my + reach) * INV))
      for (let y = y0; y <= y1; y++) {
        const py = y * DX - cy, qy = y * DX - my
        for (let x = x0; x <= x1; x++) {
          const px = x * DX - cx, qx = x * DX - mx
          const e = Math.sqrt(px * px + py * py) - R
          if (e > w * 3 || e < -34) continue
          const q = (qx * qx + qy * qy) / (reach * reach)
          if (q >= 1) continue
          const fade = (1 - q) * (1 - q)
          const ridge = e > -w && e < w * 3 ? (e < 0 ? 1 + e / w : 1 - e / (w * 3)) : 0
          // The blade also planes the band behind its edge very slightly down.
          H[y * N + x] += fade * (h * ridge - (e < 0 ? 0.05 * (1 + e / 34) : 0))
        }
      }
    }
    for (let k = 0; k < 520; k++) this.dent(rnd() * SIZE, rnd() * SIZE, 0.45 + rnd() * rnd() * 1.5, 0.35 + rnd() * 1.1)
    const m = 26 * INV
    for (let y = 0; y < N; y++) {
      for (let x = 0; x < N; x++) {
        const e = Math.min(x, y, N - 1 - x, N - 1 - y)
        if (e < m) { const k = 1 - e / m; H[y * N + x] -= k * k * k * 3.4 - 0.12 * k }
      }
    }
  }

  private dent(x: number, y: number, r: number, d: number) {
    const cx = x * INV, cy = y * INV, R = r * INV
    const x0 = Math.max(0, Math.floor(cx - R)), x1 = Math.min(N - 1, Math.ceil(cx + R))
    const y0 = Math.max(0, Math.floor(cy - R)), y1 = Math.min(N - 1, Math.ceil(cy + R))
    for (let j = y0; j <= y1; j++) for (let i = x0; i <= x1; i++) {
      const q = ((i - cx) * (i - cx) + (j - cy) * (j - cy)) / (R * R)
      if (q < 1) this.H[j * N + i] -= d * Math.sqrt(1 - q)
    }
  }

  mark(x0: number, y0: number, x1: number, y1: number) {
    for (let ty = Math.max(0, y0) >> 5; ty <= Math.min(N - 1, y1) >> 5; ty++) for (let tx = Math.max(0, x0) >> 5; tx <= Math.min(N - 1, x1) >> 5; tx++) {
      const t = ty * TILES + tx
      if (!this.stale[t]) { this.stale[t] = 1; this.waiting++ }
    }
  }

  /** Water wells back into fresh cuts, faster while the mix is soup. Call once a frame. */
  soak(dt: number, soft: number) {
    if (!this.raw.length) return
    this.owed += dt * (13 + 62 * soft * soft)
    if (this.owed < 12) return
    const by = Math.floor(this.owed), { fresh } = this
    this.owed = 0
    for (let a = this.raw.length - 1; a >= 0; a--) {
      const t = this.raw[a], x0 = (t % TILES) * TILE, y0 = Math.floor(t / TILES) * TILE
      let any = false
      for (let y = y0; y < y0 + TILE; y++) for (let i = y * N + x0, e = i + TILE; i < e; i++) if (fresh[i] > 0) { fresh[i] = fresh[i] > by ? fresh[i] - by : 0; any = true }
      if (!any) { this.isRaw[t] = 0; this.raw[a] = this.raw[this.raw.length - 1]; this.raw.pop() } else if (!this.stale[t]) { this.stale[t] = 1; this.waiting++ }
    }
  }

  private touch(x0: number, y0: number, x1: number, y1: number) {
    for (let ty = Math.max(0, y0) >> 5; ty <= Math.min(N - 1, y1) >> 5; ty++) for (let tx = Math.max(0, x0) >> 5; tx <= Math.min(N - 1, x1) >> 5; tx++) {
      const t = ty * TILES + tx
      if (!this.touched[t]) { this.touched[t] = 1; this.pending.push(t) }
      if (!this.isRaw[t]) { this.isRaw[t] = 1; this.raw.push(t) }
    }
  }

  level(xmm: number, ymm: number): number {
    const x = Math.max(0, Math.min(N - 2, xmm * INV)), y = Math.max(0, Math.min(N - 2, ymm * INV))
    const i = Math.floor(x), j = Math.floor(y), a = x - i, b = y - j, k = j * N + i, H = this.H
    return (H[k] * (1 - a) + H[k + 1] * a) * (1 - b) + (H[k + N] * (1 - a) + H[k + N + 1] * a) * b
  }

  // ----- tools -----

  /** Any slumping still owed by the previous stroke happens before the next one starts, so order alone decides the result. */
  begin(minute: number) {
    this.finish()
    this.mix = mixAt(minute)
    this.sweep = 0
    this.jiggle = Math.floor(minute)
  }

  /** Move a round tip from a to b (mm) with its end `depth` mm under the level. */
  drag(tool: number, ax: number, ay: number, ad: number, bx: number, by: number, bd: number) {
    const tip = TIPS[tool]
    const lx = bx - ax, ly = by - ay
    const len = Math.sqrt(lx * lx + ly * ly)
    const steps = Math.max(1, Math.ceil(len / Math.max(0.55, tip.r * 0.27)))
    const loose = (tool < 2 || tool > 6) && len > 0.2 ? (0.03 + 0.2 * (1 - this.mix.soft)) * (this.mix.soft > 0.8 ? 0 : 1) : 0
    const ux = len > 1e-6 ? lx / len : 0, uy = len > 1e-6 ? ly / len : 0
    this.moved = 0
    for (let i = 1; i <= steps; i++) {
      const k = i / steps
      this.carve(tip, ax + lx * k, ay + ly * k, ad + (bd - ad) * k, ux, uy, (len / steps) * INV)
      if (loose > 0) this.crumb(tip, ax + lx * k, ay + ly * k, ad + (bd - ad) * k, ux, uy, loose)
    }
  }

  /** `back` is how far it has come since the last bite, in cells: what it swept over on the way is cut too, so the walls run straight and are not a row of circles. */
  private carve(tip: Tip, xmm: number, ymm: number, depth: number, ux: number, uy: number, back: number) {
    if (depth <= 0.01) return
    const { H, torn, pool, mix, fresh } = this
    const cx = xmm * INV, cy = ymm * INV
    const R = tip.r * INV, L = tip.ring * INV * (0.75 + 0.5 * mix.soft), O = R + L, W = Math.ceil(O) + 5
    const x0 = Math.max(1, Math.floor(cx) - W), x1 = Math.min(N - 2, Math.floor(cx) + W + 1)
    const y0 = Math.max(1, Math.floor(cy) - W), y1 = Math.min(N - 2, Math.floor(cy) + W + 1)
    const w = x1 - x0 + 1, h = y1 - y0 + 1
    if (w < 3 || h < 3) return
    if (this.mask.length < w * h) { this.mask = new Uint8Array(w * h * 2); this.weight = new Float32Array(w * h * 2) }
    const mask = this.mask, weight = this.weight
    this.shove(tip, xmm, ymm, depth, ux, uy)
    let volume = 0, sum = 0
    const wet = Math.min(255, 255 * tip.wet * Math.min(1, depth * 0.22))
    const R2 = R * R, O2 = O * O, side = tip.even ? 2 : 1, R1 = R + side, R12 = R1 * R1, rim = -depth + tip.r * (tip.round + (1 - tip.round) * 0.5), climb = (depth + 1.5) / side
    for (let y = y0, k = 0; y <= y1; y++) {
      const ry = y - cy
      for (let x = x0; x <= x1; x++, k++) {
        const rx = x - cx, q0 = rx * rx + ry * ry
        mask[k] = 0
        weight[k] = 0
        if (q0 >= O2) continue
        const come = rx * ux + ry * uy, q = come < 0 && come > -back ? (rx * uy - ry * ux) * (rx * uy - ry * ux) : q0
        const i = y * N + x
        if (q >= R2 && q < R12) {
          // The side of the tool falls between cells. Cut by how far it reaches into this one, or a line that is nearly level gets a wall like a comb.
          const t = rim + (Math.sqrt(q) - R) * climb, over = H[i] - t
          if (over > 0) {
            volume += over
            H[i] = t
            torn[i] = Math.max(torn[i] * 0.4, tip.torn * (0.55 + 0.45 * grain[((y & 255) << 8) + (x & 255)]))
            fresh[i] = 255
          }
        }
        if (q < R2) {
          mask[k] = 1
          // The end of the stick is broken, not turned: its own splinters score the floor of the groove.
          const across = rx * -uy + ry * ux
          const score = (grain[(Math.floor(across * 1.5 + 512) & 255)] - 0.5) * 0.9
          const e = q / R2
          const t = -depth + tip.r * (tip.round * (1 - Math.sqrt(1 - e)) + (1 - tip.round) * 0.5 * e * e * e) + (tip.round < 1 ? score : 0)
          const over = H[i] - t
          if (over > 0) {
            volume += over
            H[i] = t
            const a = 1 - e * e
            torn[i] = Math.max(torn[i] * 0.4, tip.torn * (0.55 + 0.45 * grain[((y & 255) << 8) + (x & 255)]))
            if (wet * a > pool[i]) pool[i] = wet * a
            fresh[i] = 255
          }
        } else {
          const r = Math.sqrt(q0)
          const f = 1 - (r - R) / L, near255 = 60 + 195 * f
          if (near255 > fresh[i]) fresh[i] = near255
          const along = (rx * ux + ry * uy) / r
          // Straight ahead it piles up, to the sides it peels away, and behind the tool nothing arrives.
          const go = ux === 0 && uy === 0 ? 1 : along > -0.2 ? 0.45 + 0.55 * (along + 0.2) : 0
          const c = 1 + mix.crumb * (tip.even ? (lumps[((y & 255) << 8) + (x & 255)] - 0.5) * 2.2 : (crumbs[((y & 255) << 8) + (x & 255)] - 0.5) * 2.6)
          const near = (r - R) * 0.6
          const g = f * f * go * (c > 0.05 ? c : 0.05) * (near < 1 ? near : 1)
          weight[k] = g
          sum += g
        }
      }
    }
    if (volume > 0 && sum > 0) {
      this.moved += volume * DX * DX
      const add = (volume * mix.keep) / sum
      for (let y = y0, k = 0; y <= y1; y++) for (let x = x0; x <= x1; x++, k++) {
        if (weight[k] === 0) continue
        const i = y * N + x, d = add * weight[k]
        H[i] += d
        const rough = d * 420 * mix.crumb
        if (rough > 2) torn[i] = Math.min(235, torn[i] + rough)
        if (pool[i] > 3) pool[i] -= 1
      }
    }
    this.flow(x0, y0, x1, y1, w, mask)
    // A little at every step and not a lot at every second one, which left teeth in the wall.
    this.slump(x0 - 4, y0 - 4, x1 + 4, y1 + 4, 1, cx, cy, R + 2, 0.5)
    this.mark(x0 - 1, y0 - 1, x1 + 1, y1 + 1)
    this.touch(x0, y0, x1, y1)
  }

  /** A pellet breaks off the lip now and then and rolls a little way out. Which ones, the place decides, so a replay drops the same. */
  private crumb(tip: Tip, x: number, y: number, depth: number, ux: number, uy: number, chance: number) {
    const a = Math.floor(x * 2.3), b = Math.floor(y * 2.3)
    if (depth < 2 || hash(a, b, 71) > chance) return
    const side = hash(a, b, 72) < 0.5 ? -1 : 1, out = hash(a, b, 73), r = 0.7 + 1.5 * hash(a, b, 74) * hash(a, b, 75)
    const off = side * (tip.r + tip.ring * (0.7 + out * out * 2.2)), px = (x - uy * off) * INV, py = (y + ux * off) * INV, R = r * INV
    const x0 = Math.max(1, Math.floor(px - R)), x1 = Math.min(N - 2, Math.ceil(px + R)), y0 = Math.max(1, Math.floor(py - R)), y1 = Math.min(N - 2, Math.ceil(py + R))
    for (let j = y0; j <= y1; j++) for (let i = x0; i <= x1; i++) {
      const q = ((i - px) * (i - px) + (j - py) * (j - py)) / (R * R)
      if (q >= 1) continue
      this.H[j * N + i] += r * 1.15 * Math.sqrt(1 - q)
      this.torn[j * N + i] = Math.max(this.torn[j * N + i], 150)
    }
    this.mark(x0, y0, x1, y1)
  }

  /** Pebbles in the way are pushed along and ride up onto the lip; deeper ones stay and the tool bumps over them. */
  private shove(tip: Tip, x: number, y: number, depth: number, ux: number, uy: number) {
    const reach = tip.r + 8
    const bx0 = Math.max(0, Math.floor((x - reach) / BIN)), bx1 = Math.min(BINS - 1, Math.floor((x + reach) / BIN))
    const by0 = Math.max(0, Math.floor((y - reach) / BIN)), by1 = Math.min(BINS - 1, Math.floor((y + reach) / BIN))
    for (let b = by0; b <= by1; b++) for (let a = bx0; a <= bx1; a++) {
      const bin = this.bins[b * BINS + a]
      for (let n = bin.length - 1; n >= 0; n--) {
        const s = this.stones[bin[n]]
        if (s.z + s.r * s.sq < -depth || s.z < -depth - s.r * 0.35) continue
        let dx = s.x - x, dy = s.y - y
        const d = Math.sqrt(dx * dx + dy * dy), want = tip.r + s.r * 0.72
        if (d >= want) continue
        if (d < 0.01) { dx = ux || 1; dy = uy } else { dx /= d; dy /= d }
        const push = want - d
        // A firm mix holds its stones: they give way less and are left as bumps instead.
        const give = this.mix.soft > 0.16 ? 1 : this.mix.soft * 6
        if (s.moved === 0) this.knocks.push({ x: s.x, y: s.y, size: s.r })
        s.x = Math.max(4, Math.min(SIZE - 4, s.x + (dx * 0.8 + ux * 0.2) * push * give))
        s.y = Math.max(4, Math.min(SIZE - 4, s.y + (dy * 0.8 + uy * 0.2) * push * give))
        s.moved += push
        const top = 1.1 + s.r * 0.15
        if (s.z < top) s.z = Math.min(top, s.z + push * 0.5)
        const home = Math.floor(s.y / BIN) * BINS + Math.floor(s.x / BIN)
        if (home !== b * BINS + a) { const id = bin[n]; bin.splice(n, 1); this.bins[home].push(id) }
        const m = Math.ceil(s.r * INV) + 6
        this.mark(Math.floor(s.x * INV) - m, Math.floor(s.y * INV) - m, Math.floor(s.x * INV) + m, Math.floor(s.y * INV) + m)
      }
    }
  }

  /**
   * Yield, close up: between neighbouring cells a cliff may be steep, and stiffer paste holds a steeper one. This is
   * what keeps an edge crisp or lets it crumble.
   */
  private flow(x0: number, y0: number, x1: number, y1: number, w: number, mask: Uint8Array | null) {
    const { H, mix } = this
    const near = mix.near * DX, rate = mix.rate
    const flip = (this.sweep++ & 1) === 1
    const step = flip ? -1 : 1
    for (let v = 0; v <= y1 - y0; v++) {
      const y = flip ? y1 - v : y0 + v
      let i = y * N + (flip ? x1 : x0), m = (y - y0) * w + (flip ? x1 - x0 : 0)
      const down = y < y1
      for (let u = x1 - x0; u >= 0; u--, i += step, m += step) {
        if (mask !== null && mask[m] !== 0) continue
        let h = H[i]
        if ((flip ? u < x1 - x0 : u > 0) && (mask === null || mask[m + 1] === 0)) {
          const d = h - H[i + 1]
          if (d > near) { const f = (d - near) * rate; h -= f; H[i + 1] += f } else if (d < -near) { const f = (d + near) * rate; h -= f; H[i + 1] += f }
        }
        if (down && (mask === null || mask[m + w] === 0)) {
          const d = h - H[i + N]
          if (d > near) { const f = (d - near) * rate; h -= f; H[i + N] += f } else if (d < -near) { const f = (d + near) * rate; h -= f; H[i + N] += f }
        }
        H[i] = h
      }
    }
  }

  /**
   * Yield, over a few millimetres: a tall step carries its own weight, so it leans and slumps where a small one of the
   * same steepness stands. Worked out on cells of 4 and spread back smoothly, which keeps every crumb and moves the mass.
   */
  private slump(x0: number, y0: number, x1: number, y1: number, times: number, tx = 0, ty = 0, tr = 0, share = 1) {
    const { H, mix } = this
    // The coarse grid sits somewhere else every time, so its cells never show.
    const jig = Math.imul(++this.jiggle, 2654435761) >>> 0, ox = jig >>> 30, oy = (jig >>> 28) & 3
    const cx0 = Math.max(0, x0 >> 2), cy0 = Math.max(0, y0 >> 2), cx1 = Math.min((N >> 2) - 2, x1 >> 2), cy1 = Math.min((N >> 2) - 2, y1 >> 2)
    const w = cx1 - cx0 + 1, h = cy1 - cy0 + 1
    if (w < 4 || h < 4) return
    if (this.mean.length < w * h) { this.mean = new Float32Array(w * h * 2); this.was = new Float32Array(w * h * 2) }
    const mean = this.mean, was = this.was
    for (let y = 0, k = 0; y < h; y++) for (let x = 0; x < w; x++, k++) {
      let sum = 0
      const i = (((cy0 + y) << 2) + oy) * N + ((cx0 + x) << 2) + ox
      for (let r = i; r < i + 4 * N; r += N) sum += H[r] + H[r + 1] + H[r + 2] + H[r + 3]
      const m = sum * 0.0625
      was[k] = m
      const ex = ((cx0 + x) << 2) + ox + 1.5 - tx, ey = ((cy0 + y) << 2) + oy + 1.5 - ty
      mean[k] = tr > 0 && ex * ex + ey * ey < tr * tr ? 1e9 : m
    }
    const lim = mix.wide * DX * 4, rate = (0.1 + 0.06 * mix.soft) * share
    let any = false
    for (let t = 0; t < times; t++) {
      for (let y = 1; y < h - 1; y++) for (let x = 1, k = y * w + 1; x < w - 1; x++, k++) {
        const a = mean[k]
        if (a > 1e8) continue
        let m = a
        if (x < w - 2 && mean[k + 1] < 1e8) {
          const d = m - mean[k + 1]
          if (d > lim) { const f = (d - lim) * rate; m -= f; mean[k + 1] += f; any = true } else if (d < -lim) { const f = (d + lim) * rate; m -= f; mean[k + 1] += f; any = true }
        }
        if (y < h - 2 && mean[k + w] < 1e8) {
          const d = m - mean[k + w]
          if (d > lim) { const f = (d - lim) * rate; m -= f; mean[k + w] += f; any = true } else if (d < -lim) { const f = (d + lim) * rate; m -= f; mean[k + w] += f; any = true }
        }
        mean[k] = m
      }
    }
    if (!any) return
    for (let k = 0; k < w * h; k++) mean[k] = mean[k] > 1e8 ? 0 : mean[k] - was[k]
    for (let y = 0; y < h - 1; y++) for (let x = 0, k = y * w; x < w - 1; x++, k++) {
      const a = mean[k], b = mean[k + 1], c = mean[k + w], d = mean[k + w + 1]
      if (a === 0 && b === 0 && c === 0 && d === 0) continue
      const i = (((cy0 + y) << 2) + 2 + oy) * N + ((cx0 + x) << 2) + 2 + ox
      for (let v = 0; v < 4; v++) {
        const q = v * 0.25 + 0.125, l = a + (c - a) * q, r = (b + (d - b) * q - l) * 0.25, j = i + v * N
        H[j] += l + r * 0.5; H[j + 1] += l + r * 1.5; H[j + 2] += l + r * 2.5; H[j + 3] += l + r * 3.5
      }
    }
  }
  private mean = new Float32Array(1)
  private was = new Float32Array(1)

  /** The tool comes out and the paste holds on to it: a small torn peak. */
  lift(tool: number, xmm: number, ymm: number, depth: number) {
    const tip = TIPS[tool]
    this.left = this.mix.settle
    if (!tip || depth < 0.6) return
    const { H } = this
    const up = Math.min(depth * 0.5, this.mix.suck) * (tip.round === 1 ? 0.6 : 1)
    const cx = xmm * INV, cy = ymm * INV, R = tip.r * INV * 0.95, W = Math.ceil(R)
    for (let y = Math.max(1, Math.floor(cy) - W); y <= Math.min(N - 2, Math.floor(cy) + W + 1); y++) {
      for (let x = Math.max(1, Math.floor(cx) - W); x <= Math.min(N - 2, Math.floor(cx) + W + 1); x++) {
        const q = ((x - cx) * (x - cx) + (y - cy) * (y - cy)) / (R * R)
        if (q >= 1) continue
        const p = 1 - Math.sqrt(q)
        const i = y * N + x
        H[i] += up * p * p * (0.7 + 0.6 * crumbs[((y & 255) << 8) + (x & 255)])
        this.torn[i] = Math.max(this.torn[i], 170 * p)
      }
    }
    this.mark(Math.floor(cx) - W, Math.floor(cy) - W, Math.floor(cx) + W + 1, Math.floor(cy) + W + 1)
  }

  /** Press a flat thing in, turned by (c, s), its lowest point `depth` mm under the level. */
  press(st: Stamp, xmm: number, ymm: number, c: number, s: number, depth: number) {
    const { H, torn, pool, mix } = this
    const cell = st.cell, hw = st.w / 2, hh = st.h / 2
    const reach = Math.sqrt(hw * hw + hh * hh) * cell * INV
    const cx = xmm * INV, cy = ymm * INV
    const x0 = Math.max(1, Math.floor(cx - reach)), x1 = Math.min(N - 2, Math.ceil(cx + reach))
    const y0 = Math.max(1, Math.floor(cy - reach)), y1 = Math.min(N - 2, Math.ceil(cy + reach))
    const w = x1 - x0 + 1, h = y1 - y0 + 1
    if (w < 3 || h < 3) return
    if (this.mask.length < w * h) { this.mask = new Uint8Array(w * h); this.weight = new Float32Array(w * h) }
    const mask = this.mask, weight = this.weight
    const k1 = DX / cell
    let volume = 0, sum = 0
    const took = this.took.length >= st.w * st.h ? this.took : (this.took = new Float32Array(st.w * st.h))
    took.fill(0, 0, st.w * st.h)
    for (let pass = 0; pass < 2; pass++) {
      for (let y = y0, k = 0; y <= y1; y++) for (let x = x0; x <= x1; x++, k++) {
        if (pass === 0) { mask[k] = 0; weight[k] = 0 }
        const rx = (x - cx) * k1, ry = (y - cy) * k1
        const u = Math.floor(rx * c + ry * s + hw), v = Math.floor(ry * c - rx * s + hh)
        if (u < 0 || v < 0 || u >= st.w || v >= st.h) continue
        const q = v * st.w + u, i = y * N + x
        const under = st.under[q]
        if (pass === 0) {
          if (under > 200) continue
          const t = under - depth
          const over = H[i] - t
          if (over > -0.05) {
            mask[k] = 1
            if (over > 0) {
              volume += over
              took[q] = over
              H[i] = t
              torn[i] = Math.max(torn[i] * 0.3, st.torn * (0.5 + 0.5 * grain[((y & 255) << 8) + (x & 255)]))
              const p = Math.min(200, 60 * Math.min(1, depth * 0.3) + 24 * Math.max(0, depth - under))
              if (p > pool[i]) pool[i] = p
              this.fresh[i] = 255
            }
          }
        } else if (under > 200 && st.out[q] < 9) {
          const f = 1 - st.out[q] / 9
          const src = Math.floor(st.fromY[q]) * st.w + Math.floor(st.fromX[q])
          const g = f * f * (0.02 + took[src]) * Math.max(0.1, 1 + mix.crumb * (crumbs[((y & 255) << 8) + (x & 255)] - 0.5) * 1.6)
          weight[k] = g
          sum += g
        }
      }
    }
    this.moved = volume * DX * DX
    if (volume > 0 && sum > 0) {
      const add = (volume * mix.keep * 0.55) / sum
      for (let y = y0, k = 0; y <= y1; y++) for (let x = x0; x <= x1; x++, k++) if (weight[k] > 0) H[y * N + x] += add * weight[k]
    }
    for (let k = 0; k < 3; k++) this.flow(x0, y0, x1, y1, w, mask)
    this.mark(x0 - 1, y0 - 1, x1 + 1, y1 + 1)
    this.touch(x0, y0, x1, y1)
  }
  private took = new Float32Array(1)

  /**
   * A hand, pressed in like `press`, but read between the cells and with a steep side of its own instead of a cut, so the
   * outline is a line and not a row of teeth. What it pushes out stands round it as one soft roll.
   */
  imprint(st: Stamp, xmm: number, ymm: number, c: number, s: number, depth: number) {
    const { H, torn, pool, fresh, mix } = this
    const cell = st.cell, hw = st.w / 2, hh = st.h / 2, k1 = DX / cell
    const reach = Math.sqrt(hw * hw + hh * hh) * cell * INV, cx = xmm * INV, cy = ymm * INV
    const x0 = Math.max(1, Math.floor(cx - reach)), x1 = Math.min(N - 2, Math.ceil(cx + reach))
    const y0 = Math.max(1, Math.floor(cy - reach)), y1 = Math.min(N - 2, Math.ceil(cy + reach))
    const w = x1 - x0 + 1, h = y1 - y0 + 1
    if (w < 3 || h < 3) return
    if (this.mask.length < w * h) { this.mask = new Uint8Array(w * h); this.weight = new Float32Array(w * h) }
    const mask = this.mask, weight = this.weight, { under, out } = st, foot = st.foot!, W = st.w
    let volume = 0, sum = 0
    for (let y = y0, k = 0; y <= y1; y++) for (let x = x0; x <= x1; x++, k++) {
      mask[k] = 0; weight[k] = 0
      const rx = (x - cx) * k1, ry = (y - cy) * k1, u = rx * c + ry * s + hw - 0.5, v = ry * c - rx * s + hh - 0.5
      if (u < 0 || v < 0 || u >= W - 1 || v >= st.h - 1) continue
      const a = Math.floor(u), b = Math.floor(v), p = u - a, q = v - b, j = b * W + a
      const low = (under[j] * (1 - p) + under[j + 1] * p) * (1 - q) + (under[j + W] * (1 - p) + under[j + W + 1] * p) * q
      const i = y * N + x, over = H[i] - (low - depth)
      if (over > -0.05) {
        mask[k] = 1
        if (over > 0) {
          volume += over
          H[i] = low - depth
          torn[i] = Math.max(torn[i] * 0.3, st.torn * (0.5 + 0.5 * grain[((y & 255) << 8) + (x & 255)]))
          const wet = Math.min(150, 40 * Math.min(1, depth * 0.3) + 18 * Math.max(0, depth - low))
          if (wet > pool[i]) pool[i] = wet
          fresh[i] = 255
        }
        continue
      }
      const far = out[j]
      if (far <= 0 || far >= 13) continue
      if (far < 9 && depth > foot[j]) fresh[i] = Math.max(fresh[i], 60 + 195 * (1 - far / 9))
      // It rolls up only beside flesh that went in.
      const into = depth - foot[j]
      if (into <= 0) continue
      const f = 1 - far / 13, near = far * 0.45, g = f * f * (near < 1 ? near : 1) * (into < 3 ? into : 3)
      weight[k] = g
      sum += g
    }
    this.moved = volume * DX * DX
    if (volume > 0 && sum > 0) {
      const add = (volume * mix.keep * 0.5) / sum
      for (let y = y0, k = 0; y <= y1; y++) for (let x = x0; x <= x1; x++, k++) if (weight[k] > 0) H[y * N + x] += add * weight[k]
    }
    this.flow(x0, y0, x1, y1, w, mask)
    this.mark(x0 - 1, y0 - 1, x1 + 1, y1 + 1)
    this.touch(x0, y0, x1, y1)
  }

  /** Skin and leaves peel off: a faint pulled texture over what they covered. */
  peel(st: Stamp, xmm: number, ymm: number, c: number, s: number, depth: number, grip = 1) {
    this.left = grip < 1 ? Math.min(7, this.mix.settle) : this.mix.settle
    const { H, mix } = this
    const k1 = DX / st.cell, hw = st.w / 2, hh = st.h / 2
    const reach = Math.sqrt(hw * hw + hh * hh) * st.cell * INV, cx = xmm * INV, cy = ymm * INV
    const pull = Math.min(0.5, depth * 0.12) * mix.soft * grip
    for (let y = Math.max(1, Math.floor(cy - reach)); y <= Math.min(N - 2, Math.ceil(cy + reach)); y++) {
      for (let x = Math.max(1, Math.floor(cx - reach)); x <= Math.min(N - 2, Math.ceil(cx + reach)); x++) {
        const rx = (x - cx) * k1, ry = (y - cy) * k1
        const u = Math.floor(rx * c + ry * s + hw), v = Math.floor(ry * c - rx * s + hh)
        if (u < 0 || v < 0 || u >= st.w || v >= st.h) continue
        if (st.under[v * st.w + u] > depth) continue
        const n = crumbs[((y & 255) << 8) + (x & 255)]
        H[y * N + x] += pull * (n > 0.55 ? (n - 0.55) * 4 : 0)
      }
    }
    this.mark(Math.floor(cx - reach), Math.floor(cy - reach), Math.ceil(cx + reach), Math.ceil(cy + reach))
  }

  /** One slice of slumping after a stroke. True while there is more to come. */
  settle(times = 1): boolean {
    if (this.left <= 0) return false
    const { H, mix } = this
    const n = Math.min(times, this.left)
    for (let k = 0; k < n; k++) {
      const flip = (this.left & 1) === 1
      for (let a = 0; a < this.pending.length; a++) {
        const t = this.pending[flip ? this.pending.length - 1 - a : a]
        const tx = (t % TILES) * TILE, ty = Math.floor(t / TILES) * TILE
        const x0 = Math.max(1, tx), y0 = Math.max(1, ty), x1 = Math.min(N - 2, tx + TILE), y1 = Math.min(N - 2, ty + TILE)
        this.sweep = flip ? 1 : 0
        this.flow(x0, y0, x1, y1, 0, null)
        this.slump(tx - 8, ty - 8, tx + TILE + 7, ty + TILE + 7, 1)
        if (mix.level > 0) {
          for (let y = y0; y < y1; y++) for (let x = x0, i = y * N + x0; x < x1; x++, i++) H[i] += ((H[i - 1] + H[i + 1] + H[i - N] + H[i + N]) * 0.25 - H[i]) * mix.level
        }
        if (k === 0) this.mark(tx - 8, ty - 8, tx + TILE + 8, ty + TILE + 8)
      }
      this.left--
    }
    if (this.left <= 0) this.rest()
    return this.left > 0
  }
  finish() {
    while (this.settle(8)) { /* everything it still owes */ }
    this.rest()
  }
  private rest() {
    for (const t of this.pending) this.touched[t] = 0
    this.pending.length = 0
    this.left = 0
  }

  // ----- what is seen -----

  /**
   * Writes a rectangle for the GPU: height in mm as half floats, and torn / pool / stone / shade as bytes.
   * Where there is no stone, the shade says how fresh the cut is. Stones are laid over the paste here, so they show only where something has uncovered them.
   */
  compose(x0: number, y0: number, x1: number, y1: number, half: Uint16Array, state: Uint8Array) {
    const { H, torn, pool, fresh } = this
    const w = x1 - x0 + 1
    for (let y = y0; y <= y1; y++) {
      let i = y * N + x0, k = (y - y0) * w
      for (let x = x0; x <= x1; x++, i++, k++) {
        half[k] = toHalf(H[i])
        const b = k * 4
        state[b] = torn[i]; state[b + 1] = pool[i]; state[b + 2] = 0; state[b + 3] = fresh[i]
      }
    }
    const m = 9
    const bx0 = Math.max(0, Math.floor((x0 * DX - m) / BIN)), bx1 = Math.min(BINS - 1, Math.floor((x1 * DX + m) / BIN))
    const by0 = Math.max(0, Math.floor((y0 * DX - m) / BIN)), by1 = Math.min(BINS - 1, Math.floor((y1 * DX + m) / BIN))
    for (let b = by0; b <= by1; b++) for (let a = bx0; a <= bx1; a++) for (const id of this.bins[b * BINS + a]) {
      const s = this.stones[id]
      const cx = s.x * INV, cy = s.y * INV, R = s.r * INV
      const top = s.z + s.r * s.sq
      const sx0 = Math.max(x0, Math.floor(cx - R)), sx1 = Math.min(x1, Math.ceil(cx + R))
      const sy0 = Math.max(y0, Math.floor(cy - R)), sy1 = Math.min(y1, Math.ceil(cy + R))
      for (let y = sy0; y <= sy1; y++) for (let x = sx0; x <= sx1; x++) {
        const i = y * N + x
        if (top < H[i] - 0.2) continue
        const rx = (x - cx) / R, ry = (y - cy) / R
        const p = rx * s.ax + ry * s.ay, q = (ry * s.ax - rx * s.ay) / (0.72 + 0.28 * s.sq)
        // Broken stone, not a ball: the circle is cut by a few flat faces.
        const cut = Math.max(p * 0.9 + q * 0.35, -p * 0.75 + q * 0.6, -q * 0.95 - p * 0.2, p * 0.2 + q * 1.02)
        const e = Math.max(p * p + q * q, cut * cut * 1.25)
        if (e >= 1) continue
        const z = s.z + s.r * s.sq * Math.sqrt(1 - e) - 0.25
        const above = z - H[i]
        if (above < -0.2) continue
        const k = (y - y0) * w + x - x0, bt = k * 4
        half[k] = toHalf(above > 0.25 ? z : H[i] + (above + 0.2) * (above + 0.2) * 0.55)
        const cover = Math.min(1, (above + 0.2) / 0.9)
        state[bt + 2] = Math.max(state[bt + 2], 255 * cover)
        state[bt + 3] = s.shade
      }
    }
  }
}

const f32 = new Float32Array(1)
const u32 = new Uint32Array(f32.buffer)
export function toHalf(v: number): number {
  f32[0] = v
  const x = u32[0], s = (x >>> 16) & 0x8000, e = ((x >>> 23) & 255) - 112
  if (e <= 0) return s
  if (e >= 31) return s | 0x7bff
  const m = (x >>> 13) & 0x3ff
  return (s | (e << 10) | m) + ((x >>> 12) & 1)
}
