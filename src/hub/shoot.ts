/**
 * Pictures of the front page, headless. A small copy of tools/shot.ts, which only opens worlds.
 *   bun src/hub/shoot.ts <script> [--size 1440x900] [--dpr 1] [--phone] [--real] [--cold] [--query a=b] [--hash slug] [--out name] [--nogpu] [--base url]
 * --cold loads like a stranger's first visit: every shader is new to this Mac.
 * Scripts live in ./shots.ts, one function each.
 */
import { mkdirSync, rmSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { chromium, type Page } from 'playwright'
import sharp from 'sharp'
import { site } from '../../tools/site.ts'
import { cold, turn } from './turn.ts'

const args = process.argv.slice(2)
const flag = (n: string) => { const i = args.indexOf('--' + n); return i < 0 ? undefined : args[i + 1] }
const has = (n: string) => args.includes('--' + n)
const name = args[0] ?? 'first'
const root = resolve(import.meta.dirname, '../..')
const [w, h] = (flag('size') ?? (has('phone') ? '390x844' : '1440x900')).split('x').map(Number)
const out = join(root, '.shots/hub', flag('out') ?? name)
rmSync(out, { recursive: true, force: true })
mkdirSync(out, { recursive: true })

Bun.spawnSync(['bun', join(import.meta.dirname, 'bake.ts')])

await turn(root)
const base = flag('base') ?? (await site())

const browser = await chromium.launch({
  channel: 'chromium', headless: true,
  args: [...(has('nogpu') ? [] : ['--enable-unsafe-webgpu']), '--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required', '--mute-audio', '--disable-background-timer-throttling', '--disable-renderer-backgrounding'],
})
const problems: string[] = []
const files: string[] = []
const q = new URLSearchParams(flag('query') ?? '')
if (!has('real')) q.set('clock', 'fixed')
q.set('q', flag('q') ?? '1')
export interface Hub { page: Page; base: string; w: number; h: number; url: string; ready(): Promise<void>; wait(s: number): Promise<void>; snap(n: string): Promise<string>; move(x: number, y: number): Promise<void>; log(...x: unknown[]): void; time(): Promise<number>; tab(w: number, h: number, dpr?: number, phone?: boolean): Promise<Hub>; close(): Promise<void> }

/** A browser of its own for every size: a screenshot quietly undoes any size that was only pretended. */
async function tab(w: number, h: number, dpr = 1, phone = false): Promise<Hub> {
  const context = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: dpr, hasTouch: phone, isMobile: phone, reducedMotion: has('still') ? 'reduce' : 'no-preference' })
  // Chromium has no switch that takes WebGPU away, so take it away before the page can look.
  if (has('nogpu')) await context.addInitScript(() => { Object.defineProperty(Navigator.prototype, 'gpu', { get: () => undefined, configurable: true }) })
  if (has('cold')) await context.addInitScript(cold, 1 + Math.random())
  const page = await context.newPage()
  page.setDefaultTimeout(110e3)
  page.setDefaultNavigationTimeout(110e3)
  page.on('console', (m) => { if (m.type() === 'error' || (m.type() === 'warning' && !/Autofill|powerPreference/.test(m.text()))) problems.push(`${m.type()}: ${m.text().slice(0, 900)}`) })
  page.on('pageerror', (e) => problems.push(`threw on ${page.url()}: ` + (e?.stack || e?.message || JSON.stringify(e)).slice(0, 900)))
  page.on('response', (r) => { if (r.status() >= 400) problems.push(r.status() + ' ' + r.url()) })
  const time = () => page.evaluate(() => (window as any).__stage?.time ?? 0)
  return {
    page, base, w, h, tab, time, url: `${base}/?${q}${flag('hash') ? '#' + flag('hash') : ''}`,
    async close() { await context.close() },
    async ready() { await page.waitForFunction(() => (window as any).__hub) },
    async wait(sec) { const end = (await time()) + sec; await page.waitForFunction((t) => (window as any).__stage.time >= t, end, { polling: 'raf' }) },
    /** The page stops drawing while its picture is taken: on a busy machine the two starve each other. */
    async snap(n) {
      const path = join(out, `${String(files.length + 1).padStart(2, '0')}-${n}.png`)
      await page.evaluate(() => { const r = (window as any).__stage?.stage?.renderer; if (r) { (window as any).__loop = r.getAnimationLoop(); r.setAnimationLoop(null) } })
      await page.screenshot({ path, timeout: 60e3 })
      await page.evaluate(() => { const r = (window as any).__stage?.stage?.renderer; if (r) r.setAnimationLoop((window as any).__loop) })
      files.push(path)
      return path
    },
    async move(x, y) { await page.mouse.move(x * w, y * h, { steps: 3 }) },
    log: (...x) => console.log(...x),
  }
}
const own = ['round', 'still'].includes(name)
const s = await tab(w, h, Number(flag('dpr') ?? 1), has('phone'))
let bad = ''
try {
  const t0 = Date.now()
  if (!own) await s.page.goto(s.url, { waitUntil: 'commit' })
  if (!own && !has('nogpu') && !q.has('plain')) { await s.ready(); console.log(`ready after ${((Date.now() - t0) / 1000).toFixed(1)}s`) }
  await (await import('./shots.ts')).default[name](s)
} catch (e: any) { bad = String(e?.stack ?? e).slice(0, 900); await s.snap('when-it-broke').catch(() => {}) }
await browser.close()
if (files.length > 1) {
  const cols = Math.min(files.length, has('phone') ? 6 : files.length <= 4 ? 2 : 3)
  const tw = Math.floor(1920 / cols), th = Math.round((tw * h) / w), rows = Math.ceil(files.length / cols)
  await sharp({ create: { width: tw * cols, height: rows * th, channels: 3, background: '#000' } }).composite(await Promise.all(files.map(async (f, i) => ({ input: await sharp(f).resize(tw, th).toBuffer(), left: (i % cols) * tw, top: Math.floor(i / cols) * th })))).jpeg({ quality: 88 }).toFile(join(out, 'sheet.jpg'))
}
console.log(out, files.length)
const unique = [...new Set(problems)]
if (unique.length) console.log(`${unique.length} problem(s):\n` + unique.slice(0, 12).join('\n'))
if (bad) { console.log('BROKE: ' + bad); process.exit(1) }
process.exit(0)
