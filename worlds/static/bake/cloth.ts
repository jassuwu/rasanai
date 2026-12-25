import * as THREE from 'three/webgpu'
import { random } from '@core/feel'

function sheet(w: number, h: number, draw: (c: CanvasRenderingContext2D) => void, srgb = true) {
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const c = canvas.getContext('2d', { willReadFrequently: false })!
  draw(c)
  const t = new THREE.CanvasTexture(canvas)
  t.anisotropy = 8
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace
  return t
}

/** Somebody's crochet, white thread on nothing: chains, trebles, fans and a picot edge. The red channel is thread. */
export function crochet(size = 1024) {
  return sheet(size, size, (c) => {
    const R = size / 2
    const r = random('doily')
    c.fillStyle = '#000'
    c.fillRect(0, 0, size, size)
    c.translate(R, R)
    c.lineCap = 'round'
    c.lineJoin = 'round'
    const thread = (w: number, path: () => void) => {
      c.strokeStyle = '#6d6d6d'; c.lineWidth = w; c.beginPath(); path(); c.stroke()
      c.strokeStyle = '#fff'; c.lineWidth = w * 0.5; c.beginPath(); path(); c.stroke()
    }
    const at = (a: number, d: number): [number, number] => [Math.cos(a) * d * R, Math.sin(a) * d * R]
    const ring = (d: number, w = 9) => thread(w, () => { for (let i = 0; i <= 180; i++) { const a = (i / 180) * Math.PI * 2; const p = at(a, d + 0.0022 * Math.sin(i * 2.4) + r.range(-0.001, 0.001)); if (i) c.lineTo(...p); else c.moveTo(...p) } })
    const trebles = (d0: number, d1: number, n: number, w = 7) => { for (let i = 0; i < n; i++) { const a = ((i + r.range(-0.1, 0.1)) / n) * Math.PI * 2; thread(w, () => { c.moveTo(...at(a, d0)); c.lineTo(...at(a + 0.004, d1)) }) } }
    const arches = (d0: number, d1: number, n: number, off = 0, w = 7) => {
      for (let i = 0; i < n; i++) {
        const a = ((i + off) / n) * Math.PI * 2
        const b = ((i + 1 + off) / n) * Math.PI * 2
        thread(w, () => { c.moveTo(...at(a, d0)); c.bezierCurveTo(...at(a + (b - a) * 0.12, d1 * 1.02), ...at(b - (b - a) * 0.12, d1 * 1.02), ...at(b, d0)) })
      }
    }
    const fans = (d0: number, d1: number, n: number, k: number, off = 0) => {
      for (let i = 0; i < n; i++) {
        const mid = ((i + 0.5 + off) / n) * Math.PI * 2
        const wide = (Math.PI * 2 / n) * 0.42
        for (let j = 0; j < k; j++) { const f = (j / (k - 1)) * 2 - 1; thread(6, () => { c.moveTo(...at(mid + f * wide * 0.18, d0)); c.lineTo(...at(mid + f * wide, d1 - Math.abs(f) ** 2 * (d1 - d0) * 0.22)) }) }
        thread(7, () => { for (let j = 0; j <= 16; j++) { const f = (j / 16) * 2 - 1; const p = at(mid + f * wide, d1 - Math.abs(f) ** 2 * (d1 - d0) * 0.22); if (j) c.lineTo(...p); else c.moveTo(...p) } })
      }
    }
    ring(0.045, 12); trebles(0.045, 0.13, 20, 9); ring(0.13, 10)
    arches(0.135, 0.2, 20); ring(0.205, 8); trebles(0.205, 0.26, 60, 6); ring(0.262, 10)
    fans(0.268, 0.42, 14, 9); arches(0.268, 0.44, 14, 0.5); ring(0.448, 9)
    for (let k = 0; k < 4; k++) arches(0.452 + k * 0.035, 0.452 + (k + 1) * 0.035, 56, k % 2 ? 0.5 : 0, 5)
    ring(0.6, 10); trebles(0.6, 0.655, 120, 6); ring(0.657, 9)
    fans(0.662, 0.83, 22, 9); arches(0.662, 0.85, 22, 0.5, 7); ring(0.856, 9)
    arches(0.858, 0.905, 66, 0, 6); arches(0.9, 0.965, 66, 0.5, 6)
    for (let i = 0; i < 66; i++) { const a = (i / 66) * Math.PI * 2; const [x, y] = at(a, 0.965); thread(5, () => c.arc(x, y, 8, 0, 7)) }
  }, false)
}

