import type { Shot } from '../../../tools/shot'
import { loops, penman } from '../shot'
/** `core` again, but with a highlighter going over the page the whole time: the dearest thing a visitor can do. `--gpu` */
export default async (s: Shot) => {
  await s.begin()
  const me = await penman(s)
  await me.held('ball-blue'); await me.pick('marker-yellow')
  for (let i = 0; i < 3; i++) await me.draw(loops(60, 60 + i * 30, 9, 9), 2)
}
