import { join, type Room } from '@core/net'
import { fixedClock, type Stage } from '@core/stage'
import { fresh, hold, hurry, keep, press, type Act, type Doc, type HostOptions, type Real } from './doc.ts'

/** What each person says about themselves. `l` is who they are looking at, `v` whether by way of the steel, `z` that their tab is asleep. */
export interface Presence { w?: string; f?: number; a?: 1 | 2; g?: number[]; l?: string | null; v?: 0 | 1; h?: 0 | 1; z?: 0 | 1; d?: Doc | null }
export type Msg = { k: 'press'; f: number } | { k: 'hold' } | { k: 'shut' } | { k: 'cough' } | { k: 'shift' } | { k: 'laugh' } | { k: 'act'; a: Act }

const query = new URLSearchParams(location.search)
/** A lift that takes this long to find has nobody else in it. */
const PATIENCE = 4.5

/**
 * Whoever has been in the room longest keeps the lift. The server lets people in one at a time, so everybody agrees who
 * that is without discussing it: you keep it when nobody who was here before you is still here and awake. The keeper
 * writes one small record into their own presence and everyone draws from it; when they go, the next in line already has
 * the last copy and simply carries on.
 */
export function link(st: Stage, o: { who: string; bodies: readonly string[]; enough: number; rnd: () => number; quickTurn?: boolean; heard(m: Msg, from: string): void; swapped?(): void }) {
  let room: Room<Presence, Msg> | null = null
  let doc: Doc | null = null
  let clock = 0
  let started = false
  /** seconds since the click, and since the room let me in: not the shared clock, which jumps when the server corrects it */
  let waited = 0, settled = 0
  /** when this tab was last looked at again */
  let woke = -Infinity
  let hosting = false
  let skew = 0
  /** everyone who was already here when I arrived */
  const elders = new Set<string>()
  const mine: Real = { id: 'me', who: o.who, f: 0, ask: 1 }
  const wall = () => (fixedClock ? 1.7e12 + st.time * 1000 + skew : room ? room.now() : performance.timeOrigin + performance.now())
  const reals: Real[] = []
  const hostOptions: HostOptions = {
    bodies: o.bodies, rnd: o.rnd, quickTurn: o.quickTurn,
    act(a) { room?.send({ k: 'act', a }); o.heard({ k: 'act', a }, a.i) },
  }

  const api = {
    get now() { return clock },
    get doc() { return doc },
    get me() { return mine.id },
    get hosting() { return hosting },
    get online() { return room?.online ?? false },
    get room() { return room },
    get mine() { return mine },
    peers() { return room?.peers },
    /** Tests only: the clock jumps, on simulated time. */
    skip(ms: number) { skew += ms },
    /** The click: only now is somebody actually waiting for this lift. */
    start(floor: number) {
      mine.f = floor
      started = true
      if (fixedClock || query.has('alone')) return
      room = join<Presence, Msg>('lift', { cap: 8, hz: 12, room: query.get('room') ?? undefined })
      mine.id = room.me
      room.set({ w: mine.who, f: mine.f, a: mine.ask })
      room.on('online', (on) => {
        if (!on) return
        elders.clear()
        for (const id of room!.peers.keys()) elders.add(id)
        settled = 0
        hosting = false
      })
      room.on('leave', (p) => elders.delete(p.id))
      room.on('msg', (msg, from) => {
        if (!msg || typeof msg !== 'object') return
        if (hosting && doc && apply(msg)) publish()
        o.heard(msg, msg.k === 'act' ? String(msg.a?.i) : from)
      })
      // a tab nobody is looking at does not draw, so it cannot keep a lift running either
      if (typeof document !== 'undefined') document.addEventListener('visibilitychange', () => { room!.set({ z: document.hidden ? 1 : 0 }); if (!document.hidden) woke = waited })
    },
    ask(a: 1 | 2) { if (mine.ask !== a) { mine.ask = a; room?.set({ a }) } },
    at(f: number) { if (mine.f !== f) { mine.f = f; room?.set({ f }) } },
    say(p: Presence) { room?.set(p) },
    /** Something I did. It happens here now, and on the record as soon as whoever keeps it hears. */
    send(msg: Msg) {
      room?.send(msg)
      if (hosting && doc && apply(msg)) publish()
    },
    update(dt: number) {
      const t = wall()
      const off = t - clock
      clock = Math.abs(off) > 400 || fixedClock ? t : clock + dt * 1000 + (off - dt * 1000) * Math.min(1, dt * 1.5)
      if (!started) return
      waited += dt
      settled += dt
      // still finding out whether anybody is in there
      if (room && !room.online && !doc && waited < PATIENCE) return
      reals.length = 0
      reals.push(mine)
      let elder = false
      let theirs: Doc | null = null, newest: Doc | null = null
      if (room) for (const p of room.peers.values()) {
        const s = p.state
        if (typeof s.w !== 'string' || s.w.length > 40) continue
        reals.push({ id: p.id, who: s.w, f: Number.isInteger(s.f) ? Math.max(0, Math.min(9, s.f!)) : 2, ask: s.a === 2 ? 2 : 1 })
        const before = elders.has(p.id) && !s.z
        if (before) elder = true
        if (!s.d || !valid(s.d, clock)) continue
        if (before && (!theirs || s.d.v > theirs.v)) theirs = s.d
        if (!newest || s.d.v > newest.v) newest = s.d
      }
      // an elder with nothing to show for it is given a moment, and then not waited for
      if (elder && !theirs && settled > 4) elder = false
      const was = hosting
      hosting = !elder
      // Someone new may turn up with a lift of their own: only the word of those who were here first counts. The one
      // exception is my own lift, kept for me by somebody else while I was asleep.
      const word = !hosting ? theirs : newest && (!doc || (newest.o === doc.o && waited - woke < 5)) ? newest : null
      let news = false
      if (word && (!doc || (word.o === doc.o ? word.v > doc.v : !hosting))) {
        news = true
        if (doc && doc.o !== word.o) o.swapped?.()
        doc = structuredClone(word)
      }
      if (!hosting) { if (was) room?.set({ d: null }); return }
      // it does not come until there is somebody in it
      if (!doc && o.bodies.length < o.enough && waited < (o.bodies.length ? 14 : 30)) return
      if (!doc) { doc = fresh(clock, mine, hostOptions, Math.max(1.4, 4.6 - waited)); publish() }
      if (keep(doc, clock, reals, hostOptions) || news || !was) publish()
    },
  }

  function apply(m: Msg): boolean {
    if (!doc) return false
    if (m.k === 'press') return press(doc, clock, m.f)
    if (m.k === 'hold') return hold(doc, clock)
    if (m.k === 'shut') return hurry(doc, clock)
    return false
  }
  function publish() { if (doc) { doc.v = Math.max(Math.floor(doc.v) + 1, Math.round(clock)); room?.set({ d: doc }) } }
  return api
}
export type Link = ReturnType<typeof link>

