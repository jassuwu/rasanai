import type { Shot } from '../../../tools/shot'
import { inside, snap, until, where } from './kit.ts'
/** Everybody in the car who can be met, one after another: is it plain that they saw you? */
export default async (s: Shot) => {
  await inside(s, 17)
  await s.eval(`for (const x of document.querySelectorAll('.title')) x.remove()`)
  const done: string[] = []
  for (let k = 0; k < 4; k++) {
    await until(s, 't.w.open < 0.001 && t.mine.settled && t.w.moving > 0.8', 40)
    await s.wait(0.3)
    const pick = `t.all.filter((x) => !x.real && x.inside && x.ready && x.settled && x.rider.k !== 'phone' && !${JSON.stringify(done)}.includes(x.id) && t.me.clear(x, t.all))[0]`
    const id = (await s.eval(`(() => { const t = __test; return ${pick}?.id ?? '' })()`)) as string
    if (!id) { await s.eval('__test.skip(9)'); continue }
    done.push(id)
    for (let i = 0; i < 7; i++) {
      const [x, y] = (await s.eval(`(() => { const t = __test, v = t.all.find((b) => b.id === ${JSON.stringify(id)}).head.clone(); v.z = -0.09 - v.z; v.project(__stage.stage.camera); return [Math.max(0.04, Math.min(0.96, v.x * 0.5 + 0.5)), Math.max(0.04, Math.min(0.96, 0.5 - v.y * 0.5))] })()`)) as [number, number]
      await s.move(x, y, 0.12)
    }
    await s.eval(`(() => { const t = __test; t.stare(t.all.filter((x) => !x.real && x.inside).findIndex((b) => b.id === ${JSON.stringify(id)})) })()`)
    await s.page.waitForFunction(() => (window as any).__test.gaze.met, null, { timeout: 6e3 }).catch(() => s.log('nobody looked', id))
    await s.wait(0.6); await snap(s, 'met-' + k); await where(s, 'met ' + id)
    await s.wait(1.6)
  }
}
