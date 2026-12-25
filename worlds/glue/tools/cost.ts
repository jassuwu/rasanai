// What a frame costs in the middle of a pull.   bun tools/shot.ts glue worlds/glue/tools/cost.ts --gpu --size 1512x982 --dpr 2
import type { Shot } from '../../../tools/shot'
import { enter, quick, rim } from './a'

export default async (s: Shot) => {
  await enter(s, 0.5)
  const q = quick(s), at = await rim(s, 0.6, 0.15)
  await q.to(at[0], at[1], 0.3); await q.down(); await q.to(at[0] - 0.02, at[1] + 0.22, 2); await s.wait(1.5); await s.snap('pull')
}
