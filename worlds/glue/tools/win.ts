// The film against the light, and one turn of it.   bun tools/shot.ts glue worlds/glue/tools/win.ts
import type { Shot } from '../../../tools/shot'
import { enter, quick } from './a'
export default async (s: Shot) => {
  await enter(s, 0.2)
  const q = quick(s)
  await q.run(0.5); await q.to(0.5, 0.45, 0.2)
  await s.eval(`window.__test.world.test.lift()`); await q.run(1.1); await q.snap('rising'); await q.run(2.4); await s.wait(0.3); await q.snap('held')
  await q.to(0.72, 0.36, 0.8); await q.run(0.5); await s.wait(0.3); await q.snap('turned')
  await q.down(); await q.up(); await q.run(2.6); await q.snap('laid')
}
