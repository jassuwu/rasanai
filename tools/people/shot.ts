// Drives worlds/_people headless and saves pictures to .shots/_people/.
//   bun tools/people/shot.ts <views.ts> [name filter] [--size 1280x800] [--base http://...]
// A views file exports `default: Record<string, View & { size?, burst? }>`.
import { mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { chromium } from 'playwright'
import { site } from '../site.ts'

const args = process.argv.slice(2)
const flag = (n: string, d: string) => { const i = args.indexOf(`--${n}`); return i < 0 ? d : args[i + 1] }
const views = (await import(resolve(args[0]))).default as Record<string, any>
const only = args[1]?.startsWith('--') ? undefined : args[1]
const [w, h] = flag('size', '1200x900').split('x').map(Number)
const out = resolve(import.meta.dirname, '../../.shots/_people')
mkdirSync(out, { recursive: true })

// the same five places and ten minutes as tools/shot.ts, which holds them in the same folder
const locks = resolve(out, '../.slots')
mkdirSync(locks, { recursive: true })
const alive = (dir: string) => { try { process.kill(Number(readFileSync(join(dir, 'pid'), 'utf8')), 0); return true } catch { return false } }
let slot = ''
while (!slot) {
  for (let i = 0; i < 5 && !slot; i++) {
    const dir = join(locks, String(i))
    try { mkdirSync(dir); writeFileSync(join(dir, 'pid'), String(process.pid)); slot = dir } catch {
      try { if (!alive(dir) && Date.now() - statSync(dir).mtimeMs > 3000) rmSync(dir, { recursive: true, force: true }) } catch {}
    }
  }
  if (!slot) await Bun.sleep(400 + Math.random() * 400)
}
process.on('exit', () => rmSync(slot, { recursive: true, force: true }))
process.on('SIGINT', () => process.exit(130))
process.on('SIGTERM', () => process.exit(143))
setTimeout(() => { console.log('ten minutes are up'); process.exit(1) }, 600e3).unref()
const base = args.includes('--base') ? flag('base', '') : await site()

const browser = await chromium.launch({ channel: 'chromium', headless: true, args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'] })
try {
  const page = await browser.newPage({ viewport: { width: w, height: h } })
  page.on('console', (m) => { if (m.text().startsWith('people:')) console.log(m.text()); else if (m.type() === 'error' || (m.type() === 'warning' && !/powerPreference|DevTools/.test(m.text()))) console.log(`[${m.type()}]`, m.text().slice(0, 600)) })
  const crashed = new Promise<never>((_, no) => page.on('pageerror', (e) => { console.log('[crash]', (e.stack ?? e.message).slice(0, 900)); no(new Error('page crashed')) }))
  crashed.catch(() => {})
  page.setDefaultTimeout(180e3)
  const t0 = Date.now()
  await page.goto(`${base}/worlds/_people/?bare&clock=fixed&q=0&lock${flag('query', '') ? `&${flag('query', '')}` : ''}`, { waitUntil: 'commit', timeout: 150e3 })
  await Promise.race([page.waitForFunction(() => (window as any).__stage?.ready, null, { timeout: 150e3 }), crashed])
  console.log(`ready after ${Date.now() - t0} ms`)
  for (const [name, v] of Object.entries(views)) {
    if (only && !new RegExp(only).test(name)) continue
    const [vw, vh] = v.size ?? [w, h]
    await page.setViewportSize({ width: vw, height: vh })
    const ms = await Promise.race([page.evaluate((x) => (window as any).__people.show(x), v), crashed]).catch((e) => { console.log('[skipped]', name, String(e.message).slice(0, 200)); return null })
    if (ms === null) continue
    // the stage's temporal anti-aliasing keeps specks of the last view after a cut; a change of size clears it
    for (const wide of [2, 0]) {
      await page.setViewportSize({ width: vw + wide, height: vh })
      await page.evaluate((n) => (window as any).__people.frames(n), wide ? 3 : 24)
    }
    if (v.burst) {
      await page.evaluate(() => (window as any).__people.play(true))
      for (let i = 0; i < v.burst[0]; i++) { await page.evaluate((n) => (window as any).__people.frames(n), Math.round((v.burst[1] * 60) / v.burst[0])); await page.screenshot({ path: join(out, `${name}-${i}.png`) }) }
      await page.evaluate(() => (window as any).__people.play(false))
    } else await page.screenshot({ path: join(out, `${name}.png`) })
    console.log(name, ms, 'ms')
  }
} finally {
  await browser.close()
}
process.exit(0)
