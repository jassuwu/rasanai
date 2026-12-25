import type { Shot } from '../../../tools/shot'
import { point, trace } from './kit.ts'
/** The slab goes at midnight and a new one is there: --query "hour=23.96" */
export default async (s: Shot) => {
  await s.begin(); await s.wait(2.8)
  await point(s, 460, 700, 0.3); await trace(s, [[460, 800], [540, 640], [640, 800]], 1); await s.snap('late')
  await s.page.evaluate(() => { const t = (window as any).__test.time; t.jump(1439.95 - t.minute()) })
  await s.wait(3); await s.snap('last'); await s.wait(2.5); await s.snap('gone'); await s.wait(5); await s.snap('after')
  await point(s, 560, 640, 0.3); await trace(s, [[560, 640], [700, 560], [800, 700]], 1); await s.snap('new')
}
