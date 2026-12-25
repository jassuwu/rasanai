// What a stranger tries when nobody is looking.
import { expect, test } from 'bun:test'
import { clean, household } from './clean.ts'
import { openDesk } from './desk.ts'
import { LIMITS } from './limits.ts'
import { roomHub, socketData, type Wire } from './rooms.ts'
import * as shelves from './shelves.ts'
import { openStore } from './sqlite.ts'
import { secretFor } from './testkit.ts'

const today = Math.floor(Date.now() / 864e5)
const date = new Date().toISOString().slice(0, 10)
const none = { at: async () => ({ raining: false, mm: 0, place: '' }), somewhere: async () => ({ raining: false, mm: 0, place: '' }) }

function open(limits: Partial<typeof LIMITS> = {}) {
  const all = { ...LIMITS, ...limits }
  const store = openStore(':memory:', { limits: all, worlds: ['cement', 'snow', 'kolam', 'penpad', 'train'] })
  const desk = openDesk({ store, limits: all, rain: none, counts: () => ({}), welcome: () => true, room: shelves.room })
  const ask = async (body: Record<string, unknown>, address = '1.2.3.4') => {
    const r = await desk.api(new Request('http://x/api/store', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ secret: secretFor(1), ...body }) }), address)
    return { status: r.status, body: (await r.json()) as any }
  }
  return { store, desk, ask, all }
}

test('only names that a world uses, and only today', async () => {
  const { ask } = open()
  const add = async (world: string, list: string) => (await ask({ world, op: 'append', list, value: 1 })).status
  const claim = async (world: string, key: string) => (await ask({ world, op: 'claim', key, value: 1 })).status
  expect(await add('cement', `d${today}`)).toBe(200)
  expect(await add('snow', `day:${date}`)).toBe(200)
  expect(await add('kolam', 'strokes')).toBe(200)
  expect(await add('penpad', 'sheet12')).toBe(200)
  expect(await add('train', 'waves')).toBe(200)
  expect(await claim('cement', `bird-${today}-7`)).toBe(200)
  expect(await claim('snow', `first:${date}`)).toBe(200)
  expect(await claim('penpad', 'tear:3')).toBe(403)
  for (const [w, l] of [['cement', `d${today - 2}`], ['cement', `d${today + 1}`], ['cement', 'x1'], ['snow', 'day:2001-01-01'], ['kolam', 'mine'], ['train', 'strokes'], ['awning', 'waves']]) expect([w, l, await add(w, l)]).toEqual([w, l, 403])
  expect(await claim('snow', 'first:2030-01-01')).toBe(403)
  expect((await ask({ world: 'kolam', op: 'put', key: 'strokes', value: 1 })).status).toBe(403)
  expect((await ask({ world: 'train', op: 'append', list: 'waves', value: 'x'.repeat(9000) })).status).toBe(413)
})

test('yesterday stays open for ten minutes', () => {
  const midnight = (today + 1) * 864e5
  expect(shelves.room('cement', 'append', `d${today}`, midnight + 5 * 6e4)).toBeGreaterThan(0)
  expect(shelves.room('cement', 'append', `d${today}`, midnight + 11 * 6e4)).toBe(0)
  expect(shelves.room('snow', 'append', 'day:2026-12-25', Date.parse('2026-12-26T00:04:00Z'))).toBeGreaterThan(0)
  expect(shelves.room('snow', 'append', 'day:2026-12-25', Date.parse('2026-12-26T00:12:00Z'))).toBe(0)
})

test('a body that does not say how long it is', async () => {
  const { desk } = open()
  let sent = 0
  const body = new ReadableStream({ pull(c) { sent += 65536; c.enqueue(new Uint8Array(65536).fill(32)); if (sent > 60e6) c.close() } })
  const r = await desk.api(new Request('http://x/api/store', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body, duplex: 'half' } as RequestInit), '1.1.1.1')
  expect(r.status).toBe(413)
  expect(sent).toBeLessThan(1e6)
})

test('a day has an end, for one address and for everybody', async () => {
  const { ask } = open({ addressWrites: 5, dayWrites: 8, addressRows: 6 })
  const add = async (from: string) => (await ask({ world: 'kolam', op: 'append', list: 'strokes', value: 1 }, from)).status
  const got: number[] = []
  for (let i = 0; i < 6; i++) got.push(await add('a'))
  expect(got).toEqual([200, 200, 200, 200, 200, 429])
  for (let i = 0; i < 4; i++) got.push(await add('b'))
  expect(got.slice(6)).toEqual([200, 200, 200, 503])
  const list = async () => (await ask({ world: 'kolam', op: 'list', list: 'strokes' }, 'c')).status
  expect(await list()).toBe(200)
  expect(await list()).toBe(429)
})

