// A real click on the button, and how soon the other hand is there when the pointer moves.
import type { Shot } from '../../../tools/shot'
export default async (s: Shot) => {
  await s.wait(0.5)
  const [x, y] = await s.eval(`(() => { const r = document.querySelector('.enter').getBoundingClientRect(); return [(r.x + r.width / 2) / innerWidth, (r.y + r.height / 2) / innerHeight] })()`) as [number, number]
  await s.move(x, y, 0.3); await s.down(); await s.up()
  await s.page.waitForFunction(() => (window as any).__stage.begun, null, { timeout: 60e3 })
  await s.wait(0.7); await s.snap('after-0.7'); await s.wait(0.9); await s.snap('after-1.6')
  const say = () => s.eval(`(() => { const t = __test, v = t.world.doer.at.clone().project(t.camera); return [__stage.stage.steer, (v.x + 1) / 2, (1 - v.y) / 2].map((k) => +k.toFixed(2)) })()`)
  s.log('before', await say())
  await s.move(0.4, 0.62, 0.3); s.log('0.3 s', await say()); await s.wait(0.2); s.log('0.5 s', await say()); await s.snap('moved')
  await s.wait(0.3); s.log('0.8 s', await say())
}
