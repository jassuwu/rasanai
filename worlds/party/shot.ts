import type { Shot } from '../../tools/shot'

/** One visit from the title to the party, by hand. The two long waits, for the knock and for the song, are skipped. */
export default async (s: Shot) => {
  const T = (f: string) => s.eval(`(() => { const t = window.__test; ${f} })()`)
  /** Where something is on the screen, as fractions. */
  const at = (f: string) => s.eval(`(() => { const t = window.__test, V = t.st.camera.position.constructor, v = (${f}).clone().project(t.st.camera); return [v.x / 2 + 0.5, 0.5 - v.y / 2] })()`) as Promise<[number, number]>
  // the head turns a little with the mouse, so aim twice
  const tap = async (f: string) => { await s.move(...(await at(f)), 0.2); await s.wait(0.15); await s.move(...(await at(f)), 0.1); await s.down(); await s.wait(0.05); await s.up() }

  await s.wait(1); await s.snap('title'); await s.begin(); await s.wait(1.5); await s.snap('falling shut'); await s.wait(1.7); await s.snap('bolt'); await s.wait(2.2); await s.snap('locked in')

  await s.move(0.62, 0.5, 0.2); await s.down(); await s.wait(0.5); await s.move(0.7, 0.68, 0.5); await s.wait(0.5); await s.snap('a crack')
  await s.move(0.85, 0.95, 0.7); await s.wait(0.5); await s.snap('wide'); await s.up(); await s.wait(0.6); await s.snap('let go'); await s.wait(1.6)

  await T('t.walk.go("mid")'); await s.wait(1.6); await tap('t.w.glass.at'); await s.wait(2); await tap('t.w.sink.hot.at'); await s.wait(0.6); await s.snap('tap')
  const b = await at('t.w.sink.bowl.clone().setY(t.w.sink.bowl.y + 0.1)'); await s.move(...b, 0.2); await s.down(); await s.wait(0.5); for (let i = 0; i < 2; i++) { await s.move(b[0] + 0.03, b[1], 0.2); await s.move(b[0] - 0.03, b[1], 0.2) } await s.snap('washing'); await s.up(); await s.wait(1.2)
  const m = await at('t.w.glass.at.clone().setY(t.w.glass.at.y - 0.1)'); await s.move(m[0] - 0.07, m[1] - 0.05, 0.2); await s.down(); await s.move(m[0] + 0.07, m[1], 0.7); await s.move(m[0] - 0.05, m[1] + 0.05, 0.5); await s.snap('wiping'); await s.up(); await s.wait(0.9); await s.snap('wiped')
  await tap('t.w.string.end'); await s.wait(2.2); await s.snap('dark'); await tap('t.w.string.end'); await s.wait(1.2)

  await T('t.walk.go("door")'); await s.wait(1.3); await tap('t.w.stickers[0].mesh.getWorldPosition(new V())'); await s.wait(1.8); await s.snap('reading')
  await T('t.walk.go("mid"); t.walk.look(3, -0.3)'); await s.wait(2); await s.snap('coats'); await T('t.walk.go("bath")'); await s.wait(1.8); await s.snap('sitting')

  await T('t.walk.go("mid"); t.jump(t.plot.knockAt - 0.2)'); await s.wait(2.2); await s.snap('somebody knocks')
  await T('t.jump(t.plot.songAt - 0.2)'); await s.wait(0.5); await s.move(0.62, 0.5, 0.2); await s.down(); await s.wait(0.9); await s.move(0.8, 0.9, 0.7); await s.wait(0.4); await s.up(); await s.wait(0.9); await s.snap('it stays open')
  await tap('new V(0.4, 1.2, -1.5)'); await s.wait(1.3); await s.snap('through'); await s.wait(2.6); await s.snap('everyone')
  await tap('new V().copy(t.hand.cups.pads[0].position)'); await s.wait(1.75); await s.snap('cheers'); await s.wait(2); await s.snap('yours')
  await s.drag([0.15, 0.5], [0.9, 0.5], 0.4); await s.wait(0.9); await s.snap('left'); await T('t.walk.look(Math.PI - t.walk.turn, 0)'); await s.wait(1.4); await s.snap('looking back')
}
