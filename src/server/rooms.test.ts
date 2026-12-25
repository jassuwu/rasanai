import { afterAll, describe, expect, test } from 'bun:test'
import { publicId } from './clean.ts'
import { boot, raw, secretFor, until } from './testkit.ts'

const apps: ReturnType<typeof boot>[] = []
const server = (o: Parameters<typeof boot>[0] = {}) => {
  const app = boot(o)
  apps.push(app)
  return app
}
afterAll(() => Promise.all(apps.map((a) => a.stop())))

describe('assignment', () => {
  test('fills the fullest room below cap, and opens a new one when full', async () => {
    const app = server()
    const rooms: string[] = []
    const clients: Awaited<ReturnType<typeof raw>>[] = []
    for (let i = 0; i < 5; i++) {
      const c = await raw(app.url, i + 1, { cap: 2 })
      clients.push(c)
      rooms.push(c.welcome().room)
    }
    expect(rooms).toEqual(['r1', 'r1', 'r2', 'r2', 'r3'])
    clients[0].ws.close()
    await until(() => app.counts().people === 4)
    // r1 and r3 both hold one; the next newcomer joins one of them rather than opening a room.
    expect(['r1', 'r3']).toContain((await raw(app.url, 9, { cap: 2 })).welcome().room)
  })

  test('private rooms are not auto-filled, refuse when full, and a stranger cannot raise the cap', async () => {
    const app = server()
    await raw(app.url, 1, { room: 'secret', auto: false, cap: 1 })
    expect((await raw(app.url, 2)).welcome().room).not.toBe('secret')
    const third = await raw(app.url, 3, { room: 'secret', auto: false, cap: 200 })
    expect(third.of('full')).toHaveLength(1)
  })

  test('the number of rooms is limited', async () => {
    const app = server({ limits: { rooms: 2 } })
    await raw(app.url, 1, { room: 'a', auto: false })
    await raw(app.url, 2, { room: 'b', auto: false })
    expect((await raw(app.url, 3, { room: 'c', auto: false })).of('full')).toHaveLength(1)
  })
})

describe('presence and messages', () => {
  test('ids come from the secret, deltas are coalesced and only sent on change', async () => {
    const app = server()
    const a = await raw(app.url, 1, { state: { x: 1 }, me: 'forged', id: 'forged' })
    const b = await raw(app.url, 2)
    const c = await raw(app.url, 3)
    expect(a.welcome().me).toBe(publicId(secretFor(1)))
    expect(b.welcome().peers).toEqual([{ id: a.welcome().me, state: { x: 1 }, joined: expect.any(Number) }])
    a.send({ t: 's', s: { x: 2 } })
    a.send({ t: 's', s: { x: 3 } })
    c.send({ t: 's', s: { y: 1 } })
    await until(() => b.of('d').length)
    await Bun.sleep(200)
    const merged = Object.assign({}, ...b.of('d').map((d) => d.s))
    expect(merged).toEqual({ [a.welcome().me]: { x: 3 }, [c.welcome().me]: { y: 1 } })
    expect(b.of('d').length).toBeLessThanOrEqual(2)
    const before = b.of('d').length
    a.send({ t: 's', s: { x: 3 } })
    await Bun.sleep(200)
    expect(b.of('d').length).toBe(before)
  })

  test('messages reach the others, kept ones are logged under the true sender', async () => {
    const app = server()
    const a = await raw(app.url, 1)
    const b = await raw(app.url, 2)
    a.send({ t: 'm', m: { hi: 1 }, from: 'forged', keep: true })
    await until(() => b.of('m').length)
    expect(b.of('m')[0].from).toBe(a.welcome().me)
    expect(a.of('m')).toHaveLength(0)
    b.send({ t: 'log', r: 1 })
    await until(() => b.of('log').length)
    expect(b.of('log')[0].entries).toEqual([{ id: 1, at: expect.any(Number), from: a.welcome().me, msg: { hi: 1 } }])
  })

  test('two tabs are one person, who leaves when the last tab goes', async () => {
    const app = server()
    const watcher = await raw(app.url, 1)
    const tab1 = await raw(app.url, 2)
    const tab2 = await raw(app.url, 2)
    expect(app.counts().people).toBe(2)
    tab1.ws.close()
    await Bun.sleep(100)
    expect(watcher.of('leave')).toHaveLength(0)
    tab2.ws.close()
    await until(() => watcher.of('leave').length)
  })

  test('a hidden tab gets no deltas and a full picture when it returns', async () => {
    const app = server()
    const a = await raw(app.url, 1)
    const b = await raw(app.url, 2)
    b.send({ t: 'hide', v: true })
    await Bun.sleep(50)
    a.send({ t: 's', s: { x: 5 } })
    await Bun.sleep(200)
    expect(b.of('d')).toHaveLength(0)
    b.send({ t: 'hide', v: false })
    await until(() => b.of('sync').length)
    expect(b.of('sync')[0].peers[0].state).toEqual({ x: 5 })
  })

  test('hostile input is cut down or ignored', async () => {
    const app = server()
    const a = await raw(app.url, 1)
    const b = await raw(app.url, 2)
    a.send('nonsense')
    a.send('null')
    a.send('[1]')
    a.send('{"t":"s","s":{"__proto__":{"polluted":1},"name":"' + 'n'.repeat(2000) + '"}}')
    a.send({ t: 's', s: { huge: Array(5000).fill(1) } })
    await until(() => b.of('d').length)
    const patch = b.of('d')[0].s[a.welcome().me]
    expect(Object.keys(patch)).toEqual(['name'])
    expect(patch.name).toHaveLength(500)
    expect(({} as any).polluted).toBeUndefined()
    a.send('x'.repeat(40_000))
    await until(() => a.closed())
    await until(() => app.counts().people === 1)
  })
})

