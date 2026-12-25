import { FLOORS, LANDINGS } from './car.ts'
import { ROLES } from './cast.ts'
import { command, doorAt, trip, type Door, type Leg } from './motion.ts'
import { CAPACITY, places, type Spot } from './rules.ts'

/**
 * The shared truth about one lift: a trip, a door command, lit buttons and who is standing where. One client at a time
 * keeps it (the one who has been here longest) and everybody draws from it. It is complete, so whoever is next in line
 * can carry on from the last copy without anyone noticing.
 */
export interface Rider {
  /** public id, or `~n` for somebody scripted */
  i: string
  /** body and role */
  w: string
  k: string
  /** 1 while a real person is behind it */
  r: 0 | 1
  /** the floor they wait on; where they want to go, -1 if they have not said */
  f: number
  to: number
  /** 0 on the landing, 1 in the car (or walking in from `t`), 2 walking out from `t` */
  s: 0 | 1 | 2
  t: number
  p: Spot | null
  /** running for it */
  n?: 1
}
/** `o` tells one lift from another: two people who each started alone have different ones until they meet. */
export interface Doc { v: number; o: number; leg: Leg; door: Door; open: number; shut: number; calls: number[]; who: Rider[]; stall: number; stalls: number; run: number; c: number }
export interface Real { id: string; who: string; f: number; ask: 1 | 2 }
export type Act = { i: string; a: 'press'; f: number }

const WALK_IN = 900
const HOLD_OPEN = 3400
/** From the middle of the car to a step past whoever is waiting to get on. */
const OUT = 1900
const FIRST_STALL = 150_000
const STALL_EVERY = 540_000

export interface HostOptions { bodies: readonly string[]; rnd: () => number; act(a: Act): void; quickTurn?: boolean }

export function level(d: Doc, now: number) { return (now - d.leg.t) / 1000 >= trip(d.leg).arrive }

/** Who got off last: nobody walks out on three and is waiting on five. */
const gone: string[] = []

/** Somebody who is not in the lift yet, or nobody: until more people have been fetched, a fifth would be the twin of one of the four. */
function scripted(d: Doc, now: number, o: HostOptions, f: number, inside: boolean): Rider | null {
  const taken = new Set(d.who.map((w) => w.k))
  const bodies = new Set(d.who.map((w) => w.w))
  const roles = Object.keys(ROLES).filter((k) => !taken.has(k) && ROLES[k].to !== f && (ROLES[k].kit !== 'duck' || o.rnd() < 0.5))
  const k = roles[Math.floor(o.rnd() * roles.length)] ?? 'curious'
  const free = o.bodies.filter((b) => !bodies.has(b))
  if (!free.length) return null
  const fresher = free.filter((b) => !gone.includes(b))
  const list = fresher.length ? fresher : free
  const w = list[Math.floor(o.rnd() * list.length)]
  let to = ROLES[k].to ?? -1
  while (to < 0 || to === f) to = Math.floor(o.rnd() * (FLOORS.length - 1))
  return { i: '~' + (d.c++).toString(36), w, k, r: 0, f, to, s: inside ? 1 : 0, t: now, p: null }
}

/** Somebody has pressed the button and there is nobody else about: a lift with four strangers is on its way. */
export function fresh(now: number, me: Real, o: HostOptions, soon = 4.6): Doc {
  const from = me.f >= 5 ? me.f - 3 : me.f + 3
  const leg: Leg = { a: from, b: me.f, t: 0 }
  leg.t = Math.round(now - (trip(leg).arrive - soon) * 1000)
  const d: Doc = { v: now, o: Math.floor(o.rnd() * 1e9), leg, door: { t: 0, from: 0, to: 0 }, open: 0, shut: 0, calls: [me.f], who: [], stall: now, stalls: 0, run: now - 45_000, c: 1 }
  const n = 4
  for (let i = 0; i < n; i++) {
    const r = scripted(d, now - 60_000, o, me.f, true)
    if (!r) break
    // nobody gets off where you get on: they are all there when the doors open
    if (r.to === me.f) r.to = (me.f + 3) % (FLOORS.length - 1)
    d.who.push(r)
    if (!d.calls.includes(r.to)) d.calls.push(r.to)
  }
  arrange(d)
  d.who.push({ i: me.id, w: me.who, k: '', r: 1, f: me.f, to: -1, s: 0, t: now, p: null })
  return d
}

export function arrange(d: Doc) {
  const inside = d.who.filter((w) => w.s === 1)
  const spots = places(inside.map((w) => ({ id: w.i, p: w.p, real: w.r === 1 })))
  inside.forEach((w, i) => { w.p = spots[i] ?? w.p ?? [0, 0.9] })
}

const missing = new Map<string, number>()

