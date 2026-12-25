// From an empty palm to the next film: the bottle in view, squeezing, spreading, and the edge of what is spread.
import type { Shot } from '../../../tools/shot'
import { enter, facts, quick } from './a'
export default async (s: Shot) => {
  await enter(s, 0.2)
  const q = quick(s)
  await q.run(0.4); await q.to(0.5, 0.45, 0.2)
  await s.eval(`window.__test.world.test.lift()`); await q.run(3.2)
  await q.down(); await q.up(); await q.run(4.6); await q.snap('empty')
  const at = await s.eval(`(() => { const { bottle, camera, THREE } = window.__test, v = new THREE.Vector3().copy(bottle.group.position); v.y += 0.05; v.project(camera); return [(v.x + 1) / 2, (1 - v.y) / 2] })()`) as [number, number]
  await q.to(at[0], at[1], 0.4); await q.down(); await q.run(0.05); await q.up(); await q.run(1.6)
  await q.to(0.46, 0.68, 0.3); await q.down(); await q.to(0.53, 0.52, 1.6); await q.snap('squeeze'); await q.to(0.47, 0.5, 1.4); await q.to(0.5, 0.62, 1.2); await q.up(); await q.run(3)
  for (const [x, y] of [[0.46, 0.6], [0.53, 0.5], [0.5, 0.7], [0.48, 0.42], [0.54, 0.62]] as const) { await q.to(x, y, 0.3); await q.down(); await q.to(x + 0.05, y - 0.08, 0.6); await q.to(x - 0.05, y + 0.06, 0.6); await q.to(x + 0.03, y + 0.08, 0.5); await q.up() }
  await q.to(0.8, 0.8, 0.3); await q.run(3.2); await q.snap('white')
  await q.to(0.5, 0.55, 0.4); await q.down(); await q.run(4)
  for (let k = 0; k < 12 && JSON.parse(await facts(s)).wettest > 0.02; k++) await q.to(0.5 + Math.sin(k) * 0.06, 0.55 + Math.cos(k * 1.7) * 0.14, 2)
  await q.up(); await q.snap('nearly'); await q.run(4); await q.snap('again')
}
