import type { Shot } from '../../../tools/shot'
import { hour, point, word } from './kit.ts'
/** Wetness by the hour, close and sitting back: --query "hour=6.5&day=2026-12-24" --size 1280x800 */
export default async (s: Shot) => {
  await s.begin(); await s.wait(3); await word(s, 'oh', 420, 600, 200, 0.5); await point(s, 1100, 1000, 0.2); await s.snap('6.5')
  await point(s, 720, 760, 0.3); await hour(s, 9.5); await s.wait(0.6); await s.snap('9.5')
}
