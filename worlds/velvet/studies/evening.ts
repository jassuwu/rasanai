import type { Shot } from '../../../tools/shot'
import { LEAF, LIES } from '../leaf'
import { inked } from './cat'
import { CLEAN } from './clean'

/** Dusk, the leaf all but done, and somebody at the door: what the poster and the loop both start from. Ends `from` seconds into the visit. */
export async function evening(s: Shot, left: number[], from: number) {
  await s.eval(CLEAN); await s.begin()
  for (let i = 0; i < 80 && !await s.eval('window.__test.other.ready'); i++) await s.wait(0.25)
  await s.eval(`(() => { const t = window.__test, h = t.h; h.yaw = h.pitch = h.sway = 0; t.at(1.7, false); t.sit(); t.lean(0, 1) })()`)
  await s.eval(inked(LEAF.filter((_, i) => !left.includes(i)), ...LIES as [number, number, number]))
  await s.move(0.9, 0.96, 0.2); await s.wait(1)
  await s.eval('window.__t0 = window.__test.st.time; void window.__test.visit()')
  await s.wait(from - 0.4)
  return from - await s.eval<number>('window.__test.st.time - window.__t0')
}
