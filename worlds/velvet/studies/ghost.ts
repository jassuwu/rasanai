import type { Shot } from '../../../tools/shot'
import { CLEAN } from './clean'

/** Quick wipes, caught in the middle and just after: do fingers or ribs stay behind where they no longer are? */
export default async (s: Shot) => {
  await s.eval(CLEAN); await s.begin()
  await s.eval('(() => { const t = window.__test; t.at(0.08); t.sit(); t.lean(1) })()')
  await s.move(0.32, 0.55, 0.3); await s.wait(0.9); await s.down(); await s.wait(1.5); await s.snap('still')
  for (let i = 0; i < 3; i++) { await s.move(i % 2 ? 0.32 : 0.62, i % 2 ? 0.5 : 0.62, 0.22); await s.snap(`wipe ${i}`) }
  await s.up(); await s.wait(0.05); await s.snap('after')
  await s.wait(0.6); await s.move(0.3, 0.45, 0.12); await s.snap('finger away'); await s.wait(0.05); await s.snap('finger there')
}
