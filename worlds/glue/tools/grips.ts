// Held up by the wrist end, the little finger's side, the thumb's side and a fingertip: nothing may poke through the film.
import type { Shot } from '../../../tools/shot'
import { enter, quick } from './a'
export default async (s: Shot) => {
  await enter(s, 1.4)
  const q = quick(s)
  await q.run(0.5); await q.to(0.5, 0.45, 0.2)
  for (const [name, x, z] of [['wrist', 0.6, 1], ['side', 1, 0.1], ['thumb', -1, 0.1], ['finger', 0.1, -1]] as const) {
    await s.eval(`__test.world.test.lift(${x}, ${z})`); await q.run(3.2); await s.wait(0.4); await q.snap(name)
  }
}
