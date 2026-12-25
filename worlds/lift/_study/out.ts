import type { Shot } from '../../../tools/shot'
import { arrive, inside, where } from './kit.ts'
/** Getting off, in real time with a real mouse: WHO=impatient clicks at once, watching touches nothing, shoulder looks as far round as a neck goes. */
export default async (s: Shot) => {
  await inside(s, 12)
  await s.page.waitForFunction(() => (window as any).__test.floorsMade() >= 7, null, { timeout: 90e3 })
  const wait = (f: string, most = 30) => s.page.waitForFunction(f, null, { timeout: most * 1000, polling: 'raf' }).then(() => true, () => false)
  const now = () => s.eval('(() => { const t = __test, r = (v) => +v.toFixed(2); return JSON.stringify({ here: r(t.visit.here), about: t.mine.about, called: t.visit.called, s: t.mine.rider.s, at: [r(t.mine.at.x), r(t.mine.at.y)], open: r(t.w.open), floor: t.w.floor, others: t.all.filter((b) => !b.mine && b.root.visible).length }) })()')
  for (const who of (process.env.WHO ?? 'impatient,watching').split(',')) {
    await arrive(s, who === 'watching' ? 9 : 7)
    // the middle of the doorway
    const [x, y] = (await s.eval(`(() => { const c = __stage.stage.camera, v = c.position.clone().set(0, 1.35, -0.6).project(c); return [v.x * 0.5 + 0.5, 0.5 - v.y * 0.5] })()`)) as [number, number]
    for (let i = 0; i < 3; i++) await s.move(x, y, 0.15)
    await s.down(); await s.up(); s.log(who, 'out', await wait('__test.visit.here > 0.9', 12), await now())
    if (who === 'impatient') { await s.wait(0.3); await s.down(); await s.up() } else if (who === 'shoulder') await s.move(0.995, 0.5, 0.3)
    const t0 = Number(await s.eval('__test.w.now'))
    s.log(who, 'turned', await wait('!__test.mine.about', 16), await now()); await s.wait(0.75); await s.snap(who + '-press'); await where(s, who)
    s.log(who, 'called', await wait('__test.net.doc.who.find((r) => r.i === __test.net.me)?.s === 0', 12), await now()); await s.wait(1); await s.snap(who + '-waits')
    s.log(who, 'back in', await wait('__test.mine.rider.s === 1 && __test.mine.at.y > 0.5', 45), ((Number(await s.eval('__test.w.now')) - t0) / 1000).toFixed(1) + 's', await now()); await s.wait(1.5); await s.snap(who + '-in')
    s.log(who, 'shut', await wait('__test.w.open < 0.01 && __test.mine.settled', 20), await now())
  }
}
