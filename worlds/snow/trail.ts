// Everybody who walked here today, kept as the smallest record that can be pressed into the snow again: where each sole
// came down, which way it pointed, how deep it went and when. The snow keeps the rest of the secret.
import { join, store, type Room } from '@core/net'
import { clamp, random } from '@core/feel'
import { Kind, mark, type Mark } from './field.ts'
import { POND, pondness, snowAt } from './land.ts'

const query = new URLSearchParams(location.search)
const HOUR = 3600e3

export interface Presence { x: number; z: number; y: number; m: number; c: number }
export type News = { s: number[] } | { a: number[] } | { d: number[]; r: number }

/** Snow brushed off the pond with a glove, down to the ice. */
export const wipe = (x: number, z: number, a: number, b: number, r: number, t: number, seed: number): Mark => mark({ kind: Kind.Bare, x, z, a, b, c: r, d: 1, depth: snowAt(x, z).depth - 0.004, rim: 0.006, t, soft: 0, seed })

/** Where the fox swept the snow off the ice, and stood looking down. */
export const HOLE = { x: POND.x - 2.2, z: POND.z - 1.4 }

/** Flakes keep falling into old prints. In a day a print is a dimple. */
export const softness = (t: number, now: number) => clamp(1 - Math.exp(-Math.max(0, now - t) / (11 * HOUR)), 0, 0.92)

const pack = (m: Mark, t0: number) => [Math.round(m.x * 100), Math.round(m.z * 100), Math.round((m.yaw * 180) / Math.PI), Math.round(m.depth * 1000), Math.round(m.b * (0.2 + m.c) * 100), Math.round((m.t - t0) / 100)]
function unpack(p: number[], i: number, t0: number, now: number, last = now): Mark {
  const depth = clamp(p[i + 3] / 1000, 0.01, 0.3), t = Math.min(last, t0 + p[i + 5] * 100)
  return mark({ kind: Kind.Step, x: p[i] / 100, z: p[i + 1] / 100, yaw: (p[i + 2] * Math.PI) / 180, depth, b: p[i + 4] < 0 ? -1 : 1, c: clamp(Math.abs(p[i + 4]) / 100 - 0.2, 0.1, 1.3), rim: 0.016 * clamp(depth / 0.12), t, soft: softness(t, now), seed: (Math.abs(p[i] * 7 + p[i + 1] * 13) % 600) / 10 })
}
const sane = (v: unknown, n: number): v is number[] => Array.isArray(v) && v.length > 0 && v.length <= 720 && v.length % n === 0 && v.every((x) => typeof x === 'number' && Number.isFinite(x) && Math.abs(x) < 1e7)

export function angelMarks(a: number[], t: number, now: number): Mark[] {
  // x cm, z cm, yaw deg, arm sweep deg, leg sweep deg
  const x = a[0] / 100, z = a[1] / 100, yaw = (a[2] * Math.PI) / 180, arm = clamp(a[3], 0, 85) * Math.PI / 180, leg = clamp(a[4], 0, 34) * Math.PI / 180
  const out: Mark[] = [], c = Math.cos(yaw), s = Math.sin(yaw), soft = softness(t, now)
  // local: +v toward the head, u to the right, seen from above
  const at = (u: number, v: number) => [x + c * u - s * v, z - s * u - c * v]
  const bar = (u0: number, v0: number, u1: number, v1: number, r: number, depth: number, flat = 0.55, rim = 0.012) => {
    const [ax, az] = at(u0, v0), [bx, bz] = at(u1, v1)
    out.push(mark({ kind: Kind.Stroke, x: ax, z: az, a: bx, b: bz, c: r, d: flat, depth, rim, t, soft, seed: out.length * 3.7 }))
  }
  const fan = (u: number, v: number, len: number, from: number, to: number, r: number, depth: number) => {
    const n = Math.max(1, Math.ceil(Math.abs(to - from) / 0.13))
    for (let i = 0; i <= n; i++) { const k = from + ((to - from) * i) / n; bar(u, v, u + Math.sin(k) * len, v + Math.cos(k) * len, r, depth, 0.75, i === 0 || i === n ? 0.012 : 0.003) }
  }
  for (const side of [-1, 1]) {
    fan(side * 0.17, 0.42, 0.52, side * (Math.PI - 0.32), side * (Math.PI - 0.32 - Math.max(0.05, arm * 1.45)), 0.062, 0.085)
    fan(side * 0.09, -0.1, 0.74, side * (Math.PI - 0.03) , side * (Math.PI - 0.03 - Math.max(0.02, leg)), 0.075, 0.1)
  }
  bar(0, -0.02, 0, 0.4, 0.2, 0.145, 0.45)
  bar(-0.1, 0.42, 0.1, 0.42, 0.13, 0.14, 0.4)
  bar(0, 0.62, 0, 0.68, 0.1, 0.12, 0.2)
  return out
}

