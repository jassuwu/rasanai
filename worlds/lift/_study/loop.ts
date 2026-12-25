import { mkdirSync, rmSync, writeFileSync } from 'node:fs'
import type { Shot } from '../../../tools/shot'
import { face, film, inside, until, where } from './kit.ts'
/** `--size 960x600`: six seconds at 30 a second into .shots/lift/film, for ffmpeg. A quiet ride, a pair of eyes, the floor number. */
export default async (s: Shot) => {
  await inside(s, 17)
  await s.eval(`document.querySelector('.title')?.remove(); for (const x of document.querySelectorAll('body > :not(canvas)')) if (!x.querySelector?.('canvas')) x.style.visibility = 'hidden'`)
  await until(s, `t.w.open < 0.001 && t.mine.settled && t.w.moving > 0.8 && t.net.doc.who.filter((r) => r.s === 1).length > 3 && t.all.some((x) => !x.real && x.inside && x.ready && x.rider.k !== 'phone' && t.me.clear(x, t.all))`, 60)
  await s.wait(0.6)
  await where(s, 'from')
  const dir = new URL('../../../.shots/lift/film/', import.meta.url).pathname
  rmSync(dir, { recursive: true, force: true })
  mkdirSync(dir, { recursive: true })
  const act = async () => {
    await s.wait(0.5)
    for (let i = 0; i < 6; i++) { const [x, y] = await face(s, 0); await s.move(x, y, 0.12) }
    await s.eval(`(() => { const t = __test, l = t.all.filter((x) => !x.real && x.inside), c = l.filter((x) => x.ready && x.rider.k !== 'phone' && t.me.clear(x, t.all)); if (c.length) t.stare(l.indexOf(c[0])) })()`)
    await s.wait(2.4); await s.move(0.5, 0.5, 1.2)
  }
  const [shots] = await Promise.all([film(s, 180, 2), act()])
  shots.forEach((b, i) => writeFileSync(`${dir}${String(i).padStart(3, '0')}.jpg`, b))
  await where(s, 'to')
}
