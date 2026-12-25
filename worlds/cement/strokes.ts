/**
 * What is kept for ever: not pictures, but what each hand did, a few hundred bytes a stroke. The same player turns a
 * record into concrete whether it is being made now, arrives from somebody else, or is read back a year later.
 */
import { Slab, TOOL, type Stamp } from './field.ts'
import type { Stamps } from './stamps.ts'

/** Positions are in quarter millimetres, depths in tenths. */
export interface Mark {
  t: number
  /** Minute of the server's day: it decides how the concrete behaved. */
  m: number
  x: number
  y: number
  /** 1/256 turn, stamps and birds. */
  a?: number
  /** dx, dy, depth as bytes, base64, in pieces. Stamps keep only depths. */
  d: string[]
}

const Q = 4
const D = 10
export const PIECE = 660

export function toText(b: number[] | Uint8Array): string {
  let s = ''
  for (let i = 0; i < b.length; i++) s += String.fromCharCode(b[i])
  return btoa(s)
}
export function fromText(t: string): Uint8Array {
  const s = atob(t), b = new Uint8Array(s.length)
  for (let i = 0; i < s.length; i++) b[i] = s.charCodeAt(i)
  return b
}

/** Sine and cosine from a table of plain numbers, because Math.sin may differ in its last bit between browsers. */
const TURN = Array.from({ length: 256 }, (_, i) => {
  let x = (i / 256) * 6.283185307179586
  if (x > Math.PI) x -= 6.283185307179586
  const s = (v: number) => { const v2 = v * v; return v * (1 - v2 / 6 * (1 - v2 / 20 * (1 - v2 / 42 * (1 - v2 / 72 * (1 - v2 / 110 * (1 - v2 / 156)))))) }
  const y = x + 1.5707963267948966
  return [s(y > Math.PI ? y - 6.283185307179586 : y), s(x)] as const
})
export const turn = (a: number) => TURN[((Math.round(a) % 256) + 256) % 256]

/** Feeds bytes into the slab as they come. */
export class Player {
  x: number
  y: number
  depth = 0
  moved = 0
  private c = 1
  private s = 0
  private stamp: Stamp | null = null
  constructor(private slab: Slab, readonly head: { t: number; m: number; x: number; y: number; a?: number }, stamps: Stamps) {
    this.x = head.x / Q
    this.y = head.y / Q
    if (head.t === TOOL.palm) this.stamp = stamps.palm
    if (head.t === TOOL.leaf) this.stamp = stamps.leaf
    if (head.t === TOOL.hand) this.stamp = stamps.hand
    const [c, s] = turn(head.a ?? 0)
    this.c = c
    this.s = s
    slab.begin(head.m)
  }
  feed(b: ArrayLike<number>) {
    const { slab, head } = this
    this.moved = 0
    if (this.stamp) {
      for (let i = 0; i < b.length; i++) {
        // Only deeper moves anything. A stranger may send the same depth a thousand times.
        const d = b[i] / D
        if (d <= this.depth) continue
        this.depth = d
        if (head.t === TOOL.hand) slab.imprint(this.stamp, this.x, this.y, this.c, this.s, this.depth); else slab.press(this.stamp, this.x, this.y, this.c, this.s, this.depth)
        this.moved += slab.moved
      }
      return
    }
    if (head.t === TOOL.bird) {
      for (let i = 0; i + 3 < b.length; i += 4) this.foot((b[i] - 128) * 2, (b[i + 1] - 128) * 2, b[i + 2], b[i + 3] / D)
      return
    }
    for (let i = 0; i + 2 < b.length; i += 3) {
      const nx = this.x + (b[i] - 128) / Q, ny = this.y + (b[i + 1] - 128) / Q, nd = b[i + 2] / D
      slab.drag(head.t, this.x, this.y, this.depth, nx, ny, nd)
      this.moved += slab.moved
      this.x = nx; this.y = ny; this.depth = nd
    }
  }
  /** Three toes forward, one back. */
  private foot(dx: number, dy: number, a: number, depth: number) {
    this.x += dx; this.y += dy
    const { slab, x, y } = this
    for (const [off, len] of [[0, 15], [-21, 12.5], [21, 12.5], [128, 11]]) {
      const [c, s] = turn(a + off)
      slab.drag(TOOL.bird, x, y, depth * 0.9, x + c * len * 0.55, y + s * len * 0.55, depth)
      slab.drag(TOOL.bird, x + c * len * 0.55, y + s * len * 0.55, depth, x + c * len, y + s * len, depth * 0.55)
      slab.drag(TOOL.bird, x + c * len, y + s * len, depth * 0.55, x + c * (len + 2.4), y + s * (len + 2.4), 0.2)
    }
  }
  end() {
    const { slab, head } = this
    if (this.stamp) slab.peel(this.stamp, this.x, this.y, this.c, this.s, this.depth, head.t === TOOL.hand ? 0.25 : 1)
    else if (head.t === TOOL.bird) slab.lift(9, 0, 0, 0)
    else slab.lift(head.t, this.x, this.y, this.depth)
  }
}

export function play(slab: Slab, mark: Mark, stamps: Stamps) {
  if (!sound(mark)) return
  const p = new Player(slab, mark, stamps)
  for (const piece of mark.d) p.feed(fromText(piece))
  p.end()
}

