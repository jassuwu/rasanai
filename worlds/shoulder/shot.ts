import type { Shot } from '../../tools/shot'

/**
 * Every state, in the order they would come to someone patient, then to someone who is not. Time passes undrawn
 * between them (`warp`), so the whole evening fits in one turn at the renderer.
 */
export default async (s: Shot) => {
  const T = (code: string) => s.eval(`(() => { const T = window.__test, h = T.her; ${code} })()`)
  s.log(JSON.stringify(await s.eval(`window.__test.marks`)))
  await s.wait(0.5)
  await s.snap('title')
  await s.begin()
  await s.wait(1.6)
  await s.snap('nodding')
  await T(`h.state = 'falling'; h.since = 0; h.lean = 0.3; h.nod = 0.45; T.setMood(0)`)
  await s.wait(0.25)
  await s.snap('falling')
  await s.wait(0.5)
  await s.snap('landed')
  // a minute in: the second surrender, and the two of you in the glass
  await T(`T.warp(4); h.skip(61); T.warp(6); T.setMood(2)`)
  await s.wait(1.4)
  await s.snap('heavier')
  await s.move(0.56, 0.9, 1.4)
  await s.wait(0.4)
  await s.snap('laps')
  await s.move(0.5, 0.5, 1.2)
  await T(`T.train.goto('tunnel'); T.warp(3)`)
  await s.wait(0.5)
  await s.snap('tunnel')
  await T(`T.train.goto('station'); T.warp(5)`)
  await s.wait(0.7)
  await s.snap('station')
  // four minutes, then seven
  await T(`T.train.goto('bridge'); h.skip(290); T.warp(9); T.setMood(1)`)
  await s.wait(0.8)
  await s.snap('numb')
  await T(`h.skip(60); T.warp(9)`)
  await s.wait(1)
  await s.snap('sleeve')
  // and then you moved
  await s.move(0.2, 0.3, 0.12)
  await s.move(0.8, 0.6, 0.12)
  await s.wait(0.15)
  await s.snap('disturbed')
  await T(`h.wake(0.9); T.setMood(2)`)
  await s.move(0.52, 0.45, 0.9)
  await s.wait(0.3)
  await s.snap('wiping')
  // The smile, however slow the machine: their clock stops there until the picture is taken.
  await T(`T.st.tick(() => { if (h.state === 'waking') h.since = Math.min(h.since, 4.6) }, 99)`)
  await s.wait(3)
  await s.snap('told')
}
