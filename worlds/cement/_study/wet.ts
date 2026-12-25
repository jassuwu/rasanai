import type { Shot } from '../../../tools/shot'
import { point, take, word } from './kit.ts'
/** What water does round a cut: --query "hour=12.6&day=2027-01-13" --size 1280x800 */
export default async (s: Shot) => {
  await s.begin(); await s.wait(3); await word(s, 'hi', 380, 560, 220, 0.8)
  await point(s, 420, 860, 0.2); await s.down(); await point(s, 560, 830, 0.4); await point(s, 760, 880, 0.55); await s.snap('cutting'); await point(s, 900, 850, 0.3); await s.up()
  await point(s, 1150, 1050, 0.2); await s.snap('0'); await s.wait(2.5); await s.snap('3'); await s.wait(4); await s.snap('7')
}
