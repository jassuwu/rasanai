/** Forty seconds in real time for the recorder: `--audio --query hour=15.5`. Down, a hand on the boards, eyes shut, into the light, eyes open. */
import type { Shot } from '../../../tools/shot'
export default async (s: Shot) => {
  await s.wait(1); await s.page.click('.enter')
  await s.page.waitForFunction(() => (window as any).__test.me.lying, null, { timeout: 60e3 })
  await s.wait(1.5)
  for (const [x, y] of [[0.4, 0.8], [0.6, 0.86], [0.42, 0.82]] as const) await s.move(x, y, 0.8)
  await s.page.keyboard.down('Space'); await s.wait(3)
  await s.page.keyboard.down('ArrowLeft'); await s.wait(1.5); await s.page.keyboard.up('ArrowLeft'); await s.wait(5)
  await s.page.keyboard.up('Space'); await s.wait(2)
  await s.eval('__test.catNow("curled")'); await s.wait(1.5)
  const [x, y] = JSON.parse(await s.eval('__test.where()') as string) as [number, number]
  await s.move(x + 0.12, y - 0.03, 0.6); for (const d of [-0.08, 0.1, -0.06]) await s.move(x + d, y - 0.02, 1.1)
  await s.wait(1); await s.snap('stroking')
}
