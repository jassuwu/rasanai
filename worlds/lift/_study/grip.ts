import type { Shot } from '../../../tools/shot'
import { inside } from './kit.ts'
/** `--size 1280x800`: the phone in the hand, a few grips next to each other. */
const TRY: Record<string, string> = {
  now: '',
  over: 'g.lean = 1.1; g.at.set(0.066, -0.05, -0.034)',
  left: 'g.at.x = 0.054',
  behind: 'g.at.set(0.06, -0.066, -0.042)',
  rolled: 'g.roll = 0.5; g.at.set(0.062, -0.066, -0.038)',
  tipped: 'g.tip = 0.18; g.at.set(0.06, -0.066, -0.034)',
}
export default async (s: Shot) => {
  await inside(s, 17)
  await s.eval(`document.querySelector('.title')?.remove()`)
  await s.move(0.5, 0.62, 0.2); await s.key('KeyP'); await s.wait(1.6)
  await s.eval(`(() => { const g = __test.grip; window.__was = { at: g.at.clone(), lean: g.lean, tip: g.tip, roll: g.roll } })()`)
  for (const [n, js] of Object.entries(TRY)) {
    await s.eval(`(() => { const g = __test.grip, w = __was; g.at.copy(w.at); g.lean = w.lean; g.tip = w.tip; g.roll = w.roll; ${js} })()`)
    await s.wait(0.25); await s.snap(n)
  }
}
