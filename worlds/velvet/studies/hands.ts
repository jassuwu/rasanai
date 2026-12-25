import type { Shot } from '../../../tools/shot'
import { CLEAN } from './clean'

/** The pointing hand close up, drawing and hovering. POSES='[{"index":{"mcp":14}}]' tries others on top of the one it has; WHERE=0.45,0.6 places it. */
export default async (s: Shot) => {
  const poses = JSON.parse(process.env.POSES ?? '[{}]') as object[], [x, y] = (process.env.WHERE ?? '0.42,0.55').split(',').map(Number)
  await s.eval(CLEAN); await s.begin()
  await s.eval(`(() => { const t = window.__test, h = t.h; h.yaw = h.pitch = h.sway = 0; t.at(${process.env.HOUR ?? '0.08'}); t.sit(); t.lean(1); })()`); await s.wait(1.2)
  await s.move(x - 0.1, y + 0.05, 0.3); await s.down(); await s.move(x, y, 0.5)
  await s.eval(`(() => { const t = window.__test; t.h.fov = 15; t.OVER.target.copy(t.touch.point).y += 0.03; t.OVER.target.x += 0.05; t.OVER.target.z -= 0.03 })()`)
  // the lens has moved, so the pointer has to go where the hand is now
  await s.move(0.45, 0.62, 0.2)
  for (const [i, p] of poses.entries()) { await s.eval(`window.__test.tilt.pad = ${(p as any).tilt ?? 0}; window.__test.touch.hand.pose(window.__test.point(${JSON.stringify(p)}), 0.06)`); await s.wait(0.6); await s.snap(`pose ${i}`) }
  await s.up()
}
