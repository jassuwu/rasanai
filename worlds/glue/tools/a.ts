// A tour of every state for one place in the queue.
import type { Shot } from '../../../tools/shot'
export const edge = (s: Shot, bias: [number, number] = [1, 1.5]) => s.eval(`(() => {
  const { film, camera, THREE } = window.__test
  let best = -1e9, o = [0.5, 0.5]
  for (let v = 0; v < film.n; v++) {
    if (film.bonded[v] || !film.rim[v]) continue
    const q = new THREE.Vector3().fromArray(film.x, v * 3), k = q.x * ${bias[0]} + q.z * ${bias[1]}
    if (k > best) { best = k; q.project(camera); o = [(q.x + 1) / 2, (1 - q.y) / 2] }
  }
  return o
})()`) as Promise<[number, number]>
export const facts = (s: Shot): Promise<string> => s.eval<any>(`(() => { const f = window.__test.film, w = window.__test.world; return JSON.stringify({ mode: w.mode, n: f.n, pieces: f.pieces.map(p => [p.count, p.bonds]), F: +f.grip.force.toFixed(2), strain: +f.grip.strain.toFixed(2), front: f.front.length, wet: +window.__test.wet.volume.toFixed(2), wettest: +window.__test.wet.wettest.toFixed(2) }) })()`)
export const hide = (s: Shot) => s.eval(`document.querySelectorAll('.title').forEach(e => e.style.display = 'none')`)
/** In, titles gone. */
export const enter = async (s: Shot, wait = 1.2) => { await s.wait(0.3); await hide(s); await s.begin(); await s.wait(wait) }
/** A hand on the mouse, run ahead without drawing: many times faster than watching it. */
export const quick = (s: Shot) => {
  const at = { x: 0.5, y: 0.5 }
  const go = (code: string) => s.eval(`(() => { const t = window.__test, c = t.st.canvas, W = innerWidth, H = innerHeight, ev = (el, n, x, y) => el.dispatchEvent(new PointerEvent(n, { clientX: x * W, clientY: y * H, button: 0, pointerId: 1, pointerType: 'mouse', pressure: 0.5, bubbles: true })); ${code} })()`)
  const q = {
    async to(x: number, y: number, seconds: number) { await go(`const n = ${Math.max(1, Math.round(seconds * 60))}; for (let i = 1; i <= n; i++) { const k = i / n, e = k * k * (3 - 2 * k); ev(window, 'pointermove', ${at.x} + (${x} - ${at.x}) * e, ${at.y} + (${y} - ${at.y}) * e); t.ahead(1 / 60) }`); at.x = x; at.y = y },
    down: () => go(`ev(c, 'pointerdown', ${at.x}, ${at.y})`), up: () => go(`ev(window, 'pointerup', ${at.x}, ${at.y})`),
    run: (seconds: number) => go(`t.ahead(${seconds})`),
    async snap(name: string) { await s.wait(0.17); await s.snap(name); s.log(name, await facts(s)) },
  }
  return q
}
/** The loose rim nearest a place on the screen. */
export const rim = (s: Shot, x: number, y: number) => s.eval(`(() => { const { film: f, camera, THREE } = window.__test; let best = 9, o = [${x}, ${y}]; for (let v = 0; v < f.n; v++) if (!f.bonded[v] && f.rim[v] && f.pieces[f.piece[v]].bonds) { const q = new THREE.Vector3().fromArray(f.x, v * 3).project(camera), a = (q.x + 1) / 2, b = (1 - q.y) / 2, d = Math.hypot((a - ${x}) * innerWidth / innerHeight, b - ${y}); if (d < best) { best = d; o = [a, b] } } return o })()`) as Promise<[number, number]>
// One pull from every side, to see the hand and the line that is letting go.
export default async (s: Shot) => {
  await enter(s, 0.2)
  const q = quick(s)
  await q.run(0.6)
  for (const [name, x, y, dx, dy] of [['down', 0.46, 0.2, 0.02, 0.42], ['left', 0.55, 0.62, -0.24, -0.06], ['up', 0.33, 0.85, 0.05, -0.45], ['right', 0.15, 0.5, 0.25, 0.08]] as const) {
    const at = await rim(s, x, y)
    await q.to(at[0], at[1], 0.4); await q.run(0.3)
    if (name === 'down') await q.snap('hover')
    await q.down(); await q.to(at[0] + dx * 0.45, at[1] + dy * 0.45, 1.5); await q.snap(name + '-a'); await q.to(at[0] + dx, at[1] + dy, 2); await q.snap(name + '-b')
    await q.up(); await q.run(0.5)
  }
  await q.snap('after')
}
