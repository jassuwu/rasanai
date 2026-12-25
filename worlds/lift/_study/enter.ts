import type { Shot } from '../../../tools/shot'
import { snap, where } from './kit.ts'
/** A real click on the button, and then nobody touches the mouse. Also what the first visit has fetched by then. */
export default async (s: Shot) => {
  const box = (await s.page.locator('.title .enter').boundingBox())!
  const size = s.page.viewportSize()!
  await s.move((box.x + box.width / 2) / size.width, (box.y + box.height / 2) / size.height, 0.5)
  await s.wait(0.6)
  await s.page.mouse.down(); await s.page.mouse.up()
  await s.page.waitForFunction(() => (window as any).__stage.begun, null, { timeout: 60e3 })
  await s.page.waitForFunction(() => (window as any).__test.w.open > 0.25, null, { timeout: 60e3, polling: 'raf' })
  for (let i = 0; i < 9; i++) { await snap(s, 't' + i); await where(s, 't' + i); await s.wait(0.8) }
}
