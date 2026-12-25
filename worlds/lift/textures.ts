import * as THREE from 'three/webgpu'
import { random } from '@core/feel'

type Ctx = CanvasRenderingContext2D
export function canvas(w: number, h: number, draw: (c: Ctx) => void, o: { srgb?: boolean; repeat?: boolean; anisotropy?: number } = {}) {
  const el = document.createElement('canvas')
  el.width = w
  el.height = h
  draw(el.getContext('2d', { willReadFrequently: false })!)
  const t = new THREE.CanvasTexture(el)
  t.colorSpace = o.srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace
  t.anisotropy = o.anisotropy ?? 8
  t.generateMipmaps = true
  t.minFilter = THREE.LinearMipmapLinearFilter
  if (o.repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping
  return t
}

/** The grain a belt leaves in steel: long along u, a hair wide along v. r: light, g: slope, b: slow unevenness. */
export function grain() {
  const w = 512, h = 1024
  const data = new Uint8Array(w * h * 4)
  const rnd = random('belt')
  const line = (cells: number) => {
    const k = Array.from({ length: cells }, () => rnd() * 2 - 1)
    return (x: number) => { const f = (x / w) * cells, i = Math.floor(f), t = f - i, s = t * t * (3 - 2 * t); return k[i % cells] * (1 - s) + k[(i + 1) % cells] * s }
  }
  let drift = 0
  for (let y = 0; y < h; y++) {
    const a = line(3), b = line(9), c = line(28), s1 = line(4), s2 = line(13)
    drift = drift * 0.94 + (rnd() - 0.5) * 0.3
    const strong = rnd() ** 3
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4
      const v = a(x) * 0.45 + b(x) * 0.35 + c(x) * 0.25 * strong
      data[i] = 128 + Math.max(-127, Math.min(127, v * 92 + strong * b(x) * 40))
      data[i + 1] = 128 + Math.max(-127, Math.min(127, (s1(x) * 0.6 + s2(x) * 0.5) * 110))
      data[i + 2] = 128 + Math.max(-127, Math.min(127, drift * 160))
      data[i + 3] = 255
    }
  }
  const t = new THREE.DataTexture(data, w, h, THREE.RGBAFormat)
  t.wrapS = t.wrapT = THREE.RepeatWrapping
  t.generateMipmaps = true
  t.minFilter = THREE.LinearMipmapLinearFilter
  t.magFilter = THREE.LinearFilter
  t.anisotropy = 8
  t.needsUpdate = true
  return t
}

const hand = (c: Ctx, x: number, y: number, r: number, rgb: string, a: number, squash = 1) => {
  c.save()
  c.translate(x, y)
  c.scale(1, squash)
  const g = c.createRadialGradient(0, 0, 0, 0, 0, r)
  g.addColorStop(0, `rgba(${rgb},${a})`)
  g.addColorStop(0.6, `rgba(${rgb},${a * 0.6})`)
  g.addColorStop(1, `rgba(${rgb},0)`)
  c.fillStyle = g
  c.fillRect(-r, -r, r * 2, r * 2)
  c.restore()
}

/**
 * What fifteen years of people have done to a sheet of steel. r: scratches, g: grease and haze, b: grime.
 * `w` and `h` in metres; `doors` marks the pair that everyone touches in the middle.
 */
