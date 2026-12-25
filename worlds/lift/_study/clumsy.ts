import type { Shot } from '../../../tools/shot'
import { snap, until, where } from './kit.ts'
/** Somebody impatient: enters at once, clicks everything, hammers keys, gets off, gets back on, leaves the tab, comes back. */
export default async (s: Shot) => {
  const rnd = ((n) => () => ((n = (n * 16807) % 2147483647) / 2147483647))(77)
  await s.begin()
  for (let i = 0; i < 9; i++) { await s.move(rnd(), rnd(), 0.05); await s.down(); await s.wait(0.03); await s.up(); if (i % 3 === 0) await s.key(['KeyC', 'KeyP', 'Space', 'KeyW', 'KeyA'][Math.floor(rnd() * 5)]) }
  await snap(s, 'at-once')
  await until(s, 't.mine.at.y > 0.4', 60)
  let far = 0, bad = 0
  for (let i = 0; i < 16; i++) {
    await s.move(rnd(), rnd(), 0.05); await s.down(); await s.wait(0.02 + rnd() * 0.1); await s.up()
    await s.key(['KeyC', 'KeyP', 'Space', 'KeyW', 'KeyA', 'KeyD'][Math.floor(rnd() * 6)])
    await s.eval('__test.skip(1.3)')
    const c = (await s.eval(`(() => { const t = __test, c = __stage.stage.camera; return { ok: Number.isFinite(c.position.x + c.position.y + c.position.z + c.rotation.x + c.rotation.y + c.fov), near: Math.min(9, ...t.all.filter((b) => b !== t.mine && b.ready && b.root.visible).map((b) => Math.hypot(b.head.x - c.position.x, b.head.z - c.position.z))), y: c.position.y } })()`)) as { ok: boolean; near: number; y: number }
    if (!c.ok) bad++; if (c.near < 0.2) far++
    if (i === 5 || i === 13) { await snap(s, 'during-' + i); await where(s, String(i)) }
  }
  s.log('camera broken', bad, 'inside a head', far)
  // off, a look round, and wanting back in
  await until(s, 't.w.open > 0.95 && !t.w.outside', 60); await s.eval('__test.net.ask(2)')
  s.log('got off', await until(s, 't.w.outside && t.mine.at.y < -1.5', 30)); await snap(s, 'off')
  s.log('back in', await until(s, '!t.w.outside && t.mine.settled && t.mine.at.y > 0.4', 120)); await snap(s, 'back'); await s.wait(0.5); await snap(s, 'back-settled')
  // the tab goes away for a minute
  await s.eval(`(() => { Object.defineProperty(document, 'hidden', { value: true, configurable: true }); document.dispatchEvent(new Event('visibilitychange')); __test.net.skip(60000); Object.defineProperty(document, 'hidden', { value: false, configurable: true }); document.dispatchEvent(new Event('visibilitychange')) })()`)
  await s.wait(1.5); await snap(s, 'after-a-minute'); await where(s, 'after')
  s.log('still moves', await until(s, 't.net.doc.leg.a !== t.net.doc.leg.b && t.w.moving > 0.5', 40))
}
