import type { Shot } from '../../../tools/shot'
import { tell, snap } from './kit.ts'
export default async (s: Shot) => {
  await s.wait(1.4); await snap(s, 'title')
  await s.page.waitForFunction(() => (window as any).__test.cast.length > 2, null, { timeout: 120e3 })
  await s.begin(); await s.wait(0.3)
  await s.eval('__test.skip(4.9)')
  for (const n of [1, 2, 3]) { await s.wait(0.45); await snap(s, 'open-' + n) }
  await s.wait(0.9); await snap(s, 'step-in')
  await s.wait(1); await snap(s, 'past-them')
  await s.wait(1.1); await snap(s, 'turning')
  await s.wait(1.4); await snap(s, 'settled')
  await tell(s)
}
