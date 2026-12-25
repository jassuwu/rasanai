import type { Shot } from '../../tools/shot'

/** The whole of it as somebody would play it, with nothing but a mouse, or a thumb under --phone. */
export default async (s: Shot) => {
  const { page } = s, { width: w, height: h } = page.viewportSize()!
  const glass = (await s.eval(`matchMedia('(pointer: coarse)').matches`)) as boolean
  const line = glass ? await page.context().newCDPSession(page) : null
  const put = (type: string, x = 0, y = 0) => line!.send('Input.dispatchTouchEvent' as any, { type, touchPoints: type === 'touchEnd' ? [] : [{ x: x * w, y: y * h, radiusX: 9, radiusY: 12 }] } as any)
  /** From one place to another in so many seconds, pressed all the way. */
  const swipe = async (x0: number, y0: number, x1: number, y1: number, seconds: number, last = async () => {}) => {
    if (!glass) { await s.move(x0, y0, 0.25); await s.wait(0.2); await s.down(); await s.move(x1, y1, seconds); await last(); await s.up(); return }
    const now = () => s.eval('__stage.time') as Promise<number>
    const from = await now()
    await put('touchStart', x0, y0)
    for (let k = 0; k < 1; ) { k = Math.min(1, ((await now()) - from) / seconds); await put('touchMove', x0 + (x1 - x0) * k, y0 + (y1 - y0) * k); await s.eval('new Promise(requestAnimationFrame)') }
    await last()
    await put('touchEnd')
  }
  const look = async (x: number, y: number, seconds: number) => { if (glass) await swipe(0.5, 0.55, x, y, seconds); else await s.move(x, y, seconds) }

  await s.wait(1); await s.snap('title')
  await s.begin(); await s.wait(1.6); await s.snap('box')
  await swipe(0.5, 0.78, glass ? 0.78 : 0.70, 0.78, 0.3); await s.wait(0.15); await s.snap('tray-out')
  await s.wait(1.6); await s.snap('in-hand')
  await swipe(0.44, 0.60, 0.54, 0.60, 1.3, () => s.snap('too-slow')); await s.wait(0.3)
  await swipe(0.40, 0.60, glass ? 0.72 : 0.60, 0.60, 0.18)
  await s.burst('flare', 3, 0.5)
  await s.wait(0.9); await look(0.45, 0.5, 0.4); await s.wait(0.5); await s.snap('it-settles')
  await look(0.12, 0.5, 0.5); await s.wait(1.1); await look(0.5, 0.45, 0.4); await s.wait(0.4); await s.snap('look-left')
  await look(0.92, 0.5, 0.5); await s.wait(2.2); await look(0.5, 0.48, 0.4); await s.wait(0.4); await s.snap('look-right')
  await s.key('KeyW', 1.3); await s.snap('nearer')
  await s.wait(6); await s.snap('burning-low')
  await s.wait(5.5); await s.snap('out')
  await s.wait(5); await s.snap('that-was-todays')
  await s.wait(9); await look(0.62, 0.5, 0.6); await s.snap('what-is-left')
  // the same browser, later the same day. a page that goes away takes its sound recording with it.
  if (process.argv.includes('--audio')) return
  await page.reload({ waitUntil: 'commit' })
  await page.waitForFunction(() => (window as any).__stage?.ready, null, { timeout: 90e3 })
  await s.wait(6); await s.snap('later')
}
