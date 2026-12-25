import { writeFileSync } from 'node:fs'
import type { Shot } from '../../../tools/shot'
import { inside, meet, until } from './kit.ts'
/** `--size 1512x982`: one met look with the doors shut, then the same moment with more and less taken out of the eyes, and the mirror as it was drawn. */
export default async (s: Shot) => {
  await inside(s, 17)
  await s.eval(`document.querySelector('.title')?.remove(); __test.skip(4)`)
  s.log('shut', await until(s, 't.w.open < 0.001 && t.w.now - t.net.doc.leg.t > 1200 && t.w.now - t.net.doc.leg.t < 4000', 60))
  let met = false
  for (let i = 0; i < 4 && !met; i++) {
    await meet(s, i)
    met = await s.page.waitForFunction(() => (window as any).__test.gaze.met, null, { timeout: 6e3, polling: 'raf' }).then(() => true, () => false)
  }
  await s.wait(0.35)
  await s.eval('__test.still(true)')
  s.log('met', met, await s.eval('JSON.stringify([__test.gaze.met, __test.w.open, __test.steel.attention.value, __test.steel.hush.value])'))
  const settle = () => s.eval('new Promise((ok) => { let n = 0; const f = () => (++n > 16 ? ok(0) : requestAnimationFrame(f)); f() })')
  for (const d of [0.0001, 0.12, 0.2]) {
    await s.eval(`(__test.steel.dark.value = ${d})`)
    await settle(); await s.snap('dark' + d)
  }
  const raw = await s.eval(`(async () => {
    const t = __test.mirror.target, r = __stage.stage.renderer, w = t.width, h = t.height, px = await r.readRenderTargetPixelsAsync(t, 0, 0, w, h)
    const half = (v) => { const e = (v >> 10) & 31, f = v & 1023; return (v & 32768 ? -1 : 1) * (e ? 2 ** (e - 15) * (1 + f / 1024) : f * 2 ** -24) }
    const c = document.createElement('canvas'); c.width = w; c.height = h
    const g = c.getContext('2d'), d = g.createImageData(w, h), row = px.length / 4 / h
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const o = (y * w + x) * 4, i = (y * row + x) * 4; for (let k = 0; k < 3; k++) { const v = px.BYTES_PER_ELEMENT === 2 ? half(px[i + k]) : px[i + k]; d.data[o + k] = 255 * (v / (1 + v)) ** 0.4545 } d.data[o + 3] = 255 }
    g.putImageData(d, 0, 0); return c.toDataURL('image/png').split(',')[1]
  })()`) as string
  writeFileSync(new URL('../../../.shots/lift/raw.png', import.meta.url), Buffer.from(raw, 'base64'))
}
