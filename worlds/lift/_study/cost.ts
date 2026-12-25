import type { Shot } from '../../../tools/shot'
/**
 * `--real --size 1512x982 --dpr 2 --query lock=1`: what each part of a frame costs. Frames are drawn by hand and timed until
 * the graphics card says it is done, so passes the stage's own timer does not see are in it. Low end of many, as others share the card.
 */
export default async (s: Shot) => {
  await s.page.waitForFunction(() => (window as any).__test.cast.length > 2, null, { timeout: 60e3 })
  await s.begin()
  await s.page.waitForFunction(() => { const t = (window as any).__test; return t.mine.settled && t.mine.at.y > 0.8 && t.w.open < 0.001 && t.all.every((b: any) => b.ready) }, null, { timeout: 60e3 })
  await s.wait(1)
  s.log(await s.eval(`(async () => {
    const t = __test, r = __stage.stage.renderer, loop = r.getAnimationLoop(), nf = r._nodes.nodeFrame, draw = (a) => { nf.update(); loop(a) }, q = r.backend.device.queue, sc = __stage.stage.scene
    await r.setAnimationLoop(null)
    const nap = (ms) => new Promise((ok) => setTimeout(ok, ms))
    const time = async (n = 18) => {
      const gpu = [], js = []
      for (let i = 0; i < n; i++) {
        await nap(4)
        const a = performance.now(); draw(a); const b = performance.now()
        await q.onSubmittedWorkDone()
        gpu.push(performance.now() - a); js.push(b - a)
      }
      const low = (l) => l.sort((x, y) => x - y)[Math.floor(l.length * 0.15)].toFixed(1)
      return low(gpu) + ' (js ' + low(js) + ')'
    }
    const out = []
    const say = async (name) => out.push(name + ': ' + await time())
    const flat = new Map()
    await time(8)
    await say('all of it')
    const m = t.mirror
    if (m) { m.off = true; await say('no mirror pass'); m.off = false }
    if (m) for (const [q, h] of [[0.8, 0.86], [0.8, 0.6], [0.65, 0.6], [0.5, 0.6]]) { m.try(q, h); await time(4); await say('mirror ' + m.size) }
    m.try(0.8, 0.62); await time(4)
    { const k = t.lights[0], was = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(k.shadow), 'needsUpdate') ?? null; Object.defineProperty(k.shadow, 'needsUpdate', { get: () => false, set() {}, configurable: true }); await say('no shadow of the lamp'); delete k.shadow.needsUpdate; void was }
    const people = t.all.filter((b) => b.root.visible)
    for (const b of people) b.root.scale.setScalar(1e-4); await say('people tiny'); for (const b of people) b.root.scale.setScalar(1)
    const cars = []; t.scene.traverse((o) => { if (o.isMesh && o.material?.steel) cars.push([o, o.material]) })
    const doors = cars.filter(([o, x]) => !x.box), sides = cars.filter(([o, x]) => x.box)
    if (t.flat) { for (const [o] of doors) o.material = t.flat; await say('doors plain'); for (const [o, x] of doors) o.material = x
      for (const [o] of sides) o.material = t.flat; await say('sides plain'); for (const [o, x] of sides) o.material = x }
    m.off = true; for (const [o] of cars) o.material = t.flat; await say('the room with no steel at all'); m.off = false; for (const [o, x] of cars) o.material = x
    await say('all of it again')
    r.setAnimationLoop(loop)
    const c = document.querySelector('canvas')
    return JSON.stringify({ people: people.length, size: c.width + 'x' + c.height, tier: __stage.tier, mirror: m?.size }) + '\\n' + out.join('\\n')
  })()`))
}
