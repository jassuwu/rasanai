import type { Shot } from '../../../tools/shot'
import { arrive, inside, snap, where } from './kit.ts'
/** Every floor through the open doors. */
export default async (s: Shot) => {
  await inside(s, 12)
  await s.page.waitForFunction(() => [...(window as any).__test.floors.all()].length >= 7, null, { timeout: 60e3 })
  for (const f of [0, 1, 4, 7, 9, 2, 3]) { await arrive(s, f); await s.wait(0.35); await snap(s, 'floor-' + f); await where(s, 'floor-' + f) }
}
