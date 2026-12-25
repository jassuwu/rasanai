import type { Shot } from '../../../tools/shot'
/** A picture of now: the scene waits until the browser has really shown it. */
export async function snap(s: Shot, name: string) {
  await s.eval('__test.still(true)')
  await s.eval('new Promise((ok) => { let n = 0; const f = () => (++n > 12 ? ok(0) : requestAnimationFrame(f)); f() })')
  await s.snap(name)
  await s.eval('__test.still(false)')
}
/** Straight into the car: everything before it happens without being drawn. */
export async function inside(s: Shot, seconds = 16) {
  await s.page.waitForFunction(() => (window as any).__test.cast.length > 2, null, { timeout: 120e3 })
  await s.begin()
  await s.wait(0.4)
  await s.eval(`__test.skip(${seconds})`)
  await s.page.waitForFunction(() => (window as any).__test.all.every((b: any) => b.ready), null, { timeout: 60e3 })
  await s.wait(0.6)
}
export const tell = async (s: Shot) => s.log(await s.eval(() => { const t = (window as any).__test, d = t.net.doc; return JSON.stringify({ leg: d.leg, door: d.door.to, open: t.w.open, y: t.w.y, calls: d.calls, look: t.me.regard.kind + t.me.regard.id, at: t.all.map((b: any) => [b.id, b.rider.w, b.rider.k, b.rider.s, +b.at.x.toFixed(2), +b.at.y.toFixed(2), b.look.kind]) }) }))
/** The page again, with whatever has been saved since. */
export async function again(s: Shot) {
  await s.page.reload({ waitUntil: 'commit' })
  await s.page.waitForFunction(() => (window as any).__stage?.ready && (window as any).__test, null, { timeout: 120e3 })
}
/** Where the camera is and what everybody is doing. */
export const where = async (s: Shot, n = '') => s.log(await s.eval(`(() => { const t = __test, c = __stage.stage.camera, r = (v) => +v.toFixed(2); return ${JSON.stringify(n)} + ' yaw ' + r(c.rotation.y) + ' pitch ' + r(c.rotation.x) + ' fov ' + r(c.fov) + ' at ' + c.position.toArray().map(r) + ' sees ' + t.me.regard.kind + ' ' + t.me.regard.id + (t.gaze.met ? ' met ' + t.gaze.met : '') + ' | floor ' + t.w.floor + ' open ' + r(t.w.open) + ' | ' + t.all.map((b) => b.id + ':' + b.rider.w + (b.rider.k ? '/' + b.rider.k : '') + (b.root.visible ? '' : ' hidden') + ' ' + r(b.at.x) + ',' + r(b.at.y) + ' ' + b.look.kind + ' head ' + b.head.toArray().map(r)).join(' ; ') })()`))
/** Runs the clock on until something is true. */
export const until = (s: Shot, f: string, most = 40) => s.eval(`(() => { const t = __test; let n = 0; while (!(${f}) && n++ < ${most * 2}) t.skip(0.5); return n < ${most * 2} })()`)
/** Frames copied straight off the canvas as they are drawn, one every `each`, as jpegs. No words, no waiting for the browser. */
export async function film(s: Shot, frames: number, each = 3, w = 960, h = 600): Promise<Buffer[]> {
  await s.eval(`(() => {
    const src = document.querySelector('canvas'), to = document.createElement('canvas'), c = to.getContext('2d')
    to.width = ${w}; to.height = ${h}
    const got = (window.__film = { done: false, list: [] })
    let n = 0
    const f = () => {
      if (n++ % ${each} === 0) { c.drawImage(src, 0, 0, ${w}, ${h}); got.list.push(to.toDataURL('image/jpeg', 0.95).slice(23)) }
      if (got.list.length < ${frames}) requestAnimationFrame(f); else got.done = true
    }
    requestAnimationFrame(f)
  })()`)
  await s.page.waitForFunction(() => (window as any).__film.done, null, { timeout: 400e3, polling: 500 })
  const out: Buffer[] = []
  for (let i = 0; i < frames; i += 10) for (const b of (await s.eval(`__film.list.slice(${i}, ${i + 10})`)) as string[]) out.push(Buffer.from(b, 'base64'))
  return out
}
/** Where on the screen the nth stranger's face is, in the steel. */
export const face = (s: Shot, n = 0) => s.eval(`(() => { const t = __test, st = __stage.stage; const l = t.all.filter((x) => !x.real && x.inside && x.ready && x.rider.k !== 'phone' && t.me.clear(x, t.all)); const b = l[${n} % l.length]; if (!b) return [0.5, 0.5]; const v = b.head.clone(); v.z = -0.09 - v.z; v.project(st.camera); return [Math.max(0.04, Math.min(0.96, v.x * 0.5 + 0.5)), Math.max(0.04, Math.min(0.96, 0.5 - v.y * 0.5))] })()`) as Promise<[number, number]>
/** Looks at somebody until they look back. */
export async function meet(s: Shot, n = 0) {
  for (let i = 0; i < 5; i++) { const [x, y] = await face(s, n); await s.move(x, y, 0.14) }
  await s.wait(0.25)
  await s.eval(`(() => { const t = __test, l = t.all.filter((x) => !x.real && x.inside), c = l.filter((x) => x.ready && x.rider.k !== 'phone' && t.me.clear(x, t.all)); if (c.length) t.stare(l.indexOf(c[${n} % c.length])) })()`)
}
/** The lift comes to floor `f` now, whoever called it, with those who are already in it. The doors are open when this is done. */
export async function arrive(s: Shot, f: number) {
  await s.eval(`(() => { const t = __test, d = t.net.doc; d.who = d.who.filter((r) => r.r || r.s === 1); d.calls = [${f}]; for (const r of d.who) r.to = r.r ? -1 : ${f} === 8 ? 5 : 8; d.leg = { a: ${f} === 9 ? 8 : ${f} + 1, b: ${f}, t: t.w.now - 5200 }; d.door = { t: t.w.now, from: 0, to: 0 }; d.open = 0; d.v++; t.skip(0.2) })()`)
  return until(s, `t.net.doc.leg.b === ${f} && t.w.open > 0.97`)
}
/** Where the cut end of your own arm is, seen from the eye. `nearest` counts in half pictures: beyond 1 nobody sees it. */
export const armEnd = (s: Shot) => s.eval(`(() => {
        const t = __test, st = __stage.stage, c = st.camera, root = t.scene.getObjectByName('hand-right'), m = root.children.find((x) => x.isSkinnedMesh), p = m.geometry.attributes.position, v = c.position.clone(), out = [], w = c.position.clone()
        const h = Math.tan(c.fov * Math.PI / 360), a = c.aspect
        root.getWorldPosition(w).applyMatrix4(c.matrixWorldInverse)
        // the far end is whatever lies furthest behind the wrist in the resting arm
        let end = 0; for (let i = 0; i < p.count; i++) end = Math.max(end, p.getZ(i))
        let near = [9, 9], n = 0
        for (let i = 0; i < p.count; i += 1) if (p.getZ(i) > end - 0.006) { m.getVertexPosition(i, v).applyMatrix4(m.matrixWorld).applyMatrix4(c.matrixWorldInverse); n++; const q = v.z > -0.02 ? 9 : Math.max(Math.abs(v.x / -v.z / h / a), Math.abs(v.y / -v.z / h)); if (q < near[0]) near = [q, [v.x, v.y, v.z].map((x) => +x.toFixed(2))] }
        return JSON.stringify({ length: +end.toFixed(3), wrist: w.toArray().map((x) => +x.toFixed(2)), nearest: near[0].toFixed ? +near[0].toFixed(2) : near[0], at: near[1], pitch: +c.rotation.x.toFixed(2), n })
      })()`) as Promise<string>
