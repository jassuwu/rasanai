// Three quarters of a minute, in real time, for the ears.   bun tools/shot.ts glue worlds/glue/tools/tape.ts --audio
import type { Shot } from '../../../tools/shot'
import { facts, rim } from './a'

export default async (s: Shot) => {
  const mark = async (name: string) => s.log(`${(await s.eval<number>('(performance.now() - window.__t0) / 1000')).toFixed(1)}s ${name}`)
  await s.eval('window.__t0 = performance.now()'); await mark('room')
  await s.begin(); await s.wait(4); await mark('slow pulls')
  for (const [x, y, dy, t] of [[0.6, 0.15, 0.42, 6], [0.4, 0.5, 0.35, 4]]) { const at = await rim(s, x, y); await s.move(at[0], at[1], 0.5); await s.down(); await s.move(at[0] - 0.02, at[1] + dy, t); await s.up() }
  await mark('yanks')
  for (const [x, y, dy, t] of [[0.35, 0.85, -0.5, 0.35], [0.6, 0.6, -0.5, 0.35], [0.5, 0.5, 0.4, 0.3]]) { const at = await rim(s, x, y); await s.move(at[0], at[1], 0.4); await s.down(); await s.move(at[0], at[1] + dy, t); await s.wait(0.3); await s.up() }
  await mark('squeeze'); s.log(await facts(s))
  await s.eval('window.__test.world.test.freeAll(); window.__test.world.test.fetch()'); await s.wait(1.2)
  await s.move(0.45, 0.6, 0.2); await s.down(); await s.move(0.55, 0.55, 3.2); await s.up(); await s.wait(2.8)
  await mark('spread'); await s.down()
  for (let i = 0; i < 6; i++) await s.move(0.5 + (i % 2 ? 0.06 : -0.05), 0.45 + (i % 3) * 0.1, 0.6)
  await s.up(); await mark('blow'); await s.wait(3); await s.down(); await s.wait(3); await s.up()
  await mark('bell'); await s.eval('window.__test.sound.bell()'); await s.wait(9); await mark('end')
}
