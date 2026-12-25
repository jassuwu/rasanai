import type { Shot } from '../../../tools/shot'
import { inside, snap } from './kit.ts'
export default async (s: Shot) => {
  await inside(s, 13)
  await s.eval(`(() => { const t = __test, d = t.net.doc; d.leg = { a: 2, b: 8, t: t.w.now - 5000 }; d.door = { t: 0, from: 0, to: 0 }; d.open = 0; t.stall() })()`)
  await s.wait(0.25); await snap(s, 'jolt')
  await s.wait(1); await snap(s, 'dark')
  await s.eval('__test.skip(5)'); await s.wait(0.5); await snap(s, 'silence')
  await s.eval('__test.skip(4)'); await s.wait(0.8); await snap(s, 'laugh')
  await s.wait(1.6); await snap(s, 'everyone')
  await s.eval('__test.skip(3.2)'); await s.wait(0.6); await snap(s, 'lights')
}
