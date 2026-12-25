import type { Shot } from '../../../tools/shot'
import { CLEAN } from './clean'

/** A palm laid on the seat, lifted, and what is left of it after half a second, ten, thirty and sixty. LAMP=1 for the evening. */
export default async (s: Shot) => {
  await s.eval(CLEAN); await s.begin()
  await s.eval(`(() => { const t = window.__test, h = t.h; h.yaw = h.pitch = h.sway = 0; t.at(${process.env.LAMP ? '2, true' : '0.08'}); t.sit(); t.lean(1) })()`); await s.wait(0.9)
  await s.move(0.45, 0.55, 0.3); await s.down(); await s.wait(2.3); await s.snap('lying'); await s.up(); await s.move(0.9, 0.95, 0.3); await s.wait(0.3)
  let past = 0
  for (const t of [0, 10, 30, 60]) { for (; past < t; past += 5) await s.eval('window.__test.pile.step(5)'); await s.wait(0.25); await s.snap(`after ${t}`) }
}
