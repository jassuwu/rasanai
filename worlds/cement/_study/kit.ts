import type { Shot } from '../../../tools/shot'
import { strokes } from './hand.ts'

/** Where a point of the slab (mm) is on the screen now. */
const seen = (s: Shot, p: [number, number]) => s.page.evaluate(([x, y]) => {
  const t = (window as any).__test, v = t.hand.tip.clone().set(x / 1000 - 0.7, 0, y / 1000 - 0.7).project(t.st.camera)
  return [(v.x + 1) / 2, (1 - v.y) / 2]
}, p) as Promise<[number, number]>

/** One stroke through the real pointer. */
export async function trace(s: Shot, pts: [number, number][], seconds: number) {
  for (let k = 0; k < 2; k++) await s.move(...(await seen(s, pts[0])), 0.2)
  await s.down(); await s.wait(0.25)
  for (const p of pts.slice(1)) await s.move(...(await seen(s, p)), seconds / (pts.length - 1))
  await s.up(); await s.wait(0.1)
}
export async function word(s: Shot, text: string, x: number, y: number, size: number, perStroke = 0.7) { for (const p of strokes(text, x, y, size)) await trace(s, p.filter((_, i) => i % 3 === 0 || i === p.length - 1), perStroke) }
export const go = (s: Shot, n: number) => s.page.evaluate((k) => (window as any).__test.r.go(k), n)
export const take = (s: Shot, k: string) => s.page.evaluate((v) => (window as any).__test.hand.take(v), k)
/** Sets the clock forward to an hour. */
export const hour = async (s: Shot, h: number) => { await s.page.evaluate((v) => { const t = (window as any).__test.time; t.jump(v * 60 - t.minute()) }, h); await s.wait(1.2) }
export const point = (s: Shot, x: number, y: number, seconds = 0.4) => seen(s, [x, y]).then((p) => s.move(...p, seconds))
