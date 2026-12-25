import type { Shot } from '../../../tools/shot'
import { loops, penman, zigzag } from '../shot'
/** Presses that come too early, a second pen asked for in the middle, taps on things, a fast highlighter, the page turned over. */
export default async (s: Shot) => {
  await s.move(0.5, 0.55, 0.1); await s.begin()
  await s.wait(0.1); await s.down()
  const me = await penman(s)
  await me.held('ball-blue'); await s.wait(0.6)
  const lines = () => s.eval<number>('window.__test.pages.count?.() ?? window.__test.busy')
  void lines
  for (let i = 0; i < 12; i++) await s.move(0.5 + i * 0.01, 0.55 + (i % 2) * 0.03, 0.04)
  await s.snap('held since before the pen'); await s.up()
  // two pens asked for at once: the second one wins. sent from inside the page, the head turns while a script is thinking
  const click = (i: number) => s.eval(`(() => { const p = window.__test.rack.pens[${i}], v = p.tip.clone().addScaledVector(p.axis, 0.1).project(window.__stage.stage.camera), o = { clientX: (v.x + 1) / 2 * innerWidth, clientY: (1 - v.y) / 2 * innerHeight, pointerId: 1, pointerType: 'mouse', isPrimary: true, bubbles: true, button: 0 }
    for (const t of ['pointermove', 'pointerdown', 'pointerup']) document.querySelector('canvas').dispatchEvent(new PointerEvent(t, { ...o, buttons: t === 'pointerdown' ? 1 : 0 })) })()`)
  await click(1); await s.wait(0.25); await click(3); await s.wait(0.1)
  await s.move(0.5, 0.6, 0.1); await s.wait(3); s.log('gel, then one from the other cup:', await s.eval('window.__test.holding'))
  await me.pick('gel-black'); await me.draw(loops(80, 92, 6, 5), 0.9)
  await me.pick('marker-yellow'); await me.draw(zigzag(68, 90, 90, 6, 1), 0.16); await me.draw(zigzag(68, 98, 90, 0, 1), 1); await s.wait(0.2); await me.aim(170, 150); await s.wait(0.4); await s.snap('dragged')
  const spot = (kind: string) => s.eval<[number, number]>(`(() => { const l = window.__test.shop.loose.find((q) => q.kind === '${kind}'), v = l.root.position.clone().setY(l.high * 0.6).project(window.__stage.stage.camera); return [(v.x + 1) / 2, (1 - v.y) / 2] })()`)
  for (const kind of ['tea', 'tape']) {
    for (const t of [0.3, 0.2]) { await s.move(...(await spot(kind)), t); await s.wait(0.3) }
    await s.down(); await s.up(); await s.wait(0.05); s.log(kind, 'moved mm', await s.eval(`(window.__test.shop.loose.find((q) => q.kind === '${kind}').off.length() * 1000).toFixed(1)`)); if (kind === 'tea') await s.snap('tea')
  }
  await me.aim(6, 183); await s.wait(0.3); await s.down(); await s.move(...(await me.at(60, 90)), 0.4); await s.move(...(await me.at(110, -60)), 0.5); await s.snap('over'); await s.up()
}
