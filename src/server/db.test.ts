import { afterAll, expect, test } from 'bun:test'
import { rmSync, mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { openStore } from './sqlite.ts'
import { boot, secretFor } from './testkit.ts'

const dir = mkdtempSync(join(tmpdir(), 'rooms-'))
afterAll(() => rmSync(dir, { recursive: true, force: true }))

const post = (url: string, n: number, body: Record<string, unknown>) =>
  fetch(url + '/api/store', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ world: 'test', secret: secretFor(n), ...body }) })

test('a hundred racing claims produce exactly one winner, which survives a restart', async () => {
  const db = join(dir, 'race.sqlite')
  const app = boot({ db })
  const results = await Promise.all(Array.from({ length: 100 }, (_, i) => post(app.url, i + 1, { op: 'claim', key: 'today', value: i }).then((r) => r.json())))
  const winners = results.filter((r) => r.won)
  expect(winners).toHaveLength(1)
  expect(new Set(results.map((r) => r.value))).toEqual(new Set([winners[0].value]))
  await app.stop()
  const again = boot({ db })
  expect(await (await post(again.url, 1, { op: 'get', key: 'today' })).json()).toEqual({ value: winners[0].value })
  await again.stop()
})

test('two processes on one file still give one winner', () => {
  const db = join(dir, 'two.sqlite')
  const a = openStore(db)
  const b = openStore(db)
  expect([a.claim('w', 'k', '1', 'a').won, b.claim('w', 'k', '2', 'b').won]).toEqual([true, false])
  a.close()
  b.close()
})

test('only the claimer may rewrite a claimed key', async () => {
  const app = boot()
  await post(app.url, 1, { op: 'claim', key: 'bench', value: 'a' })
  expect((await post(app.url, 2, { op: 'put', key: 'bench', value: 'b' })).status).toBe(403)
  expect((await post(app.url, 1, { op: 'put', key: 'bench', value: 'c' })).status).toBe(200)
  expect(await (await post(app.url, 2, { op: 'get', key: 'bench' })).json()).toEqual({ value: 'c' })
  await app.stop()
})

test('lists and logs are pruned, paged and returned oldest first', () => {
  const s = openStore(':memory:', { limits: { listLength: 5, logLength: 3 } })
  for (let i = 1; i <= 12; i++) s.append('w', 'l', String(i), 'me')
  expect(s.list('w', 'l').map((e) => e.value)).toEqual([8, 9, 10, 11, 12])
  expect(s.list('w', 'l', { limit: 2 }).map((e) => e.value)).toEqual([11, 12])
  expect(s.list('w', 'l', { since: 8, limit: 2 }).map((e) => e.value)).toEqual([9, 10])
  expect(s.list('w', 'l', { before: 11, limit: 2 }).map((e) => e.value)).toEqual([9, 10])
  for (let i = 1; i <= 9; i++) s.log('w', 'r1', String(i), 'me')
  expect(s.readLog('w', 'r1').map((e) => e.msg)).toEqual([7, 8, 9])
  s.close()
})

test('quotas: keys, lists, worlds, log lists, reply size', () => {
  const s = openStore(':memory:', { worlds: ['real'], limits: { storeKeys: 2, storeLists: 1, extraWorlds: 1, logLists: 2, replyBytes: 25 } })
  s.put('junk', 'a', '1', 'me')
  s.put('junk', 'b', '1', 'me')
  s.put('junk', 'a', '2', 'me')
  expect(() => s.put('junk', 'c', '1', 'me')).toThrow('too many keys')
  s.append('junk', 'one', '1', 'me')
  expect(() => s.append('junk', 'two', '1', 'me')).toThrow('too many lists')
  expect(() => s.put('junk2', 'a', '1', 'me')).toThrow('too many worlds')
  s.put('real', 'a', '1', 'me')
  for (const room of ['r1', 'r2', 'r3']) s.log('real', room, '1', 'me')
  expect(s.readLog('real', 'r1')).toHaveLength(0)
  for (let i = 0; i < 5; i++) s.append('real', 'big', JSON.stringify('x'.repeat(10)), 'me')
  expect(s.list('real', 'big')).toHaveLength(2)
  s.close()
})

test('the store checks what it is given', async () => {
  const app = boot()
  expect((await post(app.url, 1, { op: 'put', key: 'k', value: 'x'.repeat(100) })).status).toBe(200)
  expect((await post(app.url, 1, { op: 'put', key: 'k', value: Array(60_000).fill(12345) })).status).toBe(413)
  expect((await post(app.url, 1, { op: 'put', key: '', value: 1 })).status).toBe(400)
  expect((await post(app.url, 1, { op: 'put', key: 'k' })).status).toBe(400)
  expect((await post(app.url, 1, { op: 'append', list: '@log:r1', value: 1 })).status).toBe(400)
  expect((await post(app.url, 1, { op: 'drop' })).status).toBe(400)
  const form = await fetch(app.url + '/api/store', { method: 'POST', body: '{}' })
  expect(form.status).toBe(415)
  await app.stop()
})