/** One look at the clock. Returns true when something changed and everyone should be told. */
export function keep(d: Doc, now: number, reals: readonly Real[], o: HostOptions): boolean {
  let changed = false
  const touch = () => { changed = true }

  // --- people who have come and gone
  for (const p of reals) {
    missing.delete(p.id)
    const w = d.who.find((x) => x.i === p.id)
    if (!w) { d.who.push({ i: p.id, w: p.who, k: '', r: 1, f: p.f, to: -1, s: 0, t: now, p: null }); touch(); continue }
    if (!w.r) { w.r = 1; w.to = -1; touch() }
    if (w.s === 2 && p.ask === 1 && now > w.t + 3000) { w.s = 0; w.t = now; w.f = p.f; w.p = null; touch() }
  }
  for (let i = d.who.length - 1; i >= 0; i--) {
    const w = d.who[i]
    if (w.r && !reals.some((p) => p.id === w.i)) {
      const since = missing.get(w.i) ?? now
      missing.set(w.i, since)
      if (now - since < 4000) continue
      missing.delete(w.i)
      if (w.s === 0) d.who.splice(i, 1)
      else { w.r = 0; w.to = level(d, now) ? d.leg.b : nearestStop(d) }
      touch()
    } else if (!w.r && w.s === 2 && now > w.t + 7000) { gone.push(w.w); if (gone.length > 3) gone.shift(); d.who.splice(i, 1); touch() }
  }

  const here = d.leg.b
  if (!level(d, now)) return changed

  const k = doorAt(d.door, now)
  const inside = () => d.who.filter((w) => w.s === 1).length

  // --- the doors open, and people go through them one at a time, out before in
  if (d.open < d.leg.t) {
    if (d.leg.a === d.leg.b && !d.who.some((w) => w.s === 0 && w.f === here) && !d.calls.includes(here)) return depart() || changed
    d.door = command({ t: 0, from: 0, to: 0 }, now, 1)
    d.open = now
    d.calls = d.calls.filter((c) => c !== here)
    let t = now + WALK_IN
    for (const w of d.who) if (w.s === 1 && !w.r && w.to === here) { w.s = 2; w.t = t; t += 750 }
    for (const w of d.who) if (w.s === 0 && w.f === here && !w.n) { if (inside() >= CAPACITY) break; t += 250; w.s = 1; w.t = t; t += w.r ? 1700 : 900 }
    d.shut = Math.max(now + HOLD_OPEN, t + 1500)
    arrange(d)
    // now and then, somebody is still at the far end of the corridor
    const space = CAPACITY - inside()
    if (space > 0 && d.who.some((w) => w.r && w.s === 1 && now - w.t > 12_000) && now - d.run > 75_000 && o.rnd() < 0.55 && here !== 9) {
      const w = scripted(d, d.shut - 500, o, here, false)
      if (w) { w.n = 1; d.who.push(w); d.run = now }
    }
    return true
  }

  // --- standing open
  for (const p of reals) {
    const w = d.who.find((x) => x.i === p.id)
    if (w && w.s === 1 && p.ask === 2 && k > 0.6) {
      w.s = 2; w.t = now; w.f = here
      d.shut = Math.max(d.shut, now + 1900)
      // whoever is not over the sill yet steps back: out before in
      let t = now + OUT
      for (const x of d.who) if (x.s === 1 && x.t > now - 750) { x.t = t; t += 700; d.shut = Math.max(d.shut, x.t + 1500) }
      touch()
    }
  }
  const last = d.who.reduce((t, x) => (x.r && x.s === 2 ? Math.max(t, x.t + OUT) : t), 0)
  for (const w of d.who) {
    if (w.s !== 0 || w.f !== here || inside() >= CAPACITY) continue
    const arrived = !w.n || now > w.t + RUN_SECONDS * 1000 - 350
    if (!arrived) continue
    if (d.door.to === 0 && !w.n && k > 0.15) reopen(d, now)
    if (d.door.to === 1 && k > 0.5) { w.s = 1; w.t = w.r ? now : Math.max(now, last); delete w.n; d.shut = Math.max(d.shut, now + 2400); arrange(d); touch() }
  }
  // the ones who live by the panel press for themselves once they are in
  for (const w of d.who) if (w.s === 1 && !w.r && w.to !== here && now > w.t + 2600 && !d.calls.includes(w.to)) { d.calls.push(w.to); o.act({ i: w.i, a: 'press', f: w.to }); touch() }

  if (d.door.to === 1 && now > d.shut) {
    d.door = command(d.door, now, 0)
    if (d.who.some((w) => w.s === 2)) arrange(d)
    touch()
  } else if (d.door.to === 0 && k <= 0.001 && now > d.door.t + 400) changed = depart() || changed
  return changed

  function depart(): boolean {
    // people left standing on a floor are left standing
    for (let i = d.who.length - 1; i >= 0; i--) if (d.who[i].n && d.who[i].s === 0) d.who.splice(i, 1)
    populate(d, now, o)
    const to = next(d)
    if (to === null) return false
    const leg: Leg = { a: here, b: to, t: Math.round(now + 650) }
    const rider = d.who.filter((w) => w.r && w.s === 1).reduce((s, w) => Math.max(s, now - w.t), 0)
    const due = o.quickTurn ? rider > 5000 && now - d.stall > 25_000 : rider > FIRST_STALL && (d.stalls === 0 || now - d.stall > STALL_EVERY)
    if (due && Math.abs(to - here) >= 2) {
      leg.s = [+(2.6 + (trip(leg).arrive - 6) * 0.5).toFixed(2), 19]
      d.stall = now
      d.stalls++
    }
    d.leg = leg
    return true
  }
}

