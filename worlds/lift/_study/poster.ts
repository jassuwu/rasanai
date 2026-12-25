import type { Shot } from '../../../tools/shot'
import { inside, meet, snap, until, where } from './kit.ts'
/** `--size 1600x1000`: a handful of candidates, words hidden. Quiet rides, then eyes meeting. */
export default async (s: Shot) => {
  await inside(s, 17)
  await s.eval(`document.querySelector('.title')?.remove(); for (const x of document.querySelectorAll('body > :not(canvas)')) if (!x.querySelector?.('canvas')) x.style.visibility = 'hidden'`)
  for (let i = 0; i < 3; i++) {
    await until(s, 't.w.open < 0.001 && t.mine.settled && t.w.moving > 0.5 && t.net.doc.who.filter((r) => r.s === 1).length > 3', 60)
    await s.wait(0.5); await snap(s, 'quiet' + i); await where(s, 'quiet' + i)
    await meet(s, i); for (let k = 0; k < 24 && !(await s.eval('!!__test.gaze.met')); k++) await s.wait(0.05)
    await s.wait(0.55); await snap(s, 'met' + i)
    await s.move(0.5, 0.5, 0.2); await s.eval('__test.skip(9)')
  }
}
