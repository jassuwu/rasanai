import type { Shot } from '../../tools/shot'
/** A quick look at everything at once, for working on. `shot.ts` is the real one. */
export default async (s: Shot) => {
  await s.eval(`document.querySelector('.title').style.display='none'`)
  await s.begin()
  await s.eval(`__stage.stage.look({ fade: 0 }, 0)`)
  const look = async (name: string, v: number[], skip = 1) => { await s.eval(`__awn.view(${v.join()}); __awn.skip(${skip})`); await s.wait(0.16); await s.snap(name) }
  const E = [0.22, 1.6, 0.6]
  await look('front', [...E, -0.75, 1.42, -6], 2)
  await look('left', [...E, -3, 1.0, -0.6])
  await look('splashes', [0.2, 1.1, -0.3, 0.4, 0.1, -2.6])
  await s.eval(`__awn.view(${[...E, -0.75, 1.42, -6].join()})`)
  await s.move(0.55, 0.6); await s.wait(0.6); await s.snap('hover')
  await s.down(); await s.wait(0.22); await s.snap('entering'); await s.wait(0.4); await s.snap('in water')
  await s.eval(`__awn.skip(3)`); await s.wait(0.12); await s.snap('cup')
  await s.move(0.6, 0.06); await s.wait(0.9); await s.snap('poke')
  await s.up(); await s.move(0.5, 0.5)
  await s.eval(`__awn.others.pretend(4)`); await s.eval(`__awn.skip(4)`)
  await look('company', [...E, -1.4, 1.35, -1.6])
  await s.eval(`__awn.already(0)`); await look('dry', [...E, -0.75, 1.42, -6], 3)
}
