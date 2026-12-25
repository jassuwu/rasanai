import * as THREE from 'three/webgpu'
import { random } from '@core/feel'

/** Patterns nobody sells as a texture: lace, wallpaper, a rug. Drawn once, at load. */

type Ctx = CanvasRenderingContext2D
function paper(w: number, h: number): [HTMLCanvasElement, Ctx] {
  const c = document.createElement('canvas')
  c.width = w; c.height = h
  return [c, c.getContext('2d')!]
}
function asTexture(c: HTMLCanvasElement, colour: boolean, wrap = true) {
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = colour ? THREE.SRGBColorSpace : THREE.NoColorSpace
  if (wrap) t.wrapS = t.wrapT = THREE.RepeatWrapping
  t.anisotropy = 8
  return t
}

// ---------- lace ----------

function petal(g: Ctx, x: number, y: number, a: number, l: number, w: number) {
  g.save(); g.translate(x, y); g.rotate(a)
  g.beginPath(); g.moveTo(0, 0); g.bezierCurveTo(w, -l * 0.3, w * 0.9, -l * 0.95, 0, -l); g.bezierCurveTo(-w * 0.9, -l * 0.95, -w, -l * 0.3, 0, 0); g.closePath()
  g.restore()
}
function rose(g: Ctx, x: number, y: number, r: number, seed: number, dense: string, thin: string) {
  const n = 7
  for (let ring = 0; ring < 2; ring++) for (let i = 0; i < n; i++) {
    const a = ((i + ring * 0.5) / n) * Math.PI * 2 + seed
    petal(g, x, y, a, r * (1 - ring * 0.36), r * (0.36 - ring * 0.08))
    g.fillStyle = ring ? dense : thin; g.fill()
    g.lineWidth = r * 0.055; g.strokeStyle = dense; g.stroke()
  }
  g.beginPath(); g.arc(x, y, r * 0.16, 0, 7); g.fillStyle = '#000'; g.fill(); g.lineWidth = r * 0.08; g.strokeStyle = dense; g.stroke()
}
function spray(g: Ctx, x: number, y: number, s: number, flip: number, dense: string, thin: string) {
  g.lineCap = 'round'
  g.lineWidth = s * 0.05; g.strokeStyle = dense
  g.beginPath(); g.moveTo(x, y); g.bezierCurveTo(x + flip * s * 0.5, y - s * 0.2, x + flip * s * 0.8, y - s * 0.9, x + flip * s * 0.35, y - s * 1.5); g.stroke()
  for (let i = 0; i < 6; i++) {
    const k = (i + 1) / 7, px = x + flip * s * (0.95 * Math.sin(k * 2.4)) * 0.72, py = y - s * 1.5 * k
    petal(g, px, py, flip * (0.9 + (i % 2) * -1.9), s * 0.36, s * 0.11)
    g.fillStyle = i % 3 ? thin : dense; g.fill(); g.lineWidth = s * 0.025; g.stroke()
  }
  for (let i = 0; i < 4; i++) { g.beginPath(); g.arc(x + flip * s * (0.2 + i * 0.08), y - s * (1.6 + i * 0.1), s * (0.06 - i * 0.008), 0, 7); g.fillStyle = dense; g.fill() }
}

