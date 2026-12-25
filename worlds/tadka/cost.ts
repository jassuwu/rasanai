import type { Shot } from '../../tools/shot'
/**
 * What a frame really costs, and which part of the world it goes to. Frames run back to back and wait for the GPU, because on
 * the screen's clock everything rounds up to the next sixtieth. Parts are switched off in quick turns, so that other programs
 * on the same GPU disturb them all alike. Works on any world, but only knows the parts of this one.
 */
export default async (s: Shot) => {
  await s.begin(); await s.wait(1)
  s.log(await s.eval<string>(`(async () => {
    const T = window.__test ?? {}, st = window.__stage.stage, R = st.renderer, frames = R._animation.nodes.nodeFrame, draw = R.getAnimationLoop(), queue = R.backend.device.queue
    const find = (f) => { const l = []; st.scene.traverse((o) => { if (f(o)) l.push(o) }); return l }
    const show = (l) => (on) => { for (const o of l) o.visible = on }
    const parts = { nothing: () => {} }
    if (T.oil) {
      const upd = T.cloud.update
      Object.assign(parts, {
        food: show(find((o) => o.geometry?.attributes?.state)), bubbles: show(find((o) => o.isInstancedMesh && o.count === 760)),
        steamPicture: (on) => { T.cloud.update = on ? upd : (r, d) => { upd.call(T.cloud, r, d); T.cloud.box.visible = false } },
        steam: (on) => { T.cloud.update = on ? upd : () => { T.cloud.box.visible = false } },
        oil: show(find((o) => o.renderOrder === 2 && o.material?.transparent)), flame: show([T.fire.group]), room: show(st.scene.children.filter((o) => o.isGroup).slice(0, 2)),
      })
    }
    R.setAnimationLoop(null)
    const mid = (a, k) => a.sort((x, y) => x - y)[Math.floor(a.length * k)].toFixed(1)
    const run = async (label) => {
      const cost = {}, busy = []
      for (const k in parts) cost[k] = []
      const end = performance.now() + 15000
      while (performance.now() < end) for (const k in parts) {
        parts[k](false)
        for (let i = 0; i < 7; i++) {
          const t0 = performance.now()
          frames.update(); draw(t0)
          const t1 = performance.now()
          await queue.onSubmittedWorkDone()
          if (i > 2) { cost[k].push(performance.now() - t0); if (k === 'nothing') busy.push(t1 - t0) }
        }
        parts[k](true)
      }
      const base = mid(cost.nothing, 0.3)
      return label + ': whole frame ' + base + ' ms, of which javascript ' + mid(busy, 0.3) + '. saved without ' + Object.keys(parts).slice(1).map((k) => k + ' ' + (base - mid(cost[k], 0.3)).toFixed(1)).join(', ')
    }
    const said = [await run('rest')]
    if (T.oil) {
      T.oil.t = 188; T.put('rai', 46); T.put('jeera', 20); T.put('patta', 6); T.put('mirch', 2)
      const more = setInterval(() => { T.oil.t = 188; T.put('patta', 3) }, 1500)
      said.push(await run('frying')); clearInterval(more)
    }
    R.setAnimationLoop(draw)
    return said.join('\\n')
  })()` as any))
}
