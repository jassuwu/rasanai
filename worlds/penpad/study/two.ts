import type { Shot } from '../../../tools/shot'
import { loops, penman } from '../shot'
/** Two people at one pad: the second one writes, the first one watches. */
export default async (s: Shot) => {
  await s.begin()
  const me = await penman(s)
  await me.held('ball-blue')
  // the first one holds still while the second walks in, or neither gets enough of the machine
  await s.eval(`(() => { const real = requestAnimationFrame.bind(window); let kept = [], still = true
    window.requestAnimationFrame = (f) => { if (still) { kept.push(f); return 0 } return real(f) }
    window.__go = () => { still = false; kept.forEach((f) => real(f)) } })()`)
  const other = await (await s.page.context().browser()!.newContext({ viewport: { width: 600, height: 400 } })).newPage()
  other.on('pageerror', (e) => s.log('other threw', e.message))
  await other.goto(s.page.url().replace('q=1', 'q=0'), { waitUntil: 'commit' })
  await other.waitForFunction(() => (window as any).__stage?.ready, null, { timeout: 170e3 })
  await other.evaluate(() => (window as any).__stage.begin())
  const time = () => other.evaluate(() => (window as any).__stage.time) as Promise<number>
  const them = await penman({
    ...s, page: other, eval: (f: any) => other.evaluate(f) as any,
    async wait(t: number) { const end = (await time()) + t; await other.waitForFunction((x) => (window as any).__stage.time >= x, end, { polling: 'raf', timeout: 90e3 }) },
    async move(x: number, y: number) { await other.mouse.move(x * 600, y * 400) }, down: () => other.mouse.down(), up: () => other.mouse.up(),
  } as Shot)
  await them.held('ball-blue')
  await them.pick('felt-green')
  await s.eval('window.__go()')
  await me.aim(60, 150)
  await them.draw(loops(110, 80, 10, 5), 3, { 'watching 1': 0.3, 'watching 2': 0.6 })
  await s.wait(0.8); await s.snap('done')
  s.log('peers', await s.eval('window.__test.crowd.count'), 'lines', await s.eval('window.__test.pages.known(0).length'))
  await other.keyboard.press('Escape')
  await other.close(); await s.wait(0.6); await s.snap('gone')
}
