/**
 * The crossing, with the browser's own prerendering: click a window, arrive in a world, come back. Playwright holds a page in a way
 * that switches prerendering off, so this holds the tab instead, as DevTools does.
 *   bun src/hub/trip.ts <slug> [--size 1440x900] [--dpr 1] [--cold] [--film] [--back] [--base url]
 * --film keeps a strip of pictures of it, --back presses the world's own back link afterwards.
 */
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { chromium } from 'playwright'
import sharp from 'sharp'
import { site } from '../../tools/site.ts'
import { cold, turn } from './turn.ts'

const args = process.argv.slice(2)
const has = (n: string) => args.includes('--' + n)
const flag = (n: string) => { const i = args.indexOf('--' + n); return i < 0 ? undefined : args[i + 1] }
const slug = args[0] ?? 'penpad'
const root = resolve(import.meta.dirname, '../..')
const [w, h] = (flag('size') ?? '1440x900').split('x').map(Number)
const out = join(root, '.shots/hub', flag('out') ?? 'trip-' + slug)
rmSync(out, { recursive: true, force: true })
mkdirSync(out, { recursive: true })
await turn(root)
const base = flag('base') ?? (await site())

async function open(w: number, h: number, dpr = 1, extra: string[] = []) {
  const dir = mkdtempSync(join(tmpdir(), 'hub-'))
  const p = Bun.spawn([chromium.executablePath(), '--headless=new', '--remote-debugging-port=0', `--user-data-dir=${dir}`, '--no-first-run', '--no-default-browser-check', '--disable-extensions', '--disable-background-networking', '--disable-component-update', '--use-mock-keychain', '--password-store=basic', '--force-color-profile=srgb', '--mute-audio', '--autoplay-policy=no-user-gesture-required',
    '--enable-unsafe-webgpu', '--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', `--window-size=${w},${h}`, `--force-device-scale-factor=${dpr}`, ...extra, 'about:blank'], { stderr: 'pipe', stdout: 'ignore' })
  const close = async () => { p.kill(); await p.exited; rmSync(dir, { recursive: true, force: true }) }
  process.on('exit', () => p.kill())
  let url = '', text = ''
  const dec = new TextDecoder()
  const reader = p.stderr.getReader()
  while (!url) { const r = await reader.read(); if (r.done) throw new Error('browser ended: ' + text.slice(-500)); text += dec.decode(r.value); url = text.match(/ws:\/\/\S+/)?.[0] ?? '' }
  ;(async () => { while (!(await reader.read()).done); })()
  const ws = new WebSocket(url)
  await new Promise((r) => (ws.onopen = r))
  let id = 0
  const waiting = new Map<number, [(x: any) => void, (e: any) => void]>()
  const pages = new Map<string, any>()
  const heard: ((s: string, m: string, p: any) => void)[] = []
  ws.onmessage = (e) => {
    const m = JSON.parse(String(e.data))
    if (m.id) { const call = waiting.get(m.id); if (!call) return; const [ok, no] = call; waiting.delete(m.id); m.error ? no(new Error(m.error.message)) : ok(m.result); return }
    if (m.method === 'Target.attachedToTarget') { pages.set(m.params.sessionId, m.params.targetInfo); if (m.params.targetInfo.type === 'page') ready(m.params.sessionId, m.params.targetInfo) }
    if (m.method === 'Target.detachedFromTarget') pages.delete(m.params.sessionId)
    if (m.method === 'Target.targetInfoChanged') for (const [s, t] of pages) if (t.targetId === m.params.targetInfo.targetId) pages.set(s, m.params.targetInfo)
    for (const f of heard) f(m.sessionId, m.method, m.params)
  }
  const send = (method: string, params: any = {}, sessionId?: string) => new Promise<any>((ok, no) => { const id0 = ++id; waiting.set(id, [ok, no]); ws.send(JSON.stringify({ id, method, params, sessionId })); setTimeout(() => { if (waiting.delete(id0)) no(new Error('no answer to ' + method)) }, 20e3) })
  const log: string[] = []
  const scripts: string[] = []
  async function ready(s: string, t: any) {
    // Not one after another: a page that waits for its debugger answers none of these until it is told to go on.
    for (const m of ['Page.enable', 'Runtime.enable', 'Preload.enable']) send(m, {}, s).catch(() => {})
    for (const source of scripts) send('Page.addScriptToEvaluateOnNewDocument', { source }, s).catch(() => {})
    send('Runtime.runIfWaitingForDebugger', {}, s).catch(() => {})
  }
  heard.push((s, m, q) => {
    if (m === 'Preload.prerenderStatusUpdated') log.push(`prerender ${q.status} ${q.prerenderStatus ?? ''}`)
    if (m === 'Runtime.exceptionThrown') log.push('threw ' + (q.exceptionDetails.exception?.description ?? q.exceptionDetails.text).slice(0, 400))
    if (m === 'Runtime.consoleAPICalled' && (q.type === 'error' || q.type === 'warning')) log.push(q.type + ' ' + q.args.map((a: any) => a.value ?? a.description).join(' ').slice(0, 300))
  })
  await send('Target.setDiscoverTargets', { discover: true, filter: [{}] })
  const { targetInfos } = await send('Target.getTargets', { filter: [{ type: 'tab' }] })
  const { sessionId } = await send('Target.attachToTarget', { targetId: targetInfos[0].targetId, flatten: true })
  await send('Target.setAutoAttach', { autoAttach: true, waitForDebuggerOnStart: true, flatten: true, filter: [{ type: 'page' }, { type: 'worker', exclude: true }] }, sessionId)
  await Bun.sleep(300)
  const main = () => { for (const [s, t] of [...pages].reverse()) if (t.type === 'page' && !t.subtype) return s; throw new Error('no page') }
  return {
    log, scripts, heard, main, send, close, pages,
    init: async (source: string) => { scripts.push(source); await send('Page.addScriptToEvaluateOnNewDocument', { source }, main()) },
    go: (url: string) => send('Page.navigate', { url }, main()),
    async js(expression: string, s = main()) { const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }, s); if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text); return r.result.value },
    mouse: (type: string, x: number, y: number, more: any = {}) => send('Input.dispatchMouseEvent', { type, x, y, ...more }, main()),
    async click(x: number, y: number) { for (const type of ['mousePressed', 'mouseReleased']) await send('Input.dispatchMouseEvent', { type, x, y, button: 'left', clickCount: 1 }, main()) },
    async png(path: string) { const r = await send('Page.captureScreenshot', { format: 'png' }, main()); await Bun.write(path, Buffer.from(r.data, 'base64')) },
  }
}

