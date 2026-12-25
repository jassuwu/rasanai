/**
 * Several real people in one lift, headless: `bun worlds/lift/_study/pair.ts [n] [part]`.
 * Each is a browser context of its own, so each is somebody else. Runs on the wall clock, small and cheap.
 */
import { mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { chromium, type Page } from 'playwright'
import { site } from '../../../tools/site.ts'

const root = resolve(import.meta.dirname, '../../..')
const n = Number(process.argv[2] ?? 2)
const part = process.argv[3] ?? 'all'
const out = join(root, '.shots/lift/pair')
mkdirSync(out, { recursive: true })
const locks = join(root, '.shots/.slots')
const busy = (dir: string) => { try { process.kill(Number(readFileSync(join(dir, 'pid'), 'utf8')), 0); return true } catch { return false } }
let slot = ''
while (!slot) {
  for (let i = 0; i < 5 && !slot; i++) {
    const dir = join(locks, String(i))
    try { mkdirSync(dir); writeFileSync(join(dir, 'pid'), String(process.pid)); slot = dir } catch {
      try { if (!busy(dir) && Date.now() - statSync(dir).mtimeMs > 3000) rmSync(dir, { recursive: true, force: true }) } catch {}
    }
  }
  if (!slot) await Bun.sleep(300 + Math.random() * 300)
}
process.on('exit', () => rmSync(slot, { recursive: true, force: true }))
setTimeout(() => { console.log('five minutes are up'); process.exit(124) }, 5 * 60e3).unref()
const base = await site()
const t0 = Date.now()
const say = (...x: unknown[]) => console.log(((Date.now() - t0) / 1000).toFixed(1) + 's', ...x)

const browser = await chromium.launch({ channel: 'chromium', headless: true, args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required', '--mute-audio', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows'] })
const room = 'test-' + Math.random().toString(36).slice(2, 8)
const problems = new Set<string>()
const pages: Page[] = []
async function person(i: number, floor: number) {
  const c = await browser.newContext({ viewport: { width: 640, height: 400 } })
  const p = await c.newPage()
  p.on('console', (m) => { if (m.type() === 'error' || (m.type() === 'warning' && !/powerPreference/.test(m.text()))) problems.add(`${i} ${m.type()}: ${m.text().slice(0, 300)}`) })
  p.on('pageerror', (e) => problems.add(`${i} threw: ${(e.stack ?? e.message).slice(0, 500)}`))
  await p.goto(`${base}/worlds/lift/?room=${room}&q=4&lock=1&floor=${floor}`, { waitUntil: 'commit' })
  await p.waitForFunction(() => (window as any).__stage?.ready && (window as any).__test, null, { timeout: 120e3 })
  return p
}
const state = (p: Page) => p.evaluate(() => {
  const t = (window as any).__test, d = t.net.doc
  return {
    me: t.net.me.slice(0, 4), host: t.net.hosting, on: t.net.online, now: Math.round(t.net.now), y: +t.w.y.toFixed(2), open: +t.w.open.toFixed(2), leg: d && `${d.leg.a}>${d.leg.b}`, legT: d?.leg.t,
    who: d?.who.map((r: any) => `${r.i.slice(0, 4)}${r.r ? '*' : ''}:${r.s}`).join(' '), at: t.all.map((b: any) => [b.id.slice(0, 4), +b.at.x.toFixed(2), +b.at.y.toFixed(2)]), near: Math.min(...t.all.flatMap((a: any, i: number) => t.all.slice(i + 1).filter((b: any) => a.inside && b.inside).map((b: any) => a.at.distanceTo(b.at)))),
    cert: d?.who.filter((r: any) => r.r && r.s === 1).length, look: t.me.regard.kind + ':' + t.me.regard.id.slice(0, 4), fps: 0,
  }
})
const inside = (p: Page, id: string) => p.waitForFunction((x) => { const t = (window as any).__test; const r = t.net.doc?.who.find((w: any) => w.i === x || (x === 'me' && w.i === t.net.me)); return r?.s === 1 && t.mine.at.y > 0.2 && t.mine.settled }, id, { timeout: 60e3 })

