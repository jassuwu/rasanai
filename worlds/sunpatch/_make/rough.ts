/** Somebody with no patience: clicks everything, hammers keys, leaves in the middle and comes back. Nothing may stick. */
import type { Shot } from '../../../tools/shot'
export default async (s: Shot) => {
  const T = async () => JSON.parse(await s.eval('JSON.stringify(__test.state())') as string)
  const sane = async (what: string) => { const q = await T(); s.log(what, JSON.stringify(q)); if (![q.x, q.z, q.light, q.heat, q.shut].every(Number.isFinite)) throw new Error('not a number after ' + what) }
  const { width: W, height: H } = s.page.viewportSize()!
  const m = s.page.mouse
  await m.click(W * 0.7, H * 0.3); await m.dblclick(W * 0.5, H * 0.5); await s.page.keyboard.press('Space')
  const b = await s.page.locator('.enter').boundingBox()
  if (b) await m.dblclick(b.x + b.width / 2, b.y + b.height / 2)
  await s.page.waitForFunction(() => (window as any).__stage.begun, null, { timeout: 60e3 })
  for (let i = 0; i < 12; i++) { await m.click(Math.random() * W, Math.random() * H); await s.wait(0.08) }
  await s.page.waitForFunction(() => (window as any).__test.me.lying, null, { timeout: 60e3 })
  await sane('down'); await s.snap('down')
  for (let i = 0; i < 14; i++) { await m.move(Math.random() * W, Math.random() * H); if (i % 3 === 0) await m.down(); if (i % 3 === 1) await m.up(); await s.wait(0.06) }
  await m.up(); await s.snap('flailing')
  await s.page.keyboard.down('Space'); await s.wait(0.6)
  // Leaves with a key held, on a window that has changed shape by the time they are back.
  await s.page.evaluate(() => window.dispatchEvent(new Event('blur')))
  await s.page.setViewportSize({ width: 820, height: 900 }); await s.wait(1.4); await sane('back, narrower'); await s.snap('back-narrow')
  await s.page.setViewportSize({ width: W, height: H }); await s.page.keyboard.up('Space'); await s.wait(0.6)
  await s.page.keyboard.down('ArrowLeft'); await s.page.keyboard.down('ArrowUp'); await s.wait(3); await s.page.keyboard.up('ArrowLeft'); await s.page.keyboard.up('ArrowUp')
  await sane('crawled into the corner'); await s.snap('corner')
  // Opens and shuts the eyes all through the hour.
  await s.eval('__test.lie2()'); await s.wait(1.5); void s.eval('(__test.hour(), 1)')
  for (let i = 0; i < 8; i++) { await m.down(); await s.wait(0.5); await m.up(); await s.wait(0.5) }
  await s.page.waitForFunction(() => !(window as any).__test.state().passing, null, { timeout: 60e3 })
  await s.wait(1); await sane('an hour later'); await s.snap('after')
}