/** Where the fox goes: across in front of the cabin, along the fence, and to the pond. Then off into the firs. */
function course(r: ReturnType<typeof random>) {
  const j = (k: number) => r.range(-k, k)
  const way: [number, number][] = [
    [-66, 31 + j(4)], [-44, 37 + j(2)], [-25, 38.5 + j(2)], [-10, 39.6 + j(0.8)], [-1, 40.6 + j(0.5)], [5.2, 38.6], [8.2 + j(0.3), 31 + j(1)], [8.4 + j(0.6), 21 + j(1.5)], [6.4 + j(0.6), 12 + j(1)], [5.2, 4.2 + j(0.6)],
    [8.4 + j(0.5), 0.2 + j(0.5)], [12.6 + j(0.6), -2.4 + j(0.6)], [HOLE.x - 0.95, HOLE.z + 0.62],
  ]
  const away: [number, number][] = [[HOLE.x + 0.9, HOLE.z - 0.5], [HOLE.x + 4, HOLE.z - 3.4 + j(1)], [POND.x + 11, POND.z - 13 + j(2)], [33, -38 + j(3)], [38, -66]]
  return { way, away }
}
const spline = (pts: [number, number][], u: number) => {
  const n = pts.length - 1, x = Math.min(n - 1e-6, u * n), i = Math.floor(x), k = x - i, P = (q: number) => pts[Math.max(0, Math.min(n, q))]
  const f = (a: number, b: number, c: number, d: number) => 0.5 * (2 * b + (c - a) * k + (2 * a - 5 * b + 4 * c - d) * k * k + (3 * b - a - 3 * c + d) * k * k * k)
  return [f(P(i - 1)[0], P(i)[0], P(i + 1)[0], P(i + 2)[0]), f(P(i - 1)[1], P(i)[1], P(i + 1)[1], P(i + 2)[1])]
}
/** The same two lines as points a quarter of a metre apart, for whoever walks them again. */
export function foxPath(day: string) {
  const even = (pts: [number, number][]) => {
    const out: number[] = []
    let [px, pz] = spline(pts, 0), left = 0
    for (let i = 0; i <= 6000; i++) { const [x, z] = spline(pts, i / 6000); left -= Math.hypot(x - px, z - pz); if (left <= 0) { out.push(x, z); left += 0.25 } px = x; pz = z }
    return out
  }
  const { way, away } = course(random('fox' + day))
  return { way: even(way), away: even(away) }
}

