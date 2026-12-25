import type { Shot } from '../../../tools/shot'
import { go, hour, point, take, trace } from './kit.ts'
import { fill } from './old.ts'
import { awake } from './third.ts'
/** The bite up close, the whole hand, old slabs, the lamp: --query "hour=12.6&day=2027-01-13" */
export default async (s: Shot) => {
  await awake(s); await fill(s, false)
  await s.begin(); await s.wait(2.9); await s.snap('knelt')
  await point(s, 640, 760, 0.3); await s.wait(1.4)
  await s.down(); await s.burst('bite', 4, 0.5)
  await point(s, 760, 720, 0.5); await s.snap('groove'); await s.up(); await s.wait(0.12); await s.snap('lift')
  await take(s, 'finger'); await s.wait(0.6); await point(s, 860, 800, 0.3); await s.wait(0.3)
  await s.down(); await s.wait(1.9); await s.snap('palm'); await s.up(); await s.wait(0.6)
  await take(s, 'stick'); await point(s, 1100, 1000, 0.3); await s.wait(0.7); await s.snap('palm-up')
  await hour(s, 22.2); await trace(s, [[420, 820], [480, 700], [540, 820]], 0.9); await s.snap('h22')
  await go(s, 1); await s.wait(3); await hour(s, 15.6); await s.snap('one')
  await go(s, 24); await s.wait(6); await s.snap('before')
}
