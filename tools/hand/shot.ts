// bun tools/hand/shot.ts <out-dir-or-prefix> '<json shot or array of shots>' [--size 900x900] [--sheet cols]
import { chromium } from 'playwright'
import { existsSync, mkdirSync, readFileSync } from 'node:fs'
import sharp from 'sharp'

const t0 = performance.now(), lap = (n: string) => process.env.LAPS && console.log(n, Math.round(performance.now() - t0))
const args = process.argv.slice(2), flag = (n: string) => { const i = args.indexOf(`--${n}`); return i < 0 ? undefined : args.splice(i, 2)[1] }
const size = (flag('size') ?? '900x900').split('x').map(Number), sheet = Number(flag('sheet') ?? 0), scale = Number(flag('scale') ?? 1)
const url = flag('page') ?? '/worlds/_hand/index.html'
const [out, json] = args
const shots: any[] = [JSON.parse(json)].flat()
const up = async (p: number) => fetch(`http://127.0.0.1:${p}/worlds/_hand/index.html`, { signal: AbortSignal.timeout(15000) }).then((r) => r.ok, () => false)
const port = (await up(5322)) ? 5322 : 5222
// attach to the warm browser from browser.mjs when it is running
const wsFile = '/private/tmp/hand-shot.ws', launch = { channel: 'chromium', headless: true, args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'] }
const warm = existsSync(wsFile) ? await chromium.connect(readFileSync(wsFile, 'utf8'), { timeout: 15000 }).catch(() => null) : null
const browser = warm ?? (await chromium.launch(launch))
lap('browser')
const page = await browser.newPage({ viewport: { width: size[0], height: size[1] }, deviceScaleFactor: scale })
page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') console.log(`[${m.type()}]`, m.text().slice(0, 1500)) })
page.on('pageerror', (e) => console.log('[pageerror]', e.message.slice(0, 1500)))
await page.goto(`http://127.0.0.1:${port}${url}?still`, { timeout: 180000 })
await page.waitForSelector('html[data-ready]', { state: 'attached', timeout: 240000 })
lap('ready')
mkdirSync(new URL('../../.shots/hand/', import.meta.url).pathname, { recursive: true })
const dir = new URL('../../.shots/hand/', import.meta.url).pathname
const bufs: Buffer[] = []
for (const [i, s] of shots.entries()) {
  await page.evaluate((q) => (window as any).shot(q), s)
  await page.waitForTimeout(120)
  const b = await page.screenshot()
  bufs.push(b); lap(`shot ${i}`)
  if (!sheet) { const f = `${dir}${out}${shots.length > 1 ? `-${i}` : ''}.png`; await sharp(b).toFile(f); console.log(f) }
}
if (sheet) {
  const w = size[0] * scale, h = size[1] * scale, rows = Math.ceil(bufs.length / sheet)
  const f = `${dir}${out}.png`
  await sharp({ create: { width: w * sheet, height: h * rows, channels: 3, background: '#000' } })
    .composite(bufs.map((input, i) => ({ input, left: (i % sheet) * w, top: Math.floor(i / sheet) * h }))).png().toFile(f)
  console.log(f)
}
await browser.close()
