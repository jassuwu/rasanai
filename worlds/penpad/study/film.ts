import { mkdirSync, rmSync, writeFileSync } from 'node:fs'
import type { Shot } from '../../../tools/shot'
import { penman } from '../shot'
/**
 * The loop and the poster on the front page: a dry ballpoint, three loops, and it catches. Time only moves when a
 * picture has been taken, so the film is smooth however slow the machine is. `--size 1600x1000`, frames land in OUT.
 */
export const OUT = '.shots/penpad/film/frames'
export default async (s: Shot) => {
  rmSync(OUT, { recursive: true, force: true }); mkdirSync(OUT, { recursive: true })
  await s.begin()
  const me = await penman(s)
  await me.held('ball-blue')
  await me.aim(122, 88)
  for (let i = 0; i < 14 && (await s.eval<number>('window.__test.view.eye.y')) > 0.285; i++) { await s.page.mouse.wheel(0, -120); await s.wait(0.12) }
  await s.wait(1.2)
  await me.aim(104, 74)
  const at = me.at, o = await at(0, 0), X = await at(240, 0), Y = await at(0, 187.5), Z = await at(240, 187.5)
  const line = (k: number) => { const turns = 5.4 * k, a = turns * 6.2832, r = 8.4 + 0.8 * Math.sin(turns * 2.3); return [104 + turns * 7.4 + Math.sin(a) * r, 84 - Math.cos(a) * r * 1.12] }
  const FPS = 30, BEFORE = 0.4, WRITE = 4.3, AFTER = 0.8, first = Math.round(BEFORE * FPS), last = Math.round((BEFORE + WRITE) * FPS)
  const steps: [string, number, number][][] = []
  for (let i = 0; i < (BEFORE + WRITE + AFTER) * FPS; i++) steps.push([0, 0.5].map((half) => {
    const k = Math.max(0, Math.min(1, ((i + half) / FPS - BEFORE) / WRITE)), [x, y] = line(k), u = x / 240, v = y / 187.5
    const [a, b] = [0, 1].map((c) => o[c] * (1 - u) * (1 - v) + X[c] * u * (1 - v) + Y[c] * (1 - u) * v + Z[c] * u * v)
    return [half ? 'pointermove' : i === first ? 'pointerdown' : i === last ? 'pointerup' : 'pointermove', a, b]
  }))
  await s.eval(`(() => {
    const real = requestAnimationFrame.bind(window); let held = []
    window.requestAnimationFrame = (f) => { held.push(f); return 1 }
    const eye = document.querySelector('canvas'), copy = new OffscreenCanvas(eye.width, eye.height), g = copy.getContext('2d')
    window.__go = (keep) => new Promise((ok) => real((t) => { const l = held; held = []; for (const f of l) f(t); if (keep) g.drawImage(eye, 0, 0); ok() }))
    window.__film = async (list) => {
      const out = []
      for (const pair of list) {
        for (const [i, [type, x, y]] of pair.entries()) {
          eye.dispatchEvent(new PointerEvent(type, { clientX: x * innerWidth, clientY: y * innerHeight, pointerId: 7, pointerType: 'mouse', isPrimary: true, bubbles: true, buttons: type === 'pointerup' ? 0 : 1, pressure: 0.5 }))
          await window.__go(i === 1)
        }
        const b = new Uint8Array(await (await copy.convertToBlob({ type: 'image/jpeg', quality: 0.96 })).arrayBuffer())
        let t = ''; for (let i = 0; i < b.length; i += 8192) t += String.fromCharCode(...b.subarray(i, i + 8192))
        out.push(btoa(t))
      }
      return out
    }
  })()`)
  await s.page.evaluate(() => new Promise((r) => setTimeout(r, 200)))
  let n = 0
  for (let i = 0; i < steps.length; i += 6) {
    const got = await s.page.evaluate((l) => (window as any).__film(l) as Promise<string[]>, steps.slice(i, i + 6))
    for (const f of got) writeFileSync(`${OUT}/${String(n++).padStart(3, '0')}.jpg`, Buffer.from(f, 'base64'))
  }
  s.log(n, 'frames')
}
