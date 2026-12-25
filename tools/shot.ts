/**
 * Plays a world headless and brings back pictures, sound and numbers.
 *
 *   bun tools/shot.ts <world> [script] [--size 1280x720] [--dpr 1] [--q 1] [--real] [--audio] [--gpu] [--phone] [--cold] [--alone] [--query a=b]
 *
 * --cold loads like a first visit: macOS keeps compiled shaders, so every load after the first looks 3 to 10 times faster
 * than what a stranger gets. Judge loading time with it and only with it.
 * --alone holds every other run back while it measures. It stops everybody's work, so keep it under a minute.
 * --real runs on the wall clock, --audio also records what it sounds like, --gpu measures frame cost.
 * `script` is a file whose default export is `async (s: Shot) => {}`. Without one it looks for
 * worlds/<world>/shot.ts, and without that it takes the title and three moments after entering.
 * Pictures land in .shots/<world>/<run>/, with sheet.jpg holding all of them side by side.
 */
import { loadavg } from 'node:os'
import { existsSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { chromium, type Page } from 'playwright'
import sharp from 'sharp'
import { site } from './site.ts'

export interface Shot {
  page: Page
  /** Where this run loads from. Use it for any extra page you open. */
  base: string
  /** Waits in scene seconds. */
  wait(seconds: number): Promise<void>
  /** Saves a picture. */
  snap(name: string): Promise<void>
  /** Several pictures over some scene seconds: how you check motion. */
  burst(name: string, frames: number, seconds: number): Promise<void>
  begin(): Promise<void>
  /** Pointer in screen fractions, 0..1 from the top left. Moves take scene seconds, with a human curve. */
  move(x: number, y: number, seconds?: number): Promise<void>
  down(): Promise<void>
  up(): Promise<void>
  drag(from: [number, number], to: [number, number], seconds?: number): Promise<void>
  key(code: string, seconds?: number): Promise<void>
  eval<T>(f: string | (() => T)): Promise<T>
  log(...x: unknown[]): void
}

// While docs/PAUSED.md exists nothing new starts. Removing the file ends the pause.
if (existsSync(resolve(import.meta.dirname, '../docs/PAUSED.md'))) { console.log(readFileSync(resolve(import.meta.dirname, '../docs/PAUSED.md'), 'utf8')); process.exit(3) }
const args = process.argv.slice(2)
const flag = (n: string) => { const i = args.indexOf('--' + n); return i < 0 ? undefined : args[i + 1] }
const has = (n: string) => args.includes('--' + n)
const plain = args.filter((a, i) => !a.startsWith('--') && !(args[i - 1]?.startsWith('--') && !['--real', '--audio', '--phone', '--gpu', '--cold', '--alone'].includes(args[i - 1])))
const world = plain[0]
if (!world) { console.error('which world?'); process.exit(1) }
const root = resolve(import.meta.dirname, '..')
const script = plain[1] ? resolve(plain[1]) : join(root, 'worlds', world, 'shot.ts')
const [w, h] = (flag('size') ?? (has('phone') ? '390x844' : '1280x720')).split('x').map(Number)
// Each kind of run has its own folder, and a run that is still going keeps its own, so they can go side by side.
const run = [plain[1] ? plain[1].split('/').pop()!.replace(/\.ts$/, '') : 'main', ...['phone', 'audio', 'gpu', 'real'].filter(has)].join('-')
const busy = (dir: string) => { try { process.kill(Number(readFileSync(join(dir, 'pid'), 'utf8')), 0); return true } catch { return false } }
let out = join(root, '.shots', world, run)
for (let i = 2; busy(out); i++) out = join(root, '.shots', world, `${run}-${i}`)
rmSync(out, { recursive: true, force: true })
mkdirSync(out, { recursive: true })
writeFileSync(join(out, 'pid'), String(process.pid))

// Only a few browsers may render at once: they all share one GPU with the person using this Mac. A run keeps its
// slot until it ends, and it ends by itself after ten minutes so that nobody waits on a forgotten session.
const LIMIT = 10 * 60e3
const SLOTS = 5
const locks = join(root, '.shots', '.slots')
mkdirSync(locks, { recursive: true })
// --alone waits until nobody else is rendering and holds everybody back until it is done: for frame costs that mean something.
// One such run at a time, or two could each hold half of the slots for ever.
const mine: string[] = []
const waited = Date.now()
const take = (dir: string) => {
  try { mkdirSync(dir); writeFileSync(join(dir, 'pid'), String(process.pid)); mine.push(dir); return true } catch {
    try { if (!busy(dir) && Date.now() - statSync(dir).mtimeMs > 3000) rmSync(dir, { recursive: true, force: true }) } catch {}
    return false
  }
}
const release = () => { for (const d of mine.splice(0)) rmSync(d, { recursive: true, force: true }) }
if (has('alone')) while (!take(join(locks, 'alone'))) await Bun.sleep(500)
const need = has('alone') ? SLOTS + 1 : 1
while (mine.length < need) {
  // Above this load every run takes several times as long and some run out of time, so fewer go at once.
  const open = has('alone') || loadavg()[0] < 60 ? SLOTS : 3
  for (let i = 0; i < open && mine.length < need; i++) if (!mine.includes(join(locks, String(i)))) take(join(locks, String(i)))
  if (mine.length < need) await Bun.sleep(400 + Math.random() * 400)
}
process.on('exit', () => { release(); rmSync(join(out, 'pid'), { force: true }) })
process.on('SIGINT', () => process.exit(130))
process.on('SIGTERM', () => process.exit(143))
if (Date.now() - waited > 3000) console.log(`waited ${Math.round((Date.now() - waited) / 1000)}s for a free renderer`)
const base = flag('base') ?? (await site())

const browser = await chromium.launch({
  channel: 'chromium', headless: true,
  args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required',
    '--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', '--mute-audio', '--disable-background-timer-throttling', '--disable-renderer-backgrounding'],
})
const context = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: Number(flag('dpr') ?? 1), hasTouch: has('phone'), permissions: ['camera', 'microphone', 'geolocation'], geolocation: { latitude: 13.08, longitude: 80.27 } })
// Every shader gets a harmless number of its own, so that nothing on this Mac has compiled it before.
if (has('cold')) await context.addInitScript((salt: number) => {
  const P = (globalThis as any).GPUDevice?.prototype
  if (!P) return
  const make = P.createShaderModule
  P.createShaderModule = function (d: any) {
    let code: string = d.code
    if (code.includes('@vertex')) code = code.replace(/return varyings;(?![\s\S]*return varyings;)/, `varyings.builtinClipSpace.x += fract( varyings.builtinClipSpace.x * ${salt} ) * 1e-12;\n\treturn varyings;`)
    const slot = code.includes('@fragment') && code.match(/output\.(\w+) = /)
    // Some passes write a single number instead of a colour.
    const one = slot && new RegExp(`\\b${slot[1]}\\s*:\\s*f32`).test(code) ? '' : '.x'
    if (slot) code = code.replace(/return output;(?![\s\S]*return output;)/, `output.${slot[1]} = output.${slot[1]} * ( 1.0 + 1e-9 * fract( output.${slot[1]}${one} * ${salt} ) );\n\treturn output;`)
    return make.call(this, { ...d, code })
  }
}, 1 + Math.random())
const page = await context.newPage()
const problems: string[] = []
page.on('console', (m) => { if (m.type() === 'error' || (m.type() === 'warning' && !/Autofill|powerPreference/.test(m.text()))) problems.push(`${m.type()}: ${m.text().slice(0, 700)}`) })
page.on('pageerror', (e) => problems.push('threw: ' + (e.stack ?? e.message).slice(0, 900)))
page.on('requestfailed', (r) => problems.push('failed: ' + r.url()))
page.on('response', (r) => { if (r.status() >= 400) problems.push(r.status() + ' ' + r.url()) })

