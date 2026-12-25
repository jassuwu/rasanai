// The slow pull from the wrist, looked at while it comes off, and then from the other sides.
import type { Shot } from '../../../tools/shot'
import { enter, quick, rim } from './a'
export default async (s: Shot) => {
  await enter(s, 0.2)
  const q = quick(s)
  await q.run(0.6)
  let at = await rim(s, 0.3, 0.8)
  await q.to(at[0], at[1], 0.4); await q.run(0.3); await q.down()
  await q.to(at[0] + 0.06, at[1] - 0.12, 1.5); await q.snap('wrist-1')
  await q.to(at[0] + 0.13, at[1] - 0.24, 1.8); await q.snap('wrist-2')
  await q.to(at[0] + 0.2, at[1] - 0.38, 2); await q.snap('wrist-3')
  await q.up(); await q.run(0.6); await q.snap('let-go')
  at = await rim(s, 0.46, 0.2)
  await q.to(at[0], at[1], 0.4); await q.run(0.3); await q.down()
  await q.to(at[0] + 0.02, at[1] + 0.24, 2); await q.snap('down')
  await q.up(); await q.run(0.4)
}
