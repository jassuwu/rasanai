import type { Shot } from '../../../tools/shot'
import { inside, meet } from './kit.ts'
/** The line about buttons must give way when somebody looks back, and come again when it was cut short. */
export default async (s: Shot) => {
  await s.eval(`(() => { const log = (window.__words = []); let was = ''; const f = () => { const t = __test, e = document.querySelector('.say.up')?.textContent ?? '', k = e + '|' + t.gaze.met; if (k !== was) { was = k; log.push([+__stage.stage.time.toFixed(2), e, t.gaze.met]) } requestAnimationFrame(f) }; f() })()`)
  await inside(s, 17)
  for (let i = 0; i < 2; i++) { await meet(s, i); await s.wait(0.7); await s.snap('look' + i); await s.wait(1.2) }
  await s.wait(9); await s.snap('again')
  s.log(await s.eval(`__words.map((x) => x.join('  ')).join('\\n')`))
}
