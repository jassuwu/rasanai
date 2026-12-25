import type { Shot } from '../../tools/shot'

/**
 * Walks the whole evening: the card, the dry street and its other door, the first drops, the downpour, the hand, the
 * canvas, a cat, a white-out, a van, company, the lull. `?rain=0` is what a dry town sees; the rest is set from here so one run covers it.
 */
export default async (s: Shot) => {
  const run = (code: string) => s.eval<unknown>(code)
  await s.wait(0.6); await s.snap('card')
  await s.begin(); await s.wait(3.6); await s.snap('dry, and the other door')
  await run(`document.querySelector('.title .ask button').click()`)
  await s.wait(1.2); await s.snap('it is coming')

  await run(`__awn.already(0); __awn.sky.dry = false; __awn.sky.quick = 1.6; __awn.sky.want = 0.1; __awn.skip(2)`)
  await s.wait(0.2); await s.snap('first drops')
  await run(`__awn.already(0.9); __awn.skip(3)`)
  await s.wait(0.3); await s.snap('all of it')
  await s.move(0.56, 0.52, 0.4); await s.wait(0.3); await s.snap('hand in the dry')
  await s.down(); await s.wait(0.2); await s.snap('going in'); await s.wait(0.6); await s.snap('under it')
  await run(`__awn.skip(3)`); await s.wait(0.1); await s.snap('a palmful')
  await s.move(0.6, 0.05, 0.4); await s.wait(0.6); await s.snap('the canvas empties')
  await s.up(); await s.move(0.45, 0.5, 0.2)
  await run(`__awn.puss.come(__awn.stall.seat); __awn.skip(9)`); await s.move(0.2, 0.62, 0.2); await s.wait(0.4); await s.snap('a cat takes the crates')
  await run(`__awn.white.from = __awn.st.time - 4.6; __awn.skip(1)`); await s.move(0.45, 0.5, 0.2); await s.wait(0.3); await s.snap('no street')
  await run(`__awn.white.from = -99; __awn.cars.go(); __awn.skip(5.5)`); await s.wait(0.2); await s.snap('somebody drives home')
  await run(`__awn.others.pretend(3, true)`); await run(`__awn.skip(3.6)`); await s.wait(0.2); await s.snap('they run in')
  await run(`__awn.skip(5)`); await s.move(0.2, 0.5, 0.3); await s.wait(0.3); await s.snap('standing together')
  await run(`__awn.sky.want = 0.03; __awn.sky.quick = 2; __awn.others.ease(1); __awn.skip(5)`); await s.move(0.5, 0.36, 0.3); await s.wait(0.2); await s.snap('it eases, heads go up')
}
