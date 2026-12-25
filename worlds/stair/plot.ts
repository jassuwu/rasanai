// bun worlds/stair/plot.ts <out.png>: what the head does over a flight, an early floor and a missing one.
import sharp from 'sharp'
import { body, type Hold } from './body.ts'

const [, , file, zoom] = process.argv
const LEN = zoom ? 1.6 : 8.5
const S = zoom ? 3.2 : 1
const run = (name: string, cadence: number, spoil: 'none' | 'early' | 'extra', hold = 0, n = 6) => {
  const holds: Hold[] = []
  let y = 0
  const push = (dy: number, belief?: number) => { y += dy; holds.push({ x: 0, y, z: -holds.length * 0.26, yaw: 0, mat: 'wood', creak: 0.5, half: 0.4, belief }) }
  push(0); push(0)
  for (let i = 0; i < n; i++) push(-0.18)
  if (spoil === 'early') push(0, y - 0.18)
  if (spoil === 'extra') { push(0); push(-0.18, y) }
  push(0); push(0); push(0)
  const b = body(() => holds)
  b.place(1)
  const out: number[][] = []
  const marks: { t: number; s: string }[] = []
  let t = 0
  let next = 0.4
  b.onLand((c) => marks.push({ t, s: `${c.speed.toFixed(2)}${c.surprise ? ' !' + c.surprise.toFixed(2) + ' air ' + c.air.toFixed(3) : ''}` }))
  let release = -1
  while (t < 9.5) {
    if (t >= next && !b.done) { b.press(); if (hold) release = t + hold; else b.release(); next += cadence }
    if (release > 0 && t >= release) { b.release(); release = -1 }
    b.step(1 / 240)
    t += 1 / 240
    out.push([t, b.head.y, b.hip.y, b.feet[0].y, b.feet[1].y, b.hip.ay / 9.81, b.head.ay / 9.81, b.lean, -b.hip.z])
  }
  const wrong = marks.find((m) => m.s.includes('!'))?.t ?? 3.2
  const t0 = zoom ? wrong - 0.6 : 0
  return { name, out: out.filter((p) => p[0] >= t0 && p[0] <= t0 + LEN).map((p) => [p[0] - t0, ...p.slice(1)]), marks: marks.filter((m) => m.t >= t0 && m.t <= t0 + LEN).map((m) => ({ ...m, t: m.t - t0 })), base: zoom ? out.find((p) => p[0] >= wrong)![1] : 0 }
}
const runs = [run('even 0.62', 0.62, 'none'), run('early', 0.6, 'early'), run('extra', 0.6, 'extra'), run('quick 0.42 extra', 0.42, 'extra'), run('held, early', 1.7, 'early', 1.6, 1), run('held, extra', 1.7, 'extra', 1.6, 1)]
const W = 1500, H = 330
const svg: string[] = []
runs.forEach((r, i) => {
  const o = i * H
  const X = (t: number) => (t / LEN) * W
  const Y = (v: number) => o + (zoom ? 120 : 150) - (v - r.base) * 85 * S
  const A = (v: number) => o + 270 - v * 14
  const line = (k: number, f: (v: number) => number, c: string, w = 1.5) => `<polyline fill="none" stroke="${c}" stroke-width="${w}" points="${r.out.map((p) => `${X(p[0]).toFixed(1)},${f(p[k]).toFixed(1)}`).join(' ')}"/>`
  svg.push(`<rect x="0" y="${o}" width="${W}" height="${H - 4}" fill="#fafafa"/>`)
  for (let g = -1; g <= 4; g++) svg.push(`<line x1="0" x2="${W}" y1="${A(g)}" y2="${A(g)}" stroke="#ddd"/><text x="2" y="${A(g) - 1}" font-size="9" fill="#999">${g}g</text>`)
  svg.push(line(3, Y, '#4a7', 1), line(4, Y, '#7a4', 1), line(2, Y, '#99b', 1), line(1, Y, '#c33', 2), line(5, A, '#99b', 1), line(6, A, '#c33', 1.4), line(7, (v) => o + 60 - v * 100, '#a5c', 1))
  svg.push(`<text x="8" y="${o + 16}" font-size="14" font-family="Helvetica">${r.name}</text>`)
  r.marks.forEach((m, j) => svg.push(`<line x1="${X(m.t)}" x2="${X(m.t)}" y1="${o + 20}" y2="${o + H - 8}" stroke="#0002"/><text x="${X(m.t) + 2}" y="${o + 30 + (j % 2) * 11}" font-size="10" fill="#555">${m.s}</text>`))
})
await sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H * runs.length}">${svg.join('')}</svg>`)).png().toFile(file)
