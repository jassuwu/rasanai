import { mkdirSync, rmSync, writeFileSync } from 'node:fs'
import type { Shot } from '../../../tools/shot'
import { arrive, film, inside, snap, until, where } from './kit.ts'
/**
 * The button with nothing on it. `--size 1600x1000` takes pictures of the doors standing open on it; FILM=1 with `--size 960x600`
 * films seven seconds at 30 a second into .shots/lift/film, for ffmpeg: shut doors, the light coming in, and out over the sill.
 */
export default async (s: Shot) => {
  await inside(s, 17)
  await s.page.waitForFunction(() => (window as any).__test.floorsMade() >= 7, null, { timeout: 90e3 })
  await s.eval(`document.querySelector('.title')?.remove(); for (const x of document.querySelectorAll('body > :not(canvas)')) if (!x.querySelector?.('canvas')) x.style.visibility = 'hidden'`)
  await until(s, 't.w.open < 0.001 && t.mine.settled && t.net.doc.who.filter((r) => r.s === 1).length > 3', 60)
  if (process.env.FILM) {
    const dir = new URL('../../../.shots/lift/film/', import.meta.url).pathname
    rmSync(dir, { recursive: true, force: true }); mkdirSync(dir, { recursive: true })
    await s.eval(`(() => { const t = __test, d = t.net.doc; d.who = d.who.filter((r) => r.r || r.s === 1); d.calls = [9]; for (const r of d.who) r.to = r.r ? -1 : 8; d.leg = { a: 8, b: 9, t: t.w.now - 3300 }; d.door = { t: t.w.now, from: 0, to: 0 }; d.open = 0; d.v++; t.skip(0.2) })()`)
    const go = async () => { await s.page.waitForFunction(() => (window as any).__test.w.open > 0.9, null, { timeout: 60e3 }); await s.wait(0.7); await s.eval('__test.net.ask(2)') }
    const [shots] = await Promise.all([film(s, 216, 2), go()])
    shots.forEach((b, i) => writeFileSync(`${dir}${String(i).padStart(3, '0')}.jpg`, b))
    return where(s, 'filmed')
  }
  await arrive(s, 9)
  for (let i = 0; i < 4; i++) { await s.wait(0.5); await snap(s, 'open' + i); await where(s, 'open' + i); await s.move([0.35, 0.65, 0.5, 0.5][i], [0.5, 0.45, 0.62, 0.5][i], 0.2) ; await s.eval('__test.net.send({ k: "hold" })') }
}
