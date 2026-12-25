import type { Shot } from '../../../tools/shot'

/** Run with --audio. Says when each thing happened, in seconds of tape. */
export default async (s: Shot) => {
  const now = () => s.eval<number>('window.__audio.ctx.currentTime')
  const zero = await now()
  const mark = async (name: string) => s.log(((await now()) - zero).toFixed(2), name)
  await mark('begin'); await s.begin(); await s.wait(5)
  const go = async (name: string, a: [number, number], b: [number, number], sec: number) => { await s.move(...a, 0.3); await mark(name); await s.down(); await s.move(...b, sec); await s.up(); await s.wait(0.5) }
  await go('slow toward', [0.5, 0.35], [0.45, 0.8], 1.4)
  await go('slow away', [0.45, 0.8], [0.5, 0.35], 1.4)
  await go('fast toward', [0.5, 0.35], [0.45, 0.8], 0.4)
  await go('fast away', [0.45, 0.8], [0.5, 0.35], 0.4)
  await s.eval('window.__test.p.keys.add("ShiftLeft")'); await go('nail', [0.6, 0.4], [0.4, 0.7], 0.9); await s.eval('window.__test.p.keys.delete("ShiftLeft")')
  await s.move(0.7, 0.5, 0.3); await s.down(); await s.wait(0.9); await mark('palm'); await s.move(0.35, 0.65, 0.9); await s.move(0.7, 0.5, 0.9); await s.up(); await s.wait(1)
  await mark('quiet'); await s.wait(3)
  await mark('five'); await s.eval('window.__test.sound.strike(0)'); await s.wait(1.9)
  // the whole visit as it happens: door, steps, switch, steps, door
  for (let i = 0; i < 80 && !await s.eval('window.__test.other.ready'); i++) await s.wait(0.25)
  await mark('visit'); await s.eval('(() => { window.__test.at(1.9); void window.__test.visit() })()'); await s.wait(6.6); await mark('lamp'); await s.wait(9); await mark('gone')
}