/** One repeat of a lace curtain, 0.36 m square. White is thread, black is air. */
function laceTile(size: number) {
  const [c, g] = paper(size, size)
  g.fillStyle = '#000'; g.fillRect(0, 0, size, size)
  // the net it is worked on: a small hexagonal mesh
  g.strokeStyle = 'rgba(255,255,255,.62)'; g.lineWidth = size * 0.0021
  const n = 64, s = size / n
  g.beginPath()
  for (let j = -1; j <= n; j++) for (let i = -1; i <= n; i++) {
    const x = (i + (j & 1) * 0.5) * s, y = j * s
    g.moveTo(x, y); g.lineTo(x, y + s * 0.5); g.lineTo(x + s * 0.5, y + s); g.moveTo(x, y + s * 0.5); g.lineTo(x - s * 0.5, y + s)
  }
  g.stroke()
  const dense = 'rgba(255,255,255,.95)', thin = 'rgba(255,255,255,.55)'
  const at = (f: (x: number, y: number) => void, x: number, y: number) => { for (const dx of [-1, 0, 1]) for (const dy of [-1, 0, 1]) f((x + dx) * size, (y + dy) * size) }
  at((x, y) => { spray(g, x, y, size * 0.17, 1, dense, thin); spray(g, x, y, size * 0.17, -1, dense, thin) }, 0.5, 0.62)
  at((x, y) => rose(g, x, y, size * 0.155, 0.2, dense, thin), 0.5, 0.66)
  at((x, y) => rose(g, x, y, size * 0.085, 0.9, dense, thin), 0, 0.16)
  at((x, y) => { for (let i = 0; i < 9; i++) { const a = (i / 9) * 6.283; g.beginPath(); g.arc(x + Math.cos(a) * size * 0.125, y + Math.sin(a) * size * 0.125, size * 0.011, 0, 7); g.fillStyle = dense; g.fill() } }, 0, 0.16)
  at((x, y) => { for (let i = 0; i < 5; i++) { petal(g, x, y, (i / 5) * 6.283, size * 0.045, size * 0.016); g.fillStyle = dense; g.fill() } }, 0.0, 0.66)
  return c
}

let tile: HTMLCanvasElement | null = null
const lace = () => (tile ??= laceTile(1024))
export const LACE = 0.36
export function laceTexture() { return asTexture(lace(), false) }

/**
 * What the sun has to get through before it reaches the sofa: a sash window, two lace curtains not quite drawn, all
 * softened by the width of the sun. 2 m square; x from 0.7, y from 0.4 on the window wall.
 */
