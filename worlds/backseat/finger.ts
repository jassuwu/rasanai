import * as THREE from 'three/webgpu'
import { clamp, drift, random } from '@core/feel'

const W = 1024, H = 512
/** How long a line stays as clear as it was drawn, and how long the mist takes to grow back over it. Seconds. */
const CLEAR = 80, OVER = 30
/** What grease keeps: the lines never go all the way, and come back when the glass mists up again. */
const GREASE = 0.42

interface Line { p: number[]; w: number; k: number; at: number }
interface Drop { x: number; y: number; to: number; line: Line; wait: number; n: number }

/** What a finger did to the misted window: once before you fell asleep, and whatever you add. White is mist, black is glass. */
export function finger() {
  const r = random('finger')
  const c = document.createElement('canvas'); c.width = W; c.height = H
  const g = c.getContext('2d')!
  g.fillStyle = '#fff'; g.fillRect(0, 0, W, H)
  g.strokeStyle = '#000'; g.lineCap = g.lineJoin = 'round'
  const rub = (pts: number[][], w: number) => { g.lineWidth = w; g.globalAlpha = 0.9; g.beginPath(); pts.forEach(([x, y], i) => (i ? g.lineTo(x + r.range(-2, 2), y + r.range(-2, 2)) : g.moveTo(x, y))); g.stroke() }
  const arc = (x: number, y: number, R: number, a: number, b: number, n = 26) => Array.from({ length: n + 1 }, (_, i) => { const t = a + ((b - a) * i) / n; return [x + Math.cos(t) * R * 1.06, y + Math.sin(t) * R] })
  // a face
  rub(arc(610, 300, 78, -1.4, 5.0), 17); rub([[584, 278], [585, 292]], 19); rub([[636, 276], [637, 290]], 19); rub(arc(610, 302, 40, 0.35, 2.75), 14)
  // a house with a door
  rub([[250, 400], [250, 300], [320, 240], [392, 302], [392, 402], [246, 402]], 15); rub([[306, 400], [306, 346], [340, 346], [340, 400]], 13)
  // where a wrist wiped
  g.globalAlpha = 0.5; g.filter = 'blur(12px)'; rub([[760, 430], [840, 380], [930, 372]], 80); g.filter = 'none'; g.globalAlpha = 1
  for (let i = 0; i < 8; i++) { const x = r.range(230, 650), y = r.range(400, 420); g.lineWidth = 3; g.globalAlpha = 0.6; g.beginPath(); g.moveTo(x, y); g.lineTo(x + 2, y + r.range(20, 70)); g.stroke() }
  g.globalAlpha = 1
  const before = document.createElement('canvas'); before.width = W; before.height = H
  before.getContext('2d')!.drawImage(c, 0, 0)
  const picture = new THREE.CanvasTexture(c); picture.anisotropy = 8

  // From here on every mark only ever takes mist away, so lines may cross and lie on themselves.
  g.globalCompositeOperation = 'darken'
  const ink = (k: number) => { const v = Math.round(255 * (1 - 0.92 * clamp(k))); g.strokeStyle = g.fillStyle = `rgb(${v},${v},${v})` }
  const lines: Line[] = [], drops: Drop[] = []
  let now = 0, line: Line | null = null, wet = 0, due = 0, dirty = false
  /** One bend of a line, from the middle of one step to the middle of the next. */
  const bend = (l: Line, i: number) => {
    const p = l.p, n = p.length / 2, x = p[i * 2], y = p[i * 2 + 1]
    const ax = i ? (p[i * 2 - 2] + x) / 2 : x, ay = i ? (p[i * 2 - 1] + y) / 2 : y, last = i === n - 1
    g.lineWidth = l.w; g.beginPath(); g.moveTo(ax, ay)
    if (last) g.lineTo(x + 0.01, y); else g.quadraticCurveTo(x, y, (x + p[i * 2 + 2]) / 2, (y + p[i * 2 + 3]) / 2)
    g.stroke(); dirty = true
  }
  const left = (l: Line) => { const age = now - l.at, t = clamp((age - CLEAR) / OVER); return l.k * (1 - (1 - GREASE) * t * t * (3 - 2 * t)) }
  const again = () => {
    g.globalCompositeOperation = 'source-over'; g.drawImage(before, 0, 0); g.globalCompositeOperation = 'darken'
    for (const l of lines) { ink(left(l)); for (let i = 0; i < l.p.length / 2; i++) bend(l, i) }
    dirty = true
  }
  const start = (x: number, y: number, w: number, k = 1) => { const l = { p: [x, y], w, k, at: now }; lines.push(l); if (lines.length > 160) lines.shift(); return l }
  /** A line is wet along its lower edge. Now and then that is enough for one drop. */
  const let_go = (l: Line) => {
    if (drops.length > 2) return
    let at = 0
    for (let i = 1; i < l.p.length / 2; i++) if (l.p[i * 2 + 1] > l.p[at * 2 + 1]) at = i
    const x = l.p[at * 2] + r.range(-4, 4), y = l.p[at * 2 + 1] + l.w * 0.3
    if (y > H - 50) return
    drops.push({ x, y, to: Math.min(H, y + r.range(70, 260)), line: start(x, y, 6.4, 0.85), wait: r.range(0.5, 2.6), n: r.range(0, 90) })
  }
  return {
    picture, drops,
    /** 1 while a hand is at the glass: your breath is there too, and it mists. */
    near: 0,
    /** Seconds since the last line. */
    since: 1e9,
    get drawing() { return !!line },
    down(x: number, y: number) { line = start(x, y, r.range(16, 18.5)); ink(1); bend(line, 0); this.since = 0 },
    move(x: number, y: number) {
      if (!line) return 0
      const p = line.p, n = p.length / 2, far = Math.hypot(x - p[n * 2 - 2], y - p[n * 2 - 1])
      this.since = 0
      if (far < 3) return 0
      p.push(x, y); ink(1); bend(line, n - 1); bend(line, n)
      wet += far
      return far
    },
    up() {
      if (!line) return
      if (wet > 130 && r.chance(0.35 + wet / 900)) { let_go(line); wet = 0 }
      line = null
    },
    dot(x: number, y: number) { const l = start(x, y, r.range(19, 23)); l.p.push(x + r.range(-1, 1), y + r.range(3, 7)); ink(1); bend(l, 0); bend(l, 1); wet += 40; this.since = 0 },
    /** Cold air on a warm pane: everything that was ever drawn on it is there again. */
    again() { for (const l of lines) if (now - l.at > CLEAR) l.at = now - CLEAR; again() },
    /** The mist grows back, the drops run. The picture is only sent when it changed. */
    step(dt: number) {
      now += dt; this.since += dt; due -= dt
      for (let i = drops.length - 1; i >= 0; i--) {
        const d = drops[i]
        if ((d.wait -= dt) > 0) continue
        // It sticks, it thinks, it runs.
        const v = 6 + 95 * Math.pow(clamp(drift(now * 0.9, d.n) * 0.9 + 0.35), 2)
        d.y += v * dt; d.x += drift(d.y * 0.045, d.n + 7) * 7 * dt
        const p = d.line.p
        if (d.y - p[p.length - 1] > 2.5) { p.push(d.x, d.y); ink(0.85); bend(d.line, p.length / 2 - 2); bend(d.line, p.length / 2 - 1) }
        if (d.y > d.to) { ink(0.95); g.beginPath(); g.ellipse(d.x, d.y, 3.4, 4.4, 0, 0, 7); g.fill(); dirty = true; drops.splice(i, 1) }
      }
      if (due < 0) { due = 1.2; if (lines.some((l) => now - l.at > CLEAR && now - l.at < CLEAR + OVER + 2)) again() }
      if (dirty) { dirty = false; picture.needsUpdate = true }
    },
  }
}
export type Finger = ReturnType<typeof finger>
