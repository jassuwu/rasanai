import type { Shot } from '../../../tools/shot'
import { CAT, WHISKERS, inked } from './cat'

/** The lamp coming on, frame by frame, the way it comes on in the room. */
export default async (s: Shot) => {
  await s.begin()
  await s.eval(`(() => { const t = window.__test; t.at(1.6, false); t.sit(); t.lean(0.6) })()`)
  await s.wait(1.5); await s.eval(inked([...CAT, ...WHISKERS], 0.52, 0.33, 1.12)); await s.wait(0.5); await s.snap('before')
  await s.eval('window.__test.light.light(true)')
  await s.burst('on', 6, 1)
}