export function wear(seed: string, w: number, h: number, doors: boolean) {
  const px = 1024 / Math.max(w, h * 0.5)
  const W = Math.round(w * px), H = Math.round(h * px)
  const X = (m: number) => m * px, Y = (m: number) => (h - m) * px
  const rnd = random(seed)
  return canvas(W, H, (c) => {
    c.fillStyle = '#000'
    c.fillRect(0, 0, W, H)
    c.globalCompositeOperation = 'lighter'
    // cleaning: big slow arcs of a cloth, never quite rinsed
    for (let i = 0; i < 26 * w; i++) {
      c.beginPath()
      const x = rnd() * W, y = Y(rnd.range(0.7, 1.9)), r = X(rnd.range(0.18, 0.5)), a = rnd.range(-2.6, -0.4)
      c.lineWidth = X(rnd.range(0.03, 0.09))
      c.strokeStyle = `rgba(0,${Math.round(rnd.range(60, 130))},0,0.07)`
      c.arc(x, y, r, a, a + rnd.range(0.5, 1.3))
      c.stroke()
    }
    // palms and shoulders
    for (let i = 0; i < 34 * w; i++) hand(c, rnd() * W, Y(rnd.normal() * 0.22 + 1.2), X(rnd.range(0.03, 0.13)), '0,200,0', rnd.range(0.04, 0.16), rnd.range(0.7, 1.7))
    // fingertips, in fours
    for (let i = 0; i < 16 * w; i++) {
      const near = doors && rnd() < 0.65
      const x = near ? W / 2 + X(rnd.normal() * 0.09) : rnd() * W, y = Y(rnd.normal() * 0.16 + 1.12), tilt = rnd.range(-0.5, 0.5)
      for (let f = 0; f < rnd.int(2, 4); f++) {
        const fx = x + X(f * 0.021), fy = y + X(Math.abs(f - 1.4) * 0.006 + f * tilt * 0.012)
        hand(c, fx, fy, X(0.0095), '0,255,0', 0.4, 1.35)
        // and the slide as they let go
        if (rnd() < 0.4) { c.strokeStyle = 'rgba(0,255,0,0.12)'; c.lineWidth = X(0.011); c.beginPath(); c.moveTo(fx, fy); c.lineTo(fx + X(rnd.range(-0.01, 0.01)), fy + X(rnd.range(0.03, 0.09))); c.stroke() }
      }
    }
    // scratches: keys, bags, buckles
    c.lineCap = 'round'
    const scratch = (x: number, y: number, len: number, ang: number, a: number, lw: number) => {
      c.strokeStyle = `rgba(255,0,0,${a})`
      c.lineWidth = lw
      c.beginPath()
      c.moveTo(x, y)
      const bend = rnd.range(-0.2, 0.2)
      c.quadraticCurveTo(x + Math.cos(ang) * len * 0.5 + bend * len, y + Math.sin(ang) * len * 0.5, x + Math.cos(ang) * len, y + Math.sin(ang) * len)
      c.stroke()
    }
    for (let i = 0; i < 260 * w; i++) scratch(rnd() * W, Y(Math.abs(rnd.normal()) * 0.5 + 0.35), X(rnd.range(0.01, 0.12) * (rnd() < 0.1 ? 3 : 1)), rnd.range(-0.7, 0.7) + (rnd() < 0.3 ? Math.PI / 2 : 0), rnd.range(0.05, 0.4) * rnd(), rnd.range(0.5, 1.2))
    for (let i = 0; i < 9 * w; i++) scratch(rnd() * W, Y(rnd.range(0.6, 1.3)), X(rnd.range(0.1, 0.42)), rnd.range(-0.3, 0.5), rnd.range(0.35, 0.8), rnd.range(0.8, 1.5))
    // trolleys, at trolley height
    for (const at of [0.17, 0.24, 0.9]) for (let i = 0; i < 60 * w; i++) scratch(rnd() * W, Y(at + rnd.normal() * 0.018), X(rnd.range(0.03, 0.4)), rnd.range(-0.04, 0.04), rnd.range(0.1, 0.45), rnd.range(0.8, 2.4))
    // grime: low down, along the edges, and where the doors meet
    const low = c.createLinearGradient(0, H, 0, Y(0.3))
    low.addColorStop(0, 'rgba(0,30,190,0.75)'); low.addColorStop(0.25, 'rgba(0,20,120,0.3)'); low.addColorStop(1, 'rgba(0,0,0,0)')
    c.fillStyle = low
    c.fillRect(0, 0, W, H)
    if (doors) for (let y = 0; y < H; y += 4) {
      const m = h - y / px
      const a = 0.1 + 0.5 * Math.exp(-(((m - 1.15) / 0.3) ** 2)) * (0.7 + rnd() * 0.3)
      const g = c.createLinearGradient(W / 2 - X(0.05), 0, W / 2 + X(0.05), 0)
      g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(0.5, `rgba(0,70,200,${a})`); g.addColorStop(1, 'rgba(0,0,0,0)')
      c.fillStyle = g
      c.fillRect(W / 2 - X(0.05), y, X(0.1), 4)
    }
    // dried splashes
    for (let i = 0; i < 40 * w; i++) hand(c, rnd() * W, Y(rnd.range(0.05, 0.8)), X(rnd.range(0.002, 0.007)), '0,120,160', rnd.range(0.2, 0.6))
  })
}
