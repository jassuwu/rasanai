import { mkdirSync, readdirSync, renameSync, rmSync } from 'node:fs'
import { join, resolve } from 'node:path'
import sharp from 'sharp'
import type { Hub } from './shoot.ts'

const dressed = (s: Hub) => s.page.waitForFunction(() => (window as any).__hub?.dressed, null, { timeout: 40e3 })

const SPARE = 1.35

export default {
  /** The street with nobody home, which the page shows until the live one takes over. Again after any change to how the block looks. */
  async still(s) {
    for (const [name, w, h, dpr, phone] of [['street', 1920, 1080, 1.5, false], ['street-tall', 390, 844, 2.5, true]] as const) {
      // The wide one has sky and road to spare, for screens that are nearly square. The numbers are in index.html as well.
      const q = await s.tab(w, h, dpr, phone)
      await q.page.goto(`${s.base}/?still=${SPARE}&q=0&clock=fixed`, { waitUntil: 'commit' })
      await q.ready(); await dressed(q); await q.wait(0.9)
      await q.page.addStyleTag({ content: 'main, .still { visibility: hidden }' })
      const shot = await q.snap(name)
      await sharp(shot).webp({ quality: 80, effort: 6 }).toFile(resolve(import.meta.dirname, '../../public/hub', name + '.webp'))
      await q.close()
    }
  },
  /** What shows when somebody sends the link: --size 1200x630, then public/hub/card.jpg. */
  async card(s) { await dressed(s); await s.wait(14); await s.snap('card') },
  async first(s) { await dressed(s); await s.wait(1.2); await s.snap('rest'); await s.move(0.32, 0.42); await s.wait(1.6); await s.snap('left') },
  async trip(s) {
    await dressed(s); await s.move(0.32, 0.42); await s.wait(1.2)
    await s.page.evaluate(() => { const h = (window as any).__hub; h.v.hold = 0; h.v.fly(h.list.find((r: any) => r.world.slug === 'powercut'), false, 2.5) })
    for (const k of [0.3, 0.5, 0.66, 0.8, 0.9, 1]) { await s.page.evaluate((k) => { (window as any).__hub.v.hold = k }, k); await s.wait(0.25); await s.snap('go-' + k) }
  },
  /** Turns at the renderer are rare, so one turn does many things: every 1.ts, 2.ts ... in .shots/hub/cmd, then it ends. */
  async round(s) {
    const dir = resolve(import.meta.dirname, '../../.shots/hub/cmd')
    mkdirSync(dir, { recursive: true })
    const start = (q: Hub, query = 'now=1', hash = '') => q.page.goto(`${s.base}/?${query}&q=1${/real/.test(query) ? '' : '&clock=fixed'}${hash ? '#' + hash : ''}`, { waitUntil: 'commit' })
    /** A fresh tab, opened on the block and furnished. */
    const open = async (w: number, h: number, dpr = 1, phone = false, query = 'now=1', hash = '') => { const q = await s.tab(w, h, dpr, phone); await start(q, query, hash); await q.ready(); await dressed(q); return q }
    for (const next of readdirSync(dir).filter((f) => /^\d+\.ts$/.test(f)).sort((a, b) => parseInt(a) - parseInt(b))) {
      const running = join(dir, next.replace('.ts', '.run-' + Date.now() + '.ts'))
      renameSync(join(dir, next), running)
      const at = Date.now()
      try { await (await import(running)).default({ ...s, start, open }); console.log(`DONE ${next} ${((Date.now() - at) / 1000).toFixed(0)}s`) } catch (e: any) { console.log(`FAILED ${next} ${String(e?.message ?? e).slice(0, 400)}`) }
      rmSync(running, { force: true })
    }
  },
  async back(s) { await s.page.waitForFunction(() => (window as any).__stage.time > 0.4); for (const k of [0.1, 0.6, 0.6, 0.7, 1.5]) { await s.wait(k); await s.snap('back') } },
  async look(s) { await s.wait(4); await s.move(0.3, 0.45); await s.wait(3); await s.snap('left'); await s.move(0.72, 0.5); await s.wait(3); await s.snap('right') },
  async cost(s) {
    s.log(JSON.stringify(await s.page.evaluate(() => (window as any).__hub.marks)))
    await dressed(s)
    s.log('gpu ms', await s.page.evaluate(() => (window as any).__stage.gpu(40)), await s.page.evaluate(() => (window as any).__hub.st.renderer.info.render))
    await s.snap('cost')
  },
  async phone(s) {
    s.log(JSON.stringify(await s.page.evaluate(() => (window as any).__hub.marks)))
    await dressed(s); await s.wait(0.6); await s.snap('top')
    for (const k of [0.25, 0.5, 0.75, 1]) { await s.page.evaluate((k) => scrollTo(0, k * (document.documentElement.scrollHeight - innerHeight)), k); await s.wait(0.8); await s.snap('floor-' + k) }
  },
  async plain(s) { await s.page.waitForSelector('html.plain', { state: 'attached' }); await Bun.sleep(400); await s.snap('top'); for (const k of [0.3, 0.7]) { await s.page.evaluate((k) => scrollTo({ top: k * document.documentElement.scrollHeight, behavior: 'instant' }), k); await Bun.sleep(500); await s.snap('at-' + k) } },
} as Record<string, (s: Hub) => Promise<void>>