try {
  const floors = [4, 5, 6, 3, 8]
  pages.push(...(await Promise.all(Array.from({ length: n }, (_, i) => person(i, floors[i % 5])))))
  say('loaded')
  await pages[0].evaluate(() => (window as any).__stage.begin())
  await inside(pages[0], 'me')
  say('first is in', JSON.stringify(await state(pages[0])))
  for (let i = 1; i < n; i++) { await pages[i].evaluate(() => (window as any).__stage.begin()); await Bun.sleep(300) }
  await Promise.all(pages.slice(1).map((p) => inside(p, 'me')))
  say('all in')
  // agreement: the same trip at the same height at the same server time
  for (let k = 0; k < 3; k++) {
    const s = await Promise.all(pages.map(state))
    const drift = Math.max(...s.map((a) => Math.abs(a.y - s[0].y)))
    say('hosts', s.filter((x) => x.host).length, 'legs', [...new Set(s.map((x) => x.leg))].join('|'), 'height spread m', drift.toFixed(2), 'clock spread ms', Math.max(...s.map((x) => x.now)) - Math.min(...s.map((x) => x.now)), 'certificate', s.map((x) => x.cert).join(','), 'closest', s.map((x) => x.near.toFixed(2)).join(','))
    await Bun.sleep(1500)
  }
  await Promise.all(pages.map((p, i) => p.screenshot({ path: join(out, `in-${i}.png`) })))
  if (part === 'all' || part === 'eyes') {
    // both look for the other in the doors
    const find = (p: Page, id: string) => p.evaluate((x) => {
      const t = (window as any).__test, b = t.all.find((q: any) => q.id === x), c = t.me.eye
      return { b: b?.head.toArray(), c: c.toArray(), v: t.scene && null }
    }, id)
    const ids = await Promise.all(pages.map((p) => p.evaluate(() => (window as any).__test.net.me as string)))
    const aim = async (p: Page, id: string) => {
      for (let k = 0, on = 0; k < 40; k++) {
        const at = await p.evaluate((x) => {
          const t = (window as any).__test, st = (window as any).__stage.stage, b = t.all.find((q: any) => q.id === x)
          if (!b) return null
          const v = b.head.clone(); v.z = 2 * -0.045 - v.z
          v.project(st.camera)
          return [v.x * 0.5 + 0.5, 0.5 - v.y * 0.5, t.me.regard.kind, t.me.regard.id]
        }, id)
        if (!at) return false
        await p.mouse.move(Math.max(2, Math.min(638, (at[0] as number) * 640)), Math.max(2, Math.min(398, (at[1] as number) * 400)))
        await Bun.sleep(60)
        on = at[2] === 'who' && at[3] === id ? on + 1 : 0
        if (on > 12) return true
      }
      return false
    }
    void find
    await Promise.all(pages.slice(0, 2).map((p) => p.evaluate(() => { const t = (window as any).__test, m = t.me.meet, q = t.me.part; (window as any).__met = []; t.me.meet = (b: any) => { (window as any).__met.push('met ' + b.id.slice(0, 4) + ' at ' + Math.round(t.net.now)); m(b) }; t.me.part = () => { (window as any).__met.push('part at ' + Math.round(t.net.now)); q() } })))
    say('aim', await Promise.all([aim(pages[0], ids[1]), aim(pages[1], ids[0])]))
    let met = [false, false], away = [false, false]
    for (let k = 0; k < 40; k++) {
      const s = await Promise.all(pages.slice(0, 2).map((p) => p.evaluate(() => { const t = (window as any).__test; return [t.gaze.met !== '', false] })))
      s.forEach((x, i) => { met[i] ||= x[0]; if (x[1] && !away[i]) { away[i] = true; say('person', i, 'looked away') } })
      if (away[0] && away[1]) break
      if (k === 4) await Promise.all(pages.slice(0, 2).map((p, i) => p.screenshot({ path: join(out, `eyes-${i}.png`) })))
      await Bun.sleep(50)
    }
    say('met', met, 'looked away', away)
    for (const p of pages.slice(0, 2)) say(await p.evaluate(() => (window as any).__met.join(', ')))
    for (const p of pages.slice(0, 2)) say(await p.evaluate(() => { const t = (window as any).__test, me = t.mine, r = t.me.regard; return JSON.stringify({ sees: r.kind + ' ' + r.id.slice(0, 4), via: r.via, for: +r.for.toFixed(2), all: t.all.map((b: any) => [b.id.slice(0, 4), b.look.kind, (b.look.id ?? '').slice(0, 4), b === me ? '' : t.me.clear(b, t.all), b.head.toArray().map((x: number) => +x.toFixed(2))]) }) }))
  }
  if (part === 'all' || part === 'keep') {
    // the one keeping the lift walks out on everybody
    const before = await state(pages[0])
    say('closing the keeper', before.me, before.leg)
    await pages[0].context().close()
    const rest = pages.slice(1)
    for (let k = 0; k < 6; k++) {
      await Bun.sleep(1500)
      const s = await Promise.all(rest.map(state))
      say('hosts', s.filter((x) => x.host).length, s.map((x) => `${x.leg} open ${x.open} ${x.who} cert ${x.cert}`).join(' || '))
    }
  }
} catch (e) { say('BROKE', String(e).slice(0, 600)); try { say(JSON.stringify(await Promise.all(pages.map(state)))) } catch {} }
await browser.close()
if (problems.size) console.log([...problems].join('\n'))
process.exit(0)
