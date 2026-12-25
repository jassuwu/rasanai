import type { Shot } from '../../tools/shot'

/** One afternoon, the way somebody would spend it: shade, a hand in the beam, the crossing, the hour, and what comes after it. */
export default async (s: Shot) => {
  const T = '(window).__test'
  const eyes = (shut: boolean) => shut ? s.page.keyboard.down('Space') : s.page.keyboard.up('Space')
  const until = (what: string) => s.page.waitForFunction(`(() => { const t = window.__test, q = t.state(); return ${what} })()`, null, { timeout: 150e3, polling: 'raf' })
  /** Scene time runs on with nothing drawn: for the long stretches behind closed eyes. */
  const unseen = async (f: () => Promise<unknown>) => {
    await s.eval(`(() => { ${T}.st.renderer.render = () => {} })()`)
    try { await f() } finally { await s.eval(`delete ${T}.st.renderer.render`) }
    await s.wait(0.4)
  }
  await s.wait(2.6)
  await s.snap('title')
  // The way a person goes in: the pointer is on the button, low on the left, and stays there.
  const night = await s.page.locator('.now').count() > 0, wait = /[?&]way=wait/.test(s.page.url())
  await s.page.click(night && !wait ? '.now' : '.enter')
  await s.page.waitForFunction(() => (window as any).__stage.begun, null, { timeout: 60e3 })
  if (night && wait) { await s.burst('the-night-goes-by', 9, 7.6); await s.page.waitForFunction(() => (window as any).__test.sunny().source === 'sun' && (window as any).__test.sunny().hour > 7, null, { timeout: 60e3 }) }
  await s.burst('down', 3, 2.6)
  await until('t.me.lying')
  await s.wait(1.4)
  await s.snap('shade')
  await s.move(0.42, 0.36, 0.7); await s.wait(0.6); await s.snap('hand-in-the-beam')
  await s.move(0.5, 0.78, 0.6); await s.wait(0.6); await s.snap('hand-on-the-boards')
  await eyes(true); await s.wait(0.7); await s.snap('closing')
  await s.burst('into-the-light', 3, 2)
  await until('q.light > 0.6 || q.passing'); await s.snap('red-in-the-sun')
  await unseen(() => until('q.passing')); await s.wait(2.5); await s.snap('an-hour')
  await unseen(() => until('!q.passing'))
  await eyes(false); await s.burst('opening', 3, 6.6)
  // Go after it, the way you do: a bit at a time.
  for (let i = 0; i < 6; i++) { await s.eval(`${T}.lie2()`); await unseen(() => s.wait(1.6)); if (((await s.eval(`${T}.state()`)) as any).light > 0.4) break }
  await eyes(true)
  await unseen(() => until('q.visiting === 2')); await eyes(false); await s.wait(1.9); await s.snap('visitor')
  await s.wait(1.4); await s.snap('it-looks'); await eyes(true); await unseen(() => until('q.visiting === 4')); await eyes(false); await s.wait(1.6); await s.snap('asleep')
  const [x, y] = JSON.parse(await s.eval(`${T}.where()`) as string) as [number, number]
  await s.move(x + 0.10, y - 0.03, 0.6); await s.wait(0.5); await s.move(x - 0.06, y - 0.01, 0.9); await s.snap('stroking')
  await s.move(0.8, 0.85, 0.5); await s.wait(0.6); await s.snap('stroked')
  s.log(JSON.stringify(await s.eval(`${T}.state()`)))
}
