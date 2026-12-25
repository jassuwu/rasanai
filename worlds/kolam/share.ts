// Everybody who comes today draws on the same ground. Lines are kept for the day; whoever is here sees them fall.
import { join, store, type Room } from '@core/net'
import { at } from './clock'
import type { Stroke } from './strokes'

interface Said { d: number; s: string; p: Stroke; o: number }
interface Kept { p: Stroke; n?: number }

export interface Share {
  now(): number
  others(): number
  /** lines drawn today, oldest first; `n` is which of today's kolams they belong to */
  today(day: number): Promise<Line[]>
  /** call while drawing; sends what is new now and then */
  live(n: number, stroke: Stroke, time: number): void
  keep(n: number, stroke: Stroke): void
  /** someone else's hand: a few more points of one of their lines */
  heard(f: (who: string, line: string, points: Stroke, offset: number, n: number) => void): void
}
export interface Line { stroke: Stroke; id: string; from: string; n: number }

const MAX = 390 * 3

/** `alone` keeps test hours and rehearsals off the shared ground. */
export function makeShare(alone: boolean, today: () => number): Share {
  const room: Room<{}, Said> | null = alone ? null : join<{}, Said>('kolam')
  const ground = alone ? null : store('kolam')
  let sent = 0, line = 0, last = -9
  return {
    now: () => room?.now() ?? Date.now(),
    others: () => room?.peers.size ?? 0,
    async today(day) {
      if (!ground) return []
      const out: (Line & { at: number })[] = []
      let before: number | undefined
      for (let page = 0; page < 10; page++) {
        const list = await ground.list('strokes', { limit: 1000, before }).catch(() => [])
        for (const e of list) { const v = e.value as Kept; if (at(e.at).day === day && valid(v?.p)) out.push({ stroke: v.p, at: e.at, id: String(e.id), from: e.from, n: Math.max(0, Math.min(99, Math.floor(typeof v.n === 'number' ? v.n : 0))) }) }
        // A page may be cut short because it is heavy, so only an empty one is the last.
        if (!list.length || at(list[0].at).day !== day) break
        before = list[0].id
      }
      // Nobody finishes a kolam in under a minute, so the next one cannot have been begun sooner than that.
      const begun: number[] = []
      return out.sort((a, b) => a.at - b.at).filter((l) => {
        if (begun[l.n] === undefined && (l.n === 0 || !begun.length || l.at - (begun[l.n - 1] ?? Infinity) > 45_000)) begun[l.n] = l.at
        return begun[l.n] !== undefined
      })
    },
    live(n, stroke, time) {
      if (!room) return
      if (stroke.length < sent) { sent = 0; line++ }
      if (time - last < 0.14 || stroke.length - sent < 6) return
      last = time
      room.send({ d: today() * 100 + n, s: room.me.slice(0, 6) + line, p: stroke.slice(sent, sent + 240), o: sent })
      sent = Math.min(stroke.length, sent + 240)
    },
    keep(n, stroke) {
      if (room && stroke.length > sent) room.send({ d: today() * 100 + n, s: room.me.slice(0, 6) + line, p: stroke.slice(sent), o: sent })
      sent = 0; line++
      if (!ground) return
      for (let i = 0; i < stroke.length; i += MAX) ground.append('strokes', { p: stroke.slice(Math.max(0, i - 3), i + MAX), n }).catch(() => {})
    },
    heard(f) {
      // A hand lets go of about three thousand cubic mm a second. More than twice that is not a hand.
      const given = new Map<string, number>()
      room?.on('msg', (m, who) => {
        if (!m || typeof m.d !== 'number' || Math.floor(m.d / 100) !== today() || !valid(m.p)) return
        let mm3 = 0
        for (let i = 2; i < m.p.length; i += 3) mm3 += Math.min(m.p[i], 120)
        const t = performance.now(), until = Math.max(given.get(who) ?? 0, t) + mm3 / 6
        if (until - t > 3000) return
        given.set(who, until)
        f(who, who + String(m.s).slice(0, 20), m.p, Number.isInteger(m.o) ? m.o : 0, m.d % 100)
      })
    },
  }
}

/** Strangers send these, so nothing in them is trusted. */
function valid(p: unknown): p is Stroke {
  if (!Array.isArray(p) || p.length < 3 || p.length > 4000 || p.length % 3) return false
  for (let i = 0; i < p.length; i++) { const v = p[i]; if (typeof v !== 'number' || !Number.isFinite(v)) return false; if (i % 3 === 2) { if (v < 0 || v > 600) return false } else if (Math.abs(v) > 6400) return false }
  return true
}
