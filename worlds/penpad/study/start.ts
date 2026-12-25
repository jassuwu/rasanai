import type { Shot } from '../../../tools/shot'
/** From the title on, as somebody impatient: a real click on the button, and drawing before anything has settled. */
export default async (s: Shot) => {
  const b = (await s.page.locator('.enter').boundingBox())!, [w, h] = await s.eval<[number, number]>('[innerWidth, innerHeight]')
  await s.move((b.x + b.width / 2) / w, (b.y + b.height / 2) / h, 0.05); await s.down(); await s.up()
  await s.move(0.5, 0.52, 0.1); await s.down()
  for (let i = 0; i < 40; i++) await s.move(0.5 + (i % 2 ? 0.05 : 0) + i * 0.002, 0.52 + (i % 2 ? 0.08 : 0), 0.04)
  await s.snap('scribbled at once'); await s.up(); await s.wait(1); await s.snap('a second later')
  s.log('holding', await s.eval('window.__test.holding'), 'my lines', await s.eval('window.__test.pages.known(0).length'))
}
