import type { Shot } from '../../../tools/shot'
import { hour, point, take, word } from './kit.ts'
/** Early, then under the lamp: --query "hour=8.5&day=2026-12-24" --size 1280x800 */
export default async (s: Shot) => {
  await s.begin(); await s.wait(3); await word(s, 'mo', 380, 560, 200, 0.6); await point(s, 1000, 900, 0.2); await s.snap('early'); await s.wait(1.6); await s.snap('early, water back')
  await hour(s, 20.4); await take(s, 'finger'); await point(s, 960, 700, 0.3); await s.wait(0.6); await s.down(); await s.wait(1.7); await s.snap('night hand'); await s.up(); await s.wait(1.4); await s.snap('night'); await s.wait(5.5); await s.snap('night, back')
}
