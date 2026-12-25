/** A phone in one hand: real touches only, no hooks that move anything. `--phone`, and `--query hour=15.5`. */
import type { Shot } from '../../../tools/shot'
export default async (s: Shot) => {
  const cdp = await s.page.context().newCDPSession(s.page), { width: W, height: H } = s.page.viewportSize()!
  const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd', x = 0, y = 0) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x: x * W, y: y * H }] })
  const frame = () => s.page.evaluate(() => new Promise((ok) => requestAnimationFrame(ok)))
  const swipe = async (a: [number, number], b: [number, number], frames: number) => {
    await touch('touchStart', ...a)
    for (let i = 1; i <= frames; i++) { const k = i / frames, e = k * k * (3 - 2 * k); await touch('touchMove', a[0] + (b[0] - a[0]) * e, a[1] + (b[1] - a[1]) * e); await frame() }
    await touch('touchEnd')
  }
  const T = async () => JSON.parse(await s.eval('JSON.stringify(__test.state())') as string)
  await s.wait(2.5); await s.snap('title')
  const b = (await s.page.locator('.enter').boundingBox())!
  await s.page.touchscreen.tap(b.x + b.width / 2, b.y + b.height / 2)
  await s.page.waitForFunction(() => (window as any).__test.me.lying, null, { timeout: 60e3 })
  await s.wait(0.8); await s.snap('down')
  const a = await T()
  for (let i = 0; i < 3; i++) { await swipe([0.7, 0.62], [0.32, 0.6], 14); await s.wait(1.4) }
  const c = await T()
  s.log('three swipes moved', Math.hypot(c.x - a.x, c.z - a.z).toFixed(2), 'm, light', a.light.toFixed(2), '->', c.light.toFixed(2))
  await s.snap('swiped')
  await touch('touchStart', 0.4, 0.4); await s.wait(0.9); await s.snap('closing'); await s.wait(1.6)
  s.log('eyes', (await T()).shut.toFixed(2)); await s.snap('shut')
  await touch('touchEnd'); await s.wait(1.2); s.log('eyes', (await T()).shut.toFixed(2)); await s.snap('open')
}