const realtime = has('real') || has('audio') || has('gpu')
const q = new URLSearchParams(flag('query') ?? '')
if (!realtime) q.set('clock', 'fixed')
if (has('gpu')) { q.set('gpu', '1'); q.set('lock', '1') }
q.set('q', flag('q') ?? '1')
const files: { name: string; path: string }[] = []
const mouse = { x: w / 2, y: h / 2 }
const now = () => page.evaluate(() => (window as any).__stage?.time ?? 0) as Promise<number>
const s: Shot = {
  page,
  base,
  async wait(seconds) {
    const end = (await now()) + seconds
    await page.waitForFunction((t) => (window as any).__stage.time >= t, end, { timeout: 180e3, polling: 'raf' })
  },
  async snap(name) {
    const path = join(out, `${String(files.length + 1).padStart(2, '0')}-${name}.png`)
    await page.screenshot({ path, timeout: 60e3 })
    files.push({ name, path })
  },
  async burst(name, frames, seconds) { for (let i = 0; i < frames; i++) { await s.snap(`${name}-${i + 1}`); if (i < frames - 1) await s.wait(seconds / (frames - 1)) } },
  async begin() { await page.evaluate(() => (window as any).__stage.begin?.()); await page.waitForFunction(() => (window as any).__stage.begun, null, { timeout: 60e3 }) },
  async move(x, y, seconds = 0.4) {
    const from = { ...mouse }
    const start = await now()
    for (;;) {
      const k = seconds <= 0 ? 1 : Math.min(1, ((await now()) - start) / seconds)
      const e = k * k * (3 - 2 * k)
      mouse.x = from.x + (x * w - from.x) * e
      mouse.y = from.y + (y * h - from.y) * e
      await page.mouse.move(mouse.x, mouse.y)
      if (k >= 1) break
      await page.evaluate(() => new Promise(requestAnimationFrame))
    }
  },
  async down() { await page.mouse.down() },
  async up() { await page.mouse.up() },
  async drag(a, b, seconds = 1) { await s.move(...a, 0.3); await s.down(); await s.move(...b, seconds); await s.up() },
  async key(code, seconds = 0.1) { await page.keyboard.down(code); await s.wait(seconds); await page.keyboard.up(code) },
  eval: (f) => page.evaluate(f as any) as any,
  log: (...x) => console.log(...x),
}

