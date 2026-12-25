import type { Shot } from '../../../tools/shot'
import { arrive, inside, snap, until, where } from './kit.ts'
/** Getting off, and staying: STAY=7@3.2+6,9@5 is a floor and the seconds to photograph. BACK=1 adds the way back in, with the floor's light on the steel. */
export default async (s: Shot) => {
  await inside(s, 12)
  await s.page.waitForFunction(() => (window as any).__test.floorsMade() >= 7, null, { timeout: 90e3 })
  for (const x of (process.env.STAY ?? '7@3.2,9@5').split(',')) {
    const [f, at] = x.split('@')
    await arrive(s, +f)
    // time that is skipped is not time for the hand: let it come down
    await s.page.waitForFunction(() => !(window as any).__test.me.busy, null, { timeout: 20e3 })
    await s.eval('__test.net.ask(2)')
    await until(s, 't.visit.here > 0.05', 8)
    for (const t of at.split('+').map(Number)) { await s.eval(`(() => { const t = __test; let n = 0; while (t.visit.here < ${t} - 0.35 && n++ < 400) t.skip(1 / 30) })()`); await s.wait(0.35); await snap(s, `stay-${f}-${t}`) }
    if (process.env.BACK) {
      await until(s, '!t.mine.about', 14); await s.wait(0.9); await snap(s, `stay-${f}-press`); await s.wait(1.2); await snap(s, `stay-${f}-wait`)
      await until(s, 't.mine.rider.s === 1 && t.mine.at.y > 0.3', 40); await s.wait(1.2); await snap(s, `stay-${f}-turned`)
      await where(s, `back ${f}`)
    } else await s.eval('(__test.net.at(__test.mine.rider.f), __test.net.ask(1), 1)')
    await until(s, 't.mine.rider.s === 1 && t.mine.at.y > 0.2 && t.w.open < 0.01', 60)
  }
}