// Runs in every page: when things became visible, and how even the frames were on the way there.
const watch = () => {
  const keep = (k: string, v: unknown) => { try { localStorage.setItem('trip:' + k, JSON.stringify(v)) } catch {} }
  const gaps: number[] = [], early: [number, number][] = []
  let lit = 0
  let last = 0, from = 0
  const beat = (t: number) => { lit ||= document.documentElement?.classList.contains('live') ? t : 0; if (lit && !from && t - last > 34) early.push([Math.round(t - lit), Math.round(t - last)]); if (last && from) gaps.push(Math.round(t - last)); last = t; requestAnimationFrame(beat) }
  requestAnimationFrame(beat)
  // The same for the main thread alone, to tell whether a late frame waited for this page or for the graphics card.
  const pings: number[] = []
  const ch = new MessageChannel()
  let heard = performance.now()
  ch.port1.onmessage = () => { const n = performance.now(); if (from && n - heard > 30) pings.push(Math.round(n - heard)); heard = n; if (from) ch.port2.postMessage(0); else setTimeout(() => ch.port2.postMessage(0), 30) }
  ch.port2.postMessage(0)
  const home = !location.pathname.startsWith('/worlds/')
  addEventListener('click', (e) => { if (home && !from) { from = Date.now(); keep('click', from) } }, true)
  addEventListener('pagehide', () => { if (home) { keep('gone', Date.now()); keep('gaps', gaps); keep('pings', pings); keep('early', early) } else keep('left', Date.now()) })
  addEventListener('pagereveal', (e: any) => keep(home ? 'home' : 'reveal', [Date.now(), !!e.viewTransition]))
  addEventListener('DOMContentLoaded', () => {
    const look = () => {
      if (home ? document.documentElement.classList.contains('live') : document.querySelector('.title.shown')) return keep(home ? 'live' : 'title', Date.now())
      setTimeout(look, 16)
    }
    look()
    const answers = () => { if (document.querySelector<HTMLElement>('.worlds a')?.style.width) keep('answers', Math.round(performance.now())); else setTimeout(answers, 16) }
    if (home) answers()
    const done = () => { if (document.documentElement.classList.contains('ready')) keep('ready', Date.now()); else setTimeout(done, 16) }
    if (!home) done()
  })
}

