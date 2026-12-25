import type { Shot } from '../../../tools/shot'
import { LEAF, LIES } from '../leaf'
import { act } from '../shot'
import { inked } from './cat'
import { CLEAN } from './clean'

/** Somebody comes in and puts the lamp on, frame by frame. AT=4,4.5,... says when to take a picture, in seconds from the door. */
export default async (s: Shot) => {
  const at = (process.env.AT ?? '4,4.8,5.4,5.8,6,6.1,6.2,6.35,6.6,6.9,7.3,8').split(',').map(Number)
  await s.eval(CLEAN); await s.begin()
  for (let i = 0; i < 60 && !await s.eval('window.__test.other.ready'); i++) await s.wait(0.25)
  await s.eval(`(() => { const t = window.__test, h = t.h; h.yaw = h.pitch = h.sway = 0; t.at(1.7, false); t.sit(); t.touch.awake = false; t.lean(0, 1) })()`)
  await s.eval(inked(LEAF, ...LIES as [number, number, number]))
  await s.wait(1)
  await s.eval('window.__t0 = window.__test.st.time; void window.__test.visit()')
  await s.wait(Math.max(0, at[0] - 0.9))
  const now = await s.eval<number>('window.__test.st.time - window.__t0'), left = at.map((a) => Math.round((a - now) * 60))
  await act(s, [[0, 0.8, 0.9], [1, 0.8, 0.9]], Math.max(...left) / 60 + 0.05, async (i) => { const k = left.indexOf(i); if (k < 0) return; await s.snap(`t ${at[k].toFixed(2)}`); s.log(at[k], await s.eval(`(() => { const b = window.__test.other.who.bones, V = window.__test.STAND.eye.constructor, at = (n) => b[n].getWorldPosition(new V()).toArray().map((v) => +v.toFixed(3)); return JSON.stringify({ shoulder: at('armR'), wrist: at('handR'), finger: at('index3R') }) })()`)) })
}