export const RUN_SECONDS = 2.5

function reopen(d: Doc, now: number) { d.door = command(d.door, now, 1); d.shut = Math.max(d.shut, now + 2200) }

/** A hand in the doors, or a thumb on the button. */
export function hold(d: Doc, now: number): boolean {
  if (!level(d, now) || d.open < d.leg.t) return false
  const k = doorAt(d.door, now)
  if (d.door.to === 0) { if (k < 0.05) return false; reopen(d, now); return true }
  if (d.shut < now + 1300) { d.shut = now + 1300; return true }
  return false
}
export function hurry(d: Doc, now: number): boolean {
  if (d.door.to !== 1 || !level(d, now) || now < d.open + 1800 || d.who.some((w) => w.s === 1 && now < w.t + 1700)) return false
  d.shut = Math.min(d.shut, now)
  return true
}
export function press(d: Doc, now: number, f: number): boolean {
  if (!Number.isInteger(f) || f < 0 || f >= FLOORS.length) return false
  if (level(d, now) && d.leg.b === f && doorAt(d.door, now) > 0.05) return hold(d, now)
  if (d.calls.includes(f)) return false
  d.calls.push(f)
  return true
}

function nearestStop(d: Doc) { return d.leg.b }

function next(d: Doc): number | null {
  const at = d.leg.b
  const up = Math.sign(d.leg.b - d.leg.a) || 1
  const full = d.who.filter((w) => w.s === 1).length >= CAPACITY
  const real = d.who.filter((w) => w.s === 0 && w.r).map((w) => w.f)
  const near = (list: number[]) => list.reduce((b, f) => (Math.abs(f - at) < Math.abs(b - at) ? f : b), list[0])
  // someone real is waiting: no detours
  if (real.length && !full) return near(real) === at ? at : near(real)
  const all = [...new Set([...d.calls, ...(full ? [] : d.who.filter((w) => w.s === 0).map((w) => w.f))])].filter((f) => f !== at)
  if (!all.length) return null
  const ahead = all.filter((f) => Math.sign(f - at) === up)
  return near(ahead.length ? ahead : all)
}

/** Keeps the car from being empty, and gets out of the way when real people fill it. */
function populate(d: Doc, now: number, o: HostOptions) {
  const at = d.leg.b
  const real = d.who.filter((w) => w.r).length
  const want = Math.min(CAPACITY, Math.max(6, real >= 6 ? real : real + 2))
  // somebody waits where somebody gets off, or on the way there, so that a lift full of strangers stays one
  for (let n = 0; n < 2; n++) {
    const to = next(d)
    if (d.who.filter((w) => w.s === 0 || (w.s === 1 && w.to !== to)).length >= want || o.rnd() > 0.9) break
    // and never on a floor where somebody real is standing about: they would come out of thin air
    const f = LANDINGS.filter((x) => x !== at && !d.who.some((w) => w.r && w.s !== 1 && w.f === x)), near = to === null || f.includes(to) ? f.filter((x) => x === to) : f.filter((x) => (x - at) * (x - to) < 0)
    const list = near.length ? near : f
    if (!list.length) break
    const w = scripted(d, now, o, list[Math.floor(o.rnd() * list.length)], false)
    if (!w) break
    d.who.push(w)
  }
  // a lift nobody has asked anything of still has to be somewhere
  if (!d.calls.length && !d.who.some((w) => w.s === 0)) {
    const w = d.who.find((x) => !x.r && x.s === 1)
    if (w) { while (w.to === at) w.to = Math.floor(o.rnd() * (FLOORS.length - 1)); d.calls.push(w.to) }
    else {
      const f = LANDINGS.filter((x) => x !== at), to = f[Math.floor(o.rnd() * f.length)], one = scripted(d, now, o, to, false)
      if (one) d.who.push(one); else d.calls.push(to)
    }
  }
}
