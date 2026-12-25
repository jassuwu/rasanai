// How often does an ordinary person reach the window? Plays the real game with a clumsy hand, many times, no picture.
//   bun worlds/glue/tools/odds.ts mouse|thumb|rough [first seed] [runs]
import { canvas } from './stub'
import * as THREE from 'three/webgpu'
const { hand } = await import('@core/hand'), { pointer } = await import('@core/pointer'), { head } = await import('@core/camera'), { random } = await import('@core/feel')
const { makePalm } = await import('../palm'), { makeGive } = await import('../give'), { makeWet } = await import('../wet')
const { makeStrings } = await import('../strings'), { makeBottle } = await import('../bottle'), { play } = await import('../play'), { setHand, views } = await import('../views')

const { TUNE } = await import('../film')
for (const k in TUNE) if (process.env[k]) (TUNE as any)[k] = Number(process.env[k])
const who = process.argv[2] ?? 'mouse', first = Number(process.argv[3] ?? 1), runs = Number(process.argv[4] ?? 6)
const thumb = who === 'thumb', W = thumb ? 390 : 1280, H = thumb ? 844 : 720
Object.assign(globalThis as any, { innerWidth: W, innerHeight: H })
const left = await hand({ side: 'left', skin: 'brown', sleeve: 'school' }), right = await hand({ side: 'right', skin: 'brown', sleeve: 'school' })
setHand(left)
const palm = makePalm(left)
palm.update(); palm.settle(); palm.land()
const q = new THREE.Vector3()
let whole = 0, big = 0, secs = 0, hands = 0, done = 0
const t0 = performance.now()
for (let run = first; run < first + runs && performance.now() - t0 < 50e3; run++) {
  const r = random('odds' + run), scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(30, W / H, 0.03, 12), give = makeGive()
  const ticks: { f: (dt: number, t: number) => void; o: number }[] = []
  const st: any = { scene, camera, canvas, dt: 1 / 60, time: 0, uTime: { value: 0 }, steer: 1, look() {}, tick(f: any, o = 0) { ticks.push({ f, o }); ticks.sort((a, b) => a.o - b.o); return () => {} } }
  const p = pointer(st), h = head(st, p, { eye: views.palm.eye.clone(), target: views.palm.look.clone(), yaw: 0.06, pitch: 0.04, lean: 0.012, sway: 0.5 })
  const wet = makeWet(palm, new THREE.Texture(), give, (x, z) => palm.facing(x, z) > 0.36), strings = makeStrings(), bottle = makeBottle()
  const world = play({ st, p, h, t: () => null, left, right, palm, give, wet, print: new THREE.Texture(), bottle, strings, sound: null, views })
  st.tick((dt: number, t: number) => { left.update(dt); palm.update(); palm.land(); world.step(dt, t) }, 10)
  const at = { x: 0.5, y: 0.6 }
  const ev = (el: any, n: string) => el.dispatchEvent(new (globalThis as any).PointerEvent(n, { clientX: at.x * W, clientY: at.y * H, pointerType: thumb ? 'touch' : 'mouse' }))
  // FPS=20 is a busy machine, FPS=0 one that cannot make up its mind.
  const fps = Number(process.env.FPS ?? 60)
  let late = 0
  const frame = () => {
    st.dt = Math.min(1 / 20, 1 / (fps || [60, 60, 30, 20, 8][Math.floor(r() * 5)]!)); late += 1 / 60
    // As many frames as there is time for: moves are still counted in sixtieths.
    if (late < st.dt - 1e-6) return
    late -= st.dt; st.time += st.dt
    const a = performance.now(); for (const t of ticks) t.f(st.dt, st.time)
    const ms = performance.now() - a, F = world.film.grip.force
    if (ms > 1500 || !(F < 60)) console.log(`!! ${who} ${run} at ${st.time.toFixed(2)}s: frame ${ms.toFixed(0)} ms, force ${F}, mode ${world.mode}`)
  }
  const wait = (s: number) => { for (let i = Math.round(s * 60); i > 0; i--) frame() }
  const f = world.film, total = f.pieces.reduce((a, b) => a + b.area, 0)
  wait(1)
  let pulls = 0, tears = 0, fmax = 0
  while (world.mode === 'peel' && pulls < 14) {
    pulls++
    // An edge that catches the eye, taken hold of roughly.
    const v: number[] = []
    for (let i = 0; i < f.n; i++) if (!f.bonded[i] && f.rim[i] && f.pieces[f.piece[i]].bonds > 0) v.push(i)
    if (!v.length) break
    let best = -1, top = -1
    for (let k = 0; k < 9; k++) { const i = v[Math.floor(r() * v.length)], lift = (f.x[i * 3 + 1] - 0.03) * 20 + r(); if (lift > top) { top = lift; best = i } }
    const to = (x: number, y: number, s: number) => { const a = { ...at }, n = Math.max(1, Math.round(s * 60)); for (let i = 1; i <= n; i++) { const k = i / n, e = k * k * (3 - 2 * k); at.x = a.x + (x - a.x) * e; at.y = a.y + (y - a.y) * e; ev(globalThis, 'pointermove'); frame() } }
    q.fromArray(f.x, best * 3).project(camera)
    const gx = (q.x + 1) / 2, gy = (1 - q.y) / 2, miss = thumb ? 0.016 : 0.007
    if (thumb) { at.x = gx + r.range(-miss, miss) * H / W; at.y = gy + r.range(-miss, miss) } else to(gx + r.range(-miss, miss) * H / W, gy + r.range(-miss, miss), 0.4)
    ev(canvas, 'pointerdown'); frame()
    // Mostly back over the film, sometimes any old way.
    let cx = 0, cy = 0, n = 0
    for (let i = 0; i < f.n; i++) if (f.bonded[i]) { q.fromArray(f.x, i * 3).project(camera); cx += (q.x + 1) / 2; cy += (1 - q.y) / 2; n++ }
    cx /= n || 1; cy /= n || 1
    let dir = Math.atan2(cy - at.y, (cx - at.x) * W / H) + (r() < 0.75 ? r.range(-0.7, 0.7) : r.range(-Math.PI, Math.PI))
    const slow = who === 'yank' ? r.range(2.5, 5) : who === 'rough' ? r.range(0.5, 1.4) : thumb ? r.range(0.22, 0.6) : r.range(0.1, 0.34), far = thumb ? r.range(0.2, 0.42) : r.range(0.3, 0.7)
    let gone = 0, jerk = 0, pause = 0
    for (let i = 0; i < 60 * 9 && gone < far && world.mode === 'peel'; i++) {
      // Hands speed up, stop to look, and twitch.
      if (jerk <= 0 && r() < (thumb ? 0.004 : 0.003)) jerk = r.range(0.08, 0.2); if (pause <= 0 && r() < 0.004) pause = r.range(0.2, 0.6)
      jerk -= 1 / 60; pause -= 1 / 60
      const s = pause > 0 ? 0 : slow * (jerk > 0 ? r.range(2, 3.5) : 0.75 + 0.5 * Math.sin(i * 0.11 + run)) * Math.min(1, i / 12)
      dir += r.range(-0.05, 0.05)
      at.x += Math.cos(dir) * s / 60 * H / W; at.y += Math.sin(dir) * s / 60; gone += s / 60
      if (at.x < 0.02 || at.x > 0.98 || at.y < 0.02 || at.y > 0.98) break
      ev(globalThis, 'pointermove'); frame()
      tears += f.tore; fmax = Math.max(fmax, f.grip.force)
    }
    for (let i = r.range(6, 24); i > 0 && world.mode === 'peel'; i--) { frame(); tears += f.tore }
    if ((world.mode as string) === 'hold') break
    ev(globalThis, 'pointerup'); wait(0.45)
    for (let k = 0; k < 200 && (world.mode as string) === 'lay'; k++) frame()
  }
  const off = f.pieces.filter((b) => b.bonds === 0).reduce((a, b) => Math.max(a, b.area), 0) / total
  if ((world.mode as string) === 'hold') whole++; if (off > 0.9) big++
  secs += st.time - 1; hands += pulls; done++
  if (!process.env.Q) console.log(`${who} ${run}: ${world.mode} after ${pulls} pulls ${(st.time).toFixed(0)}s, biggest off ${(off * 100).toFixed(0)}%, pieces ${f.pieces.filter((b) => b.count > 25).length}, torn edges ${tears}, F ${fmax.toFixed(1)}`)
}
console.log(`${['tear', 'least', 'tau', 'run'].map((k) => k + ' ' + (TUNE as any)[k]).join(' ')} | ${who.padEnd(5)}: window ${whole}/${done}, whole ${big}/${done}, pulls ${(hands / done).toFixed(1)}, ${(secs / done).toFixed(0)}s each, took ${((performance.now() - t0) / 1000).toFixed(0)}s`)
process.exit(0)