let failed = ''
setTimeout(async () => { console.log('\nBROKE: ten minutes are up, so this run gave its renderer back. Split the work into shorter runs.'); await browser.close().catch(() => {}); process.exit(124) }, LIMIT).unref()
try {
  await page.goto(`${base}/worlds/${world}/?${q}`, { waitUntil: 'commit' })
  const t0 = Date.now()
  await page.waitForFunction(() => (window as any).__stage?.ready, null, { timeout: 120e3 })
  console.log(`ready after ${((Date.now() - t0) / 1000).toFixed(1)}s, webgpu ${await page.evaluate(() => (window as any).__stage.webgpu)}, boot in ms ${await page.evaluate(() => JSON.stringify((window as any).__stage.boot ?? {}))}`)
  if (has('audio')) {
    await page.evaluate(() => {
      const a = (window as any).__audio
      const d = a.ctx.createMediaStreamDestination()
      a.master.connect(d)
      const r = new MediaRecorder(d.stream, { audioBitsPerSecond: 256000 })
      const parts: Blob[] = []
      r.ondataavailable = (e) => parts.push(e.data)
      ;(window as any).__tape = { stop: () => new Promise((ok) => { r.onstop = async () => { const b = new Uint8Array(await new Blob(parts).arrayBuffer()); let t = ''; for (let i = 0; i < b.length; i += 32768) t += String.fromCharCode(...b.subarray(i, i + 32768)); ok(btoa(t)) }; r.stop() }) }
      r.start()
    })
  }
  if (existsSync(script)) await (await import(script)).default(s)
  else { await s.wait(2); await s.snap('title'); await s.begin(); await s.wait(2); await s.snap('in'); await s.move(0.3, 0.4, 1); await s.snap('left'); await s.move(0.7, 0.6, 1); await s.snap('right') }
  if (has('audio')) {
    const b64 = (await page.evaluate(() => (window as any).__tape.stop())) as string
    writeFileSync(join(out, 'sound.webm'), Buffer.from(b64, 'base64'))
    Bun.spawnSync(['ffmpeg', '-y', '-loglevel', 'error', '-i', join(out, 'sound.webm'), '-lavfi', 'showspectrumpic=s=1400x520:legend=1:scale=log:fscale=log', join(out, 'sound.png')])
    const r = Bun.spawnSync(['ffmpeg', '-hide_banner', '-i', join(out, 'sound.webm'), '-af', 'ebur128=peak=true', '-f', 'null', '-'])
    console.log('sound:', r.stderr.toString().split('Summary:')[1]?.replace(/\s+/g, ' ').trim() ?? 'nothing recorded', '\n  ' + join(out, 'sound.png'))
  }
  if (has('gpu')) console.log(`gpu ${((await page.evaluate(() => (window as any).__stage.gpu())) as number).toFixed(1)} ms per frame at tier ${await page.evaluate(() => (window as any).__stage.tier)}, ${await page.evaluate(() => { const c = document.querySelector('canvas')!; return c.width + 'x' + c.height })}`)
  if (realtime) {
    const fps = await page.evaluate(() => new Promise((ok) => { let n = 0; const t = performance.now(); const f = () => { n++; if (performance.now() - t > 2000) ok(Math.round((n * 1000) / (performance.now() - t))); else requestAnimationFrame(f) }; f() }))
    console.log(`about ${fps} fps here, tier ${await page.evaluate(() => (window as any).__stage.tier)} (with whatever else is on this GPU, so treat it as a floor)`)
  }
} catch (e: any) {
  failed = String(e?.stack ?? e).slice(0, 900)
  try { await s.snap('when-it-broke') } catch {}
}
await browser.close()
release()

if (files.length) {
  const cols = files.length <= 2 ? files.length : files.length <= 4 ? 2 : files.length <= 9 ? 3 : 4
  const tw = Math.min(w, Math.floor(1920 / cols))
  const th = Math.round((tw * h) / w)
  const label = 22
  const rows = Math.ceil(files.length / cols)
  const parts = await Promise.all(files.map(async (f, i) => [
    { input: await sharp(f.path).resize(tw, th).toBuffer(), left: (i % cols) * tw, top: Math.floor(i / cols) * (th + label) + label },
    { input: Buffer.from(`<svg width="${tw}" height="${label}"><text x="6" y="16" font-family="Helvetica" font-size="13" fill="#fff">${f.name}</text></svg>`), left: (i % cols) * tw, top: Math.floor(i / cols) * (th + label) },
  ]))
  await sharp({ create: { width: tw * cols, height: rows * (th + label), channels: 3, background: '#000' } }).composite(parts.flat()).jpeg({ quality: 88 }).toFile(join(out, 'sheet.jpg'))
  for (const f of files) console.log(f.path)
  console.log(join(out, 'sheet.jpg'))
}
const unique = [...new Set(problems)]
if (unique.length) console.log(`\n${unique.length} problem(s):\n` + unique.slice(0, 14).join('\n'))
if (failed) { console.log('\nBROKE: ' + failed); process.exit(1) }
process.exit(0)
