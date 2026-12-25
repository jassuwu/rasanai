// Asked for less motion, then on a phone lying on its side.   bun tools/shot.ts glue worlds/glue/tools/calm.ts
import type { Shot } from '../../../tools/shot'
import { enter, facts, quick, rim } from './a'

export default async (s: Shot) => {
  await s.page.emulateMedia({ reducedMotion: 'reduce' }); await s.page.reload()
  await s.page.waitForFunction(() => (window as any).__stage?.ready, null, { timeout: 90e3 })
  await enter(s, 1.2)
  const q = quick(s)
  const drift = () => s.eval(`(() => { const c = window.__test.camera, a = c.position.toArray(), d = c.quaternion.toArray(); window.__test.ahead(2); return [Math.hypot(...a.map((x, i) => x - c.position.toArray()[i])) * 1000, Math.hypot(...d.map((x, i) => x - c.quaternion.toArray()[i])) * 1000].map((x) => +x.toFixed(2)) })()`)
  s.log('the view moves this much in two seconds, mm and thousandths of a turn', await drift())
  let at = await rim(s, 0.6, 0.15)
  await q.to(at[0], at[1], 0.3); await q.down(); await q.to(at[0] - 0.02, at[1] + 0.35, 3); await q.snap('calm'); await q.up()
  await s.page.setViewportSize({ width: 844, height: 390 }); await s.wait(0.6)
  at = await rim(s, 0.35, 0.85)
  await q.to(at[0], at[1], 0.3); await q.down(); await q.to(at[0] + 0.06, at[1] - 0.5, 3); await q.snap('on-its-side'); await q.up()
  await s.eval(`window.__test.world.test.lift()`); await q.run(2.8); await q.snap('side-window'); s.log(await facts(s))
}
