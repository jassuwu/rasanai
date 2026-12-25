import type { Shot } from '../../../tools/shot'
import { point, take } from './kit.ts'
import { heart, lead } from './lead.ts'
import { fill } from './old.ts'
import { awake } from './third.ts'
/** Lifts the chin a little, so that the older days are in the picture too. */
export const chin = (s: Shot, eye: number, back: number, ahead: number, fov = 0, right = 0) => s.page.evaluate(([a, b, c, f, r]) => {
  const t = (window as any).__test, w = window as any
  w.__chin = [a, b, c, f, r]
  if (!w.__held) w.__held = t.st.tick(() => { const [y, z, on, o, x] = w.__chin; t.h.eye.x += x; t.h.target.x += x; t.h.eye.y += y; t.h.eye.z += z; t.h.target.z -= on; t.h.fov += o }, 20)
}, [eye, back, ahead, fov, right] as const)
/** bun tools/shot.ts cement worlds/cement/_study/poster.ts --size 1600x1000 --query "hour=15.7&day=2027-01-13" */
export default async (s: Shot) => {
  await awake(s); await fill(s, false, 'drawn')
  await s.begin(); await s.wait(3.2)
  await s.eval(() => { (document.querySelector('.title') as HTMLElement).style.display = 'none' })
  await take(s, 'finger'); await s.wait(0.6); await point(s, 170, 610, 0.3); await s.wait(0.4); await s.down(); await s.wait(1.8); await s.up(); await s.wait(0.2)
  await take(s, 'stick'); await s.wait(0.6)
  await chin(s, 0.12, 0.13, 0.34, 0, 0.085); await s.wait(1)
  await lead(s, heart(735, 690, 9.5), 4, [1010, 800])
  await s.wait(4.3); await s.snap('a'); await s.wait(0.15); await s.snap('b'); await s.wait(2); await s.snap('c')
}
