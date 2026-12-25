import type { Shot } from '../../tools/shot'
/** Reduced motion, and a window that changes its mind about its shape halfway through. */
export default async (s: Shot) => {
  const ask = <T>(f: string) => s.eval<T>(`(() => { const T = window.__test; return ${f} })()` as any)
  const at = (x: number, y: number, z: number) => ask<[number, number]>(`T.at(${x}, ${y}, ${z})`)
  await s.page.emulateMedia({ reducedMotion: 'reduce' }); await s.page.reload()
  await s.page.waitForFunction(() => (window as any).__stage?.ready, null, { timeout: 100e3 })
  await s.begin(); await s.wait(1.6)
  await ask(`void (T.oil.t = 184, T.put('rai', 40), T.put('jeera', 12), T.put('patta', 4), T.put('mirch', 1), T.skip(2))`)
  for (const [w, h] of [[1120, 700], [620, 900], [1500, 480], [844, 390], [1024, 768]]) {
    await s.page.setViewportSize({ width: w, height: h }); await s.wait(1); await s.snap(`${w}x${h}`)
  }
  // The pointer of the script counts in the window it began with. A mouse outside the window says nothing, so it stays in.
  const { width: w, height: h } = s.page.viewportSize()!, m = s.page.mouse, inside = (k: number) => Math.min(0.96, Math.max(0.04, k))
  const g = await at(-0.1, 0.095, 0.11); await m.move(inside(g[0]) * w, inside(g[1]) * h, { steps: 10 })
  await s.wait(0.3); await m.down(); await s.wait(0.2)
  const q = await at(-0.285, 0.132, -0.075)
  await m.move(Math.max(0.06, q[0]) * w, Math.max(0.06, q[1]) * h, { steps: 12 }); await s.wait(1.0); await s.snap('calm-pour'); await s.wait(1.4); await m.up(); await s.wait(1.5); await s.snap('calm-after')
  s.log(JSON.stringify(await ask(`({ ml: T.oil.volume * 1e6, inPot: T.bodies.filter((b) => b.alive && b.inPot).length, veil: T.cloud.veil.value })`)))
}
