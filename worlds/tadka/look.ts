import type { Shot } from '../../tools/shot'
/** Close studies of single things. LOOK picks them: seeds dry hot leaves dabba dal served window. */
export default async (s: Shot) => {
  const want = (process.env.LOOK ?? 'seeds dry hot leaves').split(' ')
  const run = (f: string) => s.eval(`(() => { const T = window.__test, v = (o, x, y, z) => o.set(x, y, z); ${f} })()` as any)
  await s.begin(); await s.wait(0.2)
  await run('T.st.look({ fade: 0 }); T.study.on = true; v(T.study.eye, 0.02, 0.23, 0.17); v(T.study.at, 0, 0.045, 0.004); document.querySelectorAll(".title").forEach((e) => { e.style.display = "none" })')
  const views: Record<string, () => Promise<void>> = {
    seeds: async () => { await run("T.oil.t = 70; T.put('rai', 40, 0.03); T.put('jeera', 14, 0.03); T.skip(1.5)"); await s.wait(0.5); await s.snap('seeds') },
    dry: async () => { await run("T.st.scene.traverse((o) => { if (o.renderOrder === 2 && o.material?.transparent) { o.userData.oil = 1; o.visible = false } })"); await s.wait(0.3); await s.snap('dry'); await run("T.st.scene.traverse((o) => { if (o.userData.oil) o.visible = true })") },
    hot: async () => { await run('T.oil.t = 184; T.skip(1)'); await s.wait(0.8); await s.snap('hot'); await s.wait(1); await s.snap('hotter') },
    leaves: async () => { await run("T.oil.t = 188; T.put('patta', 4, 0.03); T.put('mirch', 1, 0.02)"); await s.wait(0.45); await s.snap('leaves'); await s.wait(1.6); await s.snap('leaves-later') },
    dabba: async () => { await run('v(T.study.eye, 0.3, 0.13, 0.25); v(T.study.at, 0.27, -0.07, 0.055)'); await s.wait(0.4); await s.snap('dabba') },
    dal: async () => { await run('v(T.study.eye, -0.2, 0.33, 0.2); v(T.study.at, -0.285, 0.1, -0.075)'); await s.wait(0.4); await s.snap('dal') },
    served: async () => { await run("v(T.study.eye, -0.2, 0.33, 0.2); v(T.study.at, -0.285, 0.1, -0.075); T.serve(); for (const [k, n] of [['rai', 40], ['jeera', 16], ['patta', 5], ['mirch', 2], ['lasun', 3]]) T.drop(k, n)"); await s.wait(0.5); await s.snap('served'); await run('T.skip(5)'); await s.wait(1.5); await s.snap('settled') },
    // As a real pour leaves it, one deep pool, seen from where the player stands and from closer.
    poured: async () => { await run("v(T.study.eye, -0.315, 0.52, 0.345); v(T.study.at, -0.238, 0.12, -0.06); T.serve(74, 0.014); for (const [k, n] of [['rai', 40], ['jeera', 8], ['patta', 4], ['mirch', 1]]) T.drop(k, n); for (const b of T.bodies) if (b.alive) b.brown = 0.45; T.skip(7)"); await s.wait(1.2); await s.snap('poured'); await run('v(T.study.eye, -0.2, 0.33, 0.2); v(T.study.at, -0.285, 0.1, -0.075)'); await s.wait(1.2); await s.snap('poured-close') },
    window: async () => { await run('v(T.study.eye, 0.04, 0.4, 0.47); v(T.study.at, -0.08, 0.2, -0.36)'); await s.wait(0.4); await s.snap('window') },
  }
  for (const w of want) await views[w]()
}
