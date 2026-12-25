import type { Page } from 'playwright'
import type { Shot } from '../../../tools/shot'
/** A plain visit with no switches, on the empty server this run brings: write, reload, is it still there. --size 960x600 */
const enter = async (p: Page) => {
  await p.waitForFunction(() => (window as any).__stage?.ready, null, { timeout: 120e3 })
  await p.locator('.enter').click(); await p.waitForTimeout(6500)
}
export default async (s: Shot) => {
  const p = await s.page.context().newPage(), wrong: string[] = [], dir = new URL('../../../.shots/cement/real/', import.meta.url).pathname
  p.on('pageerror', (e) => wrong.push(String(e))); p.on('console', (m) => { if (m.type() === 'error') wrong.push(m.text().slice(0, 200)) })
  await s.page.goto('about:blank')
  await p.goto(`${s.base}/worlds/cement/?q=0.6`); await enter(p)
  s.log('handle on the slab', await p.evaluate(() => typeof (window as any).__test))
  await p.mouse.move(420, 300, { steps: 8 }); await p.waitForTimeout(500); await p.mouse.down(); await p.waitForTimeout(400)
  await p.mouse.move(520, 240, { steps: 20 }); await p.mouse.move(580, 330, { steps: 20 }); await p.waitForTimeout(400); await p.mouse.up()
  await p.mouse.move(760, 440, { steps: 8 }); await p.waitForTimeout(1500); await p.screenshot({ path: dir + '1-wrote.png' })
  await p.reload(); await enter(p); await p.mouse.move(760, 440, { steps: 4 }); await p.waitForTimeout(1200); await p.screenshot({ path: dir + '2-again.png' })
  s.log('errors', JSON.stringify(wrong))
}
