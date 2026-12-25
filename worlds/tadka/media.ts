import type { Shot } from '../../tools/shot'
/**
 * The front page pictures.
 *   poster: MEDIA=poster bun tools/shot.ts tadka worlds/tadka/media.ts --size 1600x1000 --dpr 2, then pick one and scale it to 1600x1000
 *   loop:   MEDIA=loop bun tools/shot.ts tadka worlds/tadka/media.ts --size 960x600, then bun worlds/tadka/loop.ts
 */
export default async (s: Shot) => {
  const loop = process.env.MEDIA === 'loop'
  await s.wait(0.4)
  await s.begin()
  await s.wait(2.2)
  await s.eval(`(() => { document.querySelectorAll('.title').forEach((e) => { e.style.display = 'none' }); const T = window.__test; T.oil.t = 176; T.put('rai', 46); T.put('jeera', 14); T.put('mirch', 2) })()` as any)
  const at = (x: number, y: number, z: number) => s.eval<[number, number]>(`window.__test.at(${x}, ${y}, ${z})` as any)
  const [u, v] = await at(0.05, 0.05, 0.06)
  await s.move(u, v, 0.4)
  await s.wait(1.6)
  await s.eval(`window.__test.skip(${process.env.SKIP ?? (loop ? 1 : 1.2)})` as any)
  if (loop) {
    // The camera stands still, the first seeds go, the leaves follow. Fourteen frames too many, to fade the end into the start.
    await s.eval(`(() => { const T = window.__test; T.study.on = true; T.study.eye.set(0.026, 0.355, 0.35); T.study.at.set(0.026, 0.05, -0.022) })()` as any)
    await s.wait(0.6)
    await s.eval('void window.__test.hold(true)' as any)
    for (let i = 0; i < 158; i++) {
      if (i === 62) await s.eval(`(() => { const T = window.__test; T.oil.t = 187; T.put('patta', 6, 0.05, 0.14) })()` as any)
      await s.snap('f'); await s.eval(`void window.__test.step(${i % 2 ? 2 : 3})` as any)
    }
    return
  }
  // The first leaves have stopped spitting, or the hand would jump. It waits over the pan with more of them, then lets go. The clock is held, so that every picture is a few frames after the last.
  await s.eval(`(() => { const T = window.__test; T.study.on = true; T.study.eye.set(0.062, 0.372, 0.368); T.study.at.set(0.06, 0.052, -0.016) })()` as any)
  await s.eval(`(() => { const T = window.__test; T.oil.t = 182; T.put('patta', 4, 0.05, 0.08); T.skip(3.2); T.oil.t = 172 })()` as any)
  const c = await s.eval<number[]>(`window.__test.source('patta')` as any); await s.wait(0.5)
  const [x, y] = await at(c[0], c[1], c[2])
  await s.move(x, y, 0.4); await s.wait(0.15); await s.down(); await s.wait(0.35)
  const [m, n] = await at(0.02, 0.09, 0.004); await s.move(m, n, 0.45)
  await s.wait(0.7)
  await s.eval('void window.__test.hold(true)' as any)
  await s.eval('void window.__test.step(12)' as any); await s.up(); await s.eval('void window.__test.step(6)' as any)
  for (let i = 0; i < 9; i++) { await s.eval('void window.__test.step(1)' as any); await s.snap('poster') }
}