export const GOBO = { x: 0.7, y: 0.4, size: 2 }
export function goboTexture() {
  const n = 1024, m = n / GOBO.size
  const [c, g] = paper(n, n)
  const X = (x: number) => (x - GOBO.x) * m, Y = (y: number) => n - (y - GOBO.y) * m
  g.fillStyle = '#000'; g.fillRect(0, 0, n, n)
  g.fillStyle = '#fff'; g.fillRect(X(0.92), Y(2.2), 1.56 * m, 1.52 * m)
  // The curtain, as shadow. The sun is low, so on the seat everything lands nearly three times as long as it is: the
  // flowers are worked squat to land round, and only as outlines, since net and thin cloth let half the light by.
  const [k, q] = paper(n, n)
  q.fillStyle = '#e9e9e9'; q.fillRect(0, 0, n, n)
  q.lineJoin = q.lineCap = 'round'
  const loop = (cx: number, cy: number, a: number, out: number, l: number, w: number, fill: number, line: number) => {
    q.beginPath()
    for (let i = 0; i <= 20; i++) {
      const t = (i / 20) * 6.2832, u = out + Math.cos(t) * l, v = Math.sin(t) * w
      q.lineTo(X(cx + u * Math.cos(a) - v * Math.sin(a)), Y(cy + (u * Math.sin(a) + v * Math.cos(a)) * SQUAT))
    }
    if (fill) { q.fillStyle = `rgba(0,0,0,${fill})`; q.fill() }
    if (line) { q.lineWidth = line * m; q.strokeStyle = 'rgba(0,0,0,.6)'; q.stroke() }
  }
  const SQUAT = 0.46, PX = 0.2, PY = 0.105
  for (let j = 0; j * PY < 1.7; j++) for (let i = -1; i * PX < 1.9; i++) {
    const cx = 0.76 + (i + (j & 1) * 0.5) * PX, cy = 0.6 + j * PY, turn = (i * 2 + j) * 0.5
    for (let e = 0; e < 6; e++) loop(cx, cy, turn + (e / 6) * 6.2832, 0.039, 0.021, 0.0135, 0.16, 0.0042)
    loop(cx, cy, 0, 0, 0.011, 0.011, 0.5, 0)
    // a vine to the next one, with a leaf either side
    q.beginPath(); q.lineWidth = 0.0034 * m; q.strokeStyle = 'rgba(0,0,0,.5)'
    for (let e = 0; e <= 12; e++) { const t = e / 12; q.lineTo(X(cx + 0.062 + t * (PX - 0.124)), Y(cy + Math.sin(t * 6.2832) * 0.011)) }
    q.stroke()
    loop(cx + PX * 0.5 - 0.014, cy + 0.0135, 1.1, 0, 0.017, 0.0075, 0.42, 0); loop(cx + PX * 0.5 + 0.014, cy - 0.0135, 1.1, 0, 0.017, 0.0075, 0.42, 0)
  }
  // folds hang closer together in places
  for (let i = 0; i < 46; i++) {
    const r = random(i + 5), x = r() * n, w = (0.008 + r() * 0.03) * m
    const h = q.createLinearGradient(x - w, 0, x + w, 0)
    h.addColorStop(0, 'rgba(0,0,0,0)'); h.addColorStop(0.5, `rgba(0,0,0,${0.12 + r() * 0.3})`); h.addColorStop(1, 'rgba(0,0,0,0)')
    q.fillStyle = h; q.fillRect(x - w, 0, w * 2, n)
  }
  // where the two halves do not meet, and the short bit under the scallops
  q.fillStyle = '#fff'
  q.beginPath(); q.moveTo(X(1.52), 0); q.lineTo(X(1.6), 0); q.bezierCurveTo(X(1.61), Y(1.5), X(1.6), Y(1.1), X(1.665), Y(0.6)); q.lineTo(X(1.49), Y(0.6)); q.bezierCurveTo(X(1.535), Y(1.1), X(1.525), Y(1.5), X(1.52), 0); q.fill()
  g.globalCompositeOperation = 'multiply'
  g.drawImage(k, 0, 0)
  g.globalCompositeOperation = 'source-over'
  g.fillStyle = '#000'
  g.fillRect(X(1.675), 0, 0.045 * m, n); g.fillRect(0, Y(1.62), n, 0.04 * m)
  const [b, w] = paper(n, n)
  w.filter = `blur(${0.0042 * m}px)`
  w.drawImage(c, 0, 0)
  const t = asTexture(b, false, false)
  t.anisotropy = 1
  return t
}

// ---------- wallpaper ----------

