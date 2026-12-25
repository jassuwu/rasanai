import type { Shot } from '../../../tools/shot'
import { armEnd, inside, snap, until } from './kit.ts'
/** Four far buttons, one after another: is each still in the picture, and the finger on it, when it lights? */
export default async (s: Shot) => {
  await inside(s, 17)
  await until(s, 't.w.open < 0.001 && t.mine.settled', 40)
  for (const id of [7, 1, 8, 3]) {
    await s.move(0.5, 0.5, 0.2); await s.eval(`__test.mine.errandTo(${id % 2 ? -0.7 : 0.5}, 1.45, __test.w.now + 1500); __test.skip(1.2)`); await s.wait(0.5)
    const at = () => s.eval(`(() => { const v = __test.car.cop.buttons.find((b) => b.id === ${id}).at.clone().project(__stage.stage.camera); return [v.x * 0.5 + 0.5, 0.5 - v.y * 0.5] })()`) as Promise<[number, number]>
    let n = 0
    for (; n < 30; n++) { const [x, y] = await at(); await s.move(Math.max(0.03, Math.min(0.97, x)), Math.max(0.03, Math.min(0.97, y)), 0.1); if (n > 5 && (await s.eval(`__test.me.regard.button?.id === ${id}`))) break }
    if (n === 30) s.log('  not on it:', await s.eval(`(() => { const t = __test, r = t.me.regard, b = t.car.cop.buttons.find((b) => b.id === ${id}).at, h = t.me.hit; return JSON.stringify({ kind: r.kind, id: r.id, via: r.via, off: [b.x - h.x, b.y - h.y, h.z].map((v) => +v.toFixed(3)), steer: __stage.stage.steer, me: [t.mine.at.x, t.mine.at.y], open: t.w.open, moving: t.w.moving }) })()`))
    const from = await at()
    await s.down()
    const ok = await s.page.waitForFunction((k) => (window as any).__test.car.cop.buttons.find((b: any) => b.id === k).pressed, id, { timeout: 6e3 }).then(() => true, () => false)
    s.log(id, 'found after', n, 'pressed', ok, 'from', from.map((v) => v.toFixed(2)).join(), 'to', (await at()).map((v) => v.toFixed(2)).join())
    s.log('  arm', await armEnd(s), 'eye', await s.eval('JSON.stringify([...__test.me.eye.toArray(), __test.mine.at.x, __test.mine.at.y].map((x) => +x.toFixed(2)))'))
    await snap(s, 'press-' + id); s.log('  arm', await armEnd(s)); await s.up(); await s.wait(0.7)
  }
}
