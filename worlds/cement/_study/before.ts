import type { Shot } from '../../../tools/shot'
import { go, point, word } from './kit.ts'
/** What the street has done to older slabs, and new letters from close by: --query "hour=12.6&day=2026-12-24" --size 1280x800 */
export default async (s: Shot) => {
  await s.begin(); await s.wait(3); await word(s, 'ana', 420, 640, 170, 0.5); await point(s, 1150, 1050, 0.2); await s.wait(0.4); await s.snap('letters')
  await s.wait(6); await s.snap('sitting back')
  await go(s, 2); await s.wait(5); await s.snap('two'); await go(s, 4); await s.wait(4.5); await s.snap('four')
}