/** Metres of wall on one sheet: four repeats across, and the whole height, so that the ageing can be drawn on. */
export const WALLPAPER = { w: 2.12, h: 2.7 }
export function wallpaperTexture() {
  const n = 1024, [c, g] = paper(n, n), r = random('wallpaper')
  g.fillStyle = '#b79d73'; g.fillRect(0, 0, n, n)
  // woven stripe
  for (let i = 0; i < 4; i++) { g.fillStyle = 'rgba(214,190,146,.5)'; g.fillRect(((i + 0.5) / 4) * n - n * 0.055, 0, n * 0.11, n) }
  for (let i = 0; i < 8; i++) { g.fillStyle = 'rgba(122,92,58,.38)'; g.fillRect((i / 8 + 1 / 16) * n - n * 0.0565 + (i % 2) * n * 0.113 - (i % 2) * n * 0.125, 0, n * 0.003, n) }
  const leaf = (x: number, y: number, a: number, l: number, f: string) => { petal(g, x, y, a, l, l * 0.3); g.fillStyle = f; g.fill() }
  const bunch = (x: number, y: number, k: number) => {
    g.lineWidth = n * 0.0032; g.strokeStyle = 'rgba(92,98,58,.75)'
    g.beginPath(); g.moveTo(x - k * n * 0.05, y + n * 0.13); g.bezierCurveTo(x + k * n * 0.03, y + n * 0.07, x - k * n * 0.03, y + n * 0.02, x, y); g.stroke()
    for (let i = 0; i < 7; i++) leaf(x + k * (r() - 0.5) * n * 0.05, y + (i / 7) * n * 0.12, (i % 2 ? 1 : -1) * (1 + r() * 0.5), n * (0.032 + r() * 0.018), i % 3 ? 'rgba(104,110,66,.7)' : 'rgba(134,132,84,.65)')
    for (const [dx, dy, s] of [[0, 0, 1], [-0.034, 0.036, 0.72], [0.036, 0.03, 0.66]]) {
      const cx = x + dx * n * k, cy = y + dy * n, R = n * 0.03 * s
      for (let ring = 0; ring < 3; ring++) for (let i = 0; i < 6 - ring; i++) {
        petal(g, cx, cy, (i / (6 - ring)) * 6.283 + ring, R * (1 - ring * 0.26), R * (0.42 - ring * 0.07))
        g.fillStyle = ['rgba(172,98,84,.75)', 'rgba(192,122,102,.8)', 'rgba(140,66,58,.8)'][ring]; g.fill()
      }
    }
  }
  const spots: [number, number, number][] = [[0.125, 0.12, 1], [0.375, 0.62, -1], [0.625, 0.12, -1], [0.875, 0.62, 1]]
  for (const [x, y, k] of spots) for (const dy of [-1, 0, 1]) bunch(x * n, (y + dy) * n, k)
  for (let i = 0; i < 9000; i++) { g.fillStyle = `rgba(${r() < 0.5 ? '70,48,24' : '236,214,170'},${r() * 0.07})`; g.fillRect(r() * n, r() * n, 1 + r() * 3, 1 + r() * 5) }
  const W = 2048, H = Math.round((W * WALLPAPER.h) / WALLPAPER.w), [sheet, s] = paper(W, H), roll = W / 4
  for (let x = 0; x < W; x += roll) for (let y = H - roll; y > -roll; y -= roll) s.drawImage(c, x, y, roll, roll)
  // thirty summers of this same sun, not evenly
  s.fillStyle = 'rgba(205,188,155,.2)'; s.fillRect(0, 0, W, H)
  const patch = (x: number, y: number, a: number, b: number, colour: string, k: number) => {
    for (const dx of [-W, 0, W]) {
      s.save(); s.translate(x + dx, y); s.scale(a, b)
      const f = s.createRadialGradient(0, 0, 0, 0, 0, 1); f.addColorStop(0, `rgba(${colour},${k})`); f.addColorStop(0.5, `rgba(${colour},${k * 0.45})`); f.addColorStop(1, `rgba(${colour},0)`)
      s.fillStyle = f; s.fillRect(-1, -1, 2, 2); s.restore()
    }
  }
  for (let i = 0; i < 26; i++) patch(r() * W, r() * H, (0.12 + r() * 0.24) * W, (0.12 + r() * 0.24) * W, i % 2 ? '205,188,155' : '122,96,62', 0.14)
  // and the height where heads have leaned
  for (let i = 0; i < 9; i++) patch(((i + r() * 0.6) / 9) * W, H * (1 - (1.06 + r() * 0.1) / WALLPAPER.h), W * 0.11, H * 0.075, '70,50,28', 0.1 + r() * 0.1)
  return asTexture(sheet, true)
}

// ---------- rug ----------

