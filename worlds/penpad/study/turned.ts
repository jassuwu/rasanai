import type { Shot } from '../../../tools/shot'
/** A phone turned on its side in the middle of things, and back; then a window dragged narrow. `--phone` */
export default async (s: Shot) => {
  await s.begin()
  await s.page.waitForFunction(() => (window as any).__test?.holding, null, { timeout: 60e3 })
  const shape = async (width: number, height: number, name: string) => {
    await s.page.setViewportSize({ width, height }); await s.wait(1.4); await s.snap(name)
    const off = await s.eval<number>(`(() => { const t = window.__test; let far = 0
      for (const p of t.rack.pens) { if (p.where !== 'mug' || p.state !== 'home') continue; const m = t.shop.mugs[p.mug].at; far = Math.max(far, Math.hypot(p.tip.x - m.x, p.tip.z - m.z)) } return far })()`)
    s.log(name, 'pens within', (off * 1000).toFixed(0), 'mm of the middle of their cup, glass pick', await s.eval(`window.__test.under.list.length`))
  }
  await s.snap('upright')
  await shape(844, 390, 'on its side')
  await shape(390, 844, 'upright again')
  await shape(900, 900, 'square')
  await shape(1300, 560, 'wide and low')
}
