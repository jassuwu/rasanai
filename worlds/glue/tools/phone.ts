// A thumb on glass, with real touches.   bun tools/shot.ts glue worlds/glue/tools/phone.ts --phone
import type { Shot } from '../../../tools/shot'
import { facts, hide, rim } from './a'

export default async (s: Shot) => {
  const cdp = await s.page.context().newCDPSession(s.page), { width: W, height: H } = s.page.viewportSize()!
  const touch = (type: string, x?: number, y?: number) => cdp.send('Input.dispatchTouchEvent', { type: type as any, touchPoints: x === undefined ? [] : [{ x: x * W, y: y! * H }] })
  const frame = () => s.page.evaluate(() => new Promise((ok) => requestAnimationFrame(ok)))
  const swipe = async (a: [number, number], b: [number, number], frames: number, snap?: string) => {
    await touch('touchStart', ...a)
    for (let i = 1; i <= frames; i++) { const k = i / frames, e = k * k * (3 - 2 * k); await touch('touchMove', a[0] + (b[0] - a[0]) * e, a[1] + (b[1] - a[1]) * e); await frame(); if (snap && i === Math.round(frames * 0.7)) await s.snap(snap) }
    await touch('touchEnd')
  }
  const mode = async () => JSON.parse(await facts(s)).mode as string
  const run = (t: number) => s.eval(`window.__test.ahead(${t})`)
  await s.wait(0.5); await s.snap('title')
  const b = await s.page.locator('.enter').boundingBox()
  await s.page.touchscreen.tap(b!.x + b!.width / 2, b!.y + b!.height / 2)
  await s.page.waitForFunction(() => (window as any).__stage.begun, null, { timeout: 20e3 })
  await run(1.2); await s.wait(0.2); await s.snap('palm')
  for (let k = 0; k < 9 && /peel|lay/.test(await mode()); k++) {
    if ((await mode()) === 'lay') { await run(1.4); continue }
    const at = await rim(s, [0.6, 0.35, 0.7, 0.5][k % 4], [0.4, 0.62, 0.5, 0.55][k % 4])
    const up = at[1] > 0.52 ? -1 : 1
    await swipe(at, [at[0] - 0.08, at[1] + 0.2 * up], 36, k < 2 ? 'swipe-' + (k + 1) : undefined)
    s.log(`swipe ${k + 1}`, await facts(s))
    await run(0.4)
  }
  await run(2.6); await s.wait(0.2); await s.snap('window')
  await swipe([0.5, 0.5], [0.5, 0.5], 2); await run(2.4); await s.wait(0.1); await s.snap('laid'); s.log(await facts(s))
  const at = await s.eval(`(() => { const { bottle, camera, THREE } = window.__test, q = new THREE.Vector3().copy(bottle.group.position); q.y += 0.05; q.project(camera); return [(q.x + 1) / 2, (1 - q.y) / 2] })()`) as [number, number]
  s.log('bottle at', at.map((x) => x.toFixed(2)).join(' '))
  await swipe(at, at, 2); await run(1.5)
  await swipe([0.4, 0.5], [0.6, 0.6], 60, 'squeeze'); await run(2.6); await s.wait(0.1); await s.snap('after'); s.log(await facts(s))
  void hide
}