export function rugTexture() {
  const w = 1536, h = 1024, [c, g] = paper(w, h), r = random('rug')
  const wine = '#5d1f1c', ink = '#1c2438', cream = '#b59f78', rust = '#8c4628', moss = '#4d5236'
  g.fillStyle = ink; g.fillRect(0, 0, w, h)
  const band = (m: number, t: number, f: string) => { g.fillStyle = f; g.fillRect(m, m, w - 2 * m, t); g.fillRect(m, h - m - t, w - 2 * m, t); g.fillRect(m, m, t, h - 2 * m); g.fillRect(w - m - t, m, t, h - 2 * m) }
  band(0, 16, wine); band(22, 8, cream); band(36, 90, rust); band(132, 8, cream); band(144, 18, ink); band(168, 6, cream)
  g.fillStyle = wine; g.fillRect(178, 178, w - 356, h - 356)
  const bloom = (x: number, y: number, s: number, a: string, b: string, n = 8) => { for (let i = 0; i < n; i++) { petal(g, x, y, (i / n) * 6.283, s, s * 0.32); g.fillStyle = i % 2 ? a : b; g.fill() } g.beginPath(); g.arc(x, y, s * 0.24, 0, 7); g.fillStyle = cream; g.fill() }
  for (let i = 0; i < 21; i++) { const x = 80 + (i / 20) * (w - 160); bloom(x, 81, 26, i % 2 ? cream : ink, i % 2 ? wine : moss); bloom(x, h - 81, 26, i % 2 ? cream : ink, i % 2 ? wine : moss) }
  for (let i = 1; i < 13; i++) { const y = 80 + (i / 13) * (h - 160); bloom(81, y, 26, i % 2 ? cream : ink, i % 2 ? wine : moss); bloom(w - 81, y, 26, i % 2 ? cream : ink, i % 2 ? wine : moss) }
  for (let i = 0; i < 80; i++) bloom(200 + r() * (w - 400), 200 + r() * (h - 400), 9 + r() * 13, [cream, rust, moss][i % 3], ink, 6)
  for (let k = 5; k > 0; k--) { g.save(); g.translate(w / 2, h / 2); g.scale(1.5, 1); g.beginPath(); for (let i = 0; i <= 64; i++) { const a = (i / 64) * 6.283, R = k * 48 * (1 + 0.09 * Math.cos(a * 16)); g.lineTo(Math.cos(a) * R, Math.sin(a) * R) } g.fillStyle = [cream, ink, rust, cream, moss, ink][k]; g.fill(); g.restore() }
  bloom(w / 2, h / 2, 60, wine, cream, 12)
  // knots, and thirty years of feet
  const d = g.getImageData(0, 0, w, h), p = d.data
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = (y * w + x) * 4, k = 0.72 + r() * 0.34 + ((x % 4 === 0 ? -0.12 : 0) + (y % 4 === 0 ? -0.1 : 0)) + Math.sin(y * 0.031 + Math.sin(x * 0.004) * 2) * 0.05
    const wear = Math.exp(-(((y - h * 0.4) / (h * 0.2)) ** 2)) * 0.2
    for (let q = 0; q < 3; q++) p[i + q] = Math.min(255, (p[i + q] * (1 - wear) + [150, 128, 98][q] * wear) * k)
  }
  g.putImageData(d, 0, 0)
  return asTexture(c, true, false)
}

