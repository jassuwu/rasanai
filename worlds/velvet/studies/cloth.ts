import type { Shot } from '../../../tools/shot'
import { inked, type Line } from './cat'
import { CLEAN } from './clean'

const ups: Line[] = Array.from({ length: 6 }, (_, i) => ({ pts: [[-0.1 + i * 0.03, i % 2 ? 0.1 : -0.12], [-0.1 + i * 0.03, i % 2 ? -0.12 : 0.1]] as [number, number][], seconds: 0.1 }))
const across: Line[] = Array.from({ length: 4 }, (_, i) => ({ pts: [[i % 2 ? -0.1 : 0.12, -0.16 - i * 0.03], [i % 2 ? 0.12 : -0.1, -0.16 - i * 0.03]] as [number, number][], seconds: 0.1 }))
/** The cloth itself. SET='{"hide":0.5}' changes its numbers, several sets as a list; WHEN=day,dusk,lamp picks the hours; BACK=1 looks up at the back too. */
export default async (s: Shot) => {
  const sets = [JSON.parse(process.env.SET ?? '[{}]')].flat() as Record<string, number | string>[]
  const hours = { day: [0.08, false], dusk: [1.6, false], lamp: [2, true] } as Record<string, [number, boolean]>
  await s.eval(CLEAN); await s.begin()
  await s.eval(`(() => { const t = window.__test; t.sit(); t.lean(0.9); t.touch.awake = false })()`)
  await s.eval(inked([...ups, ...across], 0.5, 0.33, 1))
  for (const name of (process.env.WHEN ?? 'day,dusk,lamp').split(',')) {
    await s.eval(`window.__test.at(${hours[name]})`)
    for (const [i, set] of sets.entries()) {
      await s.eval(`(() => { const f = window.__test.fabric; for (const [k, v] of Object.entries(${JSON.stringify(set)})) { const u = f[k].value; if (typeof v === 'string') u.set(v); else if (Array.isArray(v)) u.set(...v); else f[k].value = v } window.__test.lean(0.9) })()`)
      await s.wait(1.3); await s.snap(`${name}-${i}`)
      if (process.env.BACK) { await s.eval('window.__test.lean(0)'); await s.wait(1.6); await s.snap(`${name}-${i}-back`) }
    }
  }
}