/** Net curtain: a square mesh with flowers darned into it. */
export function lace(size = 1024) {
  return sheet(size, size, (c) => {
    const r = random('lace')
    c.fillStyle = '#3c3c3c'
    c.fillRect(0, 0, size, size)
    c.strokeStyle = '#8a8a8a'
    c.lineWidth = 1.6
    for (let i = 0; i <= size; i += 9) { c.beginPath(); c.moveTo(i, 0); c.lineTo(i, size); c.moveTo(0, i); c.lineTo(size, i); c.stroke() }
    const petal = (x: number, y: number, a: number, l: number, w: number) => {
      c.save(); c.translate(x, y); c.rotate(a)
      c.beginPath(); c.moveTo(0, 0); c.bezierCurveTo(l * 0.3, -w, l * 0.8, -w, l, 0); c.bezierCurveTo(l * 0.8, w, l * 0.3, w, 0, 0)
      c.fillStyle = '#f2f2f2'; c.fill(); c.restore()
    }
    const flower = (x: number, y: number, s: number) => {
      const n = 6 + (r() * 2 | 0)
      const a0 = r() * 7
      for (let i = 0; i < n; i++) petal(x, y, a0 + (i / n) * Math.PI * 2, 62 * s, 19 * s)
      c.fillStyle = '#4a4a4a'; c.beginPath(); c.arc(x, y, 11 * s, 0, 7); c.fill()
      for (let k = 0; k < 3; k++) { const b = a0 + k * 2.2; const px = x + Math.cos(b) * 74 * s; const py = y + Math.sin(b) * 74 * s; petal(px, py, b + 0.5, 72 * s, 15 * s); petal(px, py, b - 0.6, 52 * s, 13 * s) }
    }
    const spots = [[170, 180, 1.1], [520, 90, 0.8], [830, 230, 1.15], [350, 450, 1], [690, 520, 0.9], [120, 640, 0.9], [470, 780, 1.15], [860, 830, 1], [210, 930, 0.8]]
    for (const [x, y, s] of spots) for (const dx of [-size, 0, size]) for (const dy of [-size, 0, size]) if (x + dx > -200 && x + dx < size + 200 && y + dy > -200 && y + dy < size + 200) flower(x + dx, y + dy, s)
  }, false)
}

