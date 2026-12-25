import type { Shot } from '../../../tools/shot'
import { loops, penman, zigzag } from '../shot'
/** The hand at work: where it lies on the paper, what it hides, thin pen and thick, all over the sheet. */
export default async (s: Shot) => {
  await s.begin()
  const me = await penman(s)
  await me.held('ball-blue')
  await me.draw(loops(62, 78, 6, 7), 2.2, { 'writing left': 0.5 }); await s.snap('line done')
  await me.aim(170, 120); await s.wait(0.2); await s.snap('low right')
  await me.pick('marker-yellow'); await me.draw(zigzag(80, 100, 50, 5, 3), 0.7, { marker: 0.7 })
  await me.pick('lead'); await me.draw(zigzag(90, 110, 60, 12, 14), 0.9, { shading: 0.8 })
}
