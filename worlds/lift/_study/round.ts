import type { Shot } from '../../../tools/shot'
import { inside, tell, snap } from './kit.ts'
/** One turn at the renderer, everything that matters inside the car: front, eye contact, both sides, up, down. */
export default async (s: Shot) => {
  await inside(s)
  await tell(s)
  const where = (n: string) => s.eval(`(() => { const t = __test, c = __stage.stage.camera; return ${JSON.stringify(n)} + ' yaw ' + c.rotation.y.toFixed(2) + ' pitch ' + c.rotation.x.toFixed(2) + ' at ' + c.position.toArray().map((v) => v.toFixed(2)) + ' sees ' + t.me.regard.kind + ' met ' + t.gaze.met + ' | ' + t.all.map((b) => b.id + (b.root.visible ? '' : '(hidden)') + ' ' + b.at.x.toFixed(2) + ',' + b.at.y.toFixed(2) + ' ' + b.look.kind).join('; ') })()`).then((x) => s.log(x))
  await s.eval('__test.skip(6.5)'); await s.wait(0.5)
  await snap(s, 'front'); await where('front')
  const at = async () => (await s.eval(`(() => { const t = __test, st = __stage.stage; const b = t.all.filter((x) => !x.real && x.inside && x.ready && x.rider.k !== 'phone')[0]; const v = b.head.clone(); v.z = -0.09 - v.z; v.project(st.camera); return [v.x * 0.5 + 0.5, 0.5 - v.y * 0.5] })()`)) as [number, number]
  for (let i = 0; i < 5; i++) { const [x, y] = await at(); await s.move(x, y, 0.12) }
  await s.wait(0.25)
  await s.eval('__test.stare(0)')
  for (const n of ['eyes-0', 'eyes-1', 'eyes-2', 'eyes-3', 'eyes-4']) { await s.wait(0.2); await snap(s, n); await where(n) }
  await s.wait(1.2)
  await s.move(0.06, 0.5, 0.3); await s.wait(1.6); await snap(s, 'left'); await where('left')
  await s.move(0.94, 0.6, 0.3); await s.wait(1.6); await snap(s, 'right'); await where('right')
  await s.move(0.5, 0.97, 0.3); await s.wait(1.6); await snap(s, 'down'); await where('down')
}
