import { expect, mock, test } from 'bun:test'

// A room server with no network: one clock, a delay on everything, and people let in one at a time.
let time = 1.8e12
type Peer = { id: string; state: any; joined: number }
type Client = { id: string; room: any; peers: Map<string, Peer>; on: Record<string, ((...a: any[]) => void)[]>; state: any; live: boolean; delay: number }
let clients: Client[] = []
let post: { at: number; to: Client; run: () => void }[] = []
const later = (to: Client, run: () => void) => post.push({ at: time + to.delay, to, run })
const emit = (c: Client, ev: string, ...a: any[]) => { for (const f of c.on[ev] ?? []) f(...a) }
let connectAfter = 60, lag = 80

function join() {
  const c: Client = { id: 'p' + (clients.length + 1), room: null, peers: new Map(), on: {}, state: {}, live: false, delay: lag }
  clients.push(c)
  const others = () => clients.filter((o) => o !== c && o.live)
  c.room = {
    me: c.id, online: false, peers: c.peers, now: () => time,
    set(s: any) { const copy = structuredClone(s); Object.assign(c.state, copy); if (c.live) for (const o of others()) later(o, () => { const p = o.peers.get(c.id); if (p) Object.assign(p.state, structuredClone(copy)) }) },
    send(m: any) { if (c.live) for (const o of others()) later(o, () => emit(o, 'msg', structuredClone(m), c.id, { at: time })) },
    on(ev: string, f: any) { (c.on[ev] ??= []).push(f) },
  }
  post.push({ at: time + connectAfter, to: c, run() {
    c.live = true
    for (const o of others()) { c.peers.set(o.id, { id: o.id, state: structuredClone(o.state), joined: 0 }); later(o, () => { o.peers.set(c.id, { id: c.id, state: structuredClone(c.state), joined: 0 }) }) }
    c.room.online = true
    emit(c, 'online', true)
  } })
  return c.room
}
function leave(c: Client) { c.live = false; for (const o of clients) if (o.live) later(o, () => { o.peers.delete(c.id); emit(o, 'leave', { id: c.id }) }) }

;(globalThis as any).location = { search: '' }
mock.module('@core/net', () => ({ join }))
mock.module('@core/stage', () => ({ fixedClock: false }))
const { link } = await import('./link.ts')
const { doorAt } = await import('./motion.ts')

let seed = 7
const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647)
type Person = { net: ReturnType<typeof link>; c: Client; swaps: number; awake: boolean }
function arrive(floor: number): Person {
  const p: any = { swaps: 0, awake: true }
  p.net = link({ time: 0 } as any, { who: 'nila', bodies: ['nila', 'dev', 'kabir'], enough: 2, rnd, heard() {}, swapped() { p.swaps++; if (process.env.DBG) console.log(((time - 1.8e12) / 1000).toFixed(2), p.net.me, 'has', p.net.doc?.o, p.net.doc?.v, [...p.net.peers()].map(([i, x]: any) => i + ':' + x.state.d?.o + ':' + x.state.d?.v).join(' ')) } })
  p.net.update(1 / 60)
  p.net.start(floor)
  p.c = clients.at(-1)
  return p
}
function run(seconds: number, people: Person[], each?: () => void) {
  for (let i = 0; i < seconds * 60; i++) {
    time += 1000 / 60
    const due = post.filter((x) => x.at <= time)
    post = post.filter((x) => x.at > time)
    for (const x of due.sort((a, b) => a.at - b.at)) x.run()
    for (const p of people) if (p.awake) p.net.update(1 / 60)
    each?.()
  }
}
const reset = () => { clients = []; post = []; connectAfter = 60; lag = 80 }
const keepers = (p: Person[]) => p.filter((x) => x.net.hosting).length
const reals = (p: Person) => p.net.doc!.who.filter((r) => r.r).length

test('four people arriving at different times are in one lift, and stay in step', () => {
  reset()
  const all = [arrive(4)]
  run(6, all); all.push(arrive(5)); run(0.05, all); all.push(arrive(6)); run(8, all); all.push(arrive(3))
  run(2, all)
  let apart = 0, frames = 0, worst = 0, run_ = 0, wrong = 0
  run(120, all, () => {
    frames++
    if (keepers(all) !== 1) wrong++
    const same = all.every((p) => p.net.doc!.leg.t === all[0].net.doc!.leg.t)
    if (!same) { apart++; worst = Math.max(worst, ++run_) } else run_ = 0
  })
  expect(wrong).toBe(0)
  // news takes 80 ms, and a trip starts 650 ms after it is decided, so nobody ever sees the difference
  expect(worst / 60).toBeLessThan(0.2)
  expect(apart / frames).toBeLessThan(0.02)
  expect(all.map(reals)).toEqual([4, 4, 4, 4])
  expect(all.map((p) => p.swaps)).toEqual([0, 0, 0, 0])
  const y = all.map((p) => doorAt(p.net.doc!.door, p.net.now))
  expect(Math.max(...y) - Math.min(...y)).toBeLessThan(0.05)
})

