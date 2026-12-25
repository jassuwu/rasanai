import type { Shot } from '../../tools/shot'
import { go, hour, point, take, trace, word } from './_study/kit.ts'

/** Every state of the slab in one visit, kept under the ten minute limit: bun tools/shot.ts cement --query hour=12.6 */
export default async (s: Shot) => {
  await s.wait(0.6); await s.snap('title')
  await s.begin(); await s.wait(3.2); await s.snap('knelt')
  await point(s, 520, 700, 0.3); await s.wait(1)
  await s.down(); await s.burst('bite', 2, 0.4); await point(s, 640, 660, 0.5); await s.up(); await s.wait(0.12); await s.snap('lift')
  await word(s, 'hi', 700, 560, 130, 0.5)
  await take(s, 'finger'); await s.wait(0.6); await point(s, 900, 860, 0.3); await s.wait(0.3); await s.down(); await s.wait(1.8); await s.snap('palm'); await s.up()
  await take(s, 'coin'); await s.wait(0.6); await trace(s, [[420, 480], [620, 460]], 0.8); await s.snap('coin')
  await take(s, 'leaf'); await s.wait(0.6); await point(s, 480, 900, 0.3); await s.down(); await s.wait(0.6); await s.up()
  await take(s, 'stick'); await point(s, 1150, 1100, 0.3)
  void s.page.evaluate(() => { void (window as any).__test.callBird() })
  await s.wait(4); await s.snap('sparrow')
  await hour(s, 17.1); await go(s, 2); await s.wait(3.4); await s.snap('older')
  await go(s, 0); await hour(s, 23.75); await s.wait(3.4); await trace(s, [[300, 740], [460, 700]], 0.8); await s.snap('late')
  await hour(s, 23.997); await s.wait(2.6); await s.snap('midnight')
}
