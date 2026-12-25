import type { Shot } from '../../../tools/shot'

/** Somebody impatient: clicks before it is ready, everything at once, off the edges, away and back. */
export default async (s: Shot) => {
  const m = s.page.mouse, { width: W, height: H } = s.page.viewportSize()!
  const said = async (name: string) => s.log(name, await s.eval(`(() => { const t = window.__test, x = t.touch, c = t.st.camera.position; return JSON.stringify({ strokes: t.pile.count, mode: x.mode, on: x.on, down: t.p.down, eye: [c.x, c.y, c.z].map((v) => +v.toFixed(2)), nan: [x.point.x, c.x].some(Number.isNaN) }) })()`))
  // before the button, on the wrong things
  for (let i = 0; i < 6; i++) await m.click(W * (0.5 + 0.07 * i), H * 0.4)
  await said('clicks on the title')
  // the real button, with the real pointer left where it was pressed
  const b = await s.page.locator('.enter').boundingBox()
  await m.click(b!.x + b!.width / 2, b!.y + b!.height / 2, { clickCount: 2 }); await s.page.keyboard.press('Enter'); await said('entered twice'); await s.wait(0.25); await s.snap('just clicked')
  // scribbling before sitting is over
  await m.down(); for (let i = 0; i < 24; i++) await m.move(W * (0.5 + 0.3 * Math.sin(i * 2)), H * (0.6 + 0.25 * Math.cos(i * 3)), { steps: 2 }); await m.up()
  await s.wait(0.5); await said('scribble'); await s.snap('scribble')
  // the wrong things: the pillow, the lamp, the wall, the carpet, right button, wheel, keys
  for (const [x, y] of [[0.62, 0.2], [0.2, 0.1], [0.9, 0.1], [0.05, 0.8]]) { await m.move(W * x, H * y); await m.down(); await m.move(W * x + 60, H * y + 40, { steps: 6 }); await m.up() }
  await m.click(W * 0.5, H * 0.6, { button: 'right' }); await m.wheel(0, 900); for (const k of ['a', 'Tab', 'ArrowUp', ' ', 'Shift']) await s.page.keyboard.press(k)
  await s.wait(0.5); await said('wrong things'); await s.snap('wrong')
  // drumming on the crochet cushion, then straight across the velvet and back onto it
  for (let i = 0; i < 6; i++) { await m.move(W * (0.56 + 0.02 * i), H * (0.12 + 0.02 * i)); await m.down(); await s.wait(0.07); await m.up() }
  await said('drummed'); await s.snap('drummed')
  await m.move(W * 0.6, H * 0.18); await m.down(); await m.move(W * 0.4, H * 0.7, { steps: 9 }); await m.move(W * 0.62, H * 0.15, { steps: 9 }); await said('across'); await s.snap('across'); await m.up()
  // off the edge of the window with the button held, and let go out there
  await m.move(W * 0.5, H * 0.7); await m.down(); await m.move(W * 0.7, H * 0.8, { steps: 8 }); await m.move(W * 1.2, H * 1.3, { steps: 8 }); await m.up(); await s.wait(0.3); await said('let go outside')
  // away in the middle of a stroke, smaller window meanwhile
  await m.move(W * 0.4, H * 0.6); await m.down(); await m.move(W * 0.5, H * 0.7, { steps: 6 })
  await s.eval('window.dispatchEvent(new Event("blur"))'); await s.page.setViewportSize({ width: 700, height: 620 }); await s.wait(0.6); await said('away'); await m.up()
  await s.page.setViewportSize({ width: W, height: H }); await s.wait(0.4)
  await m.move(W * 0.35, H * 0.8); await m.down(); await m.move(W * 0.6, H * 0.85, { steps: 14 }); await s.wait(0.2); await m.up(); await s.wait(0.6); await said('back'); await s.snap('back')
}
