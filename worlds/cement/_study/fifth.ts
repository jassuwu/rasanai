import type { Shot } from '../../../tools/shot'
import { go, hour, point, trace, word } from './kit.ts'
import { fill } from './old.ts'
import { awake } from './third.ts'
/** Dawn, the sparrow, and before the first day: --query "hour=8.2&day=2027-01-13" */
export default async (s: Shot) => {
  await awake(s); await fill(s, false)
  await s.begin(); await s.wait(3.2)
  await point(s, 620, 700, 0.3); await s.wait(1.4)
  await s.down(); await s.wait(0.32); await s.snap('bite'); await point(s, 700, 640, 0.4); await s.up()
  await word(s, 'hi', 760, 620, 130, 0.6); await s.snap('hi')
  await point(s, 1180, 1100, 0.3)
  void s.page.evaluate(() => { void (window as any).__test.callBird() })
  await s.wait(3.6); await s.snap('sparrow'); await s.wait(2.5); await s.snap('sparrow2')
  await go(s, 24); await s.wait(14.5); await hour(s, 16); await s.snap('before')
  await hour(s, 23.6); await go(s, 0); await s.wait(13); await point(s, 460, 800, 0.3); await s.wait(1); await trace(s, [[460, 800], [540, 700], [620, 800]], 1); await s.snap('late')
  await hour(s, 23.997); await s.wait(3.5); await s.snap('midnight')
}
