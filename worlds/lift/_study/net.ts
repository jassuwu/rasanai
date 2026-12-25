/**
 * Four people in one lift with no pictures: `bun worlds/lift/_study/net.ts`. Each is a process of its own talking to a
 * real rooms server. They get in, press, hold the door; then the one keeping the lift is killed outright.
 */
import { mock } from 'bun:test'
import { site } from '../../../tools/site.ts'
const me = process.argv[2]
if (me === undefined) {
  const base = await site()
  const room = 'test-' + Math.random().toString(36).slice(2, 8)
  const t0 = Date.now(), n = 4
  type Row = { p: number; t: number; y: number; open: number; host: boolean; leg: string; who: string; reals: number; v: number; close: number }
  const rows: Row[] = [], said: string[] = []
  const kids = Array.from({ length: n }, (_, i) => Bun.spawn(['bun', import.meta.path, String(i), room, String([0, 7000, 9000, 15000][i]), base], { stdout: 'pipe', stderr: 'pipe' }))
  kids.forEach(async (k, i) => { let rest = ''; for await (const c of k.stdout) { rest += new TextDecoder().decode(c); const l = rest.split('\n'); rest = l.pop()!; for (const x of l) x[0] === '{' ? rows.push({ p: i, ...JSON.parse(x) }) : said.push(i + ' ' + x) } })
  kids.forEach(async (k, i) => { const e = await new Response(k.stderr).text(); if (e.trim()) said.push(i + ' err ' + e.slice(0, 600)) })
  await Bun.sleep(36_000)
  const killed = Date.now()
  kids[0].kill(9)
  await Bun.sleep(16_000)
  for (const k of kids.slice(1)) k.kill()
  await Bun.sleep(200)
  // rows are stamped on the same quarter seconds of server time, so they can be laid on top of each other
  const by = new Map<number, Row[]>()
  for (const r of rows) by.set(r.t, [...(by.get(r.t) ?? []), r])
  let worstY = 0, worstDoor = 0, two = 0, none = 0, all4 = 0, split = 0, after = 0
  const gapAt: string[] = []
  for (const [t, r] of [...by].sort((a, b) => a[0] - b[0])) {
    if (r.length < 2) continue
    const hosts = r.filter((x) => x.host).length
    if (hosts > 1) two++
    if (hosts === 0) none++
    const same = new Set(r.map((x) => x.leg)).size === 1
    if (!same) { split++; continue }
    const dy = Math.max(...r.map((x) => x.y)) - Math.min(...r.map((x) => x.y)), dd = Math.max(...r.map((x) => x.open)) - Math.min(...r.map((x) => x.open))
    if (dy > worstY) { worstY = dy; gapAt.push(`${t}: ${dy.toFixed(3)}m`) }
    worstDoor = Math.max(worstDoor, dd)
    if (r.length === 4 && r.every((x) => x.reals === 4)) all4++
    if (t * 250 > killed && r.every((x) => x.reals === 3)) after++
  }
  let was = ''
  for (const [t, r] of [...by].sort((a, b) => a[0] - b[0])) {
    const line = r.sort((a, b) => a.p - b.p).map((x) => `${x.p}${x.host ? 'K' : ''}(${x.reals}) ${x.leg.split('@')[0]}#${x.leg.slice(-5)}`).join('  ')
    if (line !== was) said.push(((t * 250 - t0) / 1000).toFixed(2).padStart(6) + '  ' + line)
    was = line
  }
  const last = rows.filter((x) => x.p === 1).slice(-1)[0]
  console.log({ samples: by.size, worstHeight: worstY.toFixed(3), worstDoor: worstDoor.toFixed(2), differentTrip: split, twoKeepers: two, noKeeper: none, allFourAgreeOnFour: all4, threeLeftAgree: after, took: ((Date.now() - t0) / 1000).toFixed(0) + 's' })
  console.log('last', JSON.stringify(last), '\nkeepers', [...new Set(rows.filter((x) => x.host).map((x) => x.p))].join('>'), gapAt.slice(-3).join(', '))
  const lag = said.filter((x) => x.includes('heard after')).map((x) => Number(x.match(/after (-?\d+)/)![1])).sort((a, b) => a - b)
  console.log('news lag ms: median', lag[lag.length >> 1], 'p90', lag[Math.floor(lag.length * 0.9)], 'worst', lag.at(-1), 'of', lag.length)
  console.log(said.slice(0, 120).join('\n'))
  process.exit(0)
}

const room = process.argv[3], delay = Number(process.argv[4])
;(globalThis as any).location = { search: `?room=${room}`, protocol: 'http:', origin: process.argv[5] }
mock.module('@core/stage', () => ({ fixedClock: false, stage: null, reducedMotion: false, coarse: false }))
const { configure } = await import('@core/net')
configure({ url: process.argv[5], secret: Array.from({ length: 32 }, () => Math.floor(Math.random() * 16).toString(16)).join('') })
const { link } = await import('../link.ts')
const { doorAt, feel } = await import('../motion.ts')
const net = link({ time: 0 } as any, { who: ['nila', 'dev', 'kabir'][Number(me) % 3], bodies: ['nila', 'dev', 'kabir'], enough: 2, rnd: Math.random, heard() {} })
const f = {} as any
let seen = 0, worstGap = 0
let last = performance.now(), mark = 0, begun = false, press = 0
const t0 = last
setInterval(() => {
  const t = performance.now(), dt = Math.min(0.1, (t - last) / 1000)
  worstGap = Math.max(worstGap, t - last)
  last = t
  if (!begun && t - t0 > delay) { begun = true; net.start([4, 5, 6, 3][Number(me)]) }
  net.update(dt)
  const d = net.doc
  if (!d) return
  if (d.v !== seen) { seen = d.v; if (!net.hosting) console.log(`heard after ${Math.round(net.now - d.v)} ms, own stall ${Math.round(worstGap)} ms`); worstGap = 0 }
  feel(d.leg, net.now, f)
  const k = Math.floor(net.now / 250)
  const mineIn = d.who.find((r) => r.i === net.me)?.s === 1
  if (mineIn && t > press) { press = t + 5000 + Math.random() * 4000; const n = Math.floor(Math.random() * 9); net.send(Math.random() < 0.6 ? { k: 'press', f: n } : { k: 'hold' }) }
  if (k === mark) return
  mark = k
  const at = k * 250
  feel(d.leg, at, f)
  console.log(JSON.stringify({ t: k, y: +f.y.toFixed(4), open: +doorAt(d.door, at).toFixed(3), host: net.hosting, leg: `${d.leg.a}>${d.leg.b}@${d.leg.t}`, reals: d.who.filter((r) => r.r).length, v: d.v, who: d.who.map((r) => r.i.slice(0, 4) + ':' + r.s).join(' ') }))
}, 1000 / 60)
