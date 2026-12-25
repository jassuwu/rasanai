// bun tools/shot.ts fan worlds/fan/study/nomic.ts --real
// Somebody who says no to the microphone, then only ever holds the mouse button.
import type { Shot } from '../../../tools/shot'
export default async (s: Shot) => {
  await s.eval(`navigator.mediaDevices.getUserMedia = () => Promise.reject(new DOMException('no', 'NotAllowedError')); 0`)
  const state = async (what: string) => s.log(what, JSON.stringify(await s.eval(`({ voice: +__test.m.voice.toFixed(2), hz: Math.round(__test.m.strobe), petals: __test.petals.count * 3, mine: +__test.petals.mine.toFixed(2), echo: +__test.m.echo.toFixed(2), lean: +__test.now.lean.toFixed(2), speed: +__test.m.speed.toFixed(1), grip: __test.now.grip, key: __test.m.key })`)))
  const b = (await s.page.locator('.enter').boundingBox())!
  await s.move((b.x + b.width / 2) / 1280, (b.y + b.height / 2) / 720, 0.2); await s.down(); await s.up()
  await s.wait(3); await s.snap('told'); await state('told')
  await s.move(0.45, 0.45, 0.5); await s.down()
  await s.eval(`window.__t0 = performance.now(); window.__first = 0; (function f() { if (__test.petals.mine > 0.1) __first = Math.round(performance.now() - __t0); else requestAnimationFrame(f) })(); 0`)
  await s.wait(1.5); s.log('petals', await s.eval('__first'), 'ms after pressing'); await state('holding'); await s.snap('holding')
  for (const y of [0.85, 0.6, 0.35, 0.12]) { await s.move(0.45, y, 0.4); await s.wait(0.35); await state('height ' + y) }
  await s.snap('high'); await s.move(0.85, 0.4, 0.5); await s.wait(0.3); await state('sideways')
  // Long enough to run out of breath, breathe in and go on.
  s.log('a long hold', JSON.stringify(await s.eval(`(async () => { const seen = []; for (let i = 0; i < 26; i++) { await new Promise((ok) => setTimeout(ok, 350)); seen.push([+__test.m.voice.toFixed(1), +__test.petals.mine.toFixed(1)]) } return seen })()`)))
  await s.up(); await s.wait(0.35); await state('let go'); await s.wait(3.5); await state('later'); await s.snap('says-it-back')
}
