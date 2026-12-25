import { afterAll, expect, test } from 'bun:test'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { boot } from './testkit.ts'

const dist = mkdtempSync(join(tmpdir(), 'dist-'))
mkdirSync(join(dist, 'assets'))
mkdirSync(join(dist, 'worlds/lift'), { recursive: true })
writeFileSync(join(dist, 'index.html'), '<p>hub</p>')
writeFileSync(join(dist, 'worlds/lift/index.html'), '<p>lift</p>')
writeFileSync(join(dist, 'assets/a-1234.js'), 'export {}')
writeFileSync(join(dist, 'hum.mp3'), '0123456789')

const asked: string[] = []
const app = boot({
  dist,
  fetcher: async (url) => {
    asked.push(url)
    const lats = new URL(url).searchParams.get('latitude')!.split(',')
    const all = lats.map((_, i) => ({ current: { rain: i === 0 ? 1.24 : 0, showers: 0, weather_code: i === 0 ? 61 : 0 } }))
    return Response.json(all.length === 1 ? all[0] : all)
  },
})
afterAll(async () => {
  await app.stop()
  rmSync(dist, { recursive: true, force: true })
})
const get = (path: string, headers: Record<string, string> = {}) => fetch(app.url + path, { headers, redirect: 'manual' })

test('static files have types and caching, and stay inside dist', async () => {
  expect(await (await get('/')).text()).toBe('<p>hub</p>')
  expect((await get('/worlds/lift')).headers.get('location')).toBe('/worlds/lift/')
  expect(await (await get('/worlds/lift/')).text()).toBe('<p>lift</p>')
  const js = await get('/assets/a-1234.js')
  expect(js.headers.get('content-type')).toStartWith('text/javascript')
  expect(js.headers.get('cache-control')).toContain('immutable')
  expect((await get('/assets/a-1234.js', { 'If-None-Match': js.headers.get('etag')! })).status).toBe(304)
  for (const path of ['/..%2f..%2fetc%2fpasswd', '/%2e%2e/secret', '/.env', '/nope', '/%00']) expect((await get(path)).status).toBe(404)
})

test('audio can be read in ranges', async () => {
  const part = async (range: string) => {
    const r = await get('/hum.mp3', { Range: range })
    return [r.status, r.headers.get('content-range'), await r.text()]
  }
  expect((await get('/hum.mp3')).headers.get('content-type')).toBe('audio/mpeg')
  expect(await part('bytes=2-4')).toEqual([206, 'bytes 2-4/10', '234'])
  expect(await part('bytes=7-')).toEqual([206, 'bytes 7-9/10', '789'])
  expect(await part('bytes=-3')).toEqual([206, 'bytes 7-9/10', '789'])
  expect((await part('bytes=20-'))[0]).toBe(416)
})

test('rain rounds before asking and caches', async () => {
  const a = await (await get('/api/rain?lat=13.0827&lon=80.2707')).json()
  expect(a).toEqual({ raining: true, mm: 1.2, place: 'chennai, india' })
  await get('/api/rain?lat=13.0901&lon=80.2903')
  expect(asked).toHaveLength(1)
  expect(asked[0]).toContain('latitude=13.1&longitude=80.3&')
  expect((await get('/api/rain?lat=999&lon=0')).status).toBe(400)
  expect((await get('/api/rain')).status).toBe(400)
  expect((await (await get('/api/rain/somewhere')).json()).place).toBe('bergen, norway')
  await get('/api/rain/somewhere')
  expect(asked).toHaveLength(2)
})
