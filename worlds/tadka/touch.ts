import type { Shot } from '../../tools/shot'
/** The whole of it by thumb, with real touch events: quick swipes, no aiming twice, no waiting around. */
export default async (s: Shot) => {
  const cdp = await s.page.context().newCDPSession(s.page), { width: w, height: h } = s.page.viewportSize()!
  const ask = <T>(f: string) => s.eval<T>(`(() => { const T = window.__test; return ${f} })()` as any)
  const at = (x: number, y: number, z: number) => ask<[number, number]>(`T.at(${x}, ${y}, ${z})`)
  const send = (type: 'touchStart' | 'touchMove' | 'touchEnd', p?: [number, number]) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: p ? [{ x: p[0] * w, y: p[1] * h, radiusX: 11, radiusY: 14, force: 1 }] : [] })
  /** A thumb comes down a little off, speeds along an arc and leaves while it is still moving. */
  const swipe = async (from: [number, number], to: [number, number], sec: number, hold = 0, shot?: string) => {
    await send('touchStart', from)
    if (hold) await s.wait(hold)
    const t0 = await ask<number>('T.st.time')
    for (;;) {
      const k = Math.min(1, ((await ask<number>('T.st.time')) - t0) / sec), e = 1 - (1 - k) ** 1.7, bow = Math.sin(k * Math.PI) * 0.02
      await send('touchMove', [from[0] + (to[0] - from[0]) * e + bow, from[1] + (to[1] - from[1]) * e])
      if (k >= 1) break
      await s.eval('new Promise(requestAnimationFrame)' as any)
    }
    if (shot) await s.snap(shot)
    await send('touchEnd')
  }
  const tell = async (what: string) => s.log(what.padEnd(20), JSON.stringify(await ask(`({ oil: +(T.oil.volume * 1e6).toFixed(1), inPan: T.bodies.filter((b) => b.alive && !b.inPot && b.inOil > 0).length, inPot: T.bodies.filter((b) => b.alive && b.inPot).length, held: T.hands.carrying, tilt: +T.hands.tilt.toFixed(2), lid: T.hands.lidOn })`)))
  await s.wait(0.6); await s.snap('title')
  const b = await s.page.locator('.enter').boundingBox()
  if (b) { await send('touchStart', [(b.x + b.width / 2) / w, (b.y + b.height / 2) / h]); await send('touchEnd') }
  await s.page.waitForFunction(() => (window as any).__stage.begun, null, { timeout: 20e3 })
  await s.wait(2.2); await s.snap('lit')
  const src = async (take: string): Promise<[number, number]> => { const c = await ask<number[]>(`T.source('${take}')`); return at(c[0], c[1], c[2]) }
  const middle = () => at(0.01, 0.07, 0.0)
  for (const take of ['rai', 'patta', 'mirch']) {
    await swipe(await src(take), await middle(), 0.22, take === 'rai' ? 0.25 : 0.05, take === 'rai' ? 'carry' : undefined)
    await s.wait(0.9); await tell(take)
    if (take === 'rai') { await ask('void (T.oil.t = 184)'); await s.wait(1.6); await s.snap('pops') }
  }
  await s.snap('cooking')
  const g = await at(-0.07, 0.115, 0.205), q: [number, number] = [g[0] - 0.24, g[1] - 0.1]
  // One flick from the handle toward the pot, a thumb long, and the thumb is gone again.
  await send('touchStart', g); await s.wait(0.05)
  const t0 = await ask<number>('T.st.time')
  for (let k = 0; k < 1;) { k = Math.min(1, ((await ask<number>('T.st.time')) - t0) / 0.3); await send('touchMove', [g[0] + (q[0] - g[0]) * k, g[1] + (q[1] - g[1]) * k]); await s.eval('new Promise(requestAnimationFrame)' as any) }
  await send('touchEnd'); await s.wait(0.7); await s.snap('tipping'); await s.wait(0.5); await s.snap('cloud'); await s.wait(1.6)
  await s.wait(2); await s.snap('after'); await tell('poured')
  await swipe(await at(-0.128, 0.018, -0.281), await at(-0.285, 0.19, -0.075), 0.35, 0.05)
  await s.wait(1.2); await s.snap('lid'); await tell('lid')
}
