import type { Shot } from '../../../tools/shot'
import { CAT, WHISKERS, inked } from './cat'
import { CLEAN } from './clean'

/** One drawing, up strokes and down strokes side by side, at every hour of the day. */
export default async (s: Shot) => {
  await s.eval(CLEAN); await s.begin()
  await s.eval(`(() => { const t = window.__test; t.at(0.08, false); t.sit(); t.lean(0.9) })()`)
  await s.wait(1)
  await s.eval(inked([...CAT, ...WHISKERS], 0.52, 0.27, 1))
  // a sun, by somebody who goes round without stopping, and a row of ups and downs
  const round = Array.from({ length: 25 }, (_, i) => [0.27 + Math.cos(i / 4) * 0.05, 0.05 + Math.sin(i / 4) * 0.05] as [number, number])
  const rays = Array.from({ length: 8 }, (_, i) => ({ pts: [[0.27 + Math.cos(i * 0.785) * 0.07, 0.05 + Math.sin(i * 0.785) * 0.07], [0.27 + Math.cos(i * 0.785) * 0.105, 0.05 + Math.sin(i * 0.785) * 0.105]] as [number, number][], seconds: 0.1 }))
  const ups = Array.from({ length: 4 }, (_, i) => ({ pts: [[-0.19 + i * 0.022, i % 2 ? 0.1 : -0.12], [-0.19 + i * 0.022, i % 2 ? -0.12 : 0.1]] as [number, number][], seconds: 0.1 }))
  await s.eval(inked([{ pts: round, seconds: 1 }, ...rays, ...ups], 0.52, 0.27, 1))
  const only = process.env.TONES === 'lamp'
  if (!only) { await s.wait(0.8); await s.snap('sun') }
  for (const [n, k, lamp] of only ? [['lamp', 2, true]] as const : [['later', 0.6, false], ['last sun', 0.9, false], ['darkest', 2, false], ['lamp', 2, true]] as const) { await s.eval(`window.__test.at(${k}, ${lamp})`); await s.wait(1); await s.snap(n) }
  await s.eval('window.__test.lean(0)'); await s.eval('window.__test.touch.idle = 9'); await s.wait(1.4); await s.snap('lamp back')
  if (only) {
    await s.eval('window.__test.touch.awake = false; window.__test.h.fov = 26'); await s.wait(0.6); await s.snap('near')
    return
  }
  await s.eval('window.__test.at(2, false)'); await s.wait(0.8); await s.snap('darkest back')
  await s.eval('window.__test.at(0.08, false)'); await s.wait(1); await s.snap('sun back')
}
