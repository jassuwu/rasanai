import type { Shot } from '../../../tools/shot'
import { arrive } from './kit.ts'
/** `--audio --size 480x300 --q 4 --query alone=1`: about fifty seconds of ears only. Prints what happened when, to lay over the spectrum. */
export default async (s: Shot) => {
  await s.page.waitForFunction(() => (window as any).__test.cast.length > 2, null, { timeout: 90e3 })
  const t0 = Date.now()
  const note = async (x: string) => s.log(((Date.now() - t0) / 1000).toFixed(1) + 's', x, await s.eval('JSON.stringify({ y: +__test.w.y.toFixed(1), open: +__test.w.open.toFixed(2), a: +__test.w.a.toFixed(2), inside: !__test.w.outside, live: __audio.ctx.state })'))
  await s.begin(); await note('clicked')
  await s.page.waitForFunction(() => (window as any).__test.w.open > 0.5, null, { timeout: 40e3 }); await note('doors open')
  await s.page.waitForFunction(() => (window as any).__test.w.moving > 0.8 && !(window as any).__test.w.outside, null, { timeout: 40e3 }); await note('moving, inside')
  await s.key('KeyC'); await note('cough'); await s.wait(2)
  await s.eval('__test.stare(0)'); await note('stared at')
  await s.wait(2)
  await arrive(s, 7); await note('six, doors open'); await s.wait(3)
  await s.page.waitForFunction(() => (window as any).__test.w.moving > 0.7, null, { timeout: 30e3 }); await note('leaving six')
  await s.eval('__test.stall()'); await note('it stops')
  await s.wait(14); await note('after the laugh')
}
