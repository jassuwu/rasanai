import type { Shot } from '../../../tools/shot'

/** Run with --phone. Real touches: a tap on the button, a thumb's flick, a slow line, a double tap for the nail, a held palm, a second finger. */
export default async (s: Shot) => {
  const c = await s.page.context().newCDPSession(s.page), { width: W, height: H } = s.page.viewportSize()!
  type P = [number, number]
  const send = (type: 'touchStart' | 'touchMove' | 'touchEnd' | 'touchCancel', ...pts: P[]) => c.send('Input.dispatchTouchEvent', { type, touchPoints: pts.map(([x, y], id) => ({ x: x * W, y: y * H, id, radiusX: 9, radiusY: 11, force: 0.6 })) })
  const swipe = async (a: P, b: P, seconds: number, bow = 0.05) => {
    const n = Math.max(3, Math.round(seconds * 30)), t0 = await s.eval<number>('window.__stage.time')
    await send('touchStart', a)
    for (let i = 1; i <= n; i++) {
      await s.page.waitForFunction(`window.__stage.time >= ${t0 + (i / n) * seconds}`)
      const k = i / n; await send('touchMove', [a[0] + (b[0] - a[0]) * k + Math.sin(k * 3.14) * bow, a[1] + (b[1] - a[1]) * k])
    }
    await send('touchEnd')
  }
  const said = async (name: string) => s.log(name, await s.eval(`(() => { const t = window.__test, x = t.touch; return JSON.stringify({ strokes: t.pile.count, mode: x.mode, landed: x.landed, lifted: x.lifted, down: t.p.down, scroll: scrollY }) })()`))
  await s.wait(1); await s.snap('title')
  const b = await s.page.locator('button', { hasText: 'sit down' }).boundingBox()
  const at: P = [(b!.x + b!.width / 2) / W, (b!.y + b!.height / 2) / H]
  s.log('button', Math.round(b!.width), 'x', Math.round(b!.height))
  await send('touchStart', at); await send('touchEnd'); await s.wait(2.2); await s.snap('seated'); await said('before')
  await swipe([0.68, 0.72], [0.42, 0.55], 0.22); await said('thumb flick'); await s.wait(1); await s.snap('flick')
  await swipe([0.3, 0.5], [0.34, 0.8], 0.9, 0.12); await swipe([0.62, 0.8], [0.6, 0.5], 0.7, -0.1); await said('two lines'); await s.wait(0.4)
  await send('touchStart', [0.5, 0.6]); await send('touchEnd'); await s.wait(0.12); await swipe([0.5, 0.6], [0.5, 0.78], 0.6, 0.1); await said('nail'); await s.wait(0.5); await s.snap('lines')
  await send('touchStart', [0.7, 0.62]); await s.wait(1); await said('held'); await send('touchMove', [0.55, 0.66]); await s.wait(0.2); await send('touchMove', [0.4, 0.72]); await s.wait(0.3); await s.snap('palm'); await send('touchEnd')
  await send('touchStart', [0.3, 0.6]); await send('touchStart', [0.3, 0.6], [0.8, 0.9]); await s.wait(0.1)
  for (let i = 1; i < 8; i++) { await send('touchMove', [0.3 + i * 0.02, 0.6], [0.8, 0.9 - i * 0.01]); await s.wait(0.05) }
  await said('second finger'); await send('touchEnd'); await s.wait(0.5); await said('all up'); await s.snap('second')
}
