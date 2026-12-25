import type { Shot } from '../../../tools/shot'
import { inside, tell, snap } from './kit.ts'
export default async (s: Shot) => {
  await inside(s)
  // find the first of them in the steel and put the pointer on their eyes
  const at = async () => (await s.eval(`(() => { const t = __test, st = __stage.stage; const b = t.all.filter((x) => !x.real && x.inside && x.ready && x.rider.k !== 'phone')[0]; const v = b.head.clone(); v.z = -0.09 - v.z; v.project(st.camera); return [v.x * 0.5 + 0.5, 0.5 - v.y * 0.5] })()`)) as [number, number]
  for (let i = 0; i < 6; i++) { const [x, y] = await at(); await s.move(x, y, 0.12) }
  await s.eval('__test.stare(0)')
  await s.wait(0.3)
  for (let i = 0; i < 7; i++) { await snap(s, 't' + i); s.log(i, await s.eval(`(() => { const t = __test; return JSON.stringify([t.gaze.met, t.me.regard.kind, t.me.regard.id, +t.me.yaw.toFixed(2), +__stage.stage.camera.rotation.x.toFixed(2)]) })()`)); await s.wait(0.13) }
  await s.wait(0.6); await snap(s, 'after')
  await tell(s)
}
