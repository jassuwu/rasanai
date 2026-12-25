// bun tools/shot.ts fan worlds/fan/study/gpu.ts --gpu --size 1512x982 --dpr 2
// Measures this world and _core turn about in one browser, so that both meet the same busy machine.
import type { Shot } from '../../../tools/shot'
export default async (s: Shot) => {
  const hold = `(() => { if (!window.__real) { window.__real = window.requestAnimationFrame.bind(window); window.__held = []; window.__stop = false; window.requestAnimationFrame = (f) => window.__stop ? (window.__held.push(f), 0) : window.__real(f) } })(); 0`
  const stop = `window.__stop = true; 0`, go = `window.__stop = false; window.__held.splice(0).forEach((f) => window.__real(f)); 0`
  await s.begin(); await s.wait(5)
  const core = await s.page.context().newPage()
  await core.setViewportSize({ width: 1512, height: 982 })
  await s.eval(hold); await s.eval(stop)
  await core.goto(s.base + '/worlds/_core/?gpu=1&lock=1&q=1', { waitUntil: 'commit' })
  await core.waitForFunction(() => (window as any).__stage?.ready, null, { timeout: 120e3 })
  await core.evaluate(() => (window as any).__stage.begin?.())
  await core.evaluate(hold)
  const cost = async (page: any) => { await page.bringToFront(); await page.evaluate(go); await new Promise((ok) => setTimeout(ok, 1200)); const ms = await page.evaluate('__stage.gpu()'); await page.evaluate(stop); return ms.toFixed(1) }
  const all: Record<string, number[]> = {}
  const say = async (name: string, page: any) => { (all[name] ??= []).push(+(await cost(page))) }
  const disc = (on: boolean) => s.eval(`__test.fan.rotor.root.visible = ${on}; 0`)
  for (let i = 0; i < 4; i++) {
    await say('core', core)
    await s.eval(`__test.lean(0); __test.machine.pretend(0); 0`); await say('sitting back', s.page)
    await s.eval(`__test.lean(1); __test.machine.pretend(0.85, 157); 0`); await say('singing', s.page)
    await disc(false); await say('singing, no blades', s.page); await disc(true)
  }
  for (const [name, v] of Object.entries(all)) s.log(name, 'best', Math.min(...v), 'all', v.join(' '))
  await core.close(); await s.eval(go); await s.page.bringToFront()
}
