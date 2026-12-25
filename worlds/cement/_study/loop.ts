import type { Shot } from '../../../tools/shot'
import { point, take } from './kit.ts'
import { fill } from './old.ts'
import { heart, lead } from './lead.ts'
import { chin } from './poster.ts'
import { awake } from './third.ts'
/** 6 s at 30 a second, two scene frames a picture, the scene held while each one is taken: bun tools/shot.ts cement worlds/cement/_study/loop.ts --size 960x600 --query "hour=15.7&day=2027-01-13" */
export default async (s: Shot) => {
  await awake(s); await fill(s, false, 'drawn')
  await s.begin(); await s.wait(2.6)
  await s.eval(() => { (document.querySelector('.title') as HTMLElement).style.display = 'none' })
  await take(s, 'finger'); await s.wait(0.6); await point(s, 170, 610, 0.3); await s.wait(0.4); await s.down(); await s.wait(1.8); await s.up(); await s.wait(0.2)
  await take(s, 'stick'); await s.wait(0.6)
  await chin(s, 0.12, 0.13, 0.34, 0, -0.045)
  for (let i = 0; i < 3; i++) await point(s, 950, 810, 0.3)
  await s.wait(1.6)
  await lead(s, heart(735, 690, 9.5), 3.9, [950, 810])
  await s.page.evaluate(() => {
    const w = window as any, real = w.requestAnimationFrame.bind(w)
    let held: FrameRequestCallback[] = []
    w.requestAnimationFrame = (f: FrameRequestCallback) => { held.push(f); return 0 }
    w.__step = async (n: number) => { for (let i = 0; i < n; i++) await new Promise<void>((done) => real((t: number) => { const now = held; held = []; for (const f of now) f(t); done() })); await new Promise((done) => real(() => real(done))) }
  })
  await s.page.waitForTimeout(300)
  for (let i = 1; i <= 178; i++) { await s.page.evaluate(() => (window as any).__step(2)); await s.snap('f-' + i) }
  s.log('scene seconds', await s.eval(() => (window as any).__stage.time))
}