/** Marks come from strangers. */
export function sound(k: any): k is Mark {
  const whole = (v: unknown, hi: number) => typeof v === 'number' && Number.isInteger(v) && v >= 0 && v <= hi
  return !!k && whole(k.t, 8) && whole(k.m, 1439) && whole(k.x, 5600) && whole(k.y, 5600) && (k.a === undefined || whole(k.a, 255))
    && Array.isArray(k.d) && k.d.length > 0 && k.d.length < (isStamp(k.t) ? 2 : 60) && k.d.every((s: unknown) => typeof s === 'string' && s.length <= 1000 && s.length % 4 === 0 && /^[A-Za-z0-9+/]*={0,2}$/.test(s))
}
const isStamp = (t: number) => t === TOOL.palm || t === TOOL.leaf || t === TOOL.hand

/** About how long this takes to play, in half milliseconds. Infinity when no pen of ours could have made it. */
export function work(mark: Mark): number {
  let sum = 0
  for (const piece of mark.d) {
    const b = fromText(piece)
    if (isStamp(mark.t)) sum += 30 * new Set(b).size
    else if (mark.t === TOOL.bird) sum += b.length
    else for (let i = 0; i + 2 < b.length; i += 3) {
      const far = Math.max(Math.abs(b[i] - 128), Math.abs(b[i + 1] - 128))
      if (far > 60) return Infinity
      sum += 1 + far / 16
    }
  }
  return sum
}

/**
 * What of a day's list goes into the slab: everything, until there is more than can be played. Then whoever drew most
 * gives way, not whoever came last. Counted, never timed, so that everybody gets the same slab.
 */
const MOST = 60_000
export function fair(list: readonly { from: string; value: unknown }[]): Mark[] {
  const marks = list.flatMap(({ from, value }) => { const w = sound(value) ? work(value) : Infinity; return w < Infinity ? [{ from, value: value as Mark, w }] : [] })
  const sums = new Map<string, number>()
  for (const { from, w } of marks) sums.set(from, (sums.get(from) ?? 0) + w)
  let room = MOST, left = sums.size, share = Infinity
  for (const sum of [...sums.values()].sort((a, b) => a - b)) {
    if (sum * left > room) { share = room / left; break }
    room -= sum
    left--
  }
  const had = new Map<string, number>()
  return marks.flatMap(({ from, value, w }) => { const n = (had.get(from) ?? 0) + w; had.set(from, n); return n <= share ? [value] : [] })
}

/** Records a stroke while it is made. Rounds first and plays the rounded numbers, so now and later are the same. */
export class Pen {
  readonly player: Player
  readonly mark: Mark
  bytes: number[] = []
  private piece: number[] = []
  private qx: number
  private qy: number
  private qd = 0
  length = 0
  constructor(slab: Slab, stamps: Stamps, t: number, minute: number, x: number, y: number, a?: number) {
    const lim = (v: number) => Math.max(0, Math.min(5600, Math.round(v * Q)))
    this.qx = lim(x); this.qy = lim(y)
    this.mark = { t, m: Math.max(0, Math.min(1439, Math.floor(minute))), x: this.qx, y: this.qy, d: [] }
    if (a !== undefined) this.mark.a = ((Math.round(a) % 256) + 256) % 256
    this.player = new Player(slab, this.mark, stamps)
  }
  private out(b: number[]) {
    this.player.feed(b)
    for (const v of b) { this.bytes.push(v); this.piece.push(v) }
    this.length++
    if (this.piece.length >= PIECE) { this.mark.d.push(toText(this.piece)); this.piece = [] }
  }
  /** Returns true when the concrete moved. */
  to(x: number, y: number, depth: number): boolean {
    const qd = Math.max(0, Math.min(255, Math.round(depth * D)))
    let did = false
    for (let n = 0; n < 40; n++) {
      let dx = Math.max(0, Math.min(5600, Math.round(x * Q))) - this.qx, dy = Math.max(0, Math.min(5600, Math.round(y * Q))) - this.qy
      const far = Math.max(Math.abs(dx), Math.abs(dy))
      if (far < 4 && Math.abs(qd - this.qd) < 2) return did
      const k = far > 60 ? 60 / far : 1
      dx = Math.round(dx * k); dy = Math.round(dy * k)
      this.qx += dx; this.qy += dy
      this.qd = Math.round(this.qd + (qd - this.qd) * k)
      this.out([dx + 128, dy + 128, this.qd])
      did = true
    }
    return did
  }
  press(depth: number): boolean {
    const qd = Math.max(0, Math.min(255, Math.round(depth * D)))
    if (qd <= this.qd) return false
    this.qd = qd
    this.out([qd])
    return true
  }
  step(dx: number, dy: number, a: number, depth: number) {
    const b = (v: number) => Math.max(0, Math.min(255, Math.round(v)))
    this.out([b(dx / 2 + 128), b(dy / 2 + 128), ((Math.round(a) % 256) + 256) % 256, b(depth * D)])
  }
  end(): Mark {
    if (this.piece.length) { this.mark.d.push(toText(this.piece)); this.piece = [] }
    this.player.end()
    return this.mark
  }
}
