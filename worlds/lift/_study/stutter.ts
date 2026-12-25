import type { Shot } from '../../../tools/shot'
/** `--real --cold --size 1512x982 --dpr 2 --query lock=1`: every late frame from the click until the ride, with what was going on. */
export default async (s: Shot) => {
  await s.eval(`(() => {
    const list = window.__late = []; const t = __test; let last = performance.now(), n = 0; const t0 = last
    window.__count = () => ({ frames: n, seconds: +((performance.now() - t0) / 1000).toFixed(1) })
    const f = (now) => { n++; const d = now - last; last = now; if (d > 60) list.push([((now - t0) / 1000).toFixed(1), Math.round(d), 'cast ' + t.cast.length, 'bodies ' + t.all.filter((b) => b.ready).length, 'floors ' + t.floors.all().length, 'open ' + t.w.open.toFixed(2)].join(' ')); requestAnimationFrame(f) }
    requestAnimationFrame(f)
  })()`)
  await s.page.waitForTimeout(2500)
  s.log('click at', JSON.stringify(await s.eval('__count()')))
  await s.begin()
  await s.page.waitForTimeout(2500); s.log('2.5 s later', JSON.stringify(await s.eval('__count()')))
  await s.page.waitForFunction(() => { const t = (window as any).__test; return t.mine.settled && t.mine.at.y > 0.8 && t.w.open < 0.001 }, null, { timeout: 60e3 })
  s.log('riding', JSON.stringify(await s.eval('__count()')))
  await s.page.waitForTimeout(6000); s.log('6 s later', JSON.stringify(await s.eval('__count()')))
  s.log(((await s.eval('__late')) as string[]).join('\n'))
}