test('doors are in the same place for everybody at every moment, also for somebody who arrives while they move', () => {
  reset()
  lag = 120
  const all = [arrive(4)]
  run(5, all); all.push(arrive(5)); run(20, all)
  // someone keeps putting a hand in them, and someone else turns up in the middle of it
  let last = 0, moved = 0, worst = 0, jump = 0, checked = 0
  const was: number[] = []
  const look = () => {
    const k = all.map((p) => (p.net.doc ? doorAt(p.net.doc.door, time) : -1))
    if (k.some((x) => x < 0) || !all.every((p) => p.net.doc!.o === all[0].net.doc!.o)) return
    checked++
    if (k[0] > 0.02 && k[0] < 0.98) moved++
    worst = Math.max(worst, Math.max(...k) - Math.min(...k))
    k.forEach((x, i) => { if (was[i] !== undefined) jump = Math.max(jump, Math.abs(x - was[i])); was[i] = x })
    const d = all[0].net.doc!.door
    if (d.to === 0 && k[0] < 0.8 && k[0] > 0.1 && time - last > 3000) { last = time; all[1].net.send({ k: 'hold' }) }
  }
  run(30, all, look)
  for (let n = 0; n < 40 && !(all[0].net.doc!.door.to === 0 && doorAt(all[0].net.doc!.door, time) < 0.7 && doorAt(all[0].net.doc!.door, time) > 0.3); n++) run(0.5, all, look)
  all.push(arrive(6))
  run(1.2, all, look)
  run(60, all, look)
  expect(moved).toBeGreaterThan(200)
  expect(checked).toBeGreaterThan(4000)
  expect(worst).toBeLessThan(0.001)
  expect(jump).toBeLessThan(0.05)
})

test('the keeper leaves without a word, and the same trip carries on', () => {
  reset()
  const all = [arrive(4)]
  run(5, all); all.push(arrive(5)); run(1, all); all.push(arrive(6)); run(30, all)
  const before = structuredClone(all[1].net.doc!)
  leave(all[0].c)
  const rest = all.slice(1)
  let none = 0
  run(0.5, rest, () => { if (keepers(rest) === 0) none++ })
  expect(none / 60).toBeLessThan(0.12)
  expect(rest[0].net.hosting).toBe(true)
  expect(rest[0].net.doc!.o).toBe(before.o)
  expect(rest[0].net.doc!.leg.t).toBeGreaterThanOrEqual(before.leg.t)
  run(8, rest)
  expect(rest.map(reals)).toEqual([2, 2])
  expect(rest.map((p) => p.swaps)).toEqual([0, 0])
})

test('a keeper whose tab goes to sleep hands over, and takes it back on waking', () => {
  reset()
  const all = [arrive(4)]
  run(5, all); all.push(arrive(5)); run(20, all)
  all[0].awake = false
  all[0].c.room.set({ z: 1 })
  const leg = all[1].net.doc!.leg.t
  run(60, all)
  expect(all[1].net.hosting).toBe(true)
  expect(all[1].net.doc!.leg.t).toBeGreaterThan(leg)
  all[0].awake = true
  all[0].c.room.set({ z: 0 })
  const o = all[1].net.doc!.o
  run(2, all)
  expect(keepers(all)).toBe(1)
  expect(all[0].net.hosting).toBe(true)
  expect(all[0].net.doc!.o).toBe(o)
  expect(all[0].net.doc!.leg.t).toBe(all[1].net.doc!.leg.t)
})

test('somebody whose connection is slow rides alone, then joins the others once', () => {
  reset()
  const all = [arrive(4)]
  run(12, all)
  connectAfter = 9000
  all.push(arrive(5))
  run(8, all)
  expect(all[1].net.hosting).toBe(true)
  expect(all[1].net.doc!.o).not.toBe(all[0].net.doc!.o)
  run(6, all)
  expect(all[1].swaps).toBe(1)
  expect(all[0].swaps).toBe(0)
  expect(keepers(all)).toBe(1)
  expect(all[1].net.doc!.o).toBe(all[0].net.doc!.o)
  expect(all.map(reals)).toEqual([2, 2])
})

test('a poor line: 700 ms each way still ends with everyone in the same place', () => {
  reset()
  lag = 700
  const all = [arrive(4)]
  run(5, all); all.push(arrive(5)); run(40, all)
  expect(keepers(all)).toBe(1)
  let apart = 0
  run(60, all, () => { if (all[0].net.doc!.leg.t !== all[1].net.doc!.leg.t) apart++ })
  expect(apart / 3600).toBeLessThan(0.12)
})
