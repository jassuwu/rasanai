import { store, type Entry } from '@core/net'

/**
 * A wave is 21 points of a hand and where the hand went, fifteen times a second, for two or three seconds.
 * That is all that is ever kept. There is no picture in it and no way back to one.
 */
export const HZ = 15
export const POINTS = 21
const MIN = 18
const MAX = 50
/** The wrist in millimetres. The hand in fortieths of its own palm. */
export interface Stored {
  v: 1
  /** 'h' a real hand in front of a camera, 'm' a mouse, 't' a finger on glass. */
  by: 'h' | 'm' | 't'
  /** x0,y0,x1,y1 ... of the wrist, middle of the swing at zero. */
  w: number[]
  /** 63 signed bytes a frame, base64. Only for 'h'. */
  h?: string
}
export interface Wave {
  id: number
  by: Stored['by']
  frames: number
  seconds: number
  wrist: Float32Array
  /** frames x 21 x 3, wrist at zero, in palm lengths. Null when there was no camera. */
  hand: Float32Array | null
  mine: boolean
}

const bytes = (s: string) => { const t = atob(s); const b = new Int8Array(t.length); for (let i = 0; i < t.length; i++) b[i] = (t.charCodeAt(i) << 24) >> 24; return b }

/** Everything read back comes from strangers. Anything that is not exactly a wave is not one. */
export function read(value: unknown, id: number, mine = false): Wave | null {
  if (typeof value !== 'object' || value === null) return null
  const s = value as Record<string, unknown>
  if (s.v !== 1 || (s.by !== 'h' && s.by !== 'm' && s.by !== 't') || !Array.isArray(s.w)) return null
  const w = s.w as unknown[]
  if (w.length % 2 || w.length < MIN * 2 || w.length > MAX * 2) return null
  const frames = w.length / 2
  const wrist = new Float32Array(w.length)
  let low = Infinity, high = -Infinity, path = 0
  for (let i = 0; i < w.length; i++) {
    const n = w[i]
    if (typeof n !== 'number' || !Number.isInteger(n) || n < -1500 || n > 1500) return null
    wrist[i] = n / 1000
    if (i % 2 === 0) { low = Math.min(low, wrist[i]); high = Math.max(high, wrist[i]); if (i) path += Math.abs(wrist[i] - wrist[i - 2]) }
  }
  // It has to have gone somewhere and come back.
  if (high - low < 0.02 || path < (high - low) * 1.6) return null
  let hand: Float32Array | null = null
  if (s.by === 'h') {
    if (typeof s.h !== 'string' || s.h.length > MAX * 63 * 1.4 || !/^[A-Za-z0-9+/]+=*$/.test(s.h)) return null
    let b: Int8Array
    try { b = bytes(s.h) } catch { return null }
    if (b.length !== frames * POINTS * 3) return null
    hand = new Float32Array(b.length)
    for (let i = 0; i < b.length; i++) hand[i] = b[i] / 40
  }
  return { id, by: s.by, frames, seconds: frames / HZ, wrist, hand, mine }
}

/** Packs a recording. `hand` is frames x 63 in palm lengths from the wrist. */
export function pack(by: Stored['by'], wrist: number[], hand: number[] | null): Stored {
  const frames = Math.min(MAX, wrist.length / 2)
  const from = wrist.length / 2 - frames
  let cx = 0, cy = 0
  for (let i = from; i < from + frames; i++) { cx += wrist[i * 2]; cy += wrist[i * 2 + 1] }
  cx /= frames; cy /= frames
  const q = (v: number, k: number, m: number) => Math.max(-m, Math.min(m, Math.round(v * k)))
  const w: number[] = []
  for (let i = from; i < from + frames; i++) w.push(q(wrist[i * 2] - cx, 1000, 1500), q(wrist[i * 2 + 1] - cy, 1000, 1500))
  if (by !== 'h' || !hand) return { v: 1, by: by === 'h' ? 'm' : by, w }
  let s = ''
  for (let i = from * 63; i < (from + frames) * 63; i++) s += String.fromCharCode(q(hand[i], 40, 127) & 255)
  return { v: 1, by, w, h: btoa(s) }
}

const LIST = 'waves'

/** Tests write to a shelf of their own: a made-up wave must never be counted as a person. */
export function waves(test: boolean, me: () => string) {
  const shelf = store(test ? 'train-test' : 'train')
  const all: Wave[] = []
  let newest = 0
  const mine = new Set<number>()
  const who = new WeakMap<Wave, string>()
  const take = (entries: Entry[]) => {
    for (const e of entries) {
      if (e.id <= newest) continue
      newest = e.id
      const w = read(e.value, e.id, mine.has(e.id) || e.from === me())
      if (!w) continue
      // The last three from anybody. A train full of one person is not a train full of people.
      if (!w.mine) {
        const his = all.filter((x) => who.get(x) === e.from)
        if (his.length > 2) all.splice(all.indexOf(his[0]), 1)
        who.set(w, e.from)
      }
      all.push(w)
    }
    if (all.length > 240) all.splice(0, all.length - 240)
  }
  return {
    all,
    /** Called in the quiet before each train, so that somebody who waved a minute ago can be on this one. */
    async refresh() {
      try {
        if (newest) take(await shelf.list(LIST, { since: newest, limit: 200 }))
        else {
          // Back through the list until there are enough, in case what is at its end is not worth much.
          const found: Entry[] = []
          for (let pages = 0, good = 0, before: number | undefined; pages < 10 && good < 200; pages++) {
            const page = await shelf.list(LIST, { limit: 200, before })
            if (!page.length) break
            found.unshift(...page)
            before = page[0].id
            const from = new Map<string, number>()
            good = found.filter((e) => { const n = (from.get(e.from) ?? 0) + 1; from.set(e.from, n); return n <= 3 && read(e.value, e.id) }).length
          }
          take(found)
        }
      } catch { /* the train still comes */ }
      return all.length
    },
    async keep(s: Stored) {
      try {
        const id = await shelf.append(LIST, s)
        if (!id) return false
        mine.add(id)
        const have = all.find((w) => w.id === id)
        if (have) have.mine = true
        else { const w = read(s, id, true); if (w) { all.push(w); if (id > newest) newest = id } }
        return true
      } catch { return false }
    },
  }
}
export type Waves = ReturnType<typeof waves>
