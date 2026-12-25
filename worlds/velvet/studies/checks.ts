import type { Shot } from '../../../tools/shot'
import { act } from '../shot'

/** Coming back tomorrow, other windows, and a person who asked for less movement. */
export default async (s: Shot) => {
  const ready = () => s.page.waitForFunction('window.__test && window.__stage && window.__stage.time > 0.5', null, { timeout: 180e3 })
  await s.begin(); await s.wait(3)
  await act(s, [[0, 0.6, 0.45], [0.2, 0.6, 0.42], [0.25, 0.6, 0.42, 1], [0.7, 0.46, 0.34, 1], [1.1, 0.34, 0.5, 1], [1.5, 0.45, 0.7, 1], [1.55, 0.45, 0.7], [1.8, 0.8, 0.85]])
  await s.wait(2)
  s.log('strokes before', await s.eval('window.__test.pile.count'))
  await s.page.reload(); await ready()
  s.log('strokes after', await s.eval('window.__test.pile.count'))
  await s.snap('tomorrow-title')
  await s.begin(); await s.wait(3); await s.snap('tomorrow')
  for (const [w, h] of [[760, 900], [390, 844], [1500, 620]]) { await s.page.setViewportSize({ width: w, height: h }); await s.wait(1); await s.snap(`${w}x${h}`) }
  await s.page.setViewportSize({ width: 1200, height: 750 })
  await s.page.emulateMedia({ reducedMotion: 'reduce' }); await s.page.reload(); await ready()
  await s.begin(); await s.wait(2.5); await s.snap('less-motion')
}
