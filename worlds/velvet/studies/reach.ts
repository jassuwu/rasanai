import type { Shot } from '../../../tools/shot'
import { CLEAN } from './clean'

/** The arm wherever a pointer can send it, and a hand on the crochet cushion. PART=arm or wool for half of it. */
export default async (s: Shot) => {
  const part = process.env.PART
  await s.eval(CLEAN); await s.begin()
  await s.eval('(() => { const t = window.__test; t.at(0.08); t.sit(); t.lean(1) })()'); await s.wait(1)
  if (part !== 'wool') for (const [x, y] of [[0.3, 0.3], [0.55, 0.3], [0.75, 0.3], [0.3, 0.4], [0.55, 0.42], [0.3, 0.65]]) { await s.move(x, y, 0.35); await s.wait(0.7); await s.snap(`at ${x} ${y}`) }
  if (part === 'arm') return
  await s.move(0.6, 0.18, 0.4); await s.wait(0.7); await s.snap('wool over')
  await s.down(); await s.wait(0.35); await s.snap('wool press')
  await s.move(0.55, 0.12, 0.25); await s.wait(0.1); await s.snap('wool drag')
  await s.up(); await s.wait(0.08); await s.snap('wool up'); await s.wait(0.5)
  await s.move(0.45, 0.6, 0.2); await s.down(); await s.move(0.6, 0.2, 0.5); await s.wait(0.3); await s.snap('from seat to wool'); await s.up()
  await s.wait(0.4); await s.move(0.6, 0.15, 0.3); await s.down(); await s.wait(0.3); await s.move(0.45, 0.75, 0.9); await s.snap('from wool to seat'); await s.move(0.3, 0.6, 0.5); await s.snap('and on'); await s.up()
  s.log('strokes', await s.eval('window.__test.pile.count'))
}
