import { readFileSync } from 'node:fs'
import type { Shot } from '../../../tools/shot'
import { go, hour } from './kit.ts'
/** Practice days behind today: run with --query hour=10&day=2027-01-13 */
export async function fill(s: Shot, today = true, from = 'days') {
  const days = JSON.parse(readFileSync(new URL(`../../../.shots/cement/${from}.json`, import.meta.url).pathname, 'utf8'))
  await s.page.evaluate(async ([all, now]) => { const t = (window as any).__test; for (const [d, m] of Object.entries(all as any)) if (now || Number(d) !== t.time.day) await t.put(m, Number(d)); await t.reload() }, [days, today] as const)
}
export default async (s: Shot) => {
  await s.page.waitForFunction(() => (window as any).__stage?.ready, null, { timeout: 300e3 })
  await fill(s)
  await s.wait(0.6); await s.snap('title')
  await s.begin(); await s.wait(9); await s.snap('knelt')
  for (const n of [1, 2, 4, 5]) { await go(s, n); await s.wait(3.6); await s.snap('ago' + n) }
  await hour(s, 17.2); await s.snap('ago5-h17')
  await go(s, 0); await s.wait(5); await s.snap('back-h17')
  await hour(s, 22.6); await s.snap('h22')
  await hour(s, 7); await s.wait(1); await s.snap('h7')
}
