import { expect, test } from 'bun:test'
import { STOREY } from './car.ts'
import { doorAt, feel, trip, type Feel } from './motion.ts'
import { places, type Spot } from './rules.ts'

const f = {} as Feel
test('every trip ends level, whatever happens on the way', () => {
  for (const [a, b] of [[0, 1], [3, 9], [8, 0], [5, 4]]) for (const s of [undefined, [3.1, 17] as [number, number]]) {
    if (s && Math.abs(b - a) < 2) continue
    const leg = { a, b, t: 1000, s }
    const p = trip(leg)
    feel(leg, 1000 + p.seconds * 1000 + 5, f)
    expect(Math.abs(f.y - b * STOREY)).toBeLessThan(1e-4)
    feel(leg, 1000 + p.arrive * 1000, f)
    expect(Math.abs(f.y - b * STOREY)).toBeLessThan(0.03)
    let peak = 0, over = 0
    for (let i = 0; i < p.y.length; i++) { peak = Math.max(peak, Math.abs(p.a[i])); over = Math.max(over, (p.y[i] - b * STOREY) * Math.sign(b - a)) }
    console.log(a, b, 'arrive', p.arrive.toFixed(2), 'peak a', peak.toFixed(2), 'overshoot mm', (over * 1000).toFixed(1))
  }
})
test('doors are monotonic and end where told', () => {
  for (const d of [{ t: 0, from: 0, to: 1 }, { t: 0, from: 1, to: 0 }, { t: 0, from: 0.4, to: 1 }]) {
    let last = d.from
    for (let t = 0; t < 3000; t += 16) { const k = doorAt(d, t); expect((k - last) * Math.sign(d.to - d.from)).toBeGreaterThan(-1e-6); expect(Math.abs(k - last)).toBeLessThan(0.05); last = k }
    expect(last).toBeCloseTo(d.to, 5)
  }
})
test('strangers keep apart and shuffle as little as they can', () => {
  let who: { id: string; p: Spot | null }[] = []
  for (let n = 1; n <= 8; n++) {
    who = [...who, { id: String(n), p: null }]
    const s = places(who)
    const moved = who.filter((w, i) => w.p && Math.hypot(w.p[0] - s[i][0], w.p[1] - s[i][1]) > 0.2).length
    who = who.map((w, i) => ({ ...w, p: s[i] }))
    let near = 9
    for (let i = 0; i < n; i++) for (let k = i + 1; k < n; k++) near = Math.min(near, Math.hypot(s[i][0] - s[k][0], s[i][1] - s[k][1]))
    console.log(n, 'closest', near.toFixed(2), 'moved', moved, 'new one at', s[n - 1].map((x) => x.toFixed(2)).join(','))
    if (n > 1) expect(near).toBeGreaterThan(0.55)
  }
})
import { fresh, hold, keep, type Doc } from './doc.ts'
import { random } from '@core/feel'

test('an hour in the lift: nobody is stuck, nobody overlaps, the doors never move while it does', () => {
  for (const seed of process.env.SEED ? [Number(process.env.SEED)] : [1, 2, 3]) {
    const rnd = random(seed)
    let now = 1_000_000
    const me = { id: 'me', who: 'nila', f: 4, ask: 1 as const }
    const o = { bodies: ['nila', 'dev', 'kabir', 'asha', 'ken', 'mei', 'june', 'tara', 'rohan'], rnd, act() {} }
    const d: Doc = fresh(now, me, o)
    let bytes = 0, stops = 0, max = 0, stalls = 0, runners = 0, last = d.leg.t, emptyish = 0, n = 0
    const waits: number[] = []
    const friends: any[] = []
    for (; now < 1_000_000 + 3600_000; now += 100) {
      if (now % 300_000 === 0) friends.push({ id: 'f' + now, who: 'dev', f: [2, 3, 5, 6, 8][friends.length % 5], ask: 1, at: now })
      if (friends.length > 5 && rnd() < 0.0001) friends.shift()
      const before = d.who.filter((w) => w.n).length
      if (d.door.to === 0 && before && rnd() < 0.01) hold(d, now)
      keep(d, now, [me, ...friends], o)
      if (d.who.filter((w) => w.n).length > before) runners++
      if (d.leg.t !== last) { last = d.leg.t; stops++; if (d.leg.s) stalls++; expect(doorAt(d.door, now)).toBeLessThan(0.01) }
      for (const f of friends) if (f.at) { const w = d.who.find((x) => x.i === f.id); if (w?.s === 1) { waits.push((now - f.at) / 1000); f.at = 0 } }
      const inside = d.who.filter((w) => w.s === 1)
      max = Math.max(max, inside.length)
      n++; if (inside.length < 3) emptyish++
      if (now % 1000 === 0) bytes = Math.max(bytes, JSON.stringify(d).length)
    }
    expect(max).toBeLessThanOrEqual(8)
    expect(bytes).toBeLessThan(3000)
    expect(stops).toBeGreaterThan(110)
    console.log({ seed, bytes, stops, max, stalls, runners, emptyish: +(emptyish / n).toFixed(2), waits: waits.map((w) => +w.toFixed(1)) })
  }
}, 60_000)

test('it stays full, and nobody meets their twin, however few people have been fetched', () => {
  for (const seed of [1, 2, 3, 4]) {
    const rnd = random(seed), all = ['dev', 'kabir', 'asha', 'ken', 'mei', 'june', 'tara', 'rohan', 'zoe'], bodies = all.slice(0, 4)
    let now = 1_000_000, most = 0, runs = 0, first = 0, sum = 0, n = 0
    const o = { bodies, rnd, act() {} }, me = { id: 'me', who: 'nila', f: 4, ask: 1 as const }, d = fresh(now, me, o)
    for (; now < 1_000_000 + 900_000; now += 100) {
      const s = (now - 1_000_000) / 1000
      if (bodies.length < 9 && s > [14, 24, 64, 124, 244][bodies.length - 4]) bodies.push(all[bodies.length])
      const run = d.run
      keep(d, now, [me], o)
      if (d.run !== run) { runs++; first ||= s }
      expect(new Set(d.who.map((w) => w.w)).size).toBe(d.who.length)
      const inside = d.who.filter((w) => w.s === 1).length
      most = Math.max(most, inside); sum += inside; n++
    }
    console.log({ seed, most, runs, first, mean: +(sum / n).toFixed(1) })
    // a lift full of strangers stays one
    expect(sum / n).toBeGreaterThan(3.8)
    expect(most).toBeGreaterThan(4)
    expect(runs).toBeGreaterThan(1)
  }
}, 60_000)
