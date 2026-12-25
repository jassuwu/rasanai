import type { Shot } from '../../../tools/shot'
/** The dearest moment: bent over the cushion with the hand on it. */
export default async (s: Shot) => { await s.begin(); await s.eval('window.__test.sit()'); await s.eval('window.__test.lean(1)'); await s.wait(1.5); await s.move(0.5, 0.55, 0.3); await s.wait(0.5) }
