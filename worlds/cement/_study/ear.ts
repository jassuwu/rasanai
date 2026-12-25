import type { Shot } from '../../../tools/shot'
import { go, point, take, trace } from './kit.ts'
/** What it sounds like, with the time of each part: --audio --size 640x400 --query hour=12.8 */
export default async (s: Shot) => {
  const t0 = await s.page.evaluate(() => (window as any).__audio.ctx.currentTime)
  const at = async (n: string) => console.log(n, (await s.page.evaluate(() => (window as any).__audio.ctx.currentTime) - t0).toFixed(1))
  await s.begin(); await at('street'); await s.wait(4.5)
  await point(s, 420, 640, 0.3); await at('slow line'); await trace(s, [[420, 640], [560, 600], [760, 640]], 2.6)
  await at('fast writing'); await trace(s, [[420, 760], [480, 700], [540, 760], [600, 700], [660, 760], [720, 700], [780, 760]], 1.8)
  await at('taps'); for (let i = 0; i < 3; i++) { await point(s, 500 + i * 90, 860, 0.12); await s.down(); await s.wait(0.06); await s.up(); await s.wait(0.2) }
  await take(s, 'finger'); await s.wait(0.6); await point(s, 900, 800, 0.2); await at('palm'); await s.down(); await s.wait(1.7); await s.up(); await s.wait(1)
  await at('coin'); await take(s, 'coin'); await s.wait(0.8); await trace(s, [[420, 480], [620, 460]], 0.8)
  await at('walk'); await go(s, 2); await s.wait(3); await at('end')
}
