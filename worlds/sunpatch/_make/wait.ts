/**
 * The night going by, as somebody at the title sees it: WAIT_N pictures, WAIT_EVERY frames of film apart. WAIT_CLICK clicks at that picture.
 *   WAIT_OUT=/tmp/sp/w bun tools/shot.ts sunpatch worlds/sunpatch/_make/wait.ts --size 960x600 --query 'hour=2&clock=fixed&q=1'
 */
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import type { Shot } from '../../../tools/shot'
const OUT = process.env.WAIT_OUT ?? '/tmp/sp/w', N = Number(process.env.WAIT_N ?? 32), EVERY = Number(process.env.WAIT_EVERY ?? 16), CLICK = Number(process.env.WAIT_CLICK ?? -1), WAY = process.env.WAIT_WAY ?? '.enter'
export default async (s: Shot) => {
  mkdirSync(OUT, { recursive: true })
  s.page.on('pageerror', (e) => s.log('threw', e.message))
  await s.wait(2.4)
  await s.snap('title')
  await s.page.click(WAY)
  const film = await s.page.evaluate(({ N, EVERY, CLICK }) => new Promise<{ pics: string[]; notes: string[]; slow: number[] }>((done) => {
    const canvas = document.querySelector('canvas')!, out: Promise<string>[] = [], notes: string[] = [], slow: number[] = [], T = (window as any).__test
    let n = 0, was = performance.now()
    const step = () => {
      const now = performance.now(); slow.push(now - was); was = now
      if (n % EVERY === 0) {
        if (n / EVERY === CLICK) canvas.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, clientX: 500, clientY: 200 }))
        const q = T.sunny(); notes.push(`${T.st.time.toFixed(2)} ${q.source} ${q.hour.toFixed(2)}h ${q.sunAlt.toFixed(1)} ${T.me.lying}`)
        out.push(new Promise((ok) => canvas.toBlob(async (b) => { const u = new Uint8Array(await b!.arrayBuffer()); let t = ''; for (let i = 0; i < u.length; i += 32768) t += String.fromCharCode(...u.subarray(i, i + 32768)); ok(btoa(t)) }, 'image/jpeg', 0.92)))
        if (out.length >= N) { void Promise.all(out).then((pics) => done({ pics, notes, slow })); return }
      }
      n++
      requestAnimationFrame(step)
    }
    requestAnimationFrame(step)
  }), { N, EVERY, CLICK })
  film.pics.forEach((f, i) => writeFileSync(join(OUT, `w${String(i).padStart(2, '0')}.jpg`), Buffer.from(f, 'base64')))
  film.notes.forEach((x, i) => s.log(i, x))
  const ms = film.slow.slice(1).sort((a, b) => a - b)
  s.log(`frames ${ms.length}, middle ${ms[ms.length >> 1].toFixed(1)} ms, slowest ${ms.slice(-4).map((x) => x.toFixed(0)).join(' ')} ms`)
}
