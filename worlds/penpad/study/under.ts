import type { Shot } from '../../../tools/shot'
/** Pressing on a sheet under the glass, by mouse, twice: a look, and back to the pad. */
export default async (s: Shot) => {
  await s.begin(); await s.wait(1.2)
  await s.move(0.035, 0.42, 0.5); await s.wait(0.8); await s.down(); await s.up(); await s.wait(1.8); await s.snap('leaned over')
  await s.move(0.6, 0.5, 0.5); await s.down(); await s.up(); await s.wait(1.5); await s.snap('back at the pad')
}
