import type { Shot } from '../../../tools/shot'
import { film, inside, until, where } from './kit.ts'
import { join } from 'node:path'
import sharp from 'sharp'
/** What comes back when you look at somebody in the steel: one who smiles, one who does not. A strip of faces for each, a tenth of a second apart. */
export default async (s: Shot) => {
  await inside(s, 14)
  await s.page.waitForFunction(() => (window as any).__test.cast.length > 3, null, { timeout: 90e3 })
  const out = join(import.meta.dirname, '../../../.shots/lift/answer')
  for (const want of [true, false]) {
    await until(s, 't.w.open < 0.001 && t.mine.settled && t.all.filter((x) => !x.real && x.inside && x.ready).length > 2', 60)
    const found = await s.eval(`(() => { const t = __test, l = t.all.filter((x) => !x.real && x.inside && x.ready && x.rider.k !== 'phone' && t.me.clear(x, t.all)).sort((a, b) => Math.abs(b.at.x - t.mine.at.x) - Math.abs(a.at.x - t.mine.at.x)); let b = l[0]; if (b && t.smiles(b) !== ${want}) { b = l[0]; if (!b) return 'nobody'; for (let i = 1; i < 500 && t.smiles(b) !== ${want}; i++) b.seed = i } window.__b = b; return b.rider.w + ' ' + t.smiles(b) })()`)
    s.log(found)
    const aim = () => s.eval(`(() => { const st = __stage.stage, v = window.__b.head.clone(); v.z = -0.09 - v.z; v.project(st.camera); return [Math.max(0.04, Math.min(0.96, v.x * 0.5 + 0.5)), Math.max(0.04, Math.min(0.96, 0.5 - v.y * 0.5))] })()`) as Promise<[number, number]>
    // a long way down, with nobody getting off
    await s.eval(`(() => { const t = __test, d = t.net.doc; d.who = d.who.filter((r) => r.r || r.s === 1); for (const r of d.who) r.to = r.r ? -1 : 0; d.calls = [0]; d.leg = { a: 8, b: 0, t: t.w.now - 1500 }; d.door = { t: 0, from: 0, to: 0 }; d.open = 0; d.v++; t.skip(0.6) })()`)
    for (let i = 0; i < 6; i++) { const [x, y] = await aim(); await s.move(x, y, 0.16) }
    await s.eval(`(() => { const t = __test, b = window.__b; b.force = { look: { kind: 'who', id: t.mine.id, via: 1 }, until: t.w.now + 330 + 960 + 160 } })()`)
    const strip = await film(s, 24, Number(process.env.EACH ?? 5), 1280, 800)
    await where(s, want ? 'smiles' : 'does not')
    // the face, wherever the view has settled: the middle of the picture
    const cut = await Promise.all(strip.filter((_, i) => i % 3 === 0).map((b) => sharp(b).extract({ left: 440, top: 180, width: 400, height: 440 }).toBuffer()))
    await sharp({ create: { width: 400 * 4, height: 440 * 2, channels: 3, background: '#000' } }).composite(cut.slice(0, 8).map((input, i) => ({ input, left: (i % 4) * 400, top: Math.floor(i / 4) * 440 }))).jpeg({ quality: 90 }).toFile(join(out, `${want ? 'smile' : 'startled'}.jpg`))
    await sharp(strip[want ? 12 : 11]).toFile(join(out, `${want ? 'smile' : 'startled'}-whole.jpg`))
    await s.wait(3)
  }
}
