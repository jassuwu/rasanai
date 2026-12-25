import type { Shot } from '../../tools/shot'

/** Walks the whole evening: across the room, off, the glass, on again, and the wait between two channels. */
export default async (s: Shot) => {
  // The world's own clock is held and moved by hand, so every picture shows the moment it is named after.
  const skip = (n: number) => s.eval(`__test.skip(${n})`)
  const snap = async (name: string) => { await s.wait(0.25); await s.snap(name) }
  const to = async (x: number, y: number) => { await s.move(x, y, 0); await s.wait(0.04) }
  const onto = async (what: string) => { const [x, y] = (await s.eval(`__test.where(__test.tv.${what}.centre)`)) as unknown as [number, number]; await to(x, y) }
  const tap = async () => { await s.down(); await s.wait(0.03); await s.up() }

  await s.wait(1.6); await s.snap('title')
  await s.begin(); await s.eval('__test.begin(); __test.freeze(true)'); await s.wait(0.1); await skip(1); await snap('in-front')
  await onto('volume'); await skip(1); await snap('on-the-knob')
  await tap(); await skip(0.3); await snap('folding'); await skip(0.5); await snap('dot'); await skip(13); await snap('dark')
  await to(0.45, 0.42); await skip(1.2); await snap('near')
  await s.down(); await s.wait(0.04); await skip(0.8); await snap('two-centimetres'); await skip(1.2); await snap('touch')
  for (let i = 1; i <= 12; i++) { await to(0.45 - i * 0.008, 0.42 + i * 0.012); await skip(0.06) }
  await snap('drag'); await s.up(); await to(0.96, 0.92); await skip(1.8); await snap('track')
  await to(0.56, 0.32); await skip(1.4); await tap()
  await s.eval('for (let i = 0; i < 40 && !__test.me.feel.spark; i++) __test.skip(1 / 60)'); await snap('spark'); await skip(0.12); await snap('flinch')
  await onto('volume'); await skip(1); await tap(); await skip(0.55); await snap('degauss'); await skip(4); await snap('on-again')
  await onto('channel'); await skip(0.8); await snap('channel')
  await to(0.97, 0.95); await s.eval('__test.me.tune(1)'); await skip(1); await snap('test-card')
  await s.eval('__test.me.tune(2.45)'); await skip(0.5); await s.eval('__test.air.waited = 48'); await skip(6); await snap('weather')
  await s.eval('__test.me.tune(5.45)'); await skip(0.5); await s.eval('__test.air.waited = 48'); await skip(6); await snap('late-film')
}
