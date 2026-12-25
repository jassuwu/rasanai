import type { Shot } from '../../../tools/shot'
import { face, inside, snap, until } from './kit.ts'
/** `--phone`: a tap on a face between floors, the meeting, and whether the view stays where it was left. */
export default async (s: Shot) => {
  const cdp = await s.page.context().newCDPSession(s.page)
  const size = s.page.viewportSize()!
  const tap = async (x: number, y: number) => {
    const p = [{ x: x * size.width, y: y * size.height }]
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: p }); await s.wait(0.06)
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
  }
  const yaw = () => s.eval('[+__test.me.yaw.toFixed(3), +__stage.stage.camera.rotation.x.toFixed(3)].join()')
  await inside(s, 17)
  for (let i = 0, ok = false; i < 4 && !ok; i++) {
    await until(s, 't.w.open < 0.001 && t.mine.settled && t.w.moving > 0.8 && t.all.some((x) => !x.real && x.inside && x.ready && x.settled && x.rider.k !== "phone" && t.me.clear(x, t.all))', 60)
    const [x, y] = await face(s, 0)
    await tap(x, y); await s.wait(0.9)
    await s.eval(`(() => { const t = __test, l = t.all.filter((x) => !x.real && x.inside), c = l.filter((x) => x.ready && x.rider.k !== 'phone' && t.me.clear(x, t.all)); if (c.length) t.stare(l.indexOf(c[0])) })()`)
    ok = await s.page.waitForFunction(() => (window as any).__test.gaze.met, null, { timeout: 5e3 }).then(() => true, () => false)
    s.log('try', i, 'at', x.toFixed(2), y.toFixed(2), 'met', ok, 'sees', await s.eval('__test.me.regard.kind'), await yaw())
    if (!ok) { await s.eval('__test.skip(6)'); continue }
    await s.wait(0.6); await snap(s, 'met'); await s.wait(0.6)
    const a = await yaw(); await s.wait(1.2); s.log('left at', a, 'then', await yaw())
    await snap(s, 'after')
  }
}