/** One animal, one night. */
export function fox(day: string, t: number, now: number): Mark[] {
  const r = random('fox' + day), out: Mark[] = [], soft = softness(t, now) * 0.6
  const { way, away } = course(r), j = (k: number) => r.range(-k, k)
  const paw = (x: number, z: number, yaw: number, deep = 1) => out.push(mark({ kind: Kind.Paw, x, z, yaw, depth: Math.min(0.062, snowAt(x, z).depth * 0.42) * deep, rim: 0.003, t, soft, seed: out.length * 1.31 % 50 }))
  const run = (pts: [number, number][]) => {
    // Foxes put the hind foot exactly in the print of the fore foot, so four legs leave one straight line of holes.
    let [px, pz] = spline(pts, 0), gone = 0, next = 0, side = 1
    const N = 6000
    for (let i = 1; i <= N; i++) {
      const [x, z] = spline(pts, i / N), d = Math.hypot(x - px, z - pz)
      gone += d
      if (gone >= next && d > 0) {
        const yaw = Math.atan2(-(x - px), -(z - pz))
        paw(x + Math.cos(yaw) * side * 0.021 + j(0.006), z - Math.sin(yaw) * side * 0.021 + j(0.006), yaw + j(0.09))
        side = -side
        next = gone + 0.36 + j(0.02) + 0.05 * Math.sin(gone * 0.21)
      }
      px = x; pz = z
    }
  }
  run(way); run(away)
  // It dug, turned round, dug again.
  const base = Math.max(0.05, snowAt(HOLE.x, HOLE.z).depth)
  const bare = (x0: number, z0: number, x1: number, z1: number, w: number) => out.push(mark({ kind: Kind.Bare, x: HOLE.x + x0, z: HOLE.z + z0, a: HOLE.x + x1, b: HOLE.z + z1, c: w, d: 1, depth: base - 0.004, rim: 0.02, t, soft: 0, seed: out.length * 2.3 % 50 }))
  bare(-0.36, 0.16, 0.34, -0.1, 0.3); bare(-0.1, -0.16, 0.3, 0.18, 0.27)
  for (let i = 0; i < 26; i++) { const a = r() * 6.283, d = r.range(0.6, 0.95), x = HOLE.x + Math.cos(a) * d * 1.15, z = HOLE.z + Math.sin(a) * d; paw(x, z, Math.atan2(x - HOLE.x, z - HOLE.z) + j(0.7), 0.9) }
  // what it threw out behind it
  for (let i = 0; i < 70; i++) { const a = 2.55 + r.normal() * 0.34, d = 0.62 + r() * r() * 1.0; out.push(mark({ kind: Kind.Lump, x: HOLE.x + Math.cos(a) * d, z: HOLE.z + Math.sin(a) * d, c: r.range(0.012, 0.038), depth: r.range(0.008, 0.026), t, seed: i % 50 })) }
  return out
}

/** The morning it is. */
export const dayName = (now: number) => { const forced = query.get('day'); return forced ? 'test-' + forced.replace(/[^\w-]/g, '').slice(0, 24) : new Date(now).toISOString().slice(0, 10) }

export type Trail = ReturnType<typeof trail>

