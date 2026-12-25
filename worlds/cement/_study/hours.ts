import type { Shot } from '../../../tools/shot'
import { hour, point, take, trace } from './kit.ts'
/** The same slab round the clock: HOURS=16,18 with --query hour=12.4 --size 1280x720 */
export default async (s: Shot) => {
  await s.begin(); await s.wait(2.8)
  await trace(s, [[470, 640], [560, 520], [600, 640], [700, 540]], 1.6)
  await take(s, 'finger'); await s.wait(0.6); await point(s, 860, 700, 0.2); await s.wait(0.2); await s.down(); await s.wait(1.9); await s.up(); await take(s, 'stick')
  await point(s, 620, 860, 0.3); await s.wait(3); await s.snap('h12')
  for (const h of (process.env.HOURS ?? '').split(',').filter(Boolean).map(Number)) { await hour(s, h); await s.wait(2.6); await s.snap('h' + h) }
}
