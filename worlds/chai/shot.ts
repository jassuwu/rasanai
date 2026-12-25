import type { Shot } from '../../tools/shot.ts'

/** One whole morning, a picture of every state. Waits on what the stall is doing rather than on the clock. */
export default async (s: Shot) => {
  const until = (test: string) => s.page.waitForFunction(`(() => { const t = window.__test, g = t.game; return ${test} })()`, null, { timeout: 60e3, polling: 'raf' })
  const run = (code: string) => s.eval(`(() => { const t = window.__test; ${code} })()`)
  const hurry = async (test: string) => { await run('t.pace.hurry = 5'); await until(test); await run('t.pace.hurry = 0') }

  await s.wait(0.4); await s.snap('title')
  await s.begin(); await until("g.phase === 'pull'"); await s.wait(0.7); await s.snap('ready')

  // asked for before the lift: on a busy machine the whole beat can pass between two calls
  const beat = until('g.beat > 0 && g.beat < 0.8')
  await s.move(0.5, 0.86, 0.1); await s.down(); await s.move(0.5, 0.2, 0.75)
  await beat; await s.snap('the-beat')
  await s.up(); await s.wait(0.35); await s.snap('let-go'); await s.wait(1); await s.snap('at-rest')

  // tea that has been pulled enough goes to the row by itself
  await run('for (const c of t.cups) { c.air = 0.76; c.froth = Math.max(c.froth, c.volume * 0.2) }')
  await until("g.phase === 'row'"); await s.move(0.19, 0.5, 0.4); await s.wait(0.8)
  // also asked for early: taking the picture of the row can outlast the tea
  const served = until("(g.phase === 'taken' && t.crowd.busy > 0) || g.phase === 'yours'")
  await s.down()
  await s.move(0.5, 0.5, 2); await s.snap('row'); await s.move(0.82, 0.5, 2); await s.up()

  await served; await s.wait(1.2); await s.snap('taken')
  await hurry("g.phase === 'yours'"); await s.wait(0.6); await s.snap('left-for-you')
  await s.move(0.5, 0.5, 0.1); await s.down(); await s.up(); await until('t.held[0].thing === "glass" && t.held[0].near > 0.95'); await s.wait(1.2); await s.snap('held')
  await s.down(); await s.wait(1.2); await s.snap('breath'); await s.up(); await s.wait(1); await s.snap('sip')
  await run('t.game.wantMorning = 1'); await hurry('g.morning > 0.97'); await s.wait(0.4); await s.snap('morning')

  await run('t.glasses[t.game.mine].volume = 1e-6'); await until("g.phase === 'again'"); await until('t.hands.tap > 0 && t.hands.tap < 2.4'); await s.snap('tap')
  await hurry("g.phase === 'pull'"); await s.wait(0.6); await s.snap('again')
}