/** A round doily in number ten cotton: trebles, netting, sixteen pineapples and a picot edge. Brightness is how far the thread stands up. */
export function doilyTexture(size = 2048) {
  const [c, g] = paper(size, size), m = size / 2, T = size * 0.0031
  g.fillStyle = '#000'; g.fillRect(0, 0, size, size)
  g.translate(m, m); g.lineCap = 'round'; g.lineJoin = 'round'
  const r = random('doily')
  // every thread is laid twice, a dim wide one and a bright thin one, so that it comes out round
  const jobs: { w: number; f: () => void }[] = []
  const thread = (w: number, f: () => void) => jobs.push({ w: w * T, f })
  const xy = (R: number, a: number): [number, number] => [Math.cos(a) * R * size, Math.sin(a) * R * size]
  const ring = (R: number, w = 1.2) => thread(w, () => { g.arc(0, 0, R * size, 0, 7) })
  /** A round of trebles: posts side by side, and the chain that ties their tops. */
  const trebles = (a: number, b: number, n: number, w = 1.05) => {
    for (let i = 0; i < n; i++) { const t = ((i + (r() - 0.5) * 0.25) / n) * 6.2832, k = (r() - 0.5) * 0.004; thread(w * (0.85 + r() * 0.3), () => { g.moveTo(...xy(a, t)); g.lineTo(...xy(b, t + k)) }) }
    ring(b, 1.25)
  }
  /** Netting: loops of chain, each hung from the middle of the one before. */
  const net = (a: number, b: number, rows: number, n: number) => {
    const h = (b - a) / rows
    for (let j = 0; j < rows; j++) for (let i = 0; i < n; i++) {
      const o = (j % 2) / 2, t0 = ((i + o) / n) * 6.2832, t1 = ((i + 1 + o) / n) * 6.2832, R = a + j * h
      thread(0.8, () => { g.moveTo(...xy(R, t0)); g.quadraticCurveTo(...xy(R + h * 2, (t0 + t1) / 2), ...xy(R, t1)) })
    }
  }
  ring(0.012, 1.4); trebles(0.012, 0.036, 16, 1.2); trebles(0.036, 0.055, 32)
  net(0.056, 0.098, 3, 24); trebles(0.1, 0.116, 88); trebles(0.116, 0.13, 100)
  // twelve leaves, solid, standing in netting
  net(0.131, 0.205, 5, 36)
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * 6.2832
    for (let k = -5; k <= 5; k++) thread(1.25, () => { const q = k / 5; g.moveTo(...xy(0.133, a)); g.quadraticCurveTo(...xy(0.166, a + q * 0.17), ...xy(0.2, a)) })
  }
  trebles(0.206, 0.221, 170); ring(0.226, 1); trebles(0.23, 0.244, 180)
  net(0.245, 0.352, 7, 64)
  for (let i = 0; i < 16; i++) {
    // a pineapple: a fan of loops that narrows to one, inside two solid walls
    const a = (i / 16) * 6.2832 + 0.05
    for (const s of [-1, 1]) for (const o of [0, 0.012, 0.024]) thread(1.25, () => { g.moveTo(...xy(0.246, a + s * (0.02 + o * 2))); g.bezierCurveTo(...xy(0.275, a + s * (0.17 + o)), ...xy(0.315, a + s * (0.13 + o)), ...xy(0.35, a + s * o * 0.8)) })
    for (let k = 0; k < 7; k++) for (let j = 0; j < 7 - k; j++) thread(1.1, () => { const q = (j - (6 - k) / 2) * 0.03; g.arc(...xy(0.264 + k * 0.0112, a + q), size * 0.0042, a + q - 1.9, a + q + 1.9) })
  }
  trebles(0.354, 0.37, 260); trebles(0.37, 0.386, 270)
  for (let i = 0; i < 36; i++) {
    const a = (i / 36) * 6.2832, [x, y] = xy(0.402, a)
    for (let k = 0; k < 13; k++) { const t = a - 1.75 + (k / 12) * 3.5; thread(1.05, () => { g.moveTo(x + Math.cos(t) * size * 0.008, y + Math.sin(t) * size * 0.008); g.lineTo(x + Math.cos(t) * size * 0.032, y + Math.sin(t) * size * 0.032) }) }
    thread(1.3, () => { g.arc(x, y, size * 0.0335, a - 1.8, a + 1.8) })
    for (let k = -2; k <= 2; k++) { const t = a + k * 0.62; thread(0.9, () => { g.arc(x + Math.cos(t) * size * 0.04, y + Math.sin(t) * size * 0.04, size * 0.0052, 0, 7) }) }
  }
  for (const [k, tone] of [[1, '#8a8a8a'], [0.62, '#c4c4c4'], [0.3, '#fff']] as const) {
    g.strokeStyle = tone
    for (const j of jobs) { g.lineWidth = Math.max(1, j.w * k * 1.12); g.beginPath(); j.f(); g.stroke() }
  }
  return asTexture(c, false, false)
}
