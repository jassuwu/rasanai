import type { Page } from 'playwright'
import type { Shot } from '../../../tools/shot'
import { loops, penman } from '../shot'
/**
 * What a frame costs next to the bare example world. The machine is shared, so the two take turns in one run, each
 * held still while the other is measured; then parts of this one are hidden to see what they were costing.
 */
export default async (s: Shot) => {
  await s.begin()
  const me = await penman(s)
  await me.held('ball-blue')
  await me.draw(loops(112, 80, 8.5, 4), 1.5)
  const freezer = `(() => { const real = requestAnimationFrame.bind(window); let kept = [], still = false
    window.requestAnimationFrame = (f) => { if (still) { kept.push(f); return 0 } return real(f) }
    window.__still = (on) => { still = on; if (!on) kept.splice(0).forEach((f) => real(f)) } })()`
  const still = (p: Page, on: boolean) => p.evaluate((x) => (window as any).__still(x), on)
  await s.eval(freezer); await still(s.page, true)
  const core = await s.page.context().newPage()
  await core.setViewportSize(s.page.viewportSize()!)
  await core.goto(`${s.base}/worlds/_core/?gpu=1&lock=1&q=1`, { waitUntil: 'commit' })
  await core.waitForFunction(() => (window as any).__stage?.ready, null, { timeout: 170e3 })
  await core.evaluate(() => (window as any).__stage.begin?.())
  await core.evaluate(freezer); await still(core, true)
  const cost = async (p: Page) => {
    await p.bringToFront(); await still(p, false)
    await new Promise((ok) => setTimeout(ok, 200))
    const ms = (await p.evaluate(() => (window as any).__stage.gpu(12))) as number
    await still(p, true)
    return ms
  }
  // short turns, many times over: whoever else is using the GPU gets in everybody's way alike, and the lowest reading is the honest one
  const parts: Record<string, [string, string]> = {
    'the whole of it': ['0', '0'],
    'without the glass': ['window.__test.shop.glass.visible = false', 'window.__test.shop.glass.visible = true'],
    'with half a mirror': ['window.__test.shop.mirror.reflector.resolutionScale = 0.5', 'window.__test.shop.mirror.reflector.resolutionScale = window.__was'],
    'with a tiny mirror': ['window.__test.shop.mirror.reflector.resolutionScale = 0.05', 'window.__test.shop.mirror.reflector.resolutionScale = window.__was'],
    'without the shop': ['window.__test.shop.still.visible = false', 'window.__test.shop.still.visible = true'],
  }
  await s.eval('void (window.__was = window.__test.shop.mirror.reflector.resolutionScale)')
  const how = '(() => { const c = document.querySelector("canvas"); return `tier ${window.__stage.tier}, ${c.width}x${c.height}` })()'
  s.log('_core', await core.evaluate(how), '| here', await s.eval(how))
  const got: Record<string, number[]> = { _core: [] }
  for (let i = 0; i < 7; i++) {
    got._core.push(await cost(core))
    for (const [name, [off, on]] of Object.entries(parts)) { await s.eval(`void (${off})`); (got[name] ??= []).push(await cost(s.page)); await s.eval(`void (${on})`) }
  }
  for (const [name, x] of Object.entries(got)) { x.sort((a, b) => a - b); s.log(name.padEnd(20), x.slice(0, 4).map((y) => y.toFixed(1)).join('  ')) }
  await core.close(); await s.page.bringToFront(); await still(s.page, false)
}
