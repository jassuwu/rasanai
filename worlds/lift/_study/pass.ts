import type { Shot } from '../../../tools/shot'
import { face, where } from './kit.ts'
/** `--size 1280x800`: a minute of somebody impatient, nothing skipped and nothing arranged. */
export default async (s: Shot) => {
  const box = (await s.page.locator('.title .enter').boundingBox())!, size = s.page.viewportSize()!
  const t0 = Date.now()
  let n = 0
  const look = async (name: string) => { await s.snap(String(n++).padStart(2, '0') + '-' + name); await where(s, ((Date.now() - t0) / 1000).toFixed(1) + 's ' + name) }
  const say = () => s.eval(`document.querySelector('.say.up')?.textContent ?? ''`)
  await s.move((box.x + box.width / 2) / size.width, (box.y + box.height / 2) / size.height, 0.15)
  await s.page.mouse.down(); await s.page.mouse.up()
  // clicking about while nothing happens yet
  await s.move(0.5, 0.5, 0.2); await s.down(); await s.up(); await s.wait(0.5); await look('waiting')
  await s.page.waitForFunction(() => (window as any).__test.w.open > 0.6, null, { timeout: 30e3 }); await look('doors')
  await s.key('KeyW'); await s.move(0.7, 0.45, 0.25); await s.wait(0.6); await look('walking'); await s.move(0.35, 0.5, 0.3); await s.wait(0.8); await look('inside')
  await s.page.waitForFunction(() => (window as any).__test.mine.settled && !(window as any).__test.w.outside, null, { timeout: 30e3 }); await look('turned')
  // the party button, straight away
  for (let i = 0; i < 26; i++) {
    const [x, y, on] = (await s.eval(`(() => { const v = __test.car.cop.buttons.find((b) => b.id === 7).at.clone().project(__stage.stage.camera); return [Math.max(0.03, Math.min(0.97, v.x * 0.5 + 0.5)), Math.max(0.03, Math.min(0.97, 0.5 - v.y * 0.5)), __test.me.regard.button?.id === 7] })()`)) as [number, number, boolean]
    if (on) break
    await s.move(x, y, 0.07)
  }
  await s.down(); await s.wait(0.3); await look('button'); await s.up(); await s.wait(0.5)
  s.log('calls', JSON.stringify(await s.eval('__test.net.doc.calls')), await say())
  // a face
  for (let k = 0; k < 2; k++) {
    for (let i = 0; i < 6; i++) { const [x, y] = await face(s, k); await s.move(x, y, 0.1) }
    const met = await s.page.waitForFunction(() => (window as any).__test.gaze.met, null, { timeout: 6e3 }).then(() => true, () => false)
    s.log('looked back', met, await say()); await s.wait(0.25); await look('face' + k); await s.wait(1.6)
  }
  await s.key('KeyP'); await s.wait(1); await look('phone'); await s.key('KeyP')
  await s.move(0.5, 0.5, 0.2)
  if (await s.page.waitForFunction(() => (window as any).__test.w.open > 0.3 && (window as any).__test.net.doc.door.to === 1, null, { timeout: 25e3 }).then(() => true, () => false)) {
    await look('a floor'); await s.page.keyboard.down('Space'); await s.wait(1); await look('holding'); await s.page.keyboard.up('Space'); await s.wait(1.2); await look('after')
  }
}
