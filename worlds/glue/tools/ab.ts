// What the film itself costs: the same page with and without it, turn about, so that whoever else uses the GPU cancels out.
//   bun tools/shot.ts glue worlds/glue/tools/ab.ts --gpu --size 1512x982 --dpr 2
import type { Shot } from '../../../tools/shot'
import { enter, quick, rim } from './a'
export default async (s: Shot) => {
  await enter(s, 0.5)
  const q = quick(s), at = await rim(s, 0.3, 0.8), mid = (a: number[]) => a.sort((x, y) => x - y)[a.length >> 1]!
  const turns = async (name: string, n: number) => {
    const on: number[] = [], off: number[] = []
    for (let i = 0; i < n; i++) for (const show of [true, false]) {
      await s.eval(`__test.world.now.mesh.group.visible = ${show}`)
      ;(show ? on : off).push(await s.eval('__stage.gpu(20)') as number)
    }
    await s.eval(`__test.world.now.mesh.group.visible = true`)
    s.log(name, 'with', mid(on).toFixed(1), 'without', mid(off).toFixed(1), 'least', Math.min(...on).toFixed(1), Math.min(...off).toFixed(1))
  }
  await q.to(at[0], at[1], 0.3); await q.down(); await q.to(at[0] + 0.17, at[1] - 0.38, 3); await turns('sail', 6)
  await q.up(); await s.eval(`__test.world.test.lift()`); await q.run(3.4); await turns('window', 6)
}
