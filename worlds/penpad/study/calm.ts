import type { Shot } from '../../../tools/shot'
import { loops, penman } from '../shot'
/** With reduced motion asked for: the same things, without the swinging about. The bell gets rung on the way. */
export default async (s: Shot) => {
  await s.page.emulateMedia({ reducedMotion: 'reduce' })
  await s.page.reload({ waitUntil: 'commit' })
  await s.page.waitForFunction(() => (window as any).__stage?.ready, null, { timeout: 60e3 })
  s.log('asks for less motion:', await s.eval(`matchMedia('(prefers-reduced-motion: reduce)').matches`))
  await s.begin()
  const me = await penman(s)
  await me.held('ball-blue')
  await me.draw(loops(112, 80, 8.5, 4.6), 1.8); await s.snap('written')
  const eye = async () => s.eval<number[]>('window.__stage.stage.camera.position.toArray()')
  const a = await eye(); await s.wait(1.2); const b = await eye()
  s.log('the head drifts', (Math.hypot(...a.map((x, i) => x - b[i])) * 1000).toFixed(2), 'mm in 1.2 s')
  const bell = () => s.eval<[number, number]>(`(() => { const v = window.__test.shop.bell.root.position.clone().setY(0.03).project(window.__stage.stage.camera); return [(v.x + 1) / 2, (1 - v.y) / 2] })()`)
  for (const t of [0.4, 0.2, 0.1]) { await s.move(...(await bell()), t); await s.wait(t) }
  await s.snap('over the bell'); await s.down()
  await s.page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(r)))))
  s.log('bell pressed', await s.eval('window.__test.shop.bell.button.position.y * 1000'), 'mm'); await s.snap('ding'); await s.up()
  await me.pick('lead'); await me.aim(6, 183); await s.down(); await s.move(...(await me.at(110, -60)), 0.6); await s.up(); await s.wait(0.6); await s.snap('sheet over')
}
