import type { Shot } from '../../../tools/shot'
import { inked } from './cat'
import { CLEAN } from './clean'
import { LEAF, LIES } from '../leaf'

/** The leaf by day, then under the lamp. SET='[{"line":0.8}]' changes the lamp's numbers in velvet.ts; LEAN=0,0.5,1 says from where, w is the view with somebody at the lamp. */
export default async (s: Shot) => {
  const sets = [JSON.parse(process.env.SET ?? '[{}]')].flat() as Record<string, number | string>[], leans = (process.env.LEAN ?? '0,0.9').split(',')
  await s.eval(CLEAN); await s.begin()
  await s.eval(`(() => { const t = window.__test, h = t.h; h.yaw = h.pitch = h.sway = 0; t.sit(); t.touch.awake = false })()`)
  await s.eval(inked(LEAF, ...LIES as [number, number, number]))
  if (!process.env.LAMP) { await s.eval('window.__test.at(0.08); window.__test.lean(0.9)'); await s.wait(1.4); await s.snap('day') }
  await s.eval('window.__test.at(2, true)')
  for (const [i, set] of sets.entries()) {
    await s.eval(`(() => { const d = window.__test.dress; for (const [k, v] of Object.entries(${JSON.stringify(set)})) { if (typeof v === 'string') d[k].lamp.set(v); else d[k].lamp = v } })()`)
    for (const l of leans) { await s.eval(`window.__test.lean(${l === 'w' ? '0, 1' : l})`); await s.wait(1.4); await s.snap(`lamp-${i}-${l}`) }
  }
}
