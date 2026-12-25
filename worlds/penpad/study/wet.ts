import type { Shot } from '../../../tools/shot'
import { loops, penman, zigzag } from '../shot'
/** Up close: a wet line going dull, a highlighter dragged over it slowly and fast, a nib, shading. */
export default async (s: Shot) => {
  await s.begin()
  const me = await penman(s)
  await me.held('ball-blue')
  await me.aim(110, 90)
  for (let i = 0; i < 6; i++) { await s.page.mouse.wheel(0, -120); await s.wait(0.1) }
  await s.wait(0.8)
  await me.pick('gel-black')
  await me.draw(loops(84, 78, 6, 6), 1.1, { wet: 0.98 }); await s.wait(0.6); await s.snap('0.6 s'); await s.wait(1); await s.snap('dull')
  await me.pick('marker-yellow')
  await me.draw(zigzag(76, 74, 70, 0, 1), 0.14); await me.draw(zigzag(76, 82, 70, 0, 1), 1.1); await me.aim(170, 120); await s.wait(0.4); await s.snap('dragged')
  await me.pick('nib-blue'); await me.draw(loops(88, 104, 6, 5), 1.3, { nib: 0.97 })
  await me.pick('lead'); await me.draw(zigzag(84, 116, 50, 9, 18), 1.1, { shading: 0.85 })
}
