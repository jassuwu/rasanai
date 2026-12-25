// Plays it the way a person would: every state, start to start. The first pull and the first squeeze are a real mouse,
// drawn frame by frame; the long quiet parts run ahead without drawing so the whole thing stays short.
import type { Shot } from '../../tools/shot'
import { facts, quick, rim } from './tools/a'

const mode = async (s: Shot) => JSON.parse(await facts(s)).mode as string
const bottle = (s: Shot) => s.eval(`(() => { const { bottle, camera, THREE } = window.__test, q = new THREE.Vector3().copy(bottle.group.position); q.y += 0.05; q.project(camera); return [(q.x + 1) / 2, (1 - q.y) / 2] })()`) as Promise<[number, number]>

export default async (s: Shot) => {
  const q = quick(s)
  await s.wait(0.6); await s.snap('title')
  await s.begin(); await q.run(1.6); await s.wait(0.2); await s.snap('palm')

  let at = await rim(s, 0.6, 0.15)
  await s.move(at[0], at[1], 0.4); await s.down()
  await s.move(at[0] - 0.02, at[1] + 0.16, 2)
  await s.burst('peel', 3, 0.5)
  await s.move(at[0] - 0.02, at[1] + 0.3, 1.2); await s.up(); await s.wait(0.3)

  const peel = async (name: string) => {
    for (let k = 0; k < 14 && /peel|lay/.test(await mode(s)); k++) {
      if ((await mode(s)) === 'lay') await q.run(1.4)
      at = await rim(s, k % 2 ? 0.62 : 0.5, 0.3 + (k % 3) * 0.2)
      await q.to(at[0], at[1], 0.3); await q.down()
      const up = at[1] > 0.55 ? -1 : 1
      await q.to(at[0] - 0.02, at[1] + 0.16 * up, 1.8); await q.to(at[0] - 0.05, at[1] + 0.5 * up, 3.2)
      if (k === 1) await q.snap(name)
      if ((await mode(s)) === 'hold') break
      await q.up(); await q.run(0.35)
    }
  }
  await peel('peel-later')
  s.log('peeled by hand', await facts(s))
  if ((await mode(s)) !== 'hold') { await s.eval(`window.__test.world.test.lift()`); await q.run(0.2) }
  await q.run(2.6); await q.snap('window'); await q.to(0.7, 0.4, 0.8); await q.run(0.4); await q.snap('window-turned')
  await q.down(); await q.up(); await q.run(2.6); await q.snap('laid')

  const b = await bottle(s)
  await q.to(b[0], b[1], 0.5); await q.down(); await q.run(0.05); await q.up(); await q.run(1.5)
  await s.move(0.46, 0.7, 0.3); await s.down(); await s.move(0.54, 0.55, 1.2); await s.snap('squeeze'); await s.up()
  await q.to(0.54, 0.55, 0.1); await q.down()
  await q.to(0.46, 0.5, 1.2); await q.to(0.53, 0.68, 1.4); await q.to(0.48, 0.42, 1.4); await q.up(); await q.run(3)
  s.log('after the bottle', await facts(s))
  for (const [x, y] of [[0.46, 0.6], [0.53, 0.5], [0.5, 0.7], [0.48, 0.42], [0.54, 0.62]]) { await q.to(x, y, 0.3); await q.down(); await q.to(x + 0.05, y - 0.08, 0.6); await q.to(x - 0.05, y + 0.06, 0.6); await q.to(x + 0.03, y + 0.08, 0.5); await q.up() }
  await q.snap('spread')
  await q.run(3.5); await q.snap('white')
  await q.to(0.5, 0.55, 0.4); await q.down(); await q.run(4); await q.snap('blowing')
  for (let k = 0; k < 14 && (await mode(s)) === 'dry'; k++) { await q.to(0.5 + Math.sin(k) * 0.06, 0.55 + Math.cos(k * 1.7) * 0.14, 3); if (k === 2) await q.snap('clearing') }
  await q.up(); await q.run(1.6); await q.snap('again')
  await peel('second-peel')
  s.log('second one', await facts(s))
  if ((await mode(s)) !== 'hold') { await s.eval(`window.__test.world.test.lift()`); await q.run(0.2) }
  await q.run(3); await q.snap('second-window'); await q.run(1.5); s.log('last bell', await s.eval(`window.__test.sound.rung`))
  await q.down(); await q.up(); await q.run(2.6); await q.snap('two-on-the-desk')
  await s.page.setViewportSize({ width: 700, height: 900 }); await s.wait(0.6); await s.snap('narrow')
}
