import type { Shot } from '../../tools/shot'
import { arrive, meet, snap } from './_study/kit.ts'
/** Every state, in the order somebody might meet them. Time nobody would look at is skipped, not drawn. */
export default async (s: Shot) => {
  const skip = (seconds: number) => s.eval(`__test.skip(${seconds})`)
  const until = (f: string, most = 40) => s.eval(`(() => { const t = __test; let n = 0; while (!(${f}) && n++ < ${most * 2}) t.skip(0.5); return n < ${most * 2} })()`)
  const button = (id: number) => s.eval(`(() => { const v = __test.car.cop.buttons.find((b) => b.id === ${id}).at.clone().project(__stage.stage.camera); return [v.x * 0.5 + 0.5, 0.5 - v.y * 0.5] })()`) as Promise<[number, number]>

  await s.wait(1.4); await snap(s, 'title')
  await s.page.waitForFunction(() => (window as any).__test.cast.length > 2, null, { timeout: 120e3 })
  await s.begin(); await s.wait(0.3); await until('t.w.open > 0.6', 20)
  await s.wait(0.9); await snap(s, 'they-are-all-looking')
  await s.wait(1.5); await snap(s, 'stepping-in')
  await until('t.mine.settled && t.mine.at.y > 1 && t.w.open < 0.001'); await s.wait(1); await snap(s, 'face-the-front')

  // the half second
  await meet(s)
  await s.page.waitForFunction(() => (window as any).__test.gaze.met, null, { timeout: 20e3 }).catch(() => s.log('nobody looked'))
  await s.wait(0.5); await snap(s, 'caught')
  await s.wait(1); await snap(s, 'both-look-away')
  await s.wait(1.6)

  // press a floor
  await s.move(0.8, 0.7, 0.5); await s.wait(0.6)
  for (let i = 0; i < 24; i++) { const [x, y] = await button(7); await s.move(Math.min(0.97, x), Math.min(0.97, y), 0.12); if (i > 6 && (await s.eval('__test.me.regard.button?.id === 7'))) break }
  await s.down()
  await s.page.waitForFunction(() => (window as any).__test.car.cop.buttons.find((b: any) => b.id === 7).pressed, null, { timeout: 6e3 }).catch(() => s.log('six was never pressed'))
  await snap(s, 'press-6'); await s.up()
  await s.wait(0.8)
  await s.move(0.5, 0.75, 0.4); await s.key('KeyP'); await s.wait(1.3); await snap(s, 'phone'); await s.key('KeyP')
  await s.move(0.5, 0.48, 0.4); await s.wait(0.8)

  // the party, and a hand in the doors
  await arrive(s, 7); await s.wait(0.6); await snap(s, 'six')
  await until('t.net.doc.door.to === 0 && t.w.open < 0.8', 20); await s.key('Space', 0.7); await snap(s, 'hold-the-door')

  // it stops
  await s.eval('__test.go(1)'); await until('t.net.doc.leg.b !== 7 && t.w.moving > 0.9')
  await s.eval('__test.stall()'); await s.wait(1); await snap(s, 'it-stops')
  await skip(9); await s.wait(1); await snap(s, 'someone-laughs')
  await until('!t.w.stalled')

  // the button with nothing on it
  await arrive(s, 9); await s.wait(0.8); await snap(s, 'no-number')
  await s.eval('__test.net.ask(2)'); await until('t.w.open < 0.001 && t.mine.at.y < -2', 30); await s.wait(1); await snap(s, 'got-off')
}