export function trail(o: { coat: number; add(m: Mark): void; angel(a: number[]): void }) {
  const room: Room<Presence, News> = join<Presence, News>('snow', { cap: 40, hz: 8 })
  const s = store('snow')
  const today = () => dayName(room.now())
  let day = ''
  let pending: Mark[] = [], since = 0
  const ready = (async () => {
    // Give the clock a moment to come from the server; alone, our own is fine.
    const end = performance.now() + 2500
    while (!room.online && performance.now() < end) await new Promise((r) => setTimeout(r, 60))
    day = today()
    const list = `day:${day}`
    const now = room.now(), marks: Mark[] = [], who = new Set<string>(), angels: { a: number[]; t: number }[] = []
    let before: number | undefined
    for (let page = 0; page < 6; page++) {
      const got = await s.list(list, { limit: 1000, before })
      for (const e of got) {
        const v = e.value
        if (!v || typeof v !== 'object') continue
        if (sane(v.s, 6) && typeof v.t === 'number') { who.add(e.from); const t0 = Math.min(v.t, e.at); for (let i = 0; i < v.s.length; i += 6) marks.push(unpack(v.s, i, t0, now, e.at)) }
        else if (sane(v.a, 5) && v.a.length === 5) angels.push({ a: v.a, t: e.at })
        else if (sane(v.d, 2)) marks.push(...strokes(v.d, v.r, e.at, now))
      }
      // A page may be cut short because it is heavy, so only an empty one is the last.
      if (!got.length || marks.length > 60_000) break
      before = got[0].id
    }
    // A few dozen boots in one place are a hole already, and everybody leaves by the same door. Newest first.
    const spot = new Map<string, number>(), fits: Mark[] = []
    let all = 0
    for (const m of marks.sort((a, b) => b.t - a.t)) {
      if (Math.abs(m.x) > 90 || Math.abs(m.z) > 90) continue
      // A long or wide piece of a line lies over many others, so it counts for more.
      const line = m.kind !== Kind.Step, k = `${line}${Math.round(m.x * 2)},${Math.round(m.z * 2)}`, n = spot.get(k) ?? 0
      const w = line ? (1 + Math.floor(Math.hypot(m.a - m.x, m.b - m.z) / 0.1)) * (m.c > 0.03 ? 2 : 1) : 1
      if (n + w > (line ? 600 : 40) || all + w > 30_000) continue
      spot.set(k, n + w)
      all += w
      fits.push(m)
    }
    // Of the angels in one place the last two can be seen.
    const bed = new Map<string, number>()
    let lain = 0
    for (const g of angels.sort((a, b) => b.t - a.t)) {
      const k = `${Math.round(g.a[0] / 100)},${Math.round(g.a[1] / 100)}`, n = bed.get(k) ?? 0
      if (n > 1 || lain > 199 || Math.abs(g.a[0]) > 9000 || Math.abs(g.a[1]) > 9000) continue
      bed.set(k, n + 1)
      lain++
      fits.push(...angelMarks(g.a, g.t, now))
    }
    const midnight = query.get('day') ? now - 9 * HOUR : Date.parse(day + 'T00:00:00Z')
    fits.push(...fox(day, midnight + 3.4 * HOUR, Math.max(now, midnight + 4 * HOUR)))
    fits.sort((a, b) => a.t - b.t)
    return { marks: fits, who, angels, day }
  })()

  function strokes(d: number[], r: unknown, t: number, now: number): Mark[] {
    const out: Mark[] = [], w = clamp(typeof r === 'number' ? r / 1000 : 0.012, 0.006, 0.07), soft = softness(t, now)
    if (d.length === 2) d = [...d, d[0] + 1, d[1]]
    for (let i = 0; i + 3 < d.length; i += 2) {
      const x = d[i] / 1000, z = d[i + 1] / 1000, a = d[i + 2] / 1000, b = d[i + 3] / 1000
      if (Math.hypot(a - x, b - z) > 1.2) continue
      if (w > 0.03 && pondness(x, z) < 0.9) { out.push(wipe(x, z, a, b, w, t, i % 50)); continue }
      out.push(mark({ kind: Kind.Stroke, x, z, a, b, c: w, d: w > 0.03 ? 0.8 : 0.1, depth: w > 0.03 ? 0.04 : 0.034, rim: 0.005, t, soft, seed: i % 50 }))
    }
    return out
  }

  // Nobody leaves more than about a hundred marks a second.
  const busy = new Map<string, number>()
  const may = (who: string, n: number) => {
    const t = performance.now(), until = Math.max(busy.get(who) ?? 0, t)
    if (until - t > 4000) return false
    busy.set(who, until + n * 8)
    return true
  }
  room.on('msg', (m, from) => {
    if (!m || typeof m !== 'object') return
    const now = room.now()
    if ('s' in m && sane(m.s, 6)) { if (may(from, 1)) o.add(unpack(m.s, 0, now, now)) }
    else if ('a' in m && sane(m.a, 5) && m.a.length === 5) { if (may(from, 60)) { for (const k of angelMarks(m.a, now, now)) o.add(k); o.angel(m.a) } }
    else if ('d' in m && sane(m.d, 2) && may(from, m.d.length / 2)) for (const k of strokes(m.d, m.r, now, now)) o.add(k)
  })

  function flush() {
    if (!pending.length || !day) return
    const t0 = pending[0].t
    void s.append(`day:${day}`, { t: t0, c: o.coat, s: pending.flatMap((m) => pack(m, t0)) })
    pending = []
  }
  addEventListener('pagehide', flush)
  document.addEventListener('visibilitychange', () => { if (document.hidden) flush() })

  return {
    room, ready,
    now: () => room.now(),
    /** Did somebody else get here before? Only the winner is ever told that nobody did. */
    async first() { await ready; const r = await s.claim(`first:${day}`, { by: room.me, at: Math.round(room.now()) }); return room.online && r.won },
    step(m: Mark) { room.send({ s: pack(m, m.t) }); pending.push({ ...m }); since = 0; if (pending.length >= 14) flush() },
    angel(a: number[]) { room.send({ a }); void ready.then(() => s.append(`day:${day}`, { a, c: o.coat })) },
    stroke(d: number[], r: number) { const w = Math.round(r * 1000); room.send({ d, r: w }); void ready.then(() => s.append(`day:${day}`, { d, r: w })) },
    here(x: number, z: number, yaw: number, mode: number) { room.set({ x: +x.toFixed(2), z: +z.toFixed(2), y: +yaw.toFixed(2), m: mode, c: o.coat }) },
    /** Standing still for a while is a good time to write things down. True when the night has come and it has snowed again. */
    tick(dt: number) { since += dt; if (since > 2.5) flush(); return !!day && day !== today() },
  }
}
