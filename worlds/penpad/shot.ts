import type { Shot } from '../../tools/shot'

type P = [number, number]
/** Hands for the tests: millimetres on the sheet, a point per frame, the way a mouse would do it. */
export async function penman(s: Shot) {
  const [w, h] = await s.eval<P>('[innerWidth, innerHeight]')
  const now = () => s.eval<number>('window.__stage.time')
  const at = async (x: number, y: number) => (await s.eval(`window.__test.toScreen(${x}, ${y})`)) as P
  const me = {
    at,
    held: (id: string) => s.page.waitForFunction((x) => (window as any).__test?.holding === x, id, { timeout: 90e3, polling: 100 }),
    /** The head follows the pointer, so aiming takes two looks. */
    async aim(x: number, y: number) { for (const t of [0.25, 0.1, 0.05]) { await s.move(...(await at(x, y)), t); await s.wait(t) } },
    async pick(id: string) { await s.eval(`void window.__test.swap('${id}')`); await me.held(id); await s.wait(0.3) },
    /**
     * `line(k)` for k 0..1, one pointer event per frame, sent from inside the page: a round trip per point would turn
     * every curve into a polygon. `stops` are places to pause for a picture without lifting the pen.
     */
    async draw(line: (k: number) => P, seconds: number, stops: Record<string, number> = {}) {
      await me.aim(...line(0))
      const o = await at(0, 0), X = await at(240, 0), Y = await at(0, 187.5), Z = await at(240, 187.5)
      const n = Math.round(seconds * 60)
      const pts = Array.from({ length: n + 1 }, (_, i) => { const [x, y] = line(i / n), u = x / 240, v = y / 187.5; return [0, 1].map((c) => (o[c] * (1 - u) * (1 - v) + X[c] * u * (1 - v) + Y[c] * (1 - u) * v + Z[c] * u * v) * (c ? h : w)) })
      const send = (list: number[][], down: boolean, up: boolean) => s.page.evaluate(async ([list, down, up]) => {
        const go = (type: string, [x, y]: number[], buttons: number) => document.querySelector('canvas')!.dispatchEvent(new PointerEvent(type, { clientX: x, clientY: y, pointerId: 7, pointerType: 'mouse', isPrimary: true, bubbles: true, buttons, pressure: buttons ? 0.5 : 0 }))
        if (down) go('pointerdown', list[0], 1)
        for (const q of list) { go('pointermove', q, 1); await new Promise(requestAnimationFrame) }
        if (up) go('pointerup', list[list.length - 1], 0)
      }, [list, down, up] as const)
      let from = 0
      for (const [name, k] of Object.entries(stops).sort((a, b) => a[1] - b[1])) { const to = Math.round(k * n); await send(pts.slice(from, to), from === 0, false); await s.snap(name); from = to }
      await send(pts.slice(from), from === 0, true)
    },
  }
  return me
}
export const loops = (x: number, y: number, r: number, n: number) => (k: number): P => { const a = k * n * 6.283; return [x + k * n * r * 0.85 + Math.sin(a) * r, y - Math.cos(a) * r * 1.1] }
export const zigzag = (x: number, y: number, w: number, h: number, n: number) => (k: number): P => [x + k * w, y + Math.abs((((k * n) / 2) % 1) * 2 - 1) * h]

/** Every state once: door, dry pen catching, other pens, a smear, the dents, a sheet torn off, the ones under the glass. */
export const walk = (only?: string[]) => async (s: Shot) => {
  const t0 = Date.now()
  const part = async (name: string, go: () => Promise<void>) => {
    if (only && !only.includes(name)) return
    try { await go(); s.log(name, ((Date.now() - t0) / 1000).toFixed(0) + 's') } catch (e) { s.log('FAILED', name, String(e).slice(0, 300)); await s.up().catch(() => {}) }
  }
  await s.wait(0.6); await s.snap('door')
  await s.begin()
  const me = await penman(s)
  await me.held('ball-blue'); await s.wait(0.5); await s.snap('counter')
  await part('dry', async () => { await me.draw(loops(112, 80, 8.5, 4.6), 2.4, { skips: 0.42 }); await s.snap('caught') })
  await part('gel', async () => { await s.eval(`void window.__test.swap('gel-black')`); await s.wait(0.62); await s.snap('mug'); await me.held('gel-black'); await s.wait(0.2); await me.draw(loops(104, 112, 6.5, 3), 1.3); await s.snap('wet gel') })
  await part('marker', async () => { await me.pick('marker-yellow'); await me.draw((k) => [92 + k * 62, 112 + Math.sin(k * 5)], 0.5); await s.snap('highlighter drags it') })
  await part('felt, nib', async () => { await me.pick('felt-green'); await me.draw(zigzag(160, 104, 36, 13, 9), 1); await me.pick('nib-blue'); await me.draw(loops(166, 132, 7.5, 3), 1.3); await s.snap('felt and nib') })
  await part('lift', async () => {
    await me.pick('lead'); await me.aim(6, 183); await s.wait(0.2); await s.snap('corner'); await s.down()
    await s.move(...(await me.at(60, 90)), 0.45); await s.snap('lifting'); await s.move(...(await me.at(110, -60)), 0.5); await s.up(); await s.wait(0.9); await s.snap('the sheet below')
  })
  await part('rub', async () => { await me.draw(zigzag(62, 58, 96, 46, 44), 1.8); await me.draw(zigzag(56, 110, 118, 46, 50), 1.9); await s.wait(0.3); await s.snap('dents come out') })
  await part('tear', async () => {
    await s.eval(`window.__test.pages.fullness = () => 1`)
    await me.aim(110, -40); await s.down(); await s.move(0.52, 0.02, 0.4); await s.wait(0.5); await s.snap('tearing')
    await s.page.waitForFunction(() => (window as any).__test.sheet === 1, null, { timeout: 60e3, polling: 100 })
    await s.wait(0.3); await s.snap('off'); await s.up(); await s.wait(1.6); await s.snap('next sheet')
  })
  await part('under the glass', async () => { await s.move(0.035, 0.42, 0.5); await s.wait(0.8); await s.down(); await s.up(); await s.wait(1.8); await s.snap('torn ones') })
}
export default walk()
