import type { Shot } from '../../../tools/shot'
/**
 * `--real --size 1512x982 --dpr 2 --query lock=1`: what each part of a frame costs, as the difference between frames with and
 * without it taken in turns, so that a busy machine is busy for both. Three only draws a pass once per frame number, and frames drawn by
 * hand share one unless it is counted up: `cost.ts` did not know that at first and blamed the mirror for everything.
 */
export default async (s: Shot) => {
  await s.page.waitForFunction(() => (window as any).__test.cast.length > 2, null, { timeout: 60e3 })
  await s.begin()
  await s.page.waitForFunction(() => { const t = (window as any).__test; return t.mine.settled && t.mine.at.y > 0.8 && t.w.open < 0.001 && t.all.every((b: any) => b.ready) }, null, { timeout: 60e3 })
  await s.wait(1)
  s.log(await s.eval(`(async () => {
    const t = __test, r = __stage.stage.renderer, loop = r.getAnimationLoop(), nf = r._nodes.nodeFrame, q = r.backend.device.queue, sc = __stage.stage.scene
    await r.setAnimationLoop(null)
    const nap = (ms) => new Promise((ok) => setTimeout(ok, ms)), out = []
    const one = async () => { await nap(3); nf.update(); const a = performance.now(); loop(a); const b = performance.now(); await q.onSubmittedWorkDone(); return [performance.now() - a, b - a] }
    // the lamps take turns with their shadows, so it is always two frames that are timed
    const add = (x, y) => [(x[0] + y[0]) / 2, (x[1] + y[1]) / 2]
    const mid = (l) => l.slice().sort((x, y) => x - y)[l.length >> 1]
    const low = (l) => l.slice().sort((x, y) => x - y)[Math.floor(l.length * 0.2)]
    for (let i = 0; i < 6; i++) await one()
    const without = async (name, off, on, n = 10) => {
      off(); await one(); await one(); on(); await one()
      const A = [], B = []
      for (let i = 0; i < n; i++) { on(); A.push(add(await one(), await one())); off(); B.push(add(await one(), await one())) }
      on()
      out.push(name.padEnd(26) + ' with ' + low(A.map((x) => x[0])).toFixed(1) + ' (js ' + low(A.map((x) => x[1])).toFixed(1) + ')  without ' + low(B.map((x) => x[0])).toFixed(1) + ' (js ' + low(B.map((x) => x[1])).toFixed(1) + ')  it costs ' + mid(A.map((x, i) => x[0] - B[i][0])).toFixed(1))
    }
    const m = t.mirror
    const people = t.all.filter((b) => b.root.visible).map((b) => b.root)
    const steel = []; sc.traverse((o) => { if (o.isMesh && o.material?.steel) steel.push([o, o.material]) })
    const draws = r.backend.draw; let skip = false
    r.backend.draw = function (o) { if (skip && !o.object.isQuadMesh && o.scene === sc) return; return draws.apply(this, arguments) }
    await without('everything of mine', () => { skip = true; m.off = true }, () => { skip = false; m.off = false })
    await without('the mirror', () => { m.off = true }, () => { m.off = false })
    let hide = null; const d2 = r.backend.draw
    r.backend.draw = function (o) { if (hide && hide.has(o.object)) return; return d2.apply(this, arguments) }
    const all = new Set(); for (const p of people) p.traverse((o) => all.add(o))
    await without('people, all passes', () => { hide = all }, () => { hide = null })
    const st = new Set(steel.map((x) => x[0]))
    await without('steel, all sheets', () => { hide = st }, () => { hide = null })
        const k = t.lights[0].shadow; let hold = false; Object.defineProperty(k, 'needsUpdate', { get() { return this._n && !hold }, set(v) { this._n = v } })
    await without('shadow of the lamp', () => { hold = true }, () => { hold = false })
    for (const [w, h] of [[0.6, 0.6]]) { m.try(w, h); await without('the mirror at ' + m.size, () => { m.off = true }, () => { m.off = false }) }
    m.try(0.8, 0.62)
    r.setAnimationLoop(loop)
    const c = document.querySelector('canvas')
    return JSON.stringify({ people: people.length, size: c.width + 'x' + c.height, tier: __stage.tier, mirror: m.size }) + '\\n' + out.join('\\n')
  })()`))
}
