// The picture for the shelf: the film up against the sun. A few turns of it are taken and the best is kept.
//   bun tools/shot.ts glue worlds/glue/tools/poster.ts --size 1600x1000 --dpr 2
import type { Shot } from '../../../tools/shot'
import { enter, hide, quick } from './a'

export default async (s: Shot) => {
  await enter(s, 1.6); await hide(s)
  const q = quick(s)
  await q.run(1); await q.to(0.5, 0.5, 0.2)
  await s.eval(`window.__test.world.test.lift()`); await q.run(3.6)
  for (const [name, x, y] of [['mid', 0.5, 0.5], ['left', 0.3, 0.42], ['right', 0.66, 0.6], ['up', 0.45, 0.3]] as const) { await q.to(x, y, 0.8); await q.run(0.8); await s.wait(0.5); await q.snap(name) }
}
