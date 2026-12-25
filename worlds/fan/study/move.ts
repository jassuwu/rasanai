import type { Shot } from '../../../tools/shot'
/** bun tools/shot.ts fan worlds/fan/study/move.ts. How far things shake at speed three, in pixels, and what a long note does to the room. */
export default async (s: Shot) => {
  const look = (js: string) => s.eval<number[]>(`(() => { const v = ${js}; v.project(__test.st.camera); return [v.x * 640, v.y * 360] })()`), V = 'new __test.h.eye.constructor()'
  await s.begin()
  for (const key of [1, 3]) {
    await s.eval(`__test.choose(${key}); 0`); await s.wait(3.2)
    const got: Record<string, number[][]> = { clock: [], glass: [], letter: [] }
    for (let i = 0; i < 24; i++) { await s.wait(0.035); got.clock.push(await look(`__test.place.clock.getWorldPosition(${V})`)); got.glass.push(await look(`__test.cup.root.getWorldPosition(${V})`)); got.letter.push(await look(`(() => { const p = __test.note.cloth.p, a = p.length - 3; return ${V}.set(p[a], p[a + 1], p[a + 2]) })()`)) }
    for (const [name, list] of Object.entries(got)) { const d = [0, 1].map((k) => { const v = list.map((p) => p[k]); return (Math.max(...v) - Math.min(...v)).toFixed(2) }); s.log('speed', key, name, 'moves', d.join(' x '), 'px') }
  }
  await s.eval(`__test.choose(2); __test.lean(0.55); __test.machine.pretend(0.85, 150); 0`)
  for (let i = 0; i < 8; i++) { await s.wait(0.85); s.log((0.85 * (i + 1)).toFixed(1), 's, held', await s.eval('+__test.petals.held.toFixed(2)')); await s.snap('long-' + i) }
}
