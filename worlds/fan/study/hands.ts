import type { Shot } from '../../../tools/shot'
/** bun tools/shot.ts fan worlds/fan/study/hands.ts [--phone] [--dpr 2]. The hand on both ends of the row of keys and on the knob: the cut end of the arm must never show. Then a note in the water. */
export default async (s: Shot) => {
  await s.begin(); await s.wait(2.2)
  for (const i of [0, 3, 4]) { await s.eval(`__test.point(${i}); 0`); await s.wait(0.8); await s.snap('at-' + i) }
  await s.eval(`__test.point(-1); 0`); await s.wait(1); await s.snap('still'); await s.eval(`__test.machine.pretend(0.8, 130); 0`); await s.wait(1); await s.snap('low'); await s.eval(`__test.machine.pretend(0.8, 330); 0`); await s.wait(1.2); await s.snap('high')
}
