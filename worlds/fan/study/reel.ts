// Makes the poster and the loop in one visit: bun tools/shot.ts fan worlds/fan/study/reel.ts --size 1600x1000
// The page's frames are handed out one at a time, so the film is evenly spaced however busy the machine is.
import { mkdirSync, rmSync, writeFileSync } from 'node:fs'
import type { Shot } from '../../../tools/shot'

const dir = new URL('../../../.shots/fan/reel-frames/', import.meta.url).pathname
const FPS = 30, LONG = 6, FADE = 0.6

export default async (s: Shot) => {
  rmSync(dir, { recursive: true, force: true }); mkdirSync(dir, { recursive: true })
  await s.eval(`document.head.append(Object.assign(document.createElement('style'), { textContent: 'vite-error-overlay,.title{display:none!important}' })); 0`)
  await s.begin(); await s.wait(9)
  // From here nothing moves unless told to.
  await s.eval(`(() => {
    const queue = []
    window.requestAnimationFrame = (f) => { queue.push(f); return queue.length }
    const small = Object.assign(document.createElement('canvas'), { width: 960, height: 600 }), g = small.getContext('2d')
    g.imageSmoothingQuality = 'high'
    window.__film = async (steps, big) => {
      const source = document.querySelector('canvas')
      let shot
      for (let i = 0; i < steps; i++) {
        for (let n = 0; n < 200 && !queue.length; n++) await new Promise((ok) => setTimeout(ok, 5))
        const now = queue.splice(0); for (const f of now) f(performance.now())
        if (i === steps - 1) {
          if (big) { shot = Object.assign(document.createElement('canvas'), { width: source.width, height: source.height }); shot.getContext('2d').drawImage(source, 0, 0) }
          else { g.drawImage(source, 0, 0, 960, 600); shot = small }
        }
        await new Promise((ok) => setTimeout(ok, 0))
      }
      const b = await new Promise((ok) => shot.toBlob(ok, 'image/jpeg', 0.96)), u = new Uint8Array(await b.arrayBuffer())
      let t = ''; for (let i = 0; i < u.length; i += 32768) t += String.fromCharCode(...u.subarray(i, i + 32768))
      return btoa(t)
    }
  })(); 0`)
  await new Promise((ok) => setTimeout(ok, 500))
  const film = async (name: string, steps: number, big = false) => writeFileSync(dir + name + '.jpg', Buffer.from(await s.eval(`__film(${steps}, ${big})`) as string, 'base64'))
  // Leans half way in, starts low with nine petals, slides up while the flower turns through twelve and fifteen, stays there, sits back.
  const cues: [number, string][] = [
    [0.3, `__test.lean(0.55)`], [1.3, `__test.machine.pretend(0.85, 122)`], ...Array.from({ length: 22 }, (_, i) => [2 + i * 0.07, `__test.machine.pretend(0.85, ${Math.round(122 * 2 ** (i / 22))})`] as [number, string]),
    [4.65, `__test.machine.pretend(0)`], [4.8, `__test.lean(0)`],
  ]
  for (let i = 0; i < (LONG + FADE) * FPS; i++) {
    while (cues.length && cues[0][0] <= i / FPS) await s.eval(cues.shift()![1] + '; 0')
    await film('f' + String(i).padStart(4, '0'), 60 / FPS)
  }
  // Posters: the same hum at a few moments, to choose between.
  let n = 0
  await s.eval(`__test.machine.pretend(0.85, 124); 0`)
  await s.eval(`__test.lean(0.5); 0`)
  for (const k of [90, 50, 50, 50]) await film(`poster-${++n}`, k, true)
}
