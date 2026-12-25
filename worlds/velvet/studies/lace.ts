import type { Shot } from '../../../tools/shot'
import { CAT, WHISKERS, inked } from './cat'
import { CLEAN } from './clean'

/** The light through the curtain, from both places you look at it. */
export default async (s: Shot) => {
  await s.eval(CLEAN); await s.begin()
  await s.eval(`(() => { const t = window.__test; t.at(0.08, false); t.sit(); t.lean(0) })()`)
  await s.wait(1.6); await s.snap('back')
  await s.eval(inked([...CAT, ...WHISKERS], 0.52, 0.33, 1.12)); await s.eval('window.__test.lean(0.9)'); await s.wait(1.6); await s.snap('over')
  await s.eval('window.__test.at(0.6)'); await s.wait(1); await s.snap('later')
}
