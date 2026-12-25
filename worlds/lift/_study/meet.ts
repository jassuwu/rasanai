import type { Shot } from '../../../tools/shot'
import { face, inside, where } from './kit.ts'
/** `--size 1512x982`: one meeting of eyes, before, during and after. */
export default async (s: Shot) => {
  await inside(s, 17)
  await s.eval(`document.querySelector('.title')?.remove(); __test.skip(7)`)
  for (let i = 0; i < 6; i++) { const [x, y] = await face(s, 0); await s.move(x, y, 0.12) }
  await s.wait(0.3); await s.snap('before'); await where(s, 'before')
  await s.eval(`(() => { const t = __test, l = t.all.filter((x) => !x.real && x.inside), c = l.filter((x) => x.ready && x.rider.k !== 'phone' && t.me.clear(x, t.all)); t.stare(l.indexOf(c[0])) })()`)
  let met = 0
  for (let i = 0; i < 40 && !met; i++) { await s.wait(0.06); if (await s.eval('!!__test.gaze.met')) met = 1 }
  s.log('met', met)
  await s.wait(0.2); await s.snap('settling')
  await s.wait(0.3); await s.snap('met'); await where(s, 'met')
  await s.wait(0.35); await s.snap('still')
  await s.wait(0.5); await s.snap('released'); await where(s, 'released')
  await s.wait(0.9); await s.snap('after'); await where(s, 'after')
}