setTimeout(() => { console.log('BROKE: out of time'); process.exit(124) }, has('film') ? 170e3 : 90e3).unref()
const b = await open(w, h + 200, Number(flag('dpr') ?? 1))
const film: { at: number; data: string }[] = []
let filming = false
b.heard.push((s, m, p) => { if (m === 'Page.screencastFrame') { if (filming) film.push({ at: p.metadata.timestamp * 1000, data: p.data }); b.send('Page.screencastFrameAck', { sessionId: p.sessionId }, s).catch(() => {}) } })
const roll = (s: string) => b.send('Page.startScreencast', { format: 'jpeg', quality: 70, maxWidth: 720, maxHeight: 450, everyNthFrame: 1 }, s).catch(() => {})
/** Every stretch in which the page's main thread had no time for a frame, and who took it. */
async function profile(start: string, ms: number) {
  for (const m of ['Profiler.enable', 'Profiler.start']) await b.send(m, {}, start)
  setTimeout(async () => {
      const { profile } = await b.send('Profiler.stop', {}, start)
      const nodes = new Map<number, any>(profile.nodes.map((n: any) => [n.id, n])), up = new Map<number, number>()
      for (const n of profile.nodes) for (const c of n.children ?? []) up.set(c, n.id)
      let at = profile.startTime
      const line: { t: number; id: number }[] = profile.samples.map((id: number, i: number) => ({ t: (at += profile.timeDeltas[i]), id }))
      const name = (id: number) => { const f = nodes.get(id).callFrame; return `${f.functionName || '?'} ${f.url.split('/').pop()?.split('?')[0]}:${f.lineNumber + 1}` }
      // Every stretch of more than 60 ms without a breath, and who was busy in it.
      let from = 0
      for (let i = 1; i <= line.length; i++) {
        const idle = i === line.length || /^\((idle|program)\)/.test(name(line[i].id))
        if (!idle) continue
        if (i - from > 1 && line[i - 1].t - line[from].t > 60e3) {
          const who = new Map<string, number>()
          for (let j = from + 1; j < i; j++) { const path: string[] = []; for (let n: number | undefined = line[j].id; n && path.length < 40; n = up.get(n)) path.push(name(n)); const k = path.slice(0, 5).join(' < '); who.set(k, (who.get(k) ?? 0) + line[j].t - line[j - 1].t) }
          console.log(`busy ${Math.round((line[i - 1].t - line[from].t) / 1000)} ms at ${Math.round((line[from].t - profile.startTime) / 1000)}:`, [...who].sort((p, q) => q[1] - p[1]).slice(0, 4).map(([k, v]) => `${Math.round(v / 1000)} ${k}`).join(' | '))
        }
        from = i
      }
  }, ms)
}

