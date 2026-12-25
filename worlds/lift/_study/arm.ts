import type { Shot } from '../../../tools/shot'
import { armEnd, inside, snap, until } from './kit.ts'
/** `--query who=tara`: where a bare arm ends while it presses, seen from the eye. x and y are shares of the half picture: beyond 1 is out of sight. */
export default async (s: Shot) => {
  await inside(s, 17)
  await until(s, 't.w.open < 0.001 && t.mine.settled', 40)
  await s.eval(`document.querySelector('.title')?.remove()`)
  for (const [side, id] of [[-0.7, 3], [0.5, 8], [0.5, 0], [0.7, 5], [-0.7, 8]] as const) {
    await s.eval(`(() => { const t = __test; t.mine.errandTo(${side}, 1.45, t.w.now + 9000); t.skip(1.5); const b = t.car.cop.buttons.find((b) => b.id === ${id}); t.press(b) })()`)
    await s.wait(0.55)
    for (const n of ['a', 'b']) {
      s.log(side, id, n, await armEnd(s))
      if (n === 'a') { await snap(s, 'b' + id + '-' + (side < 0 ? 'left' : 'right')); await s.wait(0.25) }
    }
    await s.wait(0.9)
  }
}
