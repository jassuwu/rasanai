import type { Shot } from '../../tools/shot'
/** Somebody impatient: fast, clumsy, on the wrong things, leaving halfway. Then it has to still work. */
export default async (s: Shot) => {
  const ask = <T>(f: string) => s.eval<T>(`(() => { const T = window.__test; return ${f} })()` as any)
  const at = (x: number, y: number, z: number) => ask<[number, number]>(`T.at(${x}, ${y}, ${z})`)
  const tell = async (what: string) => s.log(what.padEnd(22), JSON.stringify(await ask(`({ oil: +(T.oil.volume * 1e6).toFixed(1), deg: Math.round(T.oil.t), pan: [T.pan.pos.x, T.pan.pos.y, T.pan.pos.z].map((k) => +k.toFixed(3)), tilt: +T.hands.tilt.toFixed(2), lid: T.hands.lidOn, held: T.hands.carrying, flame: +T.hands.flame.toFixed(2), alive: T.bodies.filter((b) => b.alive).length, nan: T.bodies.some((b) => b.alive && !Number.isFinite(b.c.x)) || !Number.isFinite(T.oil.volume) })`)))
  // Clicks while the title is still up, and a key.
  await s.move(0.5, 0.5, 0); await s.down(); await s.up(); await s.key('Enter', 0.05)
  await s.begin()
  let n = 7
  const r = () => (n = (n * 16807) % 2147483647) / 2147483647
  for (let i = 0; i < 26; i++) {
    await s.move(r(), r(), 0.03 + r() * 0.12); await s.down()
    if (r() < 0.6) await s.move(r(), r(), 0.05 + r() * 0.2)
    if (r() < 0.12) await s.eval(`void window.dispatchEvent(new Event('blur'))` as any)
    await s.up()
  }
  await s.snap('after-clicks'); await tell('26 wild clicks')
  // The pan, pulled out of the window and let go there. Then the tab goes away and comes back.
  const [gx, gy] = await at(-0.1, 0.095, 0.11)
  await s.move(gx, gy, 0.15); await s.down(); await s.move(-0.2, 1.2, 0.2); await s.wait(0.2); await s.up()
  await s.eval(`(() => { Object.defineProperty(document, 'hidden', { value: true, configurable: true }); document.dispatchEvent(new Event('visibilitychange')); window.dispatchEvent(new Event('blur')) })()` as any)
  await s.page.waitForTimeout(700)
  await s.eval(`(() => { delete document.hidden; document.dispatchEvent(new Event('visibilitychange')); window.dispatchEvent(new Event('focus')) })()` as any)
  await s.wait(1.2); await s.snap('back'); await tell('pan thrown, tab left')
  // Tip an almost empty pan straight away, twice, in one flick each.
  for (let i = 0; i < 2; i++) {
    const g = await at(-0.1, 0.095, 0.11), q = await at(-0.285, 0.132, -0.075)
    await s.move(g[0], g[1], 0.2); await s.down(); await s.move(q[0], Math.max(0.05, q[1]), 0.18); await s.wait(i ? 1.4 : 0.1); await s.up(); await s.wait(0.6)
  }
  await s.snap('flicked'); await tell('two flicks')
  // The lid on, off and on again, then the pan against it.
  for (let i = 0; i < 3; i++) {
    const l = i % 2 ? await at(-0.285, 0.155, -0.075) : await at(-0.128, 0.018, -0.281), q = i % 2 ? await at(0.0, 0.1, -0.24) : await at(-0.285, 0.19, -0.075)
    await s.move(l[0], l[1], 0.35); await s.down(); await s.move(q[0], q[1], 0.35); await s.up(); await s.wait(0.5); await tell(`lid ${i + 1}`)
  }
  await s.snap('lid'); await s.wait(1)
  // Another round: more oil from the can, and the pan straight to the pot with the lid still on it.
  await s.move(0.8, 0.6, 0.3); await s.wait(3)
  const can = await ask<number[]>('[T.can.position.x, T.can.position.y + 0.06, T.can.position.z]')
  let q = await at(can[0], can[1], can[2]); await s.move(q[0], q[1], 0.4); await s.down()
  await s.move(...(await at(0, 0.1, 0)), 0.5); await s.wait(2.6); await s.snap('refill'); await s.up(); await s.wait(0.8); await tell('more oil')
  const h = await at(-0.1, 0.095, 0.11); await s.move(h[0], h[1], 0.4); await s.down()
  const w = await at(-0.285, 0.132, -0.075); await s.move(Math.max(0.05, w[0]), Math.max(0.05, w[1]), 0.5); await s.wait(0.25); await s.snap('lid-comes-off'); await s.wait(1.6); await s.up(); await s.wait(1.5); await tell('second pour')
  await tell('end')
}
