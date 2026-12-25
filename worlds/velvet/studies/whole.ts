import type { Shot } from '../../../tools/shot'
import { CLEAN } from './clean'

/** Runs the place ahead without drawing the picture; only the cloth itself is still drawn. `hand` moves the pointer, screen fractions and whether it is down. */
const SKIP = `(() => { const t = window.__test, r = t.st.renderer, loop = r.getAnimationLoop(), draw = r.render, c = r.domElement
  let down = false
  const send = (type, x, y) => c.dispatchEvent(new PointerEvent(type, { clientX: innerWidth * x, clientY: innerHeight * y, isPrimary: true, pointerType: 'mouse', pointerId: 1, button: 0, buttons: down ? 1 : 0, bubbles: true }))
  window.__point = (x, y, d) => { send('pointermove', x, y); if (!!d !== down) { down = !!d; send(down ? 'pointerdown' : 'pointerup', x, y) } }
  window.__seen = []; let lit = false, here = false
  t.st.tick((dt, now) => { const k = now - window.__from; if (!lit && t.light.lit > 0.5) { lit = true; window.__seen.push('lamp at ' + k.toFixed(1)) } if (here !== t.other.here) { here = !here; window.__seen.push((here ? 'comes in at ' : 'gone at ') + k.toFixed(1)) } }, 1000)
  window.__skip = async (to, hand) => {
    r.setAnimationLoop(null)
    r.render = function (...a) { const target = r.getRenderTarget()?.texture; if (target && (target === t.pile.field || target === t.pile.dent)) return draw.apply(r, a) }
    while (t.st.time - window.__from < to) { if (hand) window.__point(...hand(t.st.time - window.__from)); loop(performance.now()); await null; await null; await null }
    delete r.render; r.setAnimationLoop(loop)
  } })()`

/** From the title to after the lamp, in under a minute. WHO=watch never touches anything after the button; WHO=draw starts before sitting is over and does not stop for anybody. AT= says when to look. */
export default async (s: Shot) => {
  const draws = process.env.WHO === 'draw', at = (process.env.AT ?? (draws ? '1.2,4,20,60,74,77,79,81,84,90' : '3,8,13,26,45,66,74,79,81,84,92,112')).split(',').map(Number)
  await s.wait(0.5)
  for (let i = 0; i < 80 && !await s.eval('window.__test.other.ready'); i++) await s.wait(0.1)
  await s.eval(SKIP)
  const b = (await s.page.locator('.enter').boundingBox())!
  await s.page.mouse.click(b.x + b.width / 2, b.y + b.height / 2)
  await s.eval('window.__from = window.__test.st.time'); await s.eval(CLEAN)
  // rings and zigzags, with a breath between, and one long stroke right through the visit
  const hand = draws ? '(t) => { const k = t % 4; return t > 70 && t < 82 ? [0.42 + 0.12 * Math.cos(t * 2.1), 0.6 + 0.12 * Math.sin(t * 1.7), 1] : [0.3 + 0.05 * (t % 23) / 4 + 0.07 * Math.cos(t * 5), 0.5 + 0.22 * Math.sin(t * 0.7) + 0.07 * Math.sin(t * 5), k < 3.2] }' : 'null'
  for (const t of at) {
    await s.eval(`window.__skip(${t} - 0.35, ${hand}).then(() => 1)`)
    await s.wait(0.35); await s.snap(`${process.env.WHO ?? 'watch'} ${String(t).padStart(5, '0')}`)
  }
  s.log('seen', await s.eval(`JSON.stringify({ seen: window.__seen, kept: window.__test.pile.count, idle: +window.__test.touch.idle.toFixed(1), near: window.__test.h.eye.toArray().map((v) => +v.toFixed(2)) })`))
}
