import type { Shot } from '../../../tools/shot'
import { inside, tell, snap } from './kit.ts'
export default async (s: Shot) => {
  await inside(s)
  await tell(s)
  await snap(s, 'front')
  await s.move(0.12, 0.45, 0.3); await s.wait(0.9); await snap(s, 'left')
  await s.move(0.88, 0.62, 0.3); await s.wait(0.9); await snap(s, 'right')
  await s.move(0.5, 0.06, 0.3); await s.wait(0.9); await snap(s, 'up')
  await s.move(0.5, 0.95, 0.3); await s.wait(0.9); await snap(s, 'down')
}
