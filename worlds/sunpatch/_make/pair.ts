/** What a frame costs next to `_core`: both worlds open and paused in one browser, one frame of each in turn. ROUNDS=26 STATES=lying,shut,sitting,curled,stroked,closest */
export default async (s: any) => {
  const rounds = Number(process.env.ROUNDS ?? 26), want = (process.env.STATES ?? 'lying,shut,sitting,curled,stroked,closest').split(',')
  const u = new URL(s.page.url()); u.pathname = '/worlds/_core/'
  const t0 = Date.now(), at = (x: string) => s.log(x, ((Date.now() - t0) / 1000).toFixed(1) + 's')
  await s.page.evaluate(() => { const R = (window as any).__stage.stage.renderer; (window as any).__loop = R._animation.getAnimationLoop?.() ?? R._animation._animationLoop; R.setAnimationLoop(null) })
  const core = await s.page.context().newPage()
  await core.goto(u.href, { waitUntil: 'commit' }); await core.waitForFunction(() => (window as any).__stage?.ready, null, { timeout: 60e3 })
  const setup = (p: any) => p.evaluate(() => {
    const w = window as any, R = w.__stage.stage.renderer, loop = R._animation.getAnimationLoop?.() ?? R._animation._animationLoop
    w.__go = () => R.setAnimationLoop(loop); w.__halt = () => R.setAnimationLoop(null)
    w.__one = async () => { const t = performance.now(); loop(t, null); const m = performance.now(); await R.backend.device.queue.onSubmittedWorkDone(); return [performance.now() - m, m - t] }
  })
  await core.click('.enter').catch(() => {}); await core.waitForTimeout(700)
  await setup(core); await core.evaluate('__halt()'); at('core is there')
  await s.page.bringToFront(); await s.page.evaluate(() => { (window as any).__stage.stage.renderer.setAnimationLoop((window as any).__loop) })
  await s.begin(); await s.eval(`(() => { __test.st.renderer.render = () => {} })()`); await s.page.waitForFunction(() => (window as any).__test.me.lying, null, { timeout: 60e3 }); await s.eval(`delete __test.st.renderer.render`); await setup(s.page); at('lying')
  await s.eval(`(__test.lie2(), 1)`); await s.wait(1)
  const to: Record<string, () => Promise<any>> = {
    lying: async () => {}, shut: async () => { await s.page.keyboard.down('Space'); await s.wait(0.6) },
    sitting: async () => { await s.page.keyboard.up('Space'); await s.eval(`__test.catNow('sitting')`); await s.wait(0.6) },
    curled: async () => { await s.page.keyboard.up('Space'); await s.eval(`__test.catNow('curled')`); await s.wait(0.6) },
    stroked: async () => { const [x, y] = JSON.parse(await s.eval('__test.where()')); await s.move(x, y, 0.3) },
    closest: async () => { await s.eval(`(()=>{const c=__test.st.camera,r=__test.cat.root.position; const d=c.position.clone().sub(r).normalize(); window.__near=__test.st.tick(()=>{c.position.set(r.x+d.x*0.36,0.17,r.z+d.z*0.36);c.lookAt(r.x+0.02,0.075,r.z);c.updateMatrixWorld()},94)})()`); await s.wait(0.4) },
  }
  const q = (a: number[], k: number) => [...a].sort((x, y) => x - y)[Math.floor((a.length - 1) * k)]
  for (const n of want) {
    await to[n](); await s.page.evaluate('__halt()'); await new Promise((ok) => setTimeout(ok, 150))
    const a: number[] = [], b: number[] = [], r: number[] = [], cpu: number[] = []
    for (let i = 0; i < rounds; i++) { const [x] = await core.evaluate('__one()'), [y, c] = await s.page.evaluate('__one()'); if (i < 2) continue; b.push(x); a.push(y); r.push(y / x); cpu.push(c) }
    s.log(`${n.padEnd(8)} mine ${q(a, 0.15).toFixed(1)} / ${q(a, 0.5).toFixed(1)}   core ${q(b, 0.15).toFixed(1)} / ${q(b, 0.5).toFixed(1)}   times core: at low ${(q(a, 0.15) / q(b, 0.15)).toFixed(2)}, at middle ${(q(a, 0.5) / q(b, 0.5)).toFixed(2)}, middle of pairs ${q(r, 0.5).toFixed(2)}   own cpu ${q(cpu, 0.5).toFixed(1)}`)
    await s.page.evaluate('__go()')
  }
}
