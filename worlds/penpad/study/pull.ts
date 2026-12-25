import type { Shot } from '../../../tools/shot'
import { penman } from '../shot'
/** The left hand on a sheet that lies over the top, and pulling it off: how far wrist and arm stay clear of the glass. */
export default async (s: Shot) => {
  await s.begin()
  const me = await penman(s)
  await me.held('ball-blue')
  await me.aim(6, 183); await s.down(); await s.move(...(await me.at(110, -60)), 0.5); await s.wait(0.3)
  const clear = () => s.eval(`(() => { const by = {}; for (const c of window.__test.left.capsules()) { const y = Math.min(c.a.y, c.b.y) - c.r; by[c.finger] = Math.min(by[c.finger] ?? 1e3, Math.round(y * 1000)) } return JSON.stringify(by) + ' open ' + window.__test.pad.open.toFixed(2) })()`)
  for (const y of [-60, -90, -120, -150]) { await s.move(...(await me.at(60, y)), 0.2); await s.wait(0.35); s.log('mm above the glass', await clear()); await s.snap(`open ${(await s.eval<number>('window.__test.pad.open')).toFixed(2)}`) }
  await s.eval(`window.__test.pages.fullness = () => 1`)
  for (let i = 0; i < 3; i++) { await s.move(...(await me.at(60 + i * 8, -180 - i * 8)), 0.12); await s.snap('giving ' + i) }
}
