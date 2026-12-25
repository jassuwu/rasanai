// bun tools/hand/flick.ts   a 24 cm mouse flick seen frame by frame, then the gpu cost of skin against plain clay
import { chromium } from 'playwright'
import { readFileSync } from 'node:fs'
import sharp from 'sharp'
const b = await chromium.connect(readFileSync('/private/tmp/hand-shot.ws', 'utf8'), { timeout: 15000 }), W = 480, H = 300
const open = async (q: string, w: number, h: number) => { const p = await b.newPage({ viewport: { width: w, height: h } }); p.on('pageerror', (e) => console.log('[pageerror]', e.message.slice(0, 600))); await p.goto(`http://127.0.0.1:5322/worlds/_hand/index.html?still${q}`, { timeout: 180000 }); await p.waitForSelector('html[data-ready]', { state: 'attached', timeout: 240000 }); return p }
const film = async () => {
  const p = await open('', W, H)
  await p.evaluate(() => (window as any).shot({ pose: 'point', table: true, light: 'window', reach: { at: [-0.12, 0, -0.06] }, elbow: [0.16, 0.16, 0.36], cam: [0, 0.42, 0.34], look: [0, 0, 0], fov: 40 }))
  const f: Buffer[] = []
  for (const n of [0, 2, 2, 3, 4, 6, 12, 30]) { await p.evaluate((n) => { const { THREE, bench } = window as any, at = new THREE.Vector3(0.12, 0, -0.06), up = new THREE.Vector3(0, 1, 0); bench.hand.life = 1; for (let i = 0; i < n; i++) { bench.hand.reach(at, up); bench.hand.update(1 / 60) } bench.renderer.render(bench.scene, bench.camera) }, n); await p.waitForTimeout(60); f.push(await p.screenshot()) }
  await sharp({ create: { width: W * 4, height: H * 2, channels: 3, background: '#000' } }).composite(f.map((input, i) => ({ input, left: (i % 4) * W, top: (i >> 2) * H }))).png().toFile(new URL('../../.shots/hand/flick.png', import.meta.url).pathname); await p.close()
}
const cost = async () => {
  const p = await open('', 1440, 900), out: Record<string, number> = {}
  for (const clay of [true, false]) out[clay ? 'clay ms' : 'skin ms'] = await p.evaluate(async (clay) => { const w = window as any, { renderer, scene, camera } = w.bench; await w.shot({ pose: 'open', flip: 180, light: 'raking', clay, cam: [0, 0.2, 0.02], look: [0, 0, -0.07] }); const q = renderer.backend.device.queue; let best = 1e9; for (let i = 0; i < 60; i++) { await q.onSubmittedWorkDone(); const t = performance.now(); for (let k = 0; k < 4; k++) renderer.render(scene, camera); await q.onSubmittedWorkDone(); best = Math.min(best, (performance.now() - t) / 4) } return +best.toFixed(2) }, clay)
  console.log('1440x900, hand filling the frame, best of 60, wall time per frame incl. shadow pass:', JSON.stringify(out)); await p.close()
}
if (process.argv[2] !== 'cost') await film()
await cost(); await b.close(); console.log('done')
