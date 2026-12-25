import type { Shot } from '../../../tools/shot'
import { inside, snap, where } from './kit.ts'
/** `--query who=kofi`: somebody comes running, the door is held for them from the back row, and what they make of it. */
export default async (s: Shot) => {
  await inside(s, 17)
  await s.eval(`document.querySelector('.title')?.remove()`)
  // on to the next floor where the doors stand open and nobody else is coming or going
  const ok = await s.eval(`(() => { const t = __test; for (let i = 0; i < 240; i++) { t.skip(0.25); const d = t.net.doc; if (d.door.to === 1 && t.w.open > 0.98 && t.w.now - d.open > 1800 && !d.who.some((r) => (r.s === 2 && t.w.now < r.t + 1500) || (r.s === 0 && r.f === d.leg.b)) && d.who.filter((r) => r.s === 1).length < 7 && t.all.every((b) => b.ready)) { d.who.push({ i: '~z' + d.c++, w: t.cast.find((c) => !d.who.some((r) => r.w === c)) ?? 'mei', k: 'curious', r: 0, f: d.leg.b, to: (d.leg.b + 3) % 9, s: 0, t: t.w.now + 200, p: null, n: 1 }); d.shut = t.w.now + 500; d.v++; return true } } return false })()`)
  s.log('runner', ok)
  await s.move(0.56, 0.5, 0.3)
  await s.wait(1.5); await snap(s, 'closing'); await where(s, 'closing')
  await s.page.keyboard.down('Space')
  for (let i = 0; i < 9; i++) { await s.wait(0.33); await snap(s, 'hold' + i); s.log(await s.eval('__test.owing()')) }
  await s.page.keyboard.up('Space')
  await s.wait(1.2); await snap(s, 'letgo'); s.log(await s.eval('__test.owing()'))
  for (let i = 0; i < 40 && ((await s.eval('__test.w.open')) as number) > 0.01; i++) await s.wait(0.2)
  await s.wait(1.3); await snap(s, 'shut0'); s.log(await s.eval('__test.owing()')); await where(s, 'shut0')
  await s.wait(0.7); await snap(s, 'shut1'); s.log(await s.eval('__test.owing()')); await where(s, 'shut1')
  await s.wait(0.6); await snap(s, 'shut2'); await where(s, 'shut2')
  await s.wait(0.6); await snap(s, 'shut3'); await where(s, 'shut3')
}
