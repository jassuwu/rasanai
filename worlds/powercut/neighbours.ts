// Every visitor has a window across the street from every other visitor. A flame in one is a person with a candle.
import type { Room } from '@core/net'
import { clamp, damp } from '@core/feel'
import { THEIRS } from './lives.ts'
import type { Street } from './street.ts'

/** What each of us tells the others. Nothing here is invented: no message, no light. */
export interface Here {
  /** Flame 0..1, a match counts. */
  f: number
  /** Where in the window, -1..1, and how near the glass, 0..1. */
  x: number
  n: number
  /** 1 while they are in an evening of their own: not in this one, so neither counted nor seen. */
  a: number
}

/** The panes nothing stands in front of, seen from our balcony: measured with rays, the middle of the view first. */
const SEEN = [71, 72, 75, 67, 69, 68, 85, 73, 63, 56, 88, 64, 74, 65, 54, 87, 60, 97, 39, 79, 51, 50, 83, 58, 38, 101, 78, 99, 93, 41, 94, 34, 80, 36, 102, 42, 81, 103, 95, 96, 40, 104, 44, 89, 105, 32, 30, 45, 92, 43, 107, 28, 91, 163, 159, 157]

const hash = (s: string) => { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); return h >>> 0 }

export function neighbours(room: Room<Here>, town: Street) {
  const good = [...SEEN, ...town.windows.filter((w) => w.good && !SEEN.includes(w.id)).map((w) => w.id)].filter((id) => !THEIRS.includes(id))
  const seat = new Map<string, number>()
  const taken = new Map<number, string>()
  const shown = new Map<string, { f: number; x: number; n: number }>()
  function sit(id: string) {
    if (seat.has(id) || !good.length) return
    // the first few people are given windows nobody can miss
    const span = Math.min(good.length, Math.max(9, room.peers.size * 2))
    let k = hash(id) % span
    for (let i = 0; i < good.length; i++, k = (k + 1) % good.length) if (!taken.has(good[k])) { taken.set(good[k], id); seat.set(id, good[k]); shown.set(id, { f: 0, x: 0, n: 0 }); return }
  }
  function leave(id: string) {
    const w = seat.get(id)
    if (w === undefined) return
    seat.delete(id); taken.delete(w); shown.delete(id)
    town.state[w * 4 + 1] = 0
  }
  room.on('join', (q) => sit(q.id))
  room.on('leave', (q) => leave(q.id))
  for (const q of room.peers.values()) sit(q.id)

  const mine: Here = { f: 0, x: 0, n: 0, a: 1 }
  let burning = 0
  return {
    /** How many of the others have a flame right now. */
    get burning() { return burning },
    get others() { let n = 0; for (const q of room.peers.values()) if (!q.state?.a) n++; return n },
    seat,
    step(dt: number, time: number, flame: number, x: number, near: number, alone: boolean) {
      mine.a = alone ? 1 : 0
      mine.f = Math.round(clamp(flame) * 5) / 5
      mine.x = Math.round(clamp(x, -1, 1) * 10) / 10
      mine.n = Math.round(clamp(near) * 10) / 10
      room.set(mine)
      burning = 0
      for (const q of room.peers.values()) {
        const w = seat.get(q.id)
        if (w === undefined) { sit(q.id); continue }
        const s = shown.get(q.id)!
        const to = q.state
        const f = to?.a ? 0 : clamp(num(to?.f))
        s.f = damp(s.f, f, f > s.f ? 4 : 9, dt)
        s.x = damp(s.x, clamp(num(to?.x), -1, 1), 2.5, dt)
        s.n = damp(s.n, clamp(num(to?.n)), 2.5, dt)
        if (f > 0.1) burning++
        const o = w * 4
        // breath of the flame, slow enough to be alive from across a street
        town.state[o + 1] = s.f * (1 + 0.1 * Math.sin(time * 5.1 + w) * Math.sin(time * 2.3 + w * 1.7))
        town.state[o + 2] = s.x * 0.8
        town.state[o + 3] = s.n
      }
    },
  }
}
/** Strangers send these. */
const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : 0)

/** One quiet line about company. */
export function company(others: number, dark: boolean) {
  // "visitor", because the street has people of its own
  if (!others) return dark ? 'you are the only visitor tonight' : ''
  if (others === 1) return dark ? 'one other visitor is sitting in it with you' : 'one other visitor is waiting too'
  return dark ? `${others} other visitors are sitting in it with you` : `${others} other visitors are waiting too`
}
