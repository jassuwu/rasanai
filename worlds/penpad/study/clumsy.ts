import type { Shot } from '../../../tools/shot'
import { penman, zigzag } from '../shot'
/** Somebody in a hurry who clicks everything twice. Whatever they do, at the end a pen still has to write. */
export default async (s: Shot) => {
  const state = async (when: string) => s.log(when, await s.eval(`(() => { const t = window.__test; return JSON.stringify({ holding: t.holding, sheet: t.sheet, lie: t.pad.lie, lines: t.pages.known(t.sheet).length, out: t.rack.pens.filter((p) => p.state === 'out').length }) })()`))
  await s.begin()
  // at once, before the hand has come in
  for (let i = 0; i < 6; i++) { await s.move(0.3 + i * 0.08, 0.5, 0.05); await s.down(); await s.up() }
  await s.page.waitForFunction(() => (window as any).__test?.holding, null, { timeout: 60e3 }); await state('hammered on the way in')
  const me = await penman(s)
  for (const id of ['felt-green', 'marker-pink', 'gel-black', 'lead', 'nib-blue']) { await s.eval(`void window.__test.swap('${id}')`); await s.wait(0.09) }
  await s.wait(1.4); await state('five pens in half a second')
  await me.held('nib-blue'); await s.wait(0.2); await me.draw(zigzag(60, 60, 80, 40, 40), 0.35)
  await me.aim(100, 100); await s.down(); await s.move(0.99, 0.99, 0.15); await s.up(); await state('ran off the page')
  await me.aim(90, 90); await s.down(); await s.move(0.5, 0.5, 0.1); await s.eval(`void window.dispatchEvent(new Event('blur'))`); await s.move(0.6, 0.5, 0.1); await s.up(); await state('window lost mid line')
  await s.page.mouse.click(400, 300, { button: 'right' }); await s.page.mouse.dblclick(420, 310)
  for (let i = 0; i < 12; i++) await s.page.mouse.wheel(0, i % 3 ? -400 : 700)
  await s.wait(0.3); await s.page.mouse.wheel(0, 4000); await s.wait(0.6)
  for (let i = 0; i < 3; i++) { await me.aim(5, 184); await s.down(); await s.move(...(await me.at(40 + i * 40, 120 - i * 50)), 0.12); await s.up(); await s.eval(`void window.__test.swap('ball-red')`); await s.wait(0.15) }
  await s.wait(1.2); await state('picked at the corner'); await s.snap('after all that')
  if (await s.eval(`window.__test.pad.lie !== 'flat'`)) { await me.aim(110, -40); await s.down(); await s.move(...(await me.at(60, 150)), 0.4); await s.up(); await s.wait(1) }
  await state('put back')
  const before = await s.eval<number>('window.__test.pages.known(window.__test.sheet).length')
  await me.draw(zigzag(70, 120, 60, 20, 12), 0.8); await s.wait(0.3)
  s.log('it still writes:', (await s.eval<number>('window.__test.pages.known(window.__test.sheet).length')) === before + 1)
  await me.aim(190, 150); await s.wait(0.4); await s.snap('still writes')
  await s.page.reload({ waitUntil: 'commit' }); await s.page.waitForFunction(() => (window as any).__stage?.ready, null, { timeout: 60e3 })
  await s.begin(); await s.wait(1.5); await state('left and came back'); await s.snap('came back')
}
