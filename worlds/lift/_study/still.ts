import type { Shot } from '../../../tools/shot'
import { again, arrive, inside, meet, snap, until } from './kit.ts'
/** Somebody who has asked for less motion, and who drags the window about. */
export default async (s: Shot) => {
  await s.page.emulateMedia({ reducedMotion: 'reduce' })
  await again(s)
  s.log('asked for less motion', await s.eval(`matchMedia('(prefers-reduced-motion: reduce)').matches`))
  await inside(s)
  await until(s, 't.mine.settled && t.w.open < 0.001')
  await s.eval(`(() => { const c = __stage.stage.camera, g = (window.__most = { fov: 0, turn: 0, side: 0 }); const a = { fov: c.fov, y: c.rotation.y, x: c.position.x }; const f = () => { g.fov = Math.max(g.fov, Math.abs(c.fov - a.fov)); g.turn = Math.max(g.turn, Math.abs(c.rotation.y - a.y)); g.side = Math.max(g.side, Math.abs(c.position.x - a.x)); requestAnimationFrame(f) }; f() })()`)
  await meet(s)
  await s.page.waitForFunction(() => (window as any).__test.gaze.met, null, { timeout: 20e3 }).catch(() => s.log('nobody looked'))
  await s.wait(0.5); await snap(s, 'met')
  s.log('most movement while eyes meet', JSON.stringify(await s.eval('__most')))
  await s.page.setViewportSize({ width: 700, height: 820 }); await s.wait(0.6); await snap(s, 'narrow')
  await s.page.setViewportSize({ width: 1500, height: 520 }); await s.wait(0.6); await snap(s, 'low')
  await s.page.setViewportSize({ width: 1280, height: 800 }); await s.wait(0.4)
  await arrive(s, 9); await s.wait(0.6); await snap(s, 'beach')
}
