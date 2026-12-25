/** Listens to sound.ts by itself, with no picture and no GPU: bun worlds/sunpatch/_make/ear.ts <outdir> [scene] */
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { chromium } from 'playwright'
import { site } from '../../../tools/site.ts'
const out = process.argv[2], scene = process.argv[3] ?? 'all'
mkdirSync(out, { recursive: true })
const b = await chromium.launch({ channel: 'chromium', headless: true, args: ['--disable-gpu', '--autoplay-policy=no-user-gesture-required', '--mute-audio'] })
const page = await b.newPage()
page.on('response', (r) => { if (r.status() >= 400) console.log(r.status(), r.url()) }); page.on('pageerror', (e) => console.log('threw', e.message)); page.on('console', (m) => { if (m.type() === 'error') console.log(m.text(), m.location().url) })
await page.goto((await site()) + '/favicon.svg')
const b64 = await page.evaluate(async (scene) => {
  const at = (p: string) => import(/* @vite-ignore */ p)
  const [{ audio }, { sounds }, THREE] = await Promise.all([at('/src/core/audio.ts'), at('/worlds/sunpatch/sound.ts'), at('/node_modules/three/build/three.webgpu.js')])
  const { vigil } = await at('/worlds/sunpatch/sky.ts'), night = scene === 'dawn' ? vigil(Date.UTC(2026, 11, 24, 20, 30), { zone: 'Asia/Kolkata', lat: 22.6, lon: 88.4 }) : null
  await audio.start(0.2)
  const camera = new THREE.PerspectiveCamera(47, 1.6, 0.01, 50); camera.position.set(0.9, 0.082, 2.2); camera.lookAt(-0.3, 0.2, 0.4); camera.updateMatrixWorld()
  const ticks: { f: any }[] = []
  const st: any = { time: 0, dt: 0, camera, tick(f: any) { const e = { f }; ticks.push(e); return () => { const i = ticks.indexOf(e); if (i >= 0) ticks.splice(i, 1) } } }
  const snd = sounds(st)
  snd.sky(night ? night.at(0) : { source: scene === 'night' ? 'lamp' : 'sun', sunAlt: scene === 'night' ? -30 : 30 })
  const d = audio.ctx.createMediaStreamDestination(); audio.master.connect(d)
  const r = new MediaRecorder(d.stream, { audioBitsPerSecond: 256000 }); const parts: Blob[] = []
  r.ondataavailable = (e) => parts.push(e.data); r.start()
  const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z)
  const events: [number, () => void][] = night ? [[4, () => snd.hour(night.seconds)], [4 + night.seconds, () => snd.sky(night.at(1))]] : [[1, () => snd.land('knee')], [1.4, () => snd.land('knee')], [2.1, () => snd.land('hand')], [3.2, () => snd.land('head')], [10, () => snd.hitch(0.8)], [10.7, () => snd.hitch(0.6)], [24, () => { snd.hello(V(2.2, 0, 3.5)); }], [24.8, () => snd.steps(V(2.2, 0, 3.5), V(0.4, 0, 1.4))], [28, () => snd.settle(V(0.5, 0, 1.6))], [29, () => snd.purr(V(0.6, 0.1, 1.7), true)], [33, () => snd.flick(V(0.6, 0.1, 1.7))]]
  let sec = -1, last = performance.now(), breath = 0
  const len = night ? 22 : scene === 'night' ? 20 : 48
  let alt = -90
  await new Promise<void>((done) => {
    const id = setInterval(() => {
      const now = performance.now(), dt = Math.min(0.3, (now - last) / 1000); last = now
      st.time += dt; st.dt = dt
      const t = st.time
      for (const e of [...ticks]) e.f(dt, t)
      while (events.length && t > events[0][0]) events.shift()![1]()
      if (night && t > 4 && t < 4 + night.seconds) { const now = night.at((t - 4) / night.seconds); snd.dawn(now.sunAlt > alt ? now.sunAlt : -90, now.hall); alt = now.sunAlt }
      if (Math.floor(t) !== sec) { sec = Math.floor(t); snd.tick(sec) }
      const br = Math.floor(t / 2.6); if (br !== breath && !night) { breath = br; snd.breath(br % 2 === 1, 0.9) }
      const shut = !night && t > 14 && t < 38 ? 1 : 0, sun = !night && t > 16 && t < 44 ? 0.8 : 0, stroke = t > 34 && t < 38 ? 0.8 : 0
      audio.listen(camera)
      snd.update({ dt, t, gust: Math.max(0, Math.sin(t * 0.5) * 0.5 + 0.3), shut, sun, heat: Math.min(1, Math.max(0, (t - 16) / 14)) * (t < 40 ? 1 : 0.6), effort: !night && t > 10 && t < 11.4 ? 0.7 : 0, stroke, content: t > 34 ? 0.5 : 0, handSpeed: (t > 34 && t < 38) || (!night && t > 6 && t < 7.5) ? 0.35 : 0, onFloor: !night && t < 8, onCat: t > 34 && t < 38, lying: !night && t > 3.2 })
      if (t > len) { clearInterval(id); done() }
    }, 16)
  })
  await new Promise<void>((ok) => { r.onstop = () => ok(); r.stop() })
  const u = new Uint8Array(await new Blob(parts).arrayBuffer()); let s = ''; for (let i = 0; i < u.length; i += 32768) s += String.fromCharCode(...u.subarray(i, i + 32768))
  return btoa(s)
}, scene)
await b.close()
const f = join(out, scene + '.webm')
writeFileSync(f, Buffer.from(b64, 'base64'))
const run = (...a: string[]) => Bun.spawnSync(a).stderr.toString()
run('ffmpeg', '-y', '-loglevel', 'error', '-i', f, '-lavfi', 'showspectrumpic=s=1500x620:legend=1:scale=log:fscale=log:drange=90', join(out, scene + '.png'))
const seg = (n: string, a: number, l: number) => { const r = run('ffmpeg', '-hide_banner', '-ss', String(a), '-t', String(l), '-i', f, '-af', 'ebur128=peak=true', '-f', 'null', '-'); const s = r.split('Summary:')[1] ?? ''; console.log(n.padEnd(12), 'I', /I:\s+(\S+)/.exec(s)?.[1], 'peak', /Peak:\s+(\S+)/.exec(s)?.[1]) }
if (scene === 'night') seg('night', 5, 8)
else if (scene === 'dawn') for (const [n, a, l] of [['night', 0.5, 3.4], ['going by', 4, 4], ['first birds', 8, 3.5], ['morning', 12, 8]] as [string, number, number][]) seg(n, a, l)
else for (const [n, a, l] of [['fall', 0.8, 3], ['room', 4.5, 5], ['shuffle', 10, 2], ['shut shade', 14, 2], ['shut sun', 17, 6], ['steps', 24, 4], ['purr', 30, 3.8], ['stroke', 34.5, 3.4], ['open', 39, 5]] as [string, number, number][]) seg(n, a, l)
process.exit(0)
