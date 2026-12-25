// Every state of the day and every state of the hand, in one sitting.
import type { Shot } from '../../tools/shot'

/** Long waits in short pieces, so that a slow machine does not look like a broken one. */
const rest = async (s: Shot, seconds: number) => { for (let left = seconds; left > 0; left -= 1.5) await s.wait(Math.min(left, 1.5)) }

export default async (s: Shot) => {
  const patient = (seconds: number) => s.eval(`__test.still.patience = ${seconds}`)
  if (process.argv.includes('--gpu')) { // with --query rehearse=1
    await s.begin(); await patient(1e9); await s.eval(`__test.seat(); __test.draw(0, 0.22, 0.3, 3, true)`); await rest(s, 3.4)
    return
  }
  if (process.argv.includes('--audio')) { // with --query rehearse=1
    // the lane, a slow line, a quick one, loops closing, the last one, and the water
    await s.begin(); await patient(1e9); await rest(s, 6)
    await s.eval(`__test.draw(0, 0.22, 0.32, 4)`); await rest(s, 5)
    await s.eval(`__test.draw(0, 0.32, 0.6, 5)`); await rest(s, 6)
    await s.eval(`__test.finish(260)`); await rest(s, 15)
    await s.eval(`__test.day.after = 96; __test.day.since = 23.2`); await rest(s, 6)
    return
  }
  await s.wait(0.6); await s.snap('title')
  await s.begin(); await s.wait(1.2); await s.snap('sitting-down')
  await rest(s, 2)
  await s.move(0.56, 0.52, 0.5); await s.wait(0.4); await s.snap('hand-waiting')
  await s.eval(`__test.draw(0, 0.22, 0.27, 1.6)`); await s.wait(1.2); await s.snap('slow-line'); await s.wait(0.9)
  await s.eval(`__test.draw(0, 0.27, 0.4, 1.0)`); await s.wait(0.9); await s.snap('quick-line'); await s.wait(0.6)
  if (process.argv.includes('--phone')) {
    // a real finger, somewhere else on the pattern: the hand goes there first and works above it
    const finger = (kind: string, x: number, y: number) => s.eval(`(() => { const o = { clientX: innerWidth * ${x}, clientY: innerHeight * ${y}, bubbles: true, pointerId: 7, pointerType: 'touch', button: 0, pressure: 0.5 }; (${JSON.stringify(kind)} === 'pointermove' ? window : document.querySelector('canvas')).dispatchEvent(new PointerEvent(${JSON.stringify(kind)}, o)) })()`)
    await finger('pointerdown', 0.3, 0.66); await s.wait(0.7)
    for (let i = 1; i <= 24; i++) { await finger('pointermove', 0.3 + i * 0.012, 0.66 + Math.sin(i * 0.4) * 0.02); await s.wait(0.05) }
    await s.snap('finger'); await finger('pointerup', 0.59, 0.66); await s.wait(0.4)
    await patient(1e9); await s.eval(`__test.finish(2500)`); await rest(s, 3.4); await s.snap('whole')
    return
  }
  // the turn: nobody moves
  const state = () => s.eval<string>(`__test.still.state`)
  await patient(3)
  for (let i = 0; i < 26 && (await state()) === 'up'; i++) await s.wait(0.5)
  await rest(s, 2.4); await s.snap('low-1')
  for (let i = 0; i < 40 && (await state()) === 'waiting'; i++) await s.wait(0.5)
  await s.wait(0.6); await s.snap('low-2-tasting')
  await patient(1e9); await s.move(0.6, 0.6, 0.4); await rest(s, 2); await s.snap('up-again')
  await s.eval(`__test.finish(2500)`); await rest(s, 4); await s.snap('whole')
  for (const [hour, name] of [[7.1, 'sun'], [8.8, 'ants'], [13, 'noon'], [17.6, 'evening'], [22, 'night']] as const) {
    await s.eval(`__test.hour(${hour})`); await s.wait(0.5); await s.snap(name)
  }
  await s.eval(`__test.day.after = 98; __test.day.since = 23.6`)
  for (let i = 0; i < 20 && (await s.eval<number>(`__test.since()`)) > 1.1; i++) await s.wait(1)
  await rest(s, 3); await s.snap('the-next-morning')
}
