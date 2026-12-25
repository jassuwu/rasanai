import type { Shot } from '../../../tools/shot'
import { inside, snap, where } from './kit.ts'
/** `--size 1512x982`: the landing doors in the first seconds, then the car doors with faces in them. */
export default async (s: Shot) => {
  await s.wait(1.5); await snap(s, 'title')
  await s.page.waitForFunction(() => (window as any).__test.cast.length > 2, null, { timeout: 120e3 })
  await s.begin(); await s.wait(1.2); await snap(s, 'landing'); await where(s, 'landing')
  await s.eval('__test.skip(16)'); await s.wait(1)
  await snap(s, 'riding'); await where(s, 'riding')
  await s.eval('__test.skip(9)'); await s.wait(0.6); await snap(s, 'later'); await where(s, 'later')
}
