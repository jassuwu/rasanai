import type { Shot } from '../../../tools/shot'
import { loops, penman } from '../shot'
/** Low sun, the pens' shadows, a wet line drying, the dent of a ball pen. */
export default async (s: Shot) => {
  await s.begin()
  const me = await penman(s)
  await me.held('ball-blue')
  await me.draw(loops(66, 84, 6, 9), 1.6); await me.aim(150, 110); await s.wait(0.5); await s.snap('page')
  await me.pick('gel-black')
  await me.draw(loops(70, 112, 7, 8), 1.4, { wet: 0.97 })
  await s.wait(0.5); await s.snap('half a second'); await s.wait(1.1); await s.snap('dull')
}
