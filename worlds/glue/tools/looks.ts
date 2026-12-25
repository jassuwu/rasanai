// The same moment of a pull with the film lit differently.
import type { Shot } from '../../../tools/shot'
import { enter, quick, rim } from './a'
export default async (s: Shot) => {
  await enter(s, 0.2)
  const q = quick(s), set = (o: Record<string, number>) => s.eval(`{ const l = __test.world.test.look; ${Object.entries(o).map(([k, v]) => `l.${k}.value = ${v}`).join('; ')} }`)
  await q.run(0.6)
  const at = await rim(s, 0.3, 0.8)
  await q.to(at[0], at[1], 0.4); await q.run(0.3); await q.down()
  await q.to(at[0] + 0.06, at[1] - 0.12, 1.5); await q.snap('early')
  await q.to(at[0] + 0.16, at[1] - 0.3, 2.4)
  const kinds = { full: {}, half: { sail: 0.55 }, third: { sail: 0.3 }, clear: { sail: 0.55, cloud: 0.6 }, printed: { sail: 0.7, cloud: 0.8, print: 2 } }
  for (const [k, v] of Object.entries(kinds)) { await set(v); await q.run(0.1); await q.snap(k) }
}
