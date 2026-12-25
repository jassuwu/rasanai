// Peels a film with no picture, to tune the numbers: bun worlds/glue/tools/bench.ts
import { fbm } from '../field'
import { cutSheet } from '../sheet'
import { firstPour } from '../pour'
import { makeFilm, TUNE, GAMMA } from '../film'
import { random } from '../../../src/core/feel'

const marks: any = {
  'wrist': [0, 0], 'index-finger-phalanx-proximal': [26.2, -87.5], 'index-finger-phalanx-intermediate': [29.6, -127], 'index-finger-phalanx-distal': [32.8, -149.7],
  'middle-finger-phalanx-proximal': [1.5, -91], 'middle-finger-phalanx-intermediate': [0.3, -134.1], 'middle-finger-phalanx-distal': [1, -160.7],
  'ring-finger-phalanx-proximal': [-20.5, -86.5], 'pinky-finger-phalanx-proximal': [-36.2, -76.5],
}
for (const k in marks) marks[k] = marks[k].map((v: number) => v / 1000)
const t0 = performance.now()
const thick = firstPour(marks, () => true)
const t1 = performance.now()
const s = cutSheet(thick, () => true, random(4))
const t2 = performance.now()
const cpu = process.cpuUsage(); console.log('cpu so far', ((cpu.user + cpu.system) / 1000) | 0, 'verts', s.n, 'faces', s.tri.length / 3, 'pour', (t1 - t0) | 0, 'cut', (t2 - t1) | 0)

for (const k of ['tear', 'kick', 'tau', 'heal', 'quiet', 'slip', 'settle', 'give', 'hand', 'gain', 'damp', 'least'] as const) if (process.env[k]) TUNE[k] = Number(process.env[k])
if (process.env.TEAR) TUNE.tear = Number(process.env.TEAR)
function run(name: string, speed: number, height: (d: number) => number, dirx: number, dirz: number, from: [number, number], seconds = 6) {
  const g = new Float32Array(s.n)
  for (let i = 0; i < s.n; i++) g[i] = GAMMA * Math.exp(fbm(s.uv[i * 2], s.uv[i * 2 + 1], 0.007, 77) * 0.9)
  const film = makeFilm(s, g)
  const p = new Float32Array(s.n * 3), n = new Float32Array(s.n * 3)
  // World here: palm up, x stays, z stays, y up, gently hollow.
  for (let i = 0; i < s.n; i++) { const x = s.uv[i * 2], z = s.uv[i * 2 + 1]; p[i * 3] = -x; p[i * 3 + 1] = 0.02 + 4 * x * x; p[i * 3 + 2] = z; const l = Math.hypot(8 * x, 1); n[i * 3] = 8 * x / l; n[i * 3 + 1] = 1 / l }
  film.lay({ p, n }, (i) => (s.inset[i] < 0.0022 ? 0.0003 : 0))
  film.contact = (x, y, z, _gap, out) => { const h = 0.0201 + 4 * x * x; if (y > h || y < 0.005) return false; out[0] = x; out[1] = h; out[2] = z; out[3] = 0; out[4] = 1; out[5] = 0; return true }
  let v = 0, best = 1e9
  for (let i = 0; i < s.n; i++) { if (film.bonded[i]) continue; const d = Math.hypot(p[i * 3] - from[0], p[i * 3 + 2] - from[1]); if (d < best) { best = d; v = i } }
  film.grab(v)
  const o = [p[v * 3], p[v * 3 + 1], p[v * 3 + 2]]
  const hist: number[] = []
  let strain: number[] = []
  let ms = 0, worst = 0, off = 0, tears = 0, fmax = 0, lag = 0, stretch = 0, nan = false
  const total = film.pieces.reduce((a, q) => a + q.bonds, 0)
  let f = 0
  for (; f < seconds * 60; f++) {
    const d = speed * f / 60
    film.grip.target[0] = o[0] + dirx * d; film.grip.target[1] = o[1] + height(d); film.grip.target[2] = o[2] + dirz * d
    const a = process.cpuUsage()
    film.step(1 / 60, { p, n })
    const u = process.cpuUsage(a), b = (u.user + u.system) / 1000
    ms += b; worst = Math.max(worst, b)
    hist.push(film.breaks.length); off += film.breaks.length; tears += film.tore
    strain.push(film.grip.strain * TUNE.tear)
    fmax = Math.max(fmax, film.grip.force)
    lag = Math.max(lag, Math.hypot(...[0, 1, 2].map((k) => film.grip.target[k] - film.grip.p[k])))
    if (f % 30 === 0) for (let e = 0; e < film.edges; e++) { const a = film.e0[e] * 3, b = film.e1[e] * 3; void a; void b }
    if (!(film.x[0] === film.x[0])) { nan = true; break }
    if (off >= total) break
  }
  const live = hist.slice(hist.findIndex((h) => h > 0)), top = live.slice().sort((a, b) => b - a)
  const burst = top.slice(0, Math.ceil(top.length * 0.2)).reduce((a, b) => a + b, 0) / Math.max(1, off)
  let q = 0
  for (const h of hist) if (h === 0) q++
  const xs = film.x; let far = 0
  for (let i = 0; i < film.n; i++) if (!film.bonded[i]) far = Math.max(far, Math.hypot(xs[i * 3] - film.grip.p[0], xs[i * 3 + 1] - film.grip.p[1], xs[i * 3 + 2] - film.grip.p[2]) / Math.max(0.001, film.geo[i]))
  console.log(name.padEnd(26), `t ${(f / 60).toFixed(1)}s off ${off}/${total} tears ${tears} pieces ${film.pieces.length} F ${fmax.toFixed(2)}N lag ${(lag * 1000).toFixed(0)}mm burst ${(burst * 100) | 0}% quiet ${(q / hist.length * 100) | 0}% peak ${Math.max(...hist)} strain ${[0.5, 0.9, 1].map((k) => strain.slice().sort((a, b) => a - b)[Math.floor((strain.length - 1) * k)].toFixed(1)).join('/')} ms ${(ms / hist.length).toFixed(2)}/${worst.toFixed(1)} over ${far.toFixed(3)} nan ${nan}`)
  if (process.env.HIST) console.log(hist.join(' '))
}
// The pinky side is +x in this world. Pull across, folding back. Pick a few cases per process: bench.ts low 0.03 0.06
const heights: any = { low: (d: number) => 0.006 + Math.min(0.05, d * 0.3), mid: (d: number) => 0.006 + d * 0.7, up: (d: number) => d }
const kind = process.argv[2] ?? 'low'
const until = performance.now() + 30e3
for (const v of process.argv.slice(3).map(Number)) {
  if (performance.now() > until) { console.log('out of time before', kind, v); break }
  const secs = Math.min(Number(process.env.SECS ?? 2.2), 0.2 / v + 0.5)
  if (kind === 'finger') run('finger ' + v, v, heights.low, 0, 1, [-0.031, -0.14], secs)
  else run(kind + ' ' + v, v, heights[kind], kind === 'up' ? 0 : -1, 0, [0.045, -0.06], secs)
}
