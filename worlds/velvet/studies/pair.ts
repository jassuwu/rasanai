/** Old against new: both open and paused in one browser, one frame of each in turn, so a busy Mac slows both alike. STATES=still,drawing,palm,lamp,back */
export default async (s: any) => {
  const rounds = Number(process.env.ROUNDS ?? 40), want = (process.env.STATES ?? 'still,drawing,lamp').split(',')
  const u = new URL(s.page.url()); u.pathname = process.env.OLD ?? '/worlds/velvet/_old/'
  const old = await s.page.context().newPage(), pages = { old, new: s.page } as Record<string, any>
  await old.setViewportSize(s.page.viewportSize())
  const dpr = Number(await s.page.evaluate('devicePixelRatio'))
  old.on('pageerror', (e: any) => s.log('old page', String(e))); old.on('console', (m: any) => { if (m.type() === 'error') s.log('old says', m.text().slice(0, 200)) })
  await s.page.evaluate(() => { const R = (window as any).__test.st.renderer; (window as any).__loop = R.getAnimationLoop(); R.setAnimationLoop(null) })
  await old.goto(u.href, { waitUntil: 'commit' }); await old.waitForFunction(() => (window as any).__stage?.ready, null, { timeout: 90e3 })
  await old.click('.enter').catch(() => {}); await old.waitForTimeout(600)
  const setup = (p: any) => p.evaluate(() => {
    const w = window as any, t = w.__test, R = t.st.renderer, loop = w.__loop ?? R.getAnimationLoop(), h = t.h, c = R.domElement
    h.yaw = h.pitch = h.sway = 0; t.sit(); t.pile.forget()
    w.__go = () => R.setAnimationLoop(loop); w.__halt = () => R.setAnimationLoop(null)
    let clock = performance.now(), n = 0, down = false
    const send = (type: string, x: number, y: number) => c.dispatchEvent(new PointerEvent(type, { clientX: innerWidth * x, clientY: innerHeight * y, isPrimary: true, pointerType: 'mouse', pointerId: 1, button: 0, buttons: down ? 1 : 0, bubbles: true }))
    // the same frame for both: a hand going round in rings, or lying still
    w.__one = async (draw: boolean) => {
      n++; clock += 1000 / 60
      if (draw && !down) { down = true; send('pointermove', 0.45, 0.6); send('pointerdown', 0.45, 0.6) }
      if (!draw && down) { down = false; send('pointerup', 0.45, 0.6) }
      send('pointermove', 0.42 + 0.09 * Math.cos(n * 0.09), 0.58 + 0.1 * Math.sin(n * 0.09))
      const a = performance.now(); loop(clock); const m = performance.now(); await R.backend.device.queue.onSubmittedWorkDone()
      return [performance.now() - a, m - a]
    }
  })
  for (const p of Object.values(pages)) await setup(p)
  s.log('pixels', JSON.stringify(await Promise.all(Object.values(pages).map((p) => p.evaluate('[devicePixelRatio, __test.st.renderer.domElement.width, __test.st.renderer.domElement.height].join()')))), dpr)
  const to: Record<string, [string, boolean]> = { still: ['at(0.1); __test.lean(1)', false], drawing: ['at(0.1); __test.lean(1)', true], back: ['at(0.1); __test.lean(0)', false], lamp: ['at(2, true); __test.lean(1)', true], evening: ['at(2, true); __test.lean(0)', false] }
  const q = (a: number[], k: number) => [...a].sort((x, y) => x - y)[Math.floor((a.length - 1) * k)]
  for (const n of want) {
    const [set, draw] = to[n], t: Record<string, number[]> = { old: [], new: [] }, cpu: Record<string, number[]> = { old: [], new: [] }, ratio: number[] = []
    for (const p of Object.values(pages)) { await p.evaluate('__halt()'); await p.evaluate(`__test.${set}`) }
    for (let i = 0; i < rounds + 6; i++) {
      const got: Record<string, number> = {}
      for (const k of i % 2 ? ['new', 'old'] : ['old', 'new']) { const [all, own] = await pages[k].evaluate(`__one(${draw})`); if (i < 6) continue; t[k].push(all); cpu[k].push(own); got[k] = all }
      if (i >= 6) ratio.push(got.new / got.old)
    }
    s.log(`${n.padEnd(8)} old ${q(t.old, 0.2).toFixed(1)} / ${q(t.old, 0.5).toFixed(1)}   new ${q(t.new, 0.2).toFixed(1)} / ${q(t.new, 0.5).toFixed(1)}   new/old: low ${(q(t.new, 0.2) / q(t.old, 0.2)).toFixed(2)}, pairs ${q(ratio, 0.5).toFixed(2)}   cpu ${q(cpu.old, 0.5).toFixed(1)} -> ${q(cpu.new, 0.5).toFixed(1)}`)
  }
  await old.close(); await s.page.evaluate('__go()')
}
