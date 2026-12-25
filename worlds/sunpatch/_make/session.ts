/**
 * One renderer slot, many looks: runs each file waiting in SP_CMD as the body of an async function, then leaves at once.
 */
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import type { Shot } from '../../../tools/shot'
const DIR = process.env.SP_CMD ?? '/tmp/sp/cmd', DONE = process.env.SP_DONE ?? '/tmp/sp/done', PICS = process.env.SP_PICS ?? '/tmp/sp/pics'
export default async (s: Shot) => {
  mkdirSync(PICS, { recursive: true })
  const born = Date.now()
  const seen = new Set<string>()
  const tell = (x: string) => { if (!seen.has(x)) { seen.add(x); s.log('!', x.slice(0, 500)) } }
  s.page.on('pageerror', (e) => tell('threw ' + (e.stack ?? e.message)))
  s.page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') tell(m.type() + ' ' + m.text()) })
  const T = (code: string) => s.eval(`(async()=>{const T=window.__test;return JSON.stringify((await (async()=>{${code.includes('return') ? code : 'return ' + code}})()) ?? null)})()`)
  /** The canvas as it stands after the next frame. Much quicker than a page screenshot on a busy machine. */
  const pic = async (name: string) => {
    const b64 = await s.page.evaluate(() => new Promise<string>((ok) => requestAnimationFrame(() => document.querySelector('canvas')!.toBlob(async (b) => {
      const u = new Uint8Array(await b!.arrayBuffer()); let t = ''; for (let i = 0; i < u.length; i += 32768) t += String.fromCharCode(...u.subarray(i, i + 32768)); ok(btoa(t))
    }, 'image/jpeg', 0.94))))
    writeFileSync(join(PICS, name + '.jpg'), Buffer.from(b64, 'base64'))
  }
  /** Lets scene time run with nothing drawn, then draws a little so that history settles. */
  const skip = async (seconds: number, settle = 0.35) => {
    if (seconds > settle) { await s.eval(`(()=>{const r=__test.st.renderer;r.render=()=>{};})()`); try { await s.wait(seconds - settle) } finally { await s.eval(`delete __test.st.renderer.render`) } }
    await s.wait(settle)
  }
  // The page this run opened with is good for the first look, if it was opened with the same question.
  let fresh = true
  const load = async (query: string, world = 'sunpatch') => {
    seen.clear()
    const u = new URL(s.page.url()); u.pathname = `/worlds/${world}/`; u.search = '?clock=fixed&' + (/\bq=/.test(query) ? '' : 'q=1&') + query
    if (fresh && query.split('&').every((x) => s.page.url().includes(x))) { fresh = false; return }
    fresh = false
    await s.page.goto(u.href, { waitUntil: 'commit' })
    await s.page.waitForFunction(() => (window as any).__stage?.ready, null, { timeout: 90e3 })
  }
  /** By night the main way in is the wait. `now` takes the other one. */
  const lie = async (now = true) => {
    if (now) await s.eval(`document.querySelector('.now')?.click()`)
    await s.begin()
    await s.eval(`(()=>{const r=__test.st.renderer;r.render=()=>{};})()`)
    await s.page.waitForFunction(() => (window as any).__test.me.lying, null, { timeout: 90e3 })
    await s.eval(`document.querySelector('.title').style.display='none'`)
    await skip(1.2)
  }
  while (Date.now() - born < 95e3) {
    const f = existsSync(DIR) ? readdirSync(DIR).filter((x) => x.endsWith('.js')).sort()[0] : undefined
    if (!f) break
    const code = readFileSync(join(DIR, f), 'utf8')
    renameSync(join(DIR, f), join(DONE, f))
    s.log('>', f)
    const t = Date.now()
    try { await new (Object.getPrototypeOf(async () => {}).constructor)('s', 'T', 'load', 'lie', 'pic', 'skip', code)(s, T, load, lie, pic, skip) } catch (e: any) { s.log('broke', String(e?.message ?? e).slice(0, 600)); try { await s.snap('broke') } catch {} }
    s.log('<', f, ((Date.now() - t) / 1000).toFixed(1) + 's')
  }
}
