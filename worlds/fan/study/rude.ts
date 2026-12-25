// bun tools/shot.ts fan worlds/fan/study/rude.ts --real
// Somebody impatient: clicks before it is ready to be clicked, mashes keys, drags off the window, switches tabs, resizes, leaves and comes back.
import type { Shot } from '../../../tools/shot'
export default async (s: Shot) => {
  const say = async (what: string) => s.log(what, JSON.stringify(await s.eval(`({ grip: __test.now.grip, key: __test.m.key, swing: __test.m.swinging, lean: +__test.now.lean.toFixed(2), speed: +__test.m.speed.toFixed(1), petals: +__test.petals.mine.toFixed(2), voice: +__test.m.voice.toFixed(2), sound: __audio.ctx.state, began: __test.now.began, url: location.pathname })`)))
  await s.eval(`navigator.mediaDevices.getUserMedia = () => Promise.reject(new DOMException('no', 'NotAllowedError')); 0`)
  // Clicks the picture instead of the button, and types, before going in.
  await s.move(0.6, 0.3, 0.1); await s.down(); await s.up(); await s.page.keyboard.press('Digit3'); await say('clicked the picture')
  const b = (await s.page.locator('.enter').boundingBox())!
  if (!(await s.eval('__test.now.began'))) { await s.page.mouse.move(b.x + 40, b.y + 20); for (let i = 0; i < 4; i++) { await s.page.mouse.down(); await s.page.mouse.up() } }
  await s.wait(0.3); await say('four clicks on enter')
  for (let i = 0; i < 30; i++) await s.page.keyboard.press('Digit' + (i % 4)); await say('mashed keys')
  for (let i = 0; i < 24; i++) { await s.page.mouse.move(400 + ((i * 97) % 420), 200 + ((i * 61) % 400)); await s.page.mouse.down(); await s.page.mouse.up() }
  await s.wait(0.3); await say('clicked everywhere')
  await s.page.keyboard.press('Digit2'); await s.wait(1.2)
  // Holds, and lets go outside the window.
  await s.page.mouse.move(640, 300); await s.page.mouse.down(); await s.wait(1.2); await say('holding'); await s.page.mouse.move(-60, 900, { steps: 5 }); await s.page.mouse.up(); await s.wait(1); await say('let go outside')
  // Holds, and the window loses the keyboard.
  await s.page.mouse.move(640, 300); await s.page.mouse.down(); await s.wait(0.8); await s.eval(`window.dispatchEvent(new Event('blur')); 0`); await s.wait(1); await say('window went away'); await s.page.mouse.up()
  await s.page.keyboard.down('Space'); await s.wait(1); await say('space'); await s.page.keyboard.up('Space')
  for (let i = 0; i < 12; i++) await s.page.mouse.wheel(0, i % 2 ? 400 : -900); await s.wait(1); await say('wheel'); for (let i = 0; i < 6; i++) await s.page.mouse.wheel(0, 900); await s.wait(1); await say('wheel back')
  const other = await s.page.context().newPage(); await other.goto('about:blank'); await other.bringToFront(); await new Promise((ok) => setTimeout(ok, 2500)); await s.page.bringToFront(); await other.close(); await s.wait(0.6); await say('back from another tab')
  for (const [width, height] of [[500, 900], [1600, 500], [320, 480], [1280, 720]]) { await s.page.setViewportSize({ width, height }); await s.wait(0.25) }
  await s.wait(0.8); await say('resized'); await s.snap('after-all')
  await s.page.keyboard.press('Digit2'); await s.wait(1.5); await s.page.mouse.move(640, 300); await s.page.mouse.down(); await s.wait(1.2); await say('and still sings'); await s.snap('still-sings'); await s.page.mouse.up()
  await s.page.keyboard.press('Escape'); await s.wait(0.5); await say('escape')
}
