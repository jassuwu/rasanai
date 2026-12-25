import type { Shot } from '../../../tools/shot'
import { hour, point, take, trace } from './kit.ts'
/** What there is to compile, and the water in a fresh groove. */
export default async (s: Shot) => {
  const list = await s.page.evaluate(() => {
    const t = (window as any).__test, seen = new Map<any, { n: string; count: number; geo: Set<string> }>()
    t.st.scene.traverse((o: any) => { if (!o.isMesh && !o.isPoints && !o.isSprite) return; for (const m of [o.material].flat()) { const e = seen.get(m) ?? { n: `${m.type} ${m.name}`, count: 0, geo: new Set() }; e.count++; e.geo.add((o.isInstancedMesh ? 'inst ' : '') + (o.isSkinnedMesh ? 'skin ' : '') + Object.keys(o.geometry.attributes).join(',') + (o.castShadow ? ' cast' : '')); seen.set(m, e) } })
    return [...seen.values()].map((e) => `${e.count}x ${e.n} [${[...e.geo].join(' | ')}]`)
  })
  console.log(list.length, 'materials\n' + list.join('\n'))
  console.log(JSON.stringify(await s.page.evaluate(() => ({ calls: (window as any).__test.st.renderer.info.render, mem: (window as any).__test.st.renderer.info.memory }))))
  await s.begin(); await s.wait(2.8)
  await trace(s, [[420, 860], [560, 660], [640, 860], [800, 680], [900, 700]], 2)
  await s.snap('fresh')
  await point(s, 1000, 900, 0.3); await s.wait(3); await s.snap('w12')
  await hour(s, 8); await s.wait(1)
  await trace(s, [[420, 1060], [560, 960], [700, 1060], [860, 960]], 1.6); await point(s, 1000, 700, 0.3); await s.wait(3); await s.snap('w8')
}
