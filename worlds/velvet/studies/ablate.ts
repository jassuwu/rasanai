import type { Shot } from '../../../tools/shot'
import { CLEAN } from './clean'

/** What each thing costs: frames one at a time, each thing left out in turn with whole frames between, so a busy Mac does not matter. LAMP=1 for the evening. */
export default async (s: Shot) => {
  await s.eval(CLEAN); await s.begin()
  await s.eval(`(() => { const t = window.__test, h = t.h; h.yaw = h.pitch = h.sway = 0; t.at(${process.env.LAMP ? '2, true' : '0.1'}); t.sit(); t.lean(${process.env.LEAN ?? 1}) })()`)
  await s.move(0.45, 0.6, 0.3); await s.wait(1.5)
  const out = await s.eval<string>(`(async () => {
    const { st, light, couch, scene } = window.__test, r = st.renderer, loop = r.getAnimationLoop(), q = r.backend.device.queue
    r.setAnimationLoop(null)
    const one = async () => { await new Promise(requestAnimationFrame); const a = performance.now(); loop(a); await q.onSubmittedWorkDone(); return performance.now() - a }
    const vis = (o) => ({ off() { o.__was = o.visible; o.visible = false; o.__l = o.layers.mask; o.layers.mask = 0 }, on() { o.visible = o.__was; o.layers.mask = o.__l } })
    const big = []
    scene.traverse((o) => { if (o.isMesh && o.visible && (o.geometry.index?.count ?? 0) * (o.count ?? 1) > 6000) big.push(o) })
    const things = { nothing: { off() {}, on() {} }, 'sun shadow': { off() { light.sun.shadow.autoUpdate = false; light.step = ((f) => (dt) => { f(dt); light.sun.shadow.autoUpdate = false })(light.__f = light.step) }, on() { light.step = light.__f } } }
    big.forEach((o, i) => { things[(o.name || o.parent?.name || o.material.name || o.geometry.type) + ' #' + i + ' ' + Math.round((o.geometry.index.count / 3) * (o.count ?? 1) / 1000) + 'k'] = vis(o) })
    const got = Object.fromEntries(Object.keys(things).map((k) => [k, []]))
    const end = performance.now() + 36000
    for (let i = 0; i < 40 && performance.now() < end; i++) for (const [k, t] of Object.entries(things)) { const a = await one(); t.off(); await one(); const b = await one(); t.on(); const c = await one(); got[k].push([b, (a + c) / 2]) }
    r.setAnimationLoop(loop)
    const mid = (l, p) => l.sort((a, b) => a - b)[Math.floor(l.length * p)]
    return Object.entries(got).map(([k, l]) => [k, mid(l.map((x) => x[1]), 0.3), mid(l.map((x) => x[1] - x[0]), 0.5), l.length]).sort((a, b) => b[2] - a[2]).map(([k, w, d, n]) => d.toFixed(2).padStart(7) + ' ms of ' + w.toFixed(1) + '  ' + k + '  (' + n + ')').join('\\n')
  })()`)
  s.log('\n' + out)
}
