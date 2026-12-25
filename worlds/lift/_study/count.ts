import type { Shot } from '../../../tools/shot'
/** `--real --size 1512x982 --dpr 2 --query lock=1`: what the steel's own pass draws, and whether the rest of the frame really happens without it. */
export default async (s: Shot) => {
  await s.page.waitForFunction(() => (window as any).__test.cast.length > 2, null, { timeout: 60e3 })
  await s.begin()
  await s.page.waitForFunction(() => { const t = (window as any).__test; return t.mine.settled && t.mine.at.y > 0.8 && t.w.open < 0.001 && t.all.every((b: any) => b.ready) }, null, { timeout: 60e3 })
  await s.wait(1)
  s.log(await s.eval(`(async () => {
    const t = __test, r = __stage.stage.renderer, draw = r.getAnimationLoop(), q = r.backend.device.queue, sc = __stage.stage.scene, m = t.mirror
    await r.setAnimationLoop(null)
    const nap = (ms) => new Promise((ok) => setTimeout(ok, ms)), out = []
    const passes = [], real = r.render, begin = r.backend.beginRender, bd = r.backend.draw
    let log = null, n = 0, tri = 0
    r.backend.beginRender = function (c) { if (log) { log.push([c.width + 'x' + c.height, 0, 0, performance.now(), (c.textures ?? []).map((x) => x.name || x.format).join('+')]) } return begin.apply(this, arguments) }
    r.backend.draw = function (o) { if (log && log.length) { const p = log[log.length - 1]; p[1]++; const g = o.geometry; p[2] += ((g.index ? g.index.count : g.attributes.position.count) / 3) * (o.object.count ?? 1) } return bd.apply(this, arguments) }
    for (const off of [false, true, false]) {
      m.off = off
      for (let k = 0; k < 6; k++) { await nap(8); draw(performance.now()); await q.onSubmittedWorkDone() }
      await nap(8); log = []
      const a = performance.now(); draw(a); const b = performance.now(); await q.onSubmittedWorkDone(); const c = performance.now()
      out.push('mirror ' + (off ? 'off' : 'on') + ' js ' + (b - a).toFixed(1) + ' done ' + (c - a).toFixed(1)); for (const p of log) out.push('   ' + p[0] + ' draws ' + p[1] + ' tris ' + Math.round(p[2]) + ' at ' + (p[3] - a).toFixed(1) + ' ' + p[4]); log = null
    }
    m.off = false
    r.setAnimationLoop(draw)
    return out.join('\\n')
  })()`))
}