/** Wallpaper, about 53 cm wide per repeat. Red is the raised satin figure, green a second quieter one. */
export function paper(size = 1024) {
  const t = sheet(size, size, (c) => {
    c.fillStyle = '#000'
    c.fillRect(0, 0, size, size)
    const leaf = (x: number, y: number, a: number, l: number, w: number, tone: string, curl = 0.3) => {
      c.save(); c.translate(x, y); c.rotate(a)
      c.fillStyle = tone
      c.beginPath(); c.moveTo(0, 0)
      c.bezierCurveTo(l * 0.25, -w * 1.1, l * 0.7, -w * (1 - curl), l, l * curl * 0.3)
      c.bezierCurveTo(l * 0.62, w * (0.35 + curl), l * 0.25, w * 0.8, 0, 0)
      c.fill()
      c.strokeStyle = '#000'; c.lineWidth = 2.2
      c.beginPath(); c.moveTo(l * 0.1, 0); c.quadraticCurveTo(l * 0.5, -w * 0.1, l * 0.86, l * curl * 0.2); c.stroke()
      c.restore()
    }
    const red = '#ff0000'
    const green = '#00ff00'
    const motif = (cx: number, cy: number) => {
      for (const s of [-1, 1]) {
        c.save(); c.translate(cx, cy); c.scale(s, 1)
        // stem
        c.strokeStyle = red; c.lineWidth = 7
        c.beginPath(); c.moveTo(0, 215); c.bezierCurveTo(40, 130, 130, 120, 118, 30); c.bezierCurveTo(108, -30, 60, -20, 66, 22); c.stroke()
        c.strokeStyle = green; c.lineWidth = 5
        c.beginPath(); c.moveTo(0, 215); c.bezierCurveTo(120, 200, 215, 160, 214, 40); c.bezierCurveTo(212, -60, 150, -120, 60, -170); c.stroke()
        leaf(118, 40, -1.2, 96, 26, red); leaf(96, 104, 0.1, 104, 26, red); leaf(58, 142, 0.9, 82, 20, red)
        leaf(214, 40, -0.7, 74, 18, green); leaf(206, 100, 0.4, 60, 15, green); leaf(190, -44, -1.5, 72, 17, green); leaf(120, -124, -2.2, 66, 16, green)
        for (let i = 0; i < 5; i++) leaf(0, -20, -1.57 + 0.06 + i * 0.32, 118 - i * 13, 25 - i * 2, red, 0.2)
        leaf(0, 40, 0.3, 58, 17, red); leaf(0, 60, 0.95, 60, 16, red)
        c.restore()
      }
      c.fillStyle = '#000'; c.beginPath(); c.ellipse(cx, cy + 4, 17, 25, 0, 0, 7); c.fill()
      c.fillStyle = red; for (let i = 0; i < 9; i++) { c.beginPath(); c.arc(cx + Math.cos(i * 2.4) * Math.sqrt(i) * 4.6, cy + 4 + Math.sin(i * 2.4) * Math.sqrt(i) * 6.2, 2.6, 0, 7); c.fill() }
    }
    for (const [x, y] of [[256, 256], [768, 768]]) for (const dx of [-size, 0, size]) for (const dy of [-size, 0, size]) motif(x + dx, y + dy)
    c.fillStyle = green
    for (let i = 0; i < 64; i++) { const x = (i % 8) * 128 + 64; const y = Math.floor(i / 8) * 128 + 64; c.beginPath(); c.arc(x, y, 3.4, 0, 7); c.fill() }
  }, false)
  t.wrapS = t.wrapT = THREE.RepeatWrapping
  return t
}

/** The late edition, folded, seen from too far away to read. */
export function newspaper() {
  return sheet(768, 1024, (c) => {
    const r = random('news')
    c.fillStyle = '#c9c2ae'
    c.fillRect(0, 0, 768, 1024)
    c.fillStyle = '#1d1b18'
    c.font = '700 84px "Times New Roman", Georgia, serif'
    c.textAlign = 'center'
    c.fillText('The Evening Post', 384, 98)
    c.fillRect(30, 118, 708, 3); c.fillRect(30, 142, 708, 1.5)
    c.font = '700 54px "Times New Roman", Georgia, serif'
    c.fillText('FOG EXPECTED TO LAST', 384, 206)
    c.fillStyle = '#6b665c'
    c.fillRect(268, 240, 470, 300)
    const g = c.createLinearGradient(0, 240, 0, 540)
    g.addColorStop(0, '#8d887c'); g.addColorStop(0.55, '#aaa596'); g.addColorStop(0.6, '#4b4740'); g.addColorStop(1, '#6b665c')
    c.fillStyle = g; c.fillRect(268, 240, 470, 300)
    c.fillStyle = '#35322d'; for (let i = 0; i < 9; i++) c.fillRect(290 + i * 50, 380 - r() * 40, 14, 70)
    c.fillStyle = '#4a463f'
    for (const x of [30, 208, 386, 564]) for (let y = x < 260 ? 240 : 566; y < 1010; y += 9) c.fillRect(x, y, (r.chance(0.12) ? r.range(60, 140) : 166 - r.range(0, 8)), 3.6)
  })
}
