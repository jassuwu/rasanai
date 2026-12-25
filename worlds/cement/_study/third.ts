import type { Shot } from '../../../tools/shot'
import { hour, point, take, trace } from './kit.ts'
export const awake = async (s: Shot) => {
  await s.page.waitForFunction(() => (window as any).__stage?.ready, null, { timeout: 300e3 })
}
/** Short, because scene seconds are slow here: tools and light, twelve pictures at most. */
export default async (s: Shot) => {
  await awake(s)
  await s.begin(); await s.wait(2.9)
  await point(s, 560, 640, 0.3); await s.wait(0.9)
  await trace(s, [[560, 640], [560, 520], [600, 580], [640, 520], [640, 640]], 1.3)
  await s.snap('m')
  await take(s, 'finger'); await s.wait(0.6); await point(s, 860, 760, 0.3); await s.wait(0.4)
  await s.down(); await s.wait(1.9); await s.snap('palm'); await s.up(); await s.wait(0.5); await s.snap('palm-up')
  await take(s, 'stick'); await point(s, 1000, 900, 0.3); await s.wait(0.8)
  await hour(s, 21); await s.snap('h21')
  await hour(s, 6.9); await s.snap('h7')
  await hour(s, 10.2); await s.snap('h10')
}
