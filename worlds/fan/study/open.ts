import type { Shot } from '../../../tools/shot'
/** A stranger's first seconds, with a real click on the button. */
export default async (s: Shot) => {
  s.log(JSON.stringify(await s.eval(`performance.getEntriesByType('resource').filter((r) => r.duration > 250 || r.transferSize > 6e5).map((r) => [r.name.split('/').slice(-2).join('/').split('?')[0], Math.round(r.startTime), Math.round(r.duration), Math.round(r.transferSize / 1024)])`)))
  s.log('marks', JSON.stringify(await s.eval(`performance.getEntriesByType('measure').map((m) => [m.name, Math.round(m.startTime), Math.round(m.duration)])`)))
  await s.wait(1); await s.snap('title')
  const b = await s.page.locator('.enter').boundingBox()
  if (b) { await s.move((b.x + b.width / 2) / 1280, (b.y + b.height / 2) / 720, 0.2); await s.down(); await s.up() }
  await s.wait(0.6); await s.snap('entered-0.6'); await s.wait(1.6); await s.snap('entered-2.2')
}
