import type { Shot } from '../../../tools/shot'
import { point, take } from './kit.ts'
/** The arm in its few positions: --query "hour=15.7&day=2027-01-13" --size 1280x800 */
export default async (s: Shot) => {
  await s.begin(); await s.wait(3)
  await point(s, 600, 760, 0.3); await s.wait(1.4); await point(s, 600, 760, 0.1); await s.wait(0.6); await s.snap('near')
  await s.down(); await point(s, 760, 700, 0.6); await s.snap('drawing'); await s.up()
  await point(s, 250, 350, 0.3); await s.wait(1); await s.snap('far left')
  await take(s, 'finger'); await point(s, 900, 800, 0.3); await s.wait(1); await s.down(); await s.wait(1.8); await s.snap('hand'); await s.up(); await s.wait(0.35); await s.snap('peel'); await s.wait(1); await s.snap('clear')
}
