import type { Shot } from '../../../tools/shot'
import { inked } from './cat'
import { CLEAN } from './clean'
import { LEAF, LIES } from '../leaf'

/** The leaf at a few hours, and how far to bend over it: AT='0.05,0.9 0.3,0.8' */
export default async (s: Shot) => {
  await s.eval(CLEAN); await s.begin()
  await s.eval(`(() => { const t = window.__test, h = t.h; h.yaw = h.pitch = h.sway = 0; t.at(0.05); t.sit(); t.lean(0.9); t.touch.awake = false })()`)
  await s.eval(inked(LEAF, ...LIES)); await s.wait(0.6)
  for (const at of (process.env.AT ?? '0.05,0.9 0.25,0.9 0.45,0.9 0.25,0.7').split(' ')) { const [k, l] = at.split(','); await s.eval(`(() => { window.__test.at(${k}); window.__test.lean(${l}) })()`); await s.wait(1.4); await s.snap(at) }
}
