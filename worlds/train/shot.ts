import type { Shot } from '../../tools/shot.ts'

/** Every state, in the order somebody would meet them. Waves used here are made up and are never stored. */
const COMPANY = `(() => {
  const mk = (id, mine) => {
    const F = 40, w = new Float32Array(F * 2), h = new Float32Array(F * 63)
    for (let f = 0; f < F; f++) {
      const a = Math.sin((f / 15) * 6.283 * (1.4 + (id * 0.13) % 0.6)), tilt = a * 0.45
      w[f * 2] = a * 0.13; w[f * 2 + 1] = -Math.abs(a) * 0.03
      const put = (i, x, y, z) => { h[f * 63 + i * 3] = x * Math.cos(tilt) - y * Math.sin(tilt); h[f * 63 + i * 3 + 1] = x * Math.sin(tilt) + y * Math.cos(tilt); h[f * 63 + i * 3 + 2] = z }
      put(0, 0, 0, 0)
      ;[[0.25, 0.3], [0.3, 0.95], [0.08, 1], [-0.12, 0.95], [-0.3, 0.85]].forEach(([x, y], k) => { for (let j = 0; j < 4; j++) put(1 + k * 4 + j, x * (1 + j * (k ? 0.12 : 0.5)), y + j * (k ? 0.3 : 0.19), 0.02 * j) })
    }
    return { id, by: 'h', frames: F, seconds: F / 15, wrist: w, hand: h, mine: !!mine }
  }
  for (let i = 0; i < 9; i++) __test.waves.all.push(mk(1e6 + i, i === 8))
})()`

export default async (s: Shot) => {
  const stopped = () => s.page.waitForFunction(() => (window as any).__test.stopped, null, { timeout: 120e3 })
  const at = async (since: number, name: string) => { await s.eval(`__test.stopAt(${since})`); await stopped(); await s.snap(name); await s.eval('__test.go()') }
  const facing = async (x: number, name: string) => { await s.eval(`__test.stopWith(${x})`); await stopped(); await s.snap(name); await s.eval('__test.go()') }
  const words = (on: boolean) => s.eval(`document.querySelector('.title').style.display = '${on ? '' : 'none'}'`)

  await s.wait(1)
  await s.snap('title')
  await s.begin()
  await s.wait(1.2)
  await s.snap('asked')
  await s.eval(`[...document.querySelectorAll('.ask button')].at(-1).click()`)
  await s.wait(1)
  await s.snap('told')
  if (new URL(s.page.url()).searchParams.has('gpu')) {
    // The dearest moment: the train across the whole picture, the hand up, somebody answering. The reading is taken where this ends.
    await s.eval('__test.run(4); __test.auto(true)')
    await s.wait(2.5)
    return
  }
  await s.eval(COMPANY)
  await s.eval('__test.run(-13)')
  await at(-11, 'coming')
  await s.eval('__test.run(-2.2)')
  await at(0.25, 'arriving')

  // a real wave, with the pointer
  for (let i = 0; i < 6; i++) await s.move(i % 2 ? 0.4 : 0.6, 0.5, 0.22)
  await s.eval('__test.auto(true)')
  await words(false)
  await facing(-8, 'seen')
  await facing(-2, 'answered')
  await s.eval('__test.times.jump(19)')
  await s.eval('__test.auto(false)')
  await at(23.2, 'gone')
  await words(true)
  await at(32.4, 'the line')
  s.log('kept by the test shelf:', await s.eval(`__test.waves.all.filter((w) => w.mine && w.by !== 'h').length`), 'wave(s) of mine; seen:', await s.eval('JSON.stringify(__test.people.seen(__test.times.nose))'))
  await at(40, 'the quiet')

  // later trains
  await words(false)
  for (const [evening, name] of [[1, 'red'], [2, 'dusk'], [3, 'dark']] as const) {
    await s.eval(`__test.evening(${evening}); __test.run(3); __test.auto(true)`)
    await facing(-3, name)
    await s.eval('__test.auto(false)')
  }
  await s.eval('__test.run(34)')
  await at(35, 'dark quiet')
}
