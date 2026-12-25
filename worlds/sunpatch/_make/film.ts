/**
 * The poster and the loop. Pictures are read straight off the canvas, one exact frame of film apart.
 *   bun tools/shot.ts sunpatch worlds/sunpatch/_make/film.ts --size 1600x1000 --query 'hour=16&q=0&clock=fixed'
 *   FILM=loop bun tools/shot.ts sunpatch worlds/sunpatch/_make/film.ts --size 960x600 --query 'hour=16&q=0&clock=fixed'
 * The loop starts and ends behind closed eyes, and its last third of a second melts into its first.
 */
import { mkdirSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import type { Shot } from '../../../tools/shot'
const OUT = process.env.FILM_OUT ?? '/tmp/sunpatch-film', HOME = resolve(import.meta.dirname, '../../../public/worlds/sunpatch')
export default async (s: Shot) => {
  mkdirSync(OUT, { recursive: true })
  /** `count` pictures, `every` frames apart. `keys` presses or lets go of the space bar at a picture's number. */
  const roll = (count: number, every: number, quality: number, keys: Record<number, 'keydown' | 'keyup' | 'letgo'> = {}, path: [at: number, x: number, y: number][] = []) => s.page.evaluate(({ count, every, quality, keys, path }) => new Promise<string[]>((done) => {
    const canvas = document.querySelector('canvas')!, out: Promise<string>[] = []
    let n = 0
    const step = () => {
      const f = n / every, i = path.findIndex((q) => q[0] > f)
      if (i > 0) {
        const a = path[i - 1], b = path[i], u = (f - a[0]) / (b[0] - a[0]), e = u * u * (3 - 2 * u)
        canvas.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, clientX: (a[1] + (b[1] - a[1]) * e) * innerWidth, clientY: (a[2] + (b[2] - a[2]) * e) * innerHeight }))
      }
      if (n % every === 0) {
        const k = n / every
        if ((keys as any)[k] === 'letgo') (window as any).__test.letGo()
        else if ((keys as any)[k]) window.dispatchEvent(new KeyboardEvent((keys as any)[k], { code: 'Space', key: ' ' }))
        out.push(new Promise((ok) => canvas.toBlob(async (b) => { const u = new Uint8Array(await b!.arrayBuffer()); let t = ''; for (let i = 0; i < u.length; i += 32768) t += String.fromCharCode(...u.subarray(i, i + 32768)); ok(btoa(t)) }, 'image/jpeg', quality)))
        if (k + 1 >= count) { void Promise.all(out).then(done); return }
      }
      n++
      requestAnimationFrame(step)
    }
    requestAnimationFrame(step)
  }), { count, every, quality, keys, path })
  await s.begin()
  await s.page.waitForFunction(() => (window as any).__test.me.lying, null, { timeout: 120e3 })
  await s.wait(1.5)
  if (process.env.FILM !== 'loop') {
    const save = async (name: string) => writeFileSync(join(OUT, name + '.jpg'), Buffer.from((await roll(1, 1, 0.97))[0], 'base64'))
    let n = 0
    for (const [x, y] of [[0.40, 0.45], [0.36, 0.42], [0.42, 0.40]]) {
      await s.move(x - 0.07, y + 0.08, 0.3); await s.move(x, y, 0.5)
      for (const wait of [0.12, 0.2, 0.3]) { await s.wait(wait); await save('hand' + n++) }
    }
    await s.eval('__test.letGo()'); await s.wait(2.2); await save('rest')
    return
  }
  await s.move(0.47, 0.56, 0.3)
  await s.page.keyboard.down('Space')
  await s.wait(3)
  const frames = await roll(190, 2, 0.93, { 16: 'keyup', 104: 'letgo', 146: 'keydown' }, [[18, 0.47, 0.56], [52, 0.37, 0.42], [78, 0.41, 0.46], [100, 0.38, 0.41]])
  await s.page.keyboard.up('Space')
  frames.forEach((f, i) => writeFileSync(join(OUT, `f${String(i).padStart(3, '0')}.jpg`), Buffer.from(f, 'base64')))
  const f = (crf: number) => Bun.spawnSync(['ffmpeg', '-y', '-loglevel', 'error', '-framerate', '30', '-start_number', '10', '-t', '6', '-i', join(OUT, 'f%03d.jpg'), '-framerate', '30', '-t', '0.3333', '-i', join(OUT, 'f%03d.jpg'),
    '-filter_complex', '[0:v]setsar=1[a];[1:v]setsar=1[b];[a][b]xfade=transition=fade:duration=0.3333:offset=5.6666,format=yuv420p', '-an', '-c:v', 'libx264', '-preset', 'slow', '-crf', String(crf), '-movflags', '+faststart', join(HOME, 'loop.mp4')])
  for (const crf of [20, 21, 22, 23, 25, 28]) { const r = f(crf); if (r.exitCode) { s.log(r.stderr.toString()); break } const size = Bun.file(join(HOME, 'loop.mp4')).size; s.log(`loop at crf ${crf}: ${(size / 1e6).toFixed(2)} MB`); if (size < 2.4e6) break }
}
