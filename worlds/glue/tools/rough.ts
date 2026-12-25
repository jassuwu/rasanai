// Played by somebody in a hurry: clicks everywhere, lets go too early, leaves, comes back, turns the window round.
// Nothing may get stuck.   bun tools/shot.ts glue worlds/glue/tools/rough.ts
import type { Shot } from '../../../tools/shot'
import { facts, quick, rim } from './a'

export default async (s: Shot) => {
  const q = quick(s), mode = async () => JSON.parse(await facts(s)).mode as string
  let seed = 7
  const r = () => ((seed = (seed * 16807) % 2147483647) / 2147483647)
  const mash = async (n: number, hold = 0.05) => { for (let i = 0; i < n; i++) { await q.to(r(), r(), 0.08); await q.down(); await q.run(hold); await q.up() } }
  const flick = async () => { const at = await rim(s, r(), r()); await q.to(at[0], at[1], 0.12); await q.down(); await q.to(at[0] + (r() - 0.5) * 0.7, at[1] + (r() - 0.5) * 0.9, 0.25 + r() * 0.5); await q.up() }
  const away = async (how: string) => { await s.eval(how === 'blur' ? `dispatchEvent(new Event('blur'))` : `(() => { Object.defineProperty(document, 'hidden', { value: true, configurable: true }); document.dispatchEvent(new Event('visibilitychange')); Object.defineProperty(document, 'hidden', { value: false, configurable: true }); document.dispatchEvent(new Event('visibilitychange')) })()`) }
  const bottle = () => s.eval(`(() => { const { bottle, camera, THREE } = window.__test, q = new THREE.Vector3().copy(bottle.group.position); q.y += 0.05; q.project(camera); return [(q.x + 1) / 2, (1 - q.y) / 2] })()`) as Promise<[number, number]>

  // Before the door is open, and the moment it is.
  await s.page.mouse.click(200, 200); await s.page.mouse.click(900, 500)
  await s.begin(); await mash(10); s.log('mashed at once', await facts(s))
  // Holds on, and the window loses focus with the film in hand.
  let at = await rim(s, 0.6, 0.15)
  await q.to(at[0], at[1], 0.2); await q.down(); await q.to(at[0], at[1] + 0.25, 0.8); await away('blur'); await q.run(0.5); await away('hidden'); s.log('left while pulling', await facts(s))
  await q.up()
  // Off the edge of the screen and let go there.
  at = await rim(s, 0.4, 0.5); await q.to(at[0], at[1], 0.2); await q.down(); await q.to(-0.2, 1.3, 0.6); await q.up(); await q.run(0.4)
  await q.snap('torn')
  const seen: string[] = []
  const until = async (want: RegExp, act: () => Promise<void>, most: number) => { for (let i = 0; i < most; i++) { const m = await mode(); if (seen.at(-1) !== m) seen.push(m); if (want.test(m)) return true; await act() } return false }
  s.log('gets to the end of the film', await until(/empty|hold/, async () => { await flick(); await q.run(0.3) }, 60), await facts(s))
  await q.snap('scraps')
  if ((await mode()) === 'hold') { await mash(12); await q.run(1.4) }
  s.log('takes the bottle', await until(/fetch|pour/, async () => { const b = await bottle(); if ((await mode()) === 'peel') await flick(); await q.to(b[0], b[1], 0.1); await q.down(); await q.run(0.05); await q.up(); await q.run(0.3) }, 30), await facts(s))
  // Turns the screen in the middle of it.
  await s.page.setViewportSize({ width: 700, height: 900 }); await s.wait(0.2); await mash(6); await s.page.setViewportSize({ width: 1280, height: 720 }); await s.wait(0.2)
  s.log('pours in spurts', await until(/spread/, async () => { await q.to(0.4 + r() * 0.2, 0.4 + r() * 0.3, 0.1); await q.down(); await q.run(0.25); await q.up(); await q.run(0.7) }, 60), await facts(s))
  await q.snap('spurts')
  await mash(8); await away('hidden')
  s.log('it dries', await until(/dry/, async () => { await q.run(1) }, 20), await facts(s))
  s.log('and comes back', await until(/peel/, async () => { await mash(2, 0.6); await q.run(1.5) }, 30), await facts(s))
  await q.snap('second')
  s.log('second film', await until(/empty|hold/, async () => { await flick(); await q.run(0.3) }, 60), await facts(s))
  await q.run(2); await q.snap('end'); s.log('went through:', seen.join(' '))
}
