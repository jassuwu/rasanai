import type { Shot } from '../../../tools/shot'
import { inside, snap, until, where } from './kit.ts'
/** `--size 1512x982`: the panel, a finger on six, a phone, a hand in the doors, and being stuck. */
export default async (s: Shot) => {
  await inside(s, 17)
  await until(s, 't.w.open < 0.001 && t.mine.settled && t.w.moving > 0.8', 40)
  const at = () => s.eval(`(() => { const v = __test.car.cop.buttons.find((b) => b.id === (window.__want ??= [6, 5, 8, 2].find((x) => !__test.net.doc.calls.includes(x)))).at.clone().project(__stage.stage.camera); return [Math.max(0.03, Math.min(0.97, v.x * 0.5 + 0.5)), Math.max(0.03, Math.min(0.97, 0.5 - v.y * 0.5))] })()`) as Promise<[number, number]>
  let n = 0
  for (; n < 30; n++) { const [x, y] = await at(); await s.move(x, y, 0.12); if (n > 6 && (await s.eval('__test.me.regard.button?.id === __want'))) break }
  s.log('on the button after', n)
  await where(s, 'panel')
  await s.down(); await s.wait(0.35); await snap(s, 'reaching'); await s.wait(0.3); await snap(s, 'pressed'); await s.up()
  await s.wait(0.9); s.log('wanted', await s.eval('__want'), 'calls', JSON.stringify(await s.eval('__test.net.doc.calls')), 'to', await s.eval('__test.net.doc.leg.b'))
  await s.move(0.5, 0.7, 0.4); await s.key('KeyP'); await s.wait(1.4); await snap(s, 'phone'); await s.key('KeyP'); await s.move(0.5, 0.5, 0.4)
}
