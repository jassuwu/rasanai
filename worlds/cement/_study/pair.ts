import type { Page } from 'playwright'
import type { Shot } from '../../../tools/shot'
import { trace } from './kit.ts'
import { awake } from './third.ts'
/** Two visitors in one slab, then one with no network: --size 960x600 --query "hour=12.6&day=2027-01-20&lab=1" */
const sum = (p: Page) => p.evaluate(() => { const b = new Uint8Array((window as any).__test.slab().H.buffer); let h = 2166136261; for (let i = 0; i < b.length; i++) h = Math.imul(h ^ b[i], 16777619); return h >>> 0 })
const live = (p: Page) => p.waitForFunction(() => (window as any).__stage?.ready, null, { timeout: 200e3 })
const hush = (p: Page, seconds: number) => p.waitForTimeout(seconds * 1000)
export default async (s: Shot) => {
  await awake(s); await s.begin(); await s.wait(3)
  const empty = await sum(s.page)
  const url = `${s.base}/worlds/cement/?hour=12.6&day=2027-01-20&lab=1&clock=fixed&q=0.4`
  // A browser of their own: two tabs of one browser are one person.
  const theirs = await s.page.context().browser()!.newContext(), b = await theirs.newPage()
  const wrong: string[] = []
  b.on('pageerror', (e) => wrong.push(String(e))); b.on('console', (m) => { if (m.type() === 'error') wrong.push(m.text().slice(0, 200)) })
  await b.setViewportSize({ width: 480, height: 300 })
  await b.goto(url); await live(b)
  await s.page.bringToFront()
  await trace(s, [[500, 640], [560, 520], [620, 640], [680, 520]], 1.4)
  await hush(b, 3)
  s.log('one writes: changed', (await sum(s.page)) !== empty, 'same for both', (await sum(s.page)) === (await sum(b)))
  // The second one writes with a real pointer of their own.
  await b.bringToFront()
  await b.evaluate(() => (window as any).__stage.begin?.()); await b.waitForFunction(() => (window as any).__test.r.kneel > 0.95 && (window as any).__test.r.away === 0, null, { timeout: 120e3 })
  await b.waitForTimeout(1500); await b.mouse.move(250, 160, { steps: 5 }); await b.waitForTimeout(500); await b.mouse.down(); await b.waitForTimeout(600); await b.mouse.move(300, 175, { steps: 14 }); await b.waitForTimeout(300)
  await s.page.bringToFront(); await s.snap('their-stick')
  await b.bringToFront(); await b.mouse.up(); await b.waitForTimeout(1500)
  await s.page.bringToFront(); await s.wait(1.2); await s.snap('both')
  const [x, y] = [await sum(s.page), await sum(b)]
  s.log('both write: same', x === y, 'others seen', await s.eval(() => (window as any).__test.live.others), 'note', await s.page.locator('.note').first().textContent().catch(() => '?'))
  await b.reload(); await live(b); await b.waitForTimeout(1500)
  s.log('after a reload: same', (await sum(b)) === x)
  await theirs.close()
  // Nobody answers, and the visitor asked for less motion.
  const c = await s.page.context().newPage()
  c.on('pageerror', (e) => wrong.push('alone ' + e)); c.on('console', (m) => { if (m.type() === 'error') wrong.push('alone ' + m.text().slice(0, 200)) })
  await c.setViewportSize({ width: 480, height: 300 }); await c.emulateMedia({ reducedMotion: 'reduce' })
  await c.routeWebSocket(/.*/, (w) => { void w.close() })
  await c.goto(`${s.base}/worlds/cement/?q=0.4`); await live(c)
  // A plain visit has no handle on the slab, so this one is judged by its picture.
  await c.locator('.enter').click(); await c.waitForTimeout(6000)
  const box = { x: 170, y: 100, width: 150, height: 110 }, shot = async () => (await c.screenshot({ clip: box, path: new URL('../../../.shots/cement/pair/alone.png', import.meta.url).pathname })).length
  await c.mouse.move(200, 160, { steps: 4 }); await c.waitForTimeout(2500); const before = await shot()
  await c.mouse.down(); await c.waitForTimeout(700); await c.mouse.move(290, 170, { steps: 14 }); await c.waitForTimeout(400); await c.mouse.up(); await c.waitForTimeout(600)
  s.log('no network: bytes of the picture before and after a line', before, await shot())
  await c.close()
  s.log('errors', JSON.stringify(wrong))
}