/** Nothing from another machine is trusted to be the right shape, or to make sense. */
export function valid(d: Doc, now: number): boolean {
  const whole = (v: unknown, lo: number, hi: number) => typeof v === 'number' && Number.isInteger(v) && v >= lo && v <= hi
  const count = (v: unknown) => whole(v, 0, Number.MAX_SAFE_INTEGER)
  const time = (v: unknown) => typeof v === 'number' && v >= -1e6 && v < now + 60e3
  const short = (v: unknown) => typeof v === 'string' && v.length <= 40
  const between = (v: unknown, lo: number, hi: number) => typeof v === 'number' && v >= lo && v <= hi
  const pair = (v: unknown, x: number, y: number) => Array.isArray(v) && v.length === 2 && between(v[0], -x, x) && between(v[1], -y, y)
  const door = (v: Doc['door']) => time(v.t) && between(v.from, 0, 1) && between(v.to, 0, 1)
  try {
    return count(d.v) && d.v < now + 60e3 && count(d.o) && count(d.c) && count(d.stalls)
      && [d.open, d.shut, d.stall, d.run].every(time)
      && whole(d.leg.a, 0, 9) && whole(d.leg.b, 0, 9) && time(d.leg.t) && (d.leg.s === undefined || (pair(d.leg.s, 60, 60) && d.leg.s.every((x) => x >= 0)))
      && door(d.door) && (d.door.w === undefined || door(d.door.w))
      && Array.isArray(d.calls) && d.calls.length <= 10 && d.calls.every((f) => whole(f, 0, 9))
      && Array.isArray(d.who) && d.who.length <= 16 && d.who.every((w) => short(w.i) && short(w.w) && short(w.k) && whole(w.r, 0, 1) && whole(w.s, 0, 2) && time(w.t) && whole(w.f, 0, 9) && whole(w.to, -1, 9)
        && (w.p === null || pair(w.p, 2, 3)))
  } catch { return false }
}
