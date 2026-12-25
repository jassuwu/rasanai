import { afterAll, expect, test } from 'bun:test'
import { configure, join, smooth, store } from '../core/net.ts'
import { publicId } from './clean.ts'
import { boot, raw, secretFor, until } from './testkit.ts'

const secret = secretFor(7)
let app = boot()
const port = app.port
const url = app.url
afterAll(async () => {
  await app.stop()
  configure({})
})

test('works alone, joins when the server appears, reconnects and resends presence', async () => {
  await app.stop()
  configure({ url, secret })
  const room = join<{ x: number; y?: number }, string>('test', { hz: 30 })
  const seen: boolean[] = []
  room.on('online', (v) => seen.push(v))
  expect(room.me).toBe(publicId(secret))
  expect(room.online).toBe(false)
  room.set({ x: 1 })
  room.send('while alone', { keep: true })
  expect((await room.log()).map((e) => e.msg)).toEqual(['while alone'])
  const s = store('test')
  expect(await s.claim('k', 'mine')).toEqual({ won: true, value: 'mine' })
  expect(await s.claim('k', 'again')).toEqual({ won: false, value: 'mine' })
  await s.append('strokes', [1, 2])
  expect((await s.list('strokes')).map((e) => e.value)).toEqual([[1, 2]])

  app = boot({ port })
  await until(() => room.online, 10_000)
  const other = await raw(url, 2)
  const mine = () => other.welcome().peers.find((p: any) => p.id === room.me)
  expect(mine().state).toEqual({ x: 1 })
  await until(() => room.peers.size === 1)
  // The kept message written while alone arrives once there is a server.
  expect((await room.log()).map((e) => e.msg)).toEqual(['while alone'])

  room.set({ y: 2 })
  await until(() => other.of('d').some((d) => d.s[room.me]?.y === 2))

  await app.stop()
  await until(() => !room.online)
  room.set({ x: 9 })
  app = boot({ port })
  await until(() => room.online, 10_000)
  const late = await raw(url, 3)
  expect(late.welcome().peers.find((p: any) => p.id === room.me).state).toEqual({ x: 9, y: 2 })
  expect(seen).toEqual([true, false, true])
  await until(() => Math.abs(room.now() - Date.now()) < 50)
  room.leave()
}, 30_000)

test('peers, events, messages and the server store through the client', async () => {
  configure({ url, secret })
  const other = await raw(url, 2, { world: 'events', state: { p: [0, 0] } })
  const room = join<{ p: number[] }>('events')
  const events: string[] = []
  room.on('join', (p) => events.push('join ' + p.id))
  room.on('leave', (p) => events.push('leave ' + p.id))
  let heard: unknown
  room.on('msg', (m, from) => (heard = [m, from]))
  await until(() => room.online)
  const id = other.welcome().me
  const peer = room.peers.get(id)!
  expect(smooth(peer, 1 / 60).p).toEqual([0, 0])
  other.send({ t: 's', s: { p: [10, 0] } })
  await until(() => peer.state.p[0] === 10)
  const x = smooth(peer, 1 / 60).p[0]
  expect(x).toBeGreaterThan(0)
  expect(x).toBeLessThan(10)
  other.send({ t: 'm', m: 'hello' })
  await until(() => heard)
  expect(heard).toEqual(['hello', id])
  for (let i = 0; i < 45; i++) room.send(i)
  await until(() => other.of('m').length === 45)
  expect(other.ws.readyState).toBe(1)
  other.ws.close()
  await until(() => events.length === 2)
  expect(events).toEqual(['join ' + id, 'leave ' + id])

  const s = store('events')
  expect(await s.get('nothing')).toBeNull()
  await s.put('a', { n: 1 })
  expect(await s.get('a')).toEqual({ n: 1 })
  expect(await s.claim('c', 1)).toEqual({ won: true, value: 1 })
  expect(await s.append('l', 'x')).toBeGreaterThan(0)
  expect((await s.list('l'))[0]).toMatchObject({ from: room.me, value: 'x' })
  room.leave()
}, 20_000)
