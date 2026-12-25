import type { Shot } from '../../../tools/shot'
/** bun tools/shot.ts fan worlds/fan/study/poke.ts --dpr 2. Presses everything on and round the table once. Then speed three, a sung ring in the glass, and the hand. */
export default async (s: Shot) => {
  const at = async (js: string) => (await s.eval(`(() => { const v = ${js}.clone ? ${js}.clone() : ${js}; v.project(__test.st.camera); return [v.x / 2 + 0.5, 0.5 - v.y / 2] })()`)) as [number, number]
  const V = 'new __test.h.eye.constructor()'
  await s.begin(); await s.wait(3); await s.snap('before')
  for (const [name, js] of [['clock', `__test.place.clock.getWorldPosition(${V}).add(${V}.set(0,0.06,0))`], ['glass', `__test.cup.root.getWorldPosition(${V}).add(${V}.set(0,0.05,0))`], ['letter', `__test.note.centre.clone().add(${V}.set(0.055,0.002,0.09))`], ['ribbon', `(() => { const c = __test.strips.list[2].cloth, a = 14 * 9 + 3; return ${V}.set(c.p[a], c.p[a + 1], c.p[a + 2]) })()`]] as const) {
    const [x, y] = await at(js); await s.page.mouse.move(x * 1280, y * 720); await s.wait(0.05)
    s.log(name, x.toFixed(2), y.toFixed(2), 'finds', await s.eval(`JSON.stringify(__test.thing()?.name ?? null)`)); await s.down(); await s.wait(0.07); if (name !== 'letter') await s.snap(name); await s.up(); await s.wait(0.9)
  }
  for (const [name, x, y] of [['curtain', 0.85, 0.5], ['poster', 0.2, 0.15], ['the fan', 0.45, 0.42], ['wall', 0.8, 0.75]] as const) { await s.page.mouse.move(x * 1280, y * 720); await s.wait(0.05); s.log(name, 'finds', await s.eval(`JSON.stringify(__test.thing()?.name ?? null)`)); if (name === 'curtain') { await s.down(); await s.wait(0.2); await s.up(); await s.snap('curtain'); await s.wait(0.8) } }
  await s.eval(`__test.choose(3); __test.machine.pretend(0.85, 210); 0`); await s.wait(2.5); await s.snap('three-sung')
  await s.eval(`__test.machine.pretend(0); __test.point(2); 0`); await s.wait(0.9); await s.snap('hand-key'); await s.eval(`__test.point(4); 0`); await s.wait(0.9); await s.snap('hand-knob')
}