let failed = ''
try {
  await b.send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: Number(flag('dpr') ?? 1), mobile: false }, b.main()).catch(() => {})
  if (has('cold')) await b.init(`(${cold})(${1 + Math.random()})`)
  await b.init(`(${watch})()`)
  if (has('peek')) await b.init(`{ const c = window.__pipes = { made: 0, done: 0, plain: 0, yields: 0 }; const P = GPUDevice.prototype; const m = P.createRenderPipelineAsync; P.createRenderPipelineAsync = function (d) { c.made++; const r = m.call(this, d); r.then(() => c.done++, () => c.done++); return r }; const q = P.createRenderPipeline; P.createRenderPipeline = function (d) { c.plain++; return q.call(this, d) }; const y = scheduler.yield; scheduler.yield = function () { c.yields++; return y.call(scheduler) } }`)
  await b.go(`${base}/`)
  const until = async (what: string, ms: number) => { const end = Date.now() + ms; while (Date.now() < end) { if (await b.js(what).catch(() => false)) return; await Bun.sleep(40) } throw new Error('never: ' + what) }
  await until("document.documentElement?.classList.contains('live')", 60e3)
  if (has('profile')) profile(b.main(), 2500)
  if (has('film')) { filming = true; roll(b.main()) }
  await Bun.sleep(2600)
  console.log('hub: something to see after', await b.js("Math.round(performance.getEntriesByName('first-contentful-paint')[0]?.startTime)"), 'ms, the street picture is here after', await b.js("Math.round(performance.getEntriesByType('resource').find((r) => /street/.test(r.name))?.responseEnd)"), 'ms, windows answer after', await b.js("localStorage.getItem('trip:answers')"), 'ms, stage', await b.js('JSON.stringify([__stage.boot, __stage.tier])'))
  const [x, y] = await b.js(`(() => { const r = document.querySelector('a[data-slug="${slug}"]').getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2] })()`)
  await b.mouse('mouseMoved', x, y)
  await Bun.sleep(900)
  const said = async (k: string) => JSON.parse((await b.js(`localStorage.getItem('trip:${k}')`)) ?? 'null')
  const size = await b.js('[innerWidth, innerHeight]')
  if (has('film')) { filming = true; roll(b.main()) }
  const start = b.main()
  if (has('peek')) setTimeout(async () => {
    for (let i = 0; i < 40; i++) {
      const p = [...b.pages].find(([, t]) => t.subtype === 'prerender')?.[0]
      const t0 = Date.now()
      if (p) console.log('ahead', await b.js("JSON.stringify([Math.round(performance.now()), window.__stage?.boot, document.visibilityState, window.__pipes])", p).catch(String), Date.now() - t0)
      await Bun.sleep(700)
    }
  }, 300)
  setTimeout(async () => { const p = (await b.send('SystemInfo.getProcessInfo')).processInfo; console.log('processes while crossing:', p.map((q: any) => q.type).join(' ')) }, 1800)
  if (has('profile')) profile(start, 2400)
  await b.click(x, y)
  while (b.main() === start && !(await b.js("location.pathname.startsWith('/worlds/')").catch(() => false))) await Bun.sleep(30)
  if (has('film')) roll(b.main())
  await until("document.documentElement.classList.contains('ready')", 70e3)
  await Bun.sleep(2500)
  const click = await said('click')
  const gaps: number[] = await said('gaps')
  const boot = await b.js('JSON.stringify(__stage.boot)')
  const reveal = await said('reveal')
  const sorted = [...gaps].sort((p, q) => p - q)
  console.log(`${slug}: click to leaving ${(await said('gone')) - click} ms, to the title ${(await said('title')) - click} ms, to a world you can see ${(await said('ready')) - click} ms; melts ${reveal?.[1]}, opened ahead ${Math.round(await b.js("performance.getEntriesByType('navigation')[0].activationStart"))} ms, boot ${boot}`)
  console.log(`crossing: ${gaps.length} frames, middle ${sorted[sorted.length >> 1]} ms, late ones ${gaps.map((g, i) => [i, g]).filter(([, g]) => g > 34).map(([i, g]) => `${g}@${i}`).join(' ') || 'none'}; size ${size} and ${await b.js('[innerWidth, innerHeight]')}`)
  console.log(`late after the lights came on: ${(await said('early')).map(([t, g]: number[]) => `${g}@${t}`).join(' ') || 'none'}`)
  console.log(`main thread held up: ${(await said('pings')).join(' ') || 'never over 30 ms'}`)
  if (has('back')) {
    await b.js("document.querySelector('.back').click()")
    await Bun.sleep(300)
    if (has('film')) setTimeout(() => roll(b.main()), 200)
    await until("location.pathname === '/' && document.documentElement.classList.contains('live')", 60e3)
    await Bun.sleep(60)
    console.log(`back: live again after ${(await said('live')) - (await said('left'))} ms, melts ${(await said('home'))?.[1]}`)
    await Bun.sleep(3400)
  }
  if (has('film') && film.length) {
    // Evenly spaced in time, every third of a second.
    const pick: typeof film = []
    const step = Number(flag('step') ?? 330)
    console.log(`film: ${film.length} frames over ${((film.at(-1)!.at - film[0].at) / 1000).toFixed(1)} s`)
    for (let t = film[0].at; t <= film.at(-1)!.at + step; t += step) pick.push(film.reduce((p, q) => (q.at <= t && q.at > p.at ? q : p), film[0]))
    const cols = 6, tw = 320, th = 200
    const cells = await Promise.all(pick.map(async (f, i) => ({ input: await sharp(Buffer.from(f.data, 'base64')).resize(tw, th, { fit: 'cover' }).composite([{ input: Buffer.from(`<svg width="60" height="16"><text x="3" y="12" font-family="Helvetica" font-size="11" fill="#fff">${((f.at - click) / 1000).toFixed(2)}</text></svg>`), left: 0, top: 0 }]).toBuffer(), left: (i % cols) * tw, top: Math.floor(i / cols) * th })))
    await sharp({ create: { width: cols * tw, height: Math.ceil(pick.length / cols) * th, channels: 3, background: '#400' } }).composite(cells).jpeg({ quality: 88 }).toFile(join(out, 'strip.jpg'))
    mkdirSync(join(out, 'film'))
    film.forEach((f) => writeFileSync(join(out, 'film', String(Math.round(f.at - click)).padStart(6, '0') + '.jpg'), Buffer.from(f.data, 'base64')))
    console.log(join(out, 'strip.jpg'), film.length)
  }
} catch (e: any) { failed = String(e?.stack ?? e).slice(0, 900) }
if (b.log.length) console.log([...new Set(b.log)].slice(0, 14).join('\n'))
await b.close()
if (failed) { console.log('BROKE: ' + failed); process.exit(1) }
process.exit(0)
