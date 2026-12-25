import type { Shot } from '../../../tools/shot'
import { point, trace } from './kit.ts'
/** Does water come back into a groove, and does it move: --query hour=8 --dpr 1.5 */
export default async (s: Shot) => {
  await s.begin(); await s.wait(2.8)
  await trace(s, [[420, 860], [560, 700], [640, 860], [800, 720]], 1.6)
  await point(s, 900, 1000, 0.3); await s.wait(3.5); await s.snap('still')
  await point(s, 470, 960, 0.2); await s.wait(0.5); await s.down(); await s.wait(0.3); await point(s, 640, 930, 0.7); await s.snap('stir'); await s.up()
  await point(s, 620, 420, 0.4); await s.wait(1.5); await s.snap('arm')
}
