import type { Shot } from '../../../tools/shot'
/** A thumb on a phone: --phone --query hour=12.8 */
export default async (s: Shot) => {
  const cdp = await s.page.context().newCDPSession(s.page), { width: w, height: h } = s.page.viewportSize()!
  const touch = (type: string, x?: number, y?: number) => cdp.send('Input.dispatchTouchEvent', { type: type as any, touchPoints: x === undefined ? [] : [{ x: x * w, y: y! * h, radiusX: 12, radiusY: 14, force: 0.5 }] })
  const swipe = async (pts: [number, number][], seconds: number) => { await touch('touchStart', ...pts[0]); for (let i = 1; i < pts.length; i++) for (let k = 1; k <= 6; k++) { const a = pts[i - 1], b = pts[i]; await touch('touchMove', a[0] + (b[0] - a[0]) * k / 6, a[1] + (b[1] - a[1]) * k / 6); await s.wait(seconds / (pts.length - 1) / 6) } await touch('touchEnd') }
  const state = (n: string) => s.page.evaluate((n) => { const t = (window as any).__test; return `${n}: at ${t.r.at.toFixed(2)} kneel ${t.r.kneel.toFixed(2)} kind ${t.hand.kind} busy ${t.hand.busy}` }, n).then((x) => console.log(x))
  await s.wait(0.6); await s.snap('title')
  const b = (await s.page.locator('.enter').boundingBox())!
  await touch('touchStart', (b.x + b.width / 2) / w, (b.y + b.height / 2) / h); await touch('touchEnd')
  await s.wait(3.6); await s.snap('in'); await state('in')
  await swipe([[0.3, 0.62], [0.42, 0.48], [0.5, 0.62], [0.62, 0.46]], 0.5); await s.wait(0.5); await s.snap('swipe')
  for (const [x, y] of [[0.3, 0.75], [0.45, 0.78], [0.6, 0.75]] as const) { await touch('touchStart', x, y); await s.wait(0.05); await touch('touchEnd'); await s.wait(0.15) }
  await s.wait(0.8); await s.snap('taps'); await state('taps')
  // The coin, then an older slab, then back.
  console.log('buttons', await s.page.evaluate(() => [...document.querySelectorAll('button')].map((x) => x.className + ':' + x.textContent?.slice(0, 30)).join(' | ')))
  await s.page.setViewportSize({ width: 844, height: 390 }); await s.wait(1.5); await s.snap('turned'); await s.page.setViewportSize({ width: 390, height: 844 }); await s.wait(1)
  await swipe([[0.4, 0.6], [0.5, 0.62]], 0.2)
  await Promise.all([touch('touchStart', 0.5, 0.06), touch('touchEnd')]); await s.wait(4.5); await s.snap('walked'); await state('walked')
}
