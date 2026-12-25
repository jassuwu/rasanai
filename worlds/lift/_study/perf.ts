import type { Shot } from '../../../tools/shot'
/** `--real --size 1512x982 --dpr 2`: where a frame's time goes, at the title, while everything is still arriving, and on a quiet ride. */
export default async (s: Shot) => {
  const cdp = await s.page.context().newCDPSession(s.page)
  await cdp.send('Profiler.enable')
  await cdp.send('Profiler.setSamplingInterval', { interval: 500 })
  const look = async (name: string, seconds: number) => {
    await cdp.send('Profiler.start')
    const f = await s.eval(`new Promise((ok) => { const t = performance.now(); let n = 0, last = t, worst = 0, slow = 0; const f = (now) => { n++; worst = Math.max(worst, now - last); if (now - last > 25) slow++; last = now; now - t > ${seconds * 1000} ? ok({ fps: +(n / (now - t) * 1000).toFixed(1), worst: Math.round(worst), slow, calls: __stage.stage.renderer.info.render.drawCalls, tris: __stage.stage.renderer.info.render.triangles }) : requestAnimationFrame(f) }; requestAnimationFrame(f) })`) as { fps: number }
    const { profile: p } = (await cdp.send('Profiler.stop')) as any
    const ms = new Map<number, number>()
    for (let i = 0; i < p.samples.length; i++) ms.set(p.samples[i], (ms.get(p.samples[i]) ?? 0) + p.timeDeltas[i] / 1000)
    const frames = f.fps * seconds
    const by = new Map<string, number>(), total = new Map<string, number>()
    const nodes = new Map<number, any>(p.nodes.map((n: any) => [n.id, n]))
    const label = (n: any) => `${n.callFrame.functionName || '(anon)'} ${n.callFrame.url.split('/').pop().split('?')[0]}:${n.callFrame.lineNumber + 1}`
    const walk = (id: number, seen: Set<string>): number => {
      const n = nodes.get(id), l = label(n), self = ms.get(id) ?? 0
      by.set(l, (by.get(l) ?? 0) + self)
      const first = !seen.has(l)
      if (first) seen.add(l)
      let sum = self
      for (const c of n.children ?? []) sum += walk(c, seen)
      if (first) { seen.delete(l); total.set(l, (total.get(l) ?? 0) + sum) }
      return sum
    }
    walk(p.nodes[0].id, new Set())
    const top = (m: Map<string, number>, k: number, own = false) => [...m].filter(([l]) => !own || /lift|folk|main|people|rig|face|poses|mirror|steel|gaze|me\.ts|doc|link|motion|places|panel|sound|stage|cab|kit|render|update/i.test(l)).sort((a, b) => b[1] - a[1]).slice(0, k).map(([l, v]) => `${(v / frames).toFixed(2)} ${l}`).join('\n    ')
    s.log(`\n== ${name}`, JSON.stringify(f), '\n  self ms a frame\n   ', top(by, 22), '\n  total ms a frame\n   ', top(total, 45, true))
  }
  await look('title', 3)
  await s.begin()
  await look('just clicked', 3)
  await s.page.waitForFunction(() => { const t = (window as any).__test; return t.mine.settled && t.mine.at.y > 0.8 && t.w.open < 0.001 }, null, { timeout: 60e3 })
  await s.wait(2)
  await look('riding', 4)
  s.log(await s.eval('JSON.stringify({ people: __test.all.length, floor: __test.w.floor, tier: __stage.tier })'))
}
