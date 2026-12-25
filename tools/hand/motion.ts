// bun tools/hand/motion.ts   drives the hand along a mouse-like path at 60 fps and measures how it feels:
// lag behind the target, overshoot, jitter once the target rests, contact error, and the cost of update().
import { chromium } from 'playwright'
import { existsSync, readFileSync } from 'node:fs'
const ws = '/private/tmp/hand-shot.ws', up = await fetch('http://127.0.0.1:5322/worlds/_hand/index.html', { signal: AbortSignal.timeout(15000) }).then((r) => r.ok, () => false)
const browser = (existsSync(ws) && (await chromium.connect(readFileSync(ws, 'utf8'), { timeout: 15000 }).catch(() => null))) || (await chromium.launch({ channel: 'chromium', headless: true, args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'] }))
const page = await browser.newPage({ viewport: { width: 300, height: 200 } })
page.on('pageerror', (e) => console.log('[pageerror]', e.message.slice(0, 800)))
await page.goto(`http://127.0.0.1:${up ? 5322 : 5222}/worlds/_hand/index.html?still`, { timeout: 180000 })
await page.waitForSelector('html[data-ready]', { state: 'attached', timeout: 240000 })
await page.evaluate(() => (window as any).shot({ pose: 'point', table: true, light: 'flat' }))
const out = await page.evaluate(() => {
  const { THREE, bench } = window as any, h = bench.hand, up = new THREE.Vector3(0, 1, 0), at = new THREE.Vector3(), tip = new THREE.Vector3(), report: Record<string, unknown> = {}
  h.elbow = new THREE.Vector3(0.2, 0.12, 0.42)
  // where a mouse would be: still, a fast flick, still, a slow wander, a circle, still. Quantised to pixels, events at an uneven rate.
  const mouse = (t: number) => { let x = -0.1, z = -0.02; if (t > 1) x = -0.1 + 0.24 * Math.min(1, (t - 1) / 0.14); if (t > 2.2 && t < 4.2) { x += 0.05 * Math.sin((t - 2.2) * 2.2); z += 0.04 * Math.sin((t - 2.2) * 3.1) } if (t >= 4.2 && t < 6) { const a = (t - 4.2) * 7; x = 0.05 + 0.07 * Math.cos(a); z = -0.05 + 0.07 * Math.sin(a) } if (t >= 6) { x = 0; z = -0.06 } return [Math.round(x / 0.0004) * 0.0004, Math.round(z / 0.0004) * 0.0004] }
  for (const life of [0, 1]) {
    h.life = life; h.reach(at.set(-0.1, 0, -0.02), up); h.snap()
    const T: number[][] = [], Q: number[][] = []; let held = mouse(0)
    for (let i = 0; i < 480; i++) { const t = i / 60; if (i % 7 !== 3) held = mouse(t); h.reach(at.set(held[0], 0, held[1]), up); h.update(1 / 60); h.tip('index', tip); T.push([tip.x, tip.y, tip.z]); Q.push(h.root.quaternion.toArray()) }
    const jerk = (a: number, b: number) => { let m = 0; for (let i = a + 3; i < b; i++) for (let k = 0; k < 3; k++) m = Math.max(m, Math.abs(T[i][k] - 3 * T[i - 1][k] + 3 * T[i - 2][k] - T[i - 3][k])); return +(m * 1e6).toFixed(1) }
    const span = (a: number, b: number) => +(Math.max(...[0, 1, 2].map((k) => { const v = T.slice(a, b).map((x) => x[k]); return Math.max(...v) - Math.min(...v) })) * 1000).toFixed(3)
    const x = T.map((v) => v[0]), late = x.findIndex((v, i) => i > 60 && v > -0.1 + 0.24 * 0.5) - 60 - 4, turn = Math.max(...Q.slice(1).map((q, i) => { const p = Q[i]; return 2 * Math.acos(Math.min(1, Math.abs(q[0] * p[0] + q[1] * p[1] + q[2] * p[2] + q[3] * p[3]))) * 57.3 * 60 }))
    report[`life ${life}`] = { 'lag at half way, ms': Math.round((late / 60) * 1000), 'overshoot mm': +((Math.max(...x.slice(60, 130)) - 0.14) * 1000).toFixed(2), 'resting drift mm': span(100, 130), 'jerk rest um': jerk(100, 130), 'jerk flick um': jerk(58, 80), 'jerk wander um': jerk(140, 250), 'pad height mm': [Math.min(...T.map((v) => v[1])) * 1000, Math.max(...T.map((v) => v[1])) * 1000].map((v) => +v.toFixed(2)), 'fastest turn deg/s': Math.round(turn), 'settle error mm': +(Math.hypot(T[479][0], T[479][2] + 0.06) * 1000).toFixed(2) }
  }
  const t0 = performance.now(); for (let i = 0; i < 3000; i++) { at.x = Math.sin(i / 20) * 0.1; h.reach(at, up); h.update(1 / 60) } report['update us'] = Math.round((performance.now() - t0) / 3)
  return report
})
console.log(JSON.stringify(out, null, 1)); await page.close(); await browser.close()
