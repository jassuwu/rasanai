import type { Shot } from '../../tools/shot'
/**
 * Plays the whole thing the way a person would, with the real pointer: every aim is one plain stroke, taken from the picture as it
 * stands and never corrected. PARTS picks chapters while working: title light things shimmer rai pops leaves swirl pour lid.
 */
export default async (s: Shot) => {
  const parts = (process.env.PARTS ?? 'title light shimmer rai pops leaves swirl pour lid').split(' ')
  const has = (x: string) => parts.includes(x)
  const T = <R>(f: string) => s.eval<R>(`(() => { const T = window.__test; return ${f} })()` as any)
  const at = (x: number, y: number, z: number) => T<[number, number]>(`T.at(${x}, ${y}, ${z})`)
  const inside = (k: number) => Math.min(0.98, Math.max(0.02, k))
  const over = async (x: number, y: number, z: number, sec = 0.45) => { const [u, v] = await at(x, y, z); await s.move(inside(u), inside(v), sec) }
  const source = async (take: string, sec = 0.45) => {
    const c = await T<number[]>(`T.source('${take}')`); await over(c[0], c[1], c[2], sec); await s.wait(0.12)
    const got = await T<string | null>('T.hands.over'); if (got !== take) s.log(`MISSED: went for ${take}, the hand is over ${got}`)
  }
  const pinch = async (take: string, hold = 0.7) => { await source(take); await s.down(); await s.wait(hold); await over(0.0, 0.09, 0.0, 0.5); return s.up() }
  const oil = async (when: string) => s.log(when.padEnd(12), 'oil ml', await T('(T.oil.volume * 1e6).toFixed(1)'), 'loose', await T('T.bodies.filter((b) => b.alive && !b.inPot && !b.inPan).length'), 'in the pot', await T('T.bodies.filter((b) => b.alive && b.inPot).length'))
  const heat = (deg: number) => T(`void (T.oil.t = ${deg})`)
  const skip = (sec: number) => T(`T.skip(${sec})`)
  await s.wait(0.5)
  if (has('title')) await s.snap('title')
  // The way in is the button itself, where the pointer then rests.
  const b = await s.page.locator('.enter').boundingBox(), size = s.page.viewportSize()!
  await s.move((b!.x + b!.width / 2) / size.width, (b!.y + b!.height / 2) / size.height, 0.2); await s.down(); await s.up()
  await s.page.waitForFunction(() => (window as any).__stage.begun)
  if (has('light')) { await s.wait(1.0); await s.snap('sparks'); await s.wait(1.1); await s.snap('lit') } else { await s.wait(0.2); await T('T.st.look({ fade: 0 })') }
  if (has('things')) {
    for (const [n, x, y, z] of [['can', 0.15, 0.055, -0.15], ['knob', 0.035, 0.015, 0.137], ['lighter', 0.17, 0.01, 0.12], ['pot', -0.2, 0.132, -0.06], ['stove', -0.02, 0.0, 0.14], ['left', -0.2, 0.0, 0.2], ['lid', -0.128, 0.08, -0.27]] as const) { await over(x, y, z, 0.4); await s.wait(0.35); await s.snap('hover-' + n) }
  }
  if (has('shimmer')) for (const deg of [120, 165, 200]) { await heat(deg); await skip(1.5); await heat(deg); await s.wait(0.2); await s.snap('shimmer-' + deg); if (deg === 165) { await s.wait(0.4); await s.snap('shimmer-165-later') } }
  if (has('rai')) {
    // Somebody who did what the title says: the seeds go into oil that shimmers.
    if (has('pops')) await heat(172)
    await source('rai'); await s.snap('over-rai'); await s.down(); await s.wait(0.6); await s.snap('dip')
    await over(0.0, 0.09, 0.0, 0.5); await s.wait(0.1); await s.snap('carry')
    await s.up(); await s.wait(0.3); await s.snap('drop')
  }
  if (has('pops')) {
    if (!has('rai')) { await over(0.0, 0.09, 0.0, 0.3); await T(`T.put('rai', 45)`); await s.wait(0.6) }
    await s.page.waitForFunction(() => (window as any).__test.look.popsSeen > 0, null, { timeout: 40e3 })
    await s.burst('pops', 7, 4.2); s.log('popped', await T('T.look.popsSeen'))
  }
  if (has('leaves')) {
    await heat(186)
    await pinch('patta', 0.35); await s.wait(0.32); await s.snap('leaves'); await s.wait(0.25); await s.snap('sting')
    await pinch('mirch', 0.3); await s.wait(0.5); await s.snap('mirch')
  }
  const GRIP: [number, number, number] = [-0.1, 0.095, 0.11]
  if (has('swirl')) {
    const g = await at(...GRIP); await s.move(g[0], g[1], 0.45); await s.wait(0.25); await s.snap('near-handle'); await s.down(); await s.wait(0.3); await s.snap('grip')
    for (let i = 0; i < 8; i++) { const a = i * 0.9; await s.move(g[0] + Math.cos(a) * 0.03, g[1] + Math.sin(a) * 0.04, 0.12); if (i === 6) await s.snap('swirl') }
    await s.up(); await s.wait(0.5); await oil('swirled')
  }
  if (has('pour')) {
    if (!has('leaves')) await T(`(T.oil.t = 180, T.put('rai', 40), T.put('jeera', 20), T.put('patta', 5), T.put('mirch', 2), T.skip(3))`)
    // Both aims are taken before the hand closes, as an eye would.
    const g = await at(...GRIP), pot = (await at(-0.285, 0.132, -0.075)).map((k) => Math.min(0.89, Math.max(0.11, k)))
    await s.move(g[0], g[1], 0.4); await s.wait(0.1); await s.down(); await s.wait(0.2)
    const pull = (k: number, sec: number) => s.move(g[0] + (pot[0] - g[0]) * k, g[1] + (pot[1] - g[1]) * k, sec)
    // How white it gets, and for how long.
    await s.eval('window.__veil = [], window.__veiler = setInterval(() => window.__veil.push([+window.__test.st.time.toFixed(2), +window.__test.cloud.veil.value.toFixed(2)]), 30)' as any)
    await pull(0.3, 0.3); await oil('lifted')
    // From here the clock stands still between pictures: the white-out is shorter than a slow screenshot.
    await T('void T.hold(true)'); await s.snap('lifted')
    for (let i = 1; i <= 12; i++) {
      for (let j = 1; j <= 4; j++) { const k = Math.min(1, 0.3 + ((i - 1) * 4 + j) * 0.02); await s.page.mouse.move((g[0] + (pot[0] - g[0]) * k) * size.width, (g[1] + (pot[1] - g[1]) * k) * size.height); await T('void T.step(3)') }
      await s.snap(`pour-${i}`)
    }
    await T('void T.hold(false)'); await s.wait(0.8); await s.snap('clearing')
    await s.up(); await s.wait(2.2); await s.snap('after'); await oil('poured')
    s.log('white for', await s.eval('(clearInterval(window.__veiler), (() => { const v = window.__veil, top = Math.max(...v.map((x) => x[1])), on = v.filter((x) => x[1] > 0.4).map((x) => x[0]); return JSON.stringify({ top, from: on[0], to: on.at(-1) }) })())' as any))
  }
  if (has('lid')) {
    await s.wait(1); await over(-0.128, 0.018, -0.281, 0.5); await s.wait(0.2); await s.snap('lid-near'); await s.down(); await s.wait(0.2); await over(-0.285, 0.19, -0.075, 0.8); await s.snap('lid-over'); await s.up(); await s.wait(1); await s.snap('lid')
  }
}
