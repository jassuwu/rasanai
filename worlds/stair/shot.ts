// Walks the whole house and the other nights: title, rhythm, the step that is not there, and the kitchen.
import type { Shot } from '../../tools/shot'

export default async (s: Shot) => {
  const visit = (n: string) => s.eval(`__test.visit('${n}')`)
  const go = (i: number | string) => s.eval(`__test.go(${i})`)
  const tap = async (gap = 0.6) => { await s.down(); await s.wait(0.05); await s.up(); await s.wait(gap - 0.05) }
  await s.move(0.5, 0.5, 0); await s.wait(1.6); await s.snap('title')
  await s.begin(); await s.wait(0.8)
  for (let i = 0; i < 4; i++) await tap()
  await s.snap('walking')
  await go('__test.place.at - 2'); await s.wait(0.5)
  await tap(); await s.down(); await s.wait(0.05); await s.up()
  await s.wait(0.42); await s.burst('missing', 3, 0.3)
  await s.wait(0.9); await s.snap('after')
  for (const n of ['stairwell', 'temple', 'cinema', 'cellar']) {
    await visit(n); await s.wait(0.4); await s.snap(n)
    await go('__test.place.at - 1'); await s.wait(0.4); await tap(1.1); await s.snap(n + '-caught')
  }
  await visit('last'); await go('__test.place.holds.length - 2'); await s.wait(0.4)
  await tap(1.2); await s.snap('water')
  await s.down(); await s.wait(2.2); await s.snap('drinking'); await s.up(); await s.wait(2.2)
  await tap(1.2); await tap(2); await s.snap('fridge')
}