test('one world cannot use up the room of the others', async () => {
  const { ask } = open({ worldDayBytes: 20_000 })
  const add = async (world: string, list: string) => (await ask({ world, op: 'append', list, value: 'x'.repeat(7000) })).status
  expect([await add('train', 'waves'), await add('train', 'waves'), await add('train', 'waves'), await add('kolam', 'strokes')]).toEqual([200, 200, 507, 200])
})

test('nothing arrives that throws when it is used as a number', () => {
  const v = clean(JSON.parse('{"f":{"valueOf":0,"toString":0,"a":1}}'), 100)
  expect(Number.isNaN(Number(v.f))).toBe(true)
  expect(v.f.a).toBe(1)
})

test('one household, however it writes its address', () => {
  expect(household('2001:db8::a:b:c:d')).toBe('2001:db8:0:0')
  expect(household('2001:0DB8:0000:0000:1:2:3:4')).toBe('2001:db8:0:0')
  expect(household('2001:db8:1:2::1')).toBe('2001:db8:1:2')
  expect(household('::1')).toBe('0:0:0:0')
  expect(household('10.0.0.1')).toBe('10.0.0.1')
  expect(household('::ffff:10.0.0.1')).toBe('::ffff:10.0.0.1')
})

test('more sockets do not make more room, and rooms are only for worlds', () => {
  const { desk, store, all } = open({ keepMessages: false })
  const hub = roomHub(store, all, 15, (w) => w === 'kolam')
  hub.attach(() => {})
  let heard = 0
  const wires: (Wire & { closed: number })[] = []
  const enter = (world: string) => {
    const entry = desk.enter('9.9.9.9', wires.length)
    if (!entry) return null
    const w = { data: socketData(entry), closed: 0, send() {}, close(code: number) { w.closed = code }, subscribe() {}, unsubscribe() {}, publish() { heard++ } }
    hub.message(w, JSON.stringify({ t: 'hello', world, secret: secretFor(wires.length + 1) }))
    wires.push(w)
    return w
  }
  expect(enter('elsewhere')!.closed).toBe(1008)
  for (let i = 0; i < 20; i++) enter('kolam')
  for (const w of wires.slice(1)) for (let i = 0; i < 40; i++) hub.message(w, '{"t":"m","m":1,"keep":true}')
  // 20 sockets could say 800 things at once. One address may say about a hundred.
  expect(heard).toBeGreaterThan(90)
  expect(heard).toBeLessThan(130)
  expect(store.readLog('kolam', 'r1')).toHaveLength(0)
  let more = 0
  while (enter('kolam')) more++
  expect(more).toBeLessThan(20)
  for (const w of wires) { hub.close(w); w.data.left() }
  hub.stop()
})

test('large values are read a few at a time', () => {
  const s = openStore(':memory:', { limits: { replyBytes: 500_000 } })
  for (let i = 0; i < 120; i++) s.append('w', 'l', JSON.stringify(i % 2 ? 'x'.repeat(20_000) : i), 'me')
  const newest = s.list('w', 'l', { limit: 1000 })
  expect(newest.length).toBeGreaterThan(40)
  expect(newest.length).toBeLessThan(60)
  expect(newest.at(-1)!.id).toBe(120)
  const small = openStore(':memory:')
  for (let i = 0; i < 180; i++) small.append('w', 'l', String(i), 'me')
  expect(small.list('w', 'l', { limit: 130 }).map((e) => e.value)).toEqual(Array.from({ length: 130 }, (_, i) => i + 50))
  expect(small.list('w', 'l', { since: 10, limit: 130 }).map((e) => e.value)).toEqual(Array.from({ length: 130 }, (_, i) => i + 10))
  expect(small.list('w', 'l', { before: 100, limit: 70 }).map((e) => e.value)).toEqual(Array.from({ length: 70 }, (_, i) => i + 29))
  s.close(); small.close()
})

test('sheets of the pad come off in order', () => {
  let now = 1e12
  const list: { at: number; value: { n: number } }[] = []
  const tear = (n: unknown) => { const ok = shelves.follows('penpad', 'torn', { n }, () => list.at(-1), now); if (ok) list.push({ at: now, value: { n: n as number } }); return ok }
  expect(tear(9)).toBe(false)
  for (let n = 0; n < 40; n++) { now += 30_000; expect(tear(n)).toBe(true); expect(tear(n)).toBe(false) }
  for (const n of [null, 'x', -1, 0, 39, 40.5, 1e9]) { now += 30_000; expect(tear(n)).toBe(false) }
  now = list.at(-1)!.at + 5000
  expect(tear(40)).toBe(false)
  now += 30_000
  expect(tear(41)).toBe(true)
  expect(shelves.follows('train', 'waves', {}, () => { throw new Error('never asked') })).toBe(true)
  expect([shelves.room('penpad', 'append', 'sheet399'), shelves.room('penpad', 'append', 'sheet400'), shelves.room('penpad', 'append', 'sheet07')]).toEqual([24 * 1024, 0, 0])
})
