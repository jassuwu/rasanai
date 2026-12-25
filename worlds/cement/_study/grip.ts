import type { Shot } from '../../../tools/shot'
import { point, trace } from './kit.ts'
/** Hand, sleeve and water, close: --query hour=12.6 --dpr 2 */
export default async (s: Shot) => {
  await s.begin(); await s.wait(2.8)
  await trace(s, [[470, 640], [560, 520], [600, 640], [700, 540]], 1.6); await s.snap('grip')
  await point(s, 860, 800, 0.3); await s.wait(3.4); await s.snap('water')
  await s.move(0.08, 0.5, 0.4); await s.wait(0.8); await s.snap('edge-left')
  await s.move(0.92, 0.45, 0.4); await s.wait(0.8); await s.snap('edge-right')
  await s.move(0.5, 0.05, 0.4); await s.wait(1); await s.snap('edge-top')
}
