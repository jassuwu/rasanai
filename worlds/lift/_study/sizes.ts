import type { Shot } from '../../../tools/shot'
import { inside, meet } from './kit.ts'
/** `--size 1512x982`: one and the same moment in the steel, drawn into bigger and smaller mirrors. */
export default async (s: Shot) => {
  await inside(s, 17)
  await s.eval(`document.querySelector('.title')?.remove(); __test.skip(7)`)
  await meet(s, 0)
  await s.page.waitForFunction(() => (window as any).__test.gaze.met, null, { timeout: 20e3, polling: 'raf' }).catch(() => s.log('nobody looked'))
  await s.wait(0.5)
  await s.eval('__test.still(true)')
  for (const [q, t] of [[1, 0.86], [0.8, 0.66], [0.66, 0.6], [0.5, 0.6]]) {
    s.log(await s.eval(`(__test.mirror.try(${q}, ${t}), __test.mirror.size)`))
    await s.eval('new Promise((ok) => { let n = 0; const f = () => (++n > 24 ? ok(0) : requestAnimationFrame(f)); f() })')
    await s.snap('m' + q)
  }
}
