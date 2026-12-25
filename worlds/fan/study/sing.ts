import type { Shot } from '../../../tools/shot'
/** bun tools/shot.ts fan worlds/fan/study/sing.ts. The flower: from the bed, at the wires, opening, sliding up, held long. */
export default async (s: Shot) => {
  const hum = (hz: number, v = 0.85) => s.eval(`__test.machine.pretend(${v}, ${hz}); 0`)
  await s.begin(); await s.wait(3.2); await hum(140); await s.wait(0.9); await s.snap('bed'); await hum(140, 0); await s.wait(0.4)
  await s.eval(`__test.lean(1); 0`); await s.wait(1.1); await s.snap('leaning'); await hum(140); await s.wait(0.15); await s.snap('0.15'); await s.wait(1.25); await s.snap('1.4')
  await hum(180); await s.wait(0.12); await s.snap('sliding'); await s.wait(0.8); await s.snap('180'); await hum(290); await s.wait(0.9); await s.snap('290')
  await s.wait(3.4); await s.snap('held'); s.log('held', await s.eval('__test.petals.held'))
}
