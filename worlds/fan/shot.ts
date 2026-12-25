import type { Shot } from '../../tools/shot'

/** Walks through every state: the dark room, the switch, the run-up, the face at the wires, a hum, a hand on the keys, the turn, the run-down. */
export default async (s: Shot) => {
  await s.eval(`document.head.append(Object.assign(document.createElement('style'), { textContent: 'vite-error-overlay{display:none}' })); 0`)
  await s.wait(2); await s.snap('title')
  await s.begin(); await s.wait(0.9); await s.snap('spinning-up')
  await s.wait(3.6); await s.snap('running')
  await s.move(0.55, 0.45, 0.4); await s.down(); await s.wait(1.8); await s.snap('leaning-in')
  await s.eval(`__test.machine.pretend(0.85, 157); 0`); await s.wait(0.35); await s.snap('first-syllable'); await s.wait(1.2); await s.snap('held-note')
  await s.eval(`__test.machine.pretend(0); 0`); await s.up(); await s.wait(1.8); await s.snap('leaning-away')
  await s.eval(`__test.point(3); 0`); await s.wait(0.9); await s.snap('hand'); await s.eval(`__test.choose(3); __test.point(-1); 0`)
  await s.eval(`__test.machine.knob(true); 0`); await s.wait(2.4); await s.snap('turned-away'); await s.wait(4); await s.snap('coming-back')
  await s.move(0.05, 0.5, 0.8); await s.wait(0.8); await s.snap('look-left'); await s.move(0.97, 0.75, 1); await s.wait(0.8); await s.snap('look-right'); await s.move(0.5, 0.5, 0.6)
  await s.eval(`__test.machine.knob(false); __test.choose(0); 0`); await s.wait(7); await s.snap('running-down')
}
