// Is a rooms server doing its job? bun tools/rooms-check.ts <url> <origin it knows>
// Writes only into the world "check" of that server, so give the server that name first (wrangler dev --var EXTRA:check).
import { raw, secretFor, until } from '../src/server/testkit.ts'

const [url, origin = url] = process.argv.slice(2)
const n = 0xabcdef00 + Math.floor(Math.random() * 1e6), world = process.env.WORLD ?? 'check'
let bad = 0
const ok = (what: string, is: boolean, more?: unknown) => { if (!is) bad++; console.log(is ? 'ok  ' : 'FAIL', what, is ? '' : JSON.stringify(more)) }
const post = async (who: number, body: object, from = origin) => {
  const r = await fetch(url + '/api/store', { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: from }, body: JSON.stringify({ world, secret: secretFor(who), ...body }) })
  return { status: r.status, allow: r.headers.get('access-control-allow-origin'), body: (await r.json().catch(() => null)) as any }
}
const head = { Origin: origin }

ok('health', (await (await fetch(url + '/api/health')).json() as any).ok)
const pre = await fetch(url + '/api/store', { method: 'OPTIONS', headers: { ...head, 'Access-Control-Request-Method': 'POST' } })
ok('preflight', pre.status === 204 && pre.headers.get('access-control-allow-origin') === origin, pre.status)
ok('a strange site is refused', (await post(n, { op: 'get', key: 'a' }, 'https://example.com')).status === 403)
ok('a strange site gets no socket', await raw(url, n, {}, { Origin: 'https://example.com' }).then(() => false, () => true))

const key = 'k' + n
const [a1, b1] = await Promise.all([post(n, { op: 'claim', key, value: { a: 1 } }), post(n + 1, { op: 'claim', key, value: { a: 2 } })])
ok('one claim wins', a1.body.won !== b1.body.won && a1.body.value.a === b1.body.value.a && a1.allow === origin, [a1, b1])
ok('nobody may put', (await post(n, { op: 'put', key, value: 3 })).status === 403)
ok('get', (await post(n, { op: 'get', key })).body.value.a === a1.body.value.a)
ok('names no world has', (await post(n, { world: 'cement', op: 'append', list: 'd1', value: 1 })).status === 403 && (await post(n, { world: 'nowhere', op: 'claim', key, value: 1 })).status === 403)
ok('a large value is refused', (await post(n, { op: 'append', list: key, value: 'x'.repeat(70_000) })).status === 413)
const ids: number[] = []
for (let i = 0; i < 4; i++) ids.push((await post(n, { op: 'append', list: key, value: 'ünï' + i })).body.id)
ok('lists', (await post(n, { op: 'list', list: key, since: ids[0], limit: 2 })).body.entries.map((e: any) => e.value).join() === 'ünï1,ünï2')
ok('newest of a list', (await post(n, { op: 'list', list: key, limit: 2 })).body.entries.map((e: any) => e.value).join() === 'ünï2,ünï3')

const room = 'x' + n
const a = await raw(url, n, { world, room, auto: false, state: { x: 1 } }, head), b = await raw(url, n + 1, { world, room, auto: false }, head)
ok('sees who is there', b.welcome().peers.length === 1 && b.welcome().peers[0].state.x === 1, b.welcome())
ok('told who came', !!(await until(() => a.of('join')[0])))
a.send({ t: 's', s: { x: 2 } }); a.send({ t: 's', s: { x: 3 } })
ok('state', (await until(() => b.of('d')[0])).s[a.welcome().me].x === 3, b.of('d'))
b.send({ t: 'm', m: { hi: 1 }, keep: true })
ok('message', (await until(() => a.of('m')[0])).m.hi === 1 && b.of('m').length === 0)
a.send({ t: 'log', r: 7 })
ok('nothing said is kept', (await until(() => a.of('log')[0])).entries.length === 0)
a.send({ t: 'ping', c: 5 })
ok('clock', Math.abs((await until(() => a.of('pong')[0])).now - Date.now()) < 5000)
b.ws.close()
ok('told who left', !!(await until(() => a.of('leave')[0])))
a.send('x'.repeat(40_000))
ok('too much is cut off', !!(await until(() => a.closed())))
console.log(bad ? `${bad} failed` : 'all good')
process.exit(bad ? 1 : 0)