describe('rate limits', () => {
  test('a flood is dropped and then disconnected', async () => {
    const app = server()
    const a = await raw(app.url, 1)
    const b = await raw(app.url, 2)
    for (let i = 0; i < 600; i++) a.send({ t: 'm', m: i })
    await until(() => a.closed())
    expect(a.closed()).toBe(1008)
    expect(b.of('m').length).toBeGreaterThan(20)
    expect(b.of('m').length).toBeLessThan(60)
  })

  test('large messages are limited by bytes', async () => {
    const app = server()
    const a = await raw(app.url, 1)
    const b = await raw(app.url, 2)
    for (let i = 0; i < 20; i++) a.send({ t: 'm', m: Array(3000).fill(123456) })
    await Bun.sleep(300)
    expect(b.of('m').length).toBeLessThanOrEqual(10)
  })

  test('one address cannot hold every socket or hammer the store', async () => {
    const app = server({ exemptLoopback: false, limits: { connectionsPerAddress: 3 } })
    for (let i = 0; i < 3; i++) await raw(app.url, i + 1)
    await expect(raw(app.url, 9)).rejects.toThrow('refused')
    const put = () => fetch(app.url + '/api/store', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ world: 'test', secret: secretFor(1), op: 'put', key: 'k', value: 1 }) })
    const codes = await Promise.all(Array.from({ length: 90 }, () => put().then((r) => r.status)))
    expect(codes.filter((c) => c === 429).length).toBeGreaterThan(10)
  })

  test('in production only our own pages may connect or write', async () => {
    const app = server({ production: true })
    await expect(raw(app.url, 1, {}, { Origin: 'https://evil.example' })).rejects.toThrow('refused')
    await raw(app.url, 1, {}, { Origin: app.url })
    const post = (origin?: string) => fetch(app.url + '/api/store', { method: 'POST', headers: { 'Content-Type': 'application/json', ...(origin && { Origin: origin }) }, body: JSON.stringify({ world: 'test', secret: secretFor(1), op: 'get', key: 'k' }) })
    expect((await post('https://evil.example')).status).toBe(403)
    expect((await post()).status).toBe(403)
    expect((await post(app.url)).status).toBe(200)
  })

  test('health and room counts carry numbers only', async () => {
    const app = server()
    await raw(app.url, 1)
    expect((await (await fetch(app.url + '/api/health')).json()).ok).toBe(true)
    expect(await (await fetch(app.url + '/api/rooms')).json()).toEqual({ rooms: 1, people: 1, worlds: { test: { rooms: 1, people: 1 } } })
  })
})
