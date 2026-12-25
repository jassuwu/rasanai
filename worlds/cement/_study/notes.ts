import type { Shot } from '../../../tools/shot'
import { point, take, trace } from './kit.ts'
/** The five notes of the first players, each in a picture: --query hour=12.6 --dpr 2 */
export default async (s: Shot) => {
  s.log(JSON.stringify(await s.eval(() => (window as any).__stage.boot)))
  await s.begin(); await s.wait(3)
  for (let i = 0; i < 4; i++) { await s.move(0.36 + i * 0.07, 0.72, 0.08); await s.down(); await s.wait(0.04); await s.up(); await s.wait(0.05) }
  await s.wait(0.3); await s.snap('taps')
  await s.move(0.35, 0.5, 0.1); await s.down(); for (const [x, y] of [[0.42, 0.62], [0.47, 0.48], [0.53, 0.62], [0.58, 0.48]]) await s.move(x, y, 0.1); await s.snap('zigzag-in-hand'); await s.up(); await s.wait(0.35); await s.snap('zigzag')
  await trace(s, [[560, 700], [760, 690]], 0.7); await s.wait(3.5); await point(s, 900, 1000, 0.3); await s.wait(1); await s.snap('water')
  await s.move(0.08, 0.5, 0.4); await s.wait(0.7); await s.snap('edge-left')
  await s.move(0.5, 0.05, 0.4); await s.wait(0.7); await s.snap('edge-top')
  await take(s, 'finger'); await s.wait(0.8); await s.move(0.66, 0.6, 0.2); await s.wait(0.2); await s.down(); await s.wait(1.9); await s.snap('palm-in')
  await s.up(); await s.wait(0.25); await s.snap('palm-off-1'); await s.wait(0.4); await s.snap('palm-off-2')
}
