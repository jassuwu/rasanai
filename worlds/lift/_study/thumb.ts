import type { Shot } from '../../../tools/shot'
import { arrive, face, snap, until, where } from './kit.ts'
/** `--phone --size 390x844 --dpr 2`: a thumb and nothing else. Real touch events, one of them a clumsy swipe. */
export default async (s: Shot) => {
  const cdp = await s.page.context().newCDPSession(s.page)
  const W = 390, H = 844
  const touch = (type: string, x?: number, y?: number) => cdp.send('Input.dispatchTouchEvent', { type: type as any, touchPoints: x === undefined ? [] : [{ x: x * W, y: y! * H, radiusX: 12, radiusY: 12, force: 1 }] })
  const swipe = async (a: [number, number], b: [number, number], steps = 10, lift = true) => { await touch('touchStart', ...a); for (let i = 1; i <= steps; i++) { await touch('touchMove', a[0] + ((b[0] - a[0]) * i) / steps, a[1] + ((b[1] - a[1]) * i) / steps); await s.wait(0.03) } if (lift) await touch('touchEnd') }
  await s.wait(1); await snap(s, 'title')
  await s.page.waitForFunction(() => (window as any).__test.cast.length > 2, null, { timeout: 60e3 })
  const b = await s.page.locator('.title .enter').boundingBox()
  await touch('touchStart', (b!.x + b!.width / 2) / W, (b!.y + b!.height / 2) / H); await touch('touchEnd')
  await s.wait(1.2); await s.eval('__test.skip(16)'); await until(s, 't.mine.settled && t.mine.at.y > 0.6 && t.w.open < 0.001'); await s.wait(1); await snap(s, 'riding'); await where(s)
  await swipe([0.8, 0.8], [0.2, 0.55]); await s.wait(0.8); await snap(s, 'swiped'); await where(s)
  // the panel: look at it, then press six
  const at = () => s.eval(`(() => { const v = __test.car.cop.buttons.find((b) => b.id === 7).at.clone().project(__stage.stage.camera); return [Math.max(0.03, Math.min(0.97, v.x * 0.5 + 0.5)), Math.max(0.03, Math.min(0.97, 0.5 - v.y * 0.5))] })()`) as Promise<[number, number]>
  // turn to things the way a thumb does: drag them to the middle
  const drag = async (to: () => Promise<[number, number]>) => { for (let n = 0; n < 5; n++) { const [x, y] = await to(); if (Math.abs(x - 0.5) < 0.18 && Math.abs(y - 0.5) < 0.3) return; const dx = Math.max(-0.4, Math.min(0.4, 0.5 - x)), dy = Math.max(-0.3, Math.min(0.3, 0.5 - y)); await swipe([0.5 - dx / 2, 0.5 - dy / 2], [0.5 + dx / 2, 0.5 + dy / 2], 8); await s.wait(0.35) } }
  let done = false
  for (let n = 0; n < 4 && !done; n++) {
    await until(s, 't.w.open < 0.001 && t.mine.settled && t.net.doc.leg.a !== t.net.doc.leg.b', 20)
    await s.eval('__test.net.doc.calls = __test.net.doc.calls.filter((x) => x !== 7)')
    await drag(at); const [x, y] = await at(); await touch('touchStart', x, y); await s.wait(0.08); await touch('touchEnd')
    s.log('try', n, [x, y].map((v) => v.toFixed(2)).join(), await s.eval('__test.me.regard.kind + __test.me.regard.id + " busy " + __test.me.busy'))
    done = (await s.eval('__test.me.busy')) as boolean
    await s.wait(0.4); if (done) await snap(s, 'pressing')
    await s.wait(1); s.log('calls', JSON.stringify(await s.eval('__test.net.doc.calls')))
  }
  // a face in the steel, tapped
  await until(s, `t.w.open < 0.001 && t.mine.settled && t.all.some((x) => !x.real && x.inside && x.ready && x.rider.k !== 'phone' && t.me.clear(x, t.all))`, 40)
  const who = () => face(s, 0)
  await drag(who); await s.wait(0.3); { const [x, y] = await who(); await touch('touchStart', x, y); await s.wait(0.08); await touch('touchEnd') }
  await s.wait(0.7); await where(s, 'tapped')
  await s.eval(`(() => { const t = __test, l = t.all.filter((x) => !x.real && x.inside), c = l.filter((x) => x.ready && x.rider.k !== 'phone' && t.me.clear(x, t.all)); if (c.length) t.stare(l.indexOf(c[0])) })()`)
  for (let i = 0; i < 30 && !(await s.eval('!!__test.gaze.met')); i++) await s.wait(0.05)
  await s.wait(0.5); await snap(s, 'met'); await where(s)
  await arrive(s, 9); await s.wait(0.5); await snap(s, 'beach')
  await s.page.setViewportSize({ width: 844, height: 390 }); await s.wait(0.8); await snap(s, 'sideways')
}
