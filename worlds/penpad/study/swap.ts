import { writeFileSync } from 'node:fs'
import type { Shot } from '../../../tools/shot'
import { penman } from '../shot'
/**
 * Reaching for things, every fourth frame on one sheet: the arm has to come from the shoulder every time, and stay
 * out of the eyes. Frames only pass when one has been kept, so a slow machine shows the same motion as a fast one.
 */
export default async (s: Shot) => {
  await s.begin()
  const me = await penman(s)
  await me.held('ball-blue'); await me.aim(150, 90); await s.wait(0.4)
  await s.eval(`(() => {
    const real = requestAnimationFrame.bind(window), eye = document.querySelector('canvas'); let kept = []
    window.requestAnimationFrame = (f) => { kept.push(f); return 1 }
    const step = (g, i, w, h) => new Promise((ok) => real((t) => { const l = kept; kept = []; for (const f of l) f(t); if (g) { g.drawImage(eye, (i % 5) * w, Math.floor(i / 5) * h, w, h) } ok() }))
    window.__reel = async (id, n) => {
      const w = 380, h = Math.round(w * eye.height / eye.width), c = new OffscreenCanvas(w * 5, h * Math.ceil(n / 5)), g = c.getContext('2d')
      void window.__test.swap(id)
      for (let i = 0; i < n * 4; i++) await step(i % 4 === 3 ? g : null, i >> 2, w, h)
      const b = new Uint8Array(await (await c.convertToBlob({ type: 'image/jpeg', quality: 0.9 })).arrayBuffer())
      let t = ''; for (let i = 0; i < b.length; i += 8192) t += String.fromCharCode(...b.subarray(i, i + 8192))
      return btoa(t)
    }
  })()`)
  for (const id of ['gel-black', 'lead']) {
    const jpg = await s.page.evaluate((id) => (window as any).__reel(id, 20) as Promise<string>, id)
    writeFileSync(`.shots/penpad/swap-${id}.jpg`, Buffer.from(jpg, 'base64'))
    s.log(id, await s.eval('window.__test.holding'))
  }
}
