import type { Shot } from '../../../tools/shot'
import { point, take, word } from './kit.ts'
/** Pressing while still bending down, a hand, and sitting back to look: --query "hour=12.6&day=2027-01-13" --size 1280x800 */
export default async (s: Shot) => {
  await s.page.evaluate(() => { const w = window as any, t = w.__test, end = t.live.end; w.__marks = []; t.live.end = (m: any, n: number) => { w.__marks.push(m); end(m, n) } })
  const last = (n: string) => s.page.evaluate((n) => {
    const m = (window as any).__marks.at(-1)
    if (!m) return n + ': no mark'
    let x = m.x, y = m.y, a = x, b = x, c = y, d = y
    const pts: string[] = []
    for (const p of m.d) { const t = atob(p); for (let i = 0; i + 2 < t.length; i += 3) { x += t.charCodeAt(i) - 128; y += t.charCodeAt(i + 1) - 128; a = Math.min(a, x); b = Math.max(b, x); c = Math.min(c, y); d = Math.max(d, y); if (i % 30 === 0) pts.push(`${(x / 4) | 0},${(y / 4) | 0}`) } }
    return `${n}: tool ${m.t} spans ${((b - a) / 4).toFixed(1)} x ${((d - c) / 4).toFixed(1)} mm, up ${(window as any).__test.r.up.toFixed(2)}, path ${pts.slice(0, 14).join(' ')}`
  }, n).then((v) => console.log(v))
  await s.begin(); await s.wait(3.2); await s.snap('in')
  // Used for the first time and pressed at once, held still while the view swings in.
  await s.move(0.42, 0.8, 0.05); await s.down(); await s.wait(1.1); await s.up(); await s.wait(0.15); await last('held still while leaning in')
  await s.page.evaluate(() => { (window as any).__test.r.proud = true }); await s.wait(6.5)
  await s.move(0.4, 0.72, 0.05); await s.down(); await s.move(0.6, 0.72, 0.5); await s.up(); await s.wait(0.15); await last('drawn while leaning in'); await s.wait(0.6); await s.snap('leaned')
  await take(s, 'stick'); await s.wait(0.5)
  await word(s, 'ana', 420, 560, 150, 0.45)
  await take(s, 'finger'); await s.wait(0.5); await point(s, 1000, 760, 0.3); await s.wait(0.3); await s.down(); await s.wait(1.9); await s.snap('hand'); await s.up(); await s.wait(1.6); await s.snap('print')
  await s.wait(6); await s.snap('back')
  // A tap on an older slab from here walks there and leaves nothing; a drag that begins there writes.
  const count = () => s.page.evaluate(() => (window as any).__marks.length)
  let n = await count(); await s.move(0.5, 0.58, 0.02); await s.down(); await s.up(); await s.wait(1.2)
  console.log('tap above the slab: marks', (await count()) - n, 'goal', await s.page.evaluate(() => (window as any).__test.r.goal))
  await s.page.evaluate(() => (window as any).__test.r.go(0)); await s.wait(9); n = await count()
  await s.move(0.44, 0.54, 0.02); await s.down(); await s.move(0.6, 0.54, 0.4); await s.up(); await s.wait(0.4); console.log('drag above the slab: marks', (await count()) - n); await last('that one')
}
