import type { Shot } from '../../tools/shot'

const has = (n: string) => process.argv.includes('--' + n)

/**
 * One whole evening: waiting, the cut, the dark, a match, the candle carried out, stars, the return.
 * `at(from, stop)` lets the evening run from one second to another and then hold still for the picture.
 */
export default async (s: Shot) => {
  const run = (js: string) => s.eval(js)
  const at = async (from: number, stop?: number) => { await run(`window.__test.at(${from}, ${stop ?? null})`); if (stop !== undefined) await s.wait(stop - from + 0.12) }
  const go = (where: 'sofa' | 'rail', x: number, y: number, z: number) => run(`window.__test.go('${where}', ${x}, ${y}, ${z})`)
  if (has('gpu')) return cost(s)
  if (has('audio')) return listen(s)
  if (await run('window.__broke')) throw new Error('did not start')
  const phone = has('phone')
  await s.wait(0.6); await s.snap('title')
  await at(-9); await s.begin(); await s.wait(1.6); await s.snap('waiting')
  for (const [name, t] of [['cut', 0.12], ['cut-street', 0.75], ['cut-doorway', 3.1]] as const) { await at(-0.8, t); await s.snap(name) }
  await go('sofa', 0, 0.12, -1); await at(12, 13.6); await s.snap('headlight')
  await go('sofa', 0, -0.05, -1); await at(58, 58.8); await s.snap('eyes-open')

  // the match, by hand: tap the plate, along the box, then to the wick
  await at(40)
  const plate = (up: number) => run(`(() => { const v = window.__test.hold.spot.clone(); v.y += ${up}; v.project(window.__stage.stage.camera); return [(v.x + 1) / 2, (1 - v.y) / 2] })()`) as Promise<[number, number]>
  // the head turns with the pointer, so the hand homes in on things as a person would
  const reach = async (up: number, n = 3) => { for (let i = 0; i < n; i++) { await s.move(...(await plate(up)), 0.16); await s.wait(0.12) } }
  const tap = async () => { if (!phone) { await s.down(); await s.up(); return } const [x, y] = await plate(0.05); const v = s.page.viewportSize()!; await s.page.touchscreen.tap(x * v.width, y * v.height) }
  const doing = () => run('window.__test.hold.doing') as Promise<string>
  if (!phone) await reach(0.05)
  await tap(); await s.wait(1.3); await s.snap('box')
  for (let i = 0; i < 9 && (await doing()) === 'striking'; i++) { await s.move(0.36, 0.56, 0.2); await s.down(); await s.move(0.68, 0.56, 0.12); await s.up() }
  await s.snap('struck')
  if ((await doing()) === 'striking') { s.log('the match did not strike by hand'); await run('window.__test.hold.help()'); await s.wait(0.8) }
  await reach(0.115, 5); await s.snap('to-the-wick')
  for (let i = 0; i < 12 && (await doing()) !== 'nothing'; i++) await s.wait(0.25)
  if (!(await run('window.__test.wick.level > 0.1'))) { s.log('the wick did not catch by hand'); await run('window.__test.candle("in")') }
  await s.move(0.5, 0.46, 0.3); await s.wait(0.9); await s.snap('candle-on-the-table')
  if (!phone) await reach(0.05)
  await tap(); await s.wait(1.1); await s.move(0.5, 0.48, 0.2)
  if (!(await run('window.__test.hold.holding'))) { s.log('the candle was not taken by hand'); await run('window.__test.act("take")'); await s.wait(1) }
  await s.snap('carried')
  await run('window.__test.me.go(1)'); await s.wait(3.4); await s.snap('walking')
  await go('rail', 0.1, 0.05, -1); await s.wait(1); await s.snap('outside')
  await s.move(0.6, 0.45, 0.2); await s.down(); await s.wait(1.2); await s.snap('shielded'); await s.up()
  await run('window.__test.blow()'); await s.wait(0.8); await s.snap('blown-out')
  // look up, as far as the neck goes
  if (phone) await go('rail', 0, 0.8, -1); else await s.move(0.42, 0.04, 0.3)
  await at(85.4, 86.95); await s.snap('shooting-star')
  if (!phone) { await s.move(0.5, 0.8, 0.3); await s.wait(0.8); await s.snap('street'); await s.move(0.5, 0.5, 0.3) }

  // and back
  await go('sofa', 0, 0, -1); await run('window.__test.candle("hand")')
  await at(103.7, 103.9); await s.wait(0.6)
  await at(-71.6, -70.7); await s.snap('return-tries')
  await at(-70.2, -69.3); await s.snap('return-catches')
  await at(-67.6, -66.8); await s.snap('return')
}

/** What a frame costs where it costs most: the lit room, and a flame with its shadows in the hand. */
async function cost(s: Shot) {
  const now = async (name: string) => s.log(name, ((await s.eval('window.__stage.gpu()')) as number).toFixed(1), 'ms')
  await s.begin(); await s.eval('window.__test.at(-40)'); await s.wait(2); await now('lit room')
  await s.eval('window.__test.go("rail", 0.1, 0.2, -1); window.__test.at(60)'); await s.wait(2); await now('balcony in the dark')
  await s.eval('window.__test.go("sofa"); window.__test.at(60); window.__test.candle("hand")'); await s.wait(2.5); await now('candle in the hand')
}

/** Two stretches of the evening for the tape: the cut and what follows it, then the return. */
async function listen(s: Shot) {
  await s.begin()
  await s.eval('window.__test.at(-9)'); await s.wait(34)
  await s.eval('window.__test.act("strike")'); await s.wait(1.4); await s.eval('window.__test.hold.help()'); await s.wait(1.4); await s.eval('window.__test.hold.help()'); await s.wait(6)
  await s.eval('window.__test.at(98)'); await s.wait(17)
}
