// The last over, forever. The power always goes with the last ball in the air.
import * as THREE from 'three/webgpu'
import { abs, color, float, fract, max, mix, sin, smoothstep, texture, uniform, uv, vec2, vec3 } from 'three/tsl'
import { mirrored } from './light.ts'

/** Seconds (on the evening clock) at which bat meets ball. */
export const BALLS = [-61, -48.5, -36.5, -24.5, -12.5, -0.22]
const RUNS = [1, 4, 2, 1, 2, 0]
const W = 320, H = 240

export function television(screen: THREE.Mesh) {
  const c = document.createElement('canvas')
  c.width = W; c.height = H
  const x = c.getContext('2d')!
  const map = new THREE.CanvasTexture(c)
  map.colorSpace = THREE.SRGBColorSpace
  map.generateMipmaps = false
  map.minFilter = THREE.LinearFilter
  const wide = uniform(1), tall = uniform(1), level = uniform(0), dot = uniform(0), hiss = uniform(0), frame = uniform(0)
  const m = screen.material as THREE.MeshBasicNodeMaterial
  const p = uv().sub(0.5)
  const q: any = p.div(vec2(max(wide, 0.002), max(tall, 0.002)))
  const inside = smoothstep(0.5, 0.49, abs(q.x)).mul(smoothstep(0.5, 0.48, abs(q.y)))
  const pic = texture(map, q.add(0.5).clamp(0.002, 0.998)).rgb
  const lines = sin(uv().y.mul(H * 3.1416 * 0.98)).mul(0.13).add(0.87)
  const snow = fract(sin(uv().mul(vec2(912.1, 733.7)).add(frame).x.mul(12.9).add(uv().y.mul(7391.1)).add(frame)).mul(43758.5))
  const edge = smoothstep(0.72, 0.4, p.mul(vec2(1, 0.95)).length())
  // shrinking packs the same electrons into less glass
  const pack = float(1).div(max(wide.mul(tall), 0.03)).min(6)
  const glow = mix(pic.mul(vec3(0.95, 1.0, 1.12)), vec3(snow), hiss).mul(lines).mul(inside).mul(pack).mul(level).mul(1.5)
  const point = smoothstep(0.02, 0.0, p.mul(vec2(1, 0.76)).length()).mul(dot)
  m.colorNode = glow.mul(edge.mul(0.7).add(0.3)).add(color('#d8ecff').mul(point).mul(4)).add(mirrored(0.12).mul(0.05)).add(mirrored(0.6).mul(vec3(0.03, 0.036, 0.034)))

  let last = -1
  let mood = 0.5
  let since = 0
  const figure = (px: number, py: number, s: number, shirt: string, legs: number, arms = 0) => {
    x.lineCap = 'round'
    x.strokeStyle = shirt === '#e8e8e0' ? '#d8d8d0' : '#23355e'; x.lineWidth = s * 0.22
    for (const k of [-1, 1]) { x.beginPath(); x.moveTo(px, py - s * 0.85); x.lineTo(px + k * Math.sin(legs) * s * 0.35, py); x.stroke() }
    x.strokeStyle = shirt; x.lineWidth = s * 0.36
    x.beginPath(); x.moveTo(px, py - s * 1.42); x.lineTo(px, py - s * 0.9); x.stroke()
    x.lineWidth = s * 0.14
    for (const k of [-1, 1]) { x.beginPath(); x.moveTo(px, py - s * 1.4); x.lineTo(px + k * Math.cos(arms) * s * 0.5, py - s * 1.35 - Math.sin(arms) * s * 0.55); x.stroke() }
    x.fillStyle = '#6b4a34'; x.beginPath(); x.arc(px, py - s * 1.72, s * 0.17, 0, 7); x.fill()
  }
  const field = (blur: number) => {
    const g = x.createLinearGradient(0, 60, 0, H); g.addColorStop(0, '#2e7a35'); g.addColorStop(1, '#49a043')
    x.fillStyle = g; x.fillRect(0, 0, W, H)
    for (let i = 0; i < 7; i++) if (i % 2) { x.fillStyle = 'rgba(255,255,200,.07)'; x.fillRect(0, 62 + i * i * 4.2 - blur, W, 5 + i * 8) }
    crowd(0, 44, 8, 0)
    x.fillStyle = '#e9e4d2'; x.fillRect(0, 44, W, 6)
    x.fillStyle = '#c23a2a'; x.fillRect(20, 44, 60, 6); x.fillStyle = '#1f59a5'; x.fillRect(180, 44, 70, 6)
  }
  const crowd = (y0: number, y1: number, s: number, jump: number) => {
    x.fillStyle = '#20283a'; x.fillRect(0, y0, W, y1 - y0)
    const tones = ['#2f62c4', '#e0a030', '#d8d8d8', '#2f62c4', '#b03a30', '#7a5a40', '#3f73d8']
    for (let j = 0, y = y0 + s * 0.6; y < y1; y += s * 0.86, j++) for (let i = 0; i < W / s + 1; i++) {
      const r = Math.abs(Math.sin(i * 12.98 + j * 78.2) * 43758.5) % 1
      const b = jump * Math.abs(Math.sin(last * (5 + r * 4) + r * 40)) * s * 0.8
      x.fillStyle = tones[Math.floor(r * 6.99)]; x.fillRect(i * s - s / 2 + (j % 2) * s * 0.5, y - b, s * 0.72, s * 0.62)
      x.fillStyle = '#5d4030'; x.fillRect(i * s - s * 0.3 + (j % 2) * s * 0.5, y - b - s * 0.4, s * 0.38, s * 0.42)
    }
  }
  const strip = (need: number, from: number) => {
    x.fillStyle = '#0d2c66'; x.fillRect(16, H - 40, W - 32, 26)
    x.fillStyle = '#f0c22e'; x.fillRect(16, H - 40, 84, 26)
    x.font = '700 19px Helvetica, Arial'; x.textBaseline = 'middle'; x.textAlign = 'left'
    x.fillStyle = '#101828'; x.fillText(`${191 - need}-6`, 24, H - 26)
    x.fillStyle = '#ffffff'; x.fillText(`need ${need} from ${from}`, 112, H - 26)
  }

  function draw(t: number) {
    const back = t < 0 ? t + 72 : -1
    if (back < 6.2) {
      x.fillStyle = '#c23f2c'; x.fillRect(0, 0, W, H)
      x.fillStyle = '#f2c14a'; x.beginPath(); x.arc(W / 2, 96, 60 + Math.sin(t * 2) * 3, 0, 7); x.fill()
      x.fillStyle = '#fff3d6'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.font = '700 30px Georgia, serif'; x.fillText('back after', W / 2, 88); x.fillText('the break', W / 2, 120)
      mood = 0.62
      return
    }
    let i = BALLS.findIndex((b) => t < b + 5.6)
    if (i < 0) i = BALLS.length - 1
    const k = t - BALLS[i]
    let need = 14
    for (let j = 0; j < i; j++) need -= RUNS[j]
    if (k > 3.2) need -= RUNS[i]
    const from = BALLS.length - i - (k > 3.2 ? 1 : 0)
    if (k < -5.4) {
      // faces: batsman, then the stands
      if (k < -8.2) { crowd(0, H, 26, 0.35); mood = 0.42 } else {
        const g = x.createLinearGradient(0, 0, 0, H); g.addColorStop(0, '#24406a'); g.addColorStop(1, '#2f6a3a'); x.fillStyle = g; x.fillRect(0, 0, W, H)
        const n = Math.sin(t * 1.7) * 3
        x.fillStyle = '#2557b8'; x.beginPath(); x.ellipse(W / 2 + n, 236, 104, 86, 0, 0, 7); x.fill()
        x.fillStyle = '#6b4730'; x.beginPath(); x.ellipse(W / 2 + n, 118, 37, 50, 0, 0, 7); x.fill()
        x.fillStyle = '#173a86'; x.beginPath(); x.ellipse(W / 2 + n, 88, 52, 46, 0, Math.PI, 0); x.fill(); x.fillRect(W / 2 - 56 + n, 84, 112, 10)
        x.strokeStyle = '#9fb0c4'; x.lineWidth = 3; for (let j = 0; j < 4; j++) { x.beginPath(); x.moveTo(W / 2 - 42 + n, 112 + j * 13); x.quadraticCurveTo(W / 2 + n, 124 + j * 13, W / 2 + 42 + n, 112 + j * 13); x.stroke() }
        mood = 0.4
      }
    } else if (k < 0.5) {
      field(0)
      x.fillStyle = '#c9ab74'; x.beginPath(); x.moveTo(136, 74); x.lineTo(184, 74); x.lineTo(214, H); x.lineTo(106, H); x.fill()
      x.strokeStyle = '#f4efe0'; x.lineWidth = 2; x.strokeRect(134, 80, 52, 1)
      x.fillStyle = '#e8c468'; for (let j = 0; j < 3; j++) x.fillRect(154 + j * 5, 64, 2, 15)
      const swing = Math.max(0, Math.min(1, (k + 0.18) / 0.3))
      figure(148, 84, 17, '#2f62c4', 0.4, 0.3)
      x.strokeStyle = '#e2c48c'; x.lineWidth = 5; x.beginPath(); x.moveTo(153, 66); x.lineTo(153 + Math.sin(swing * 4 - 0.6) * 17, 66 + Math.cos(swing * 4 - 0.6) * 17); x.stroke()
      figure(176, 70, 13, '#e0a030', 0.2, -0.5); figure(262, 92, 15, '#e0a030', 0.3, -0.7); figure(58, 86, 14, '#e0a030', 0.3, -0.7)
      figure(200, 150, 28, '#e8e8e0', 0.15, -1.2)
      const run = Math.max(0, Math.min(1, (k + 5.2) / 4.2))
      const y = H + 40 - run * 96
      figure(132 + run * 6, y, 36, '#e0a030', Math.sin(t * 11) * (run < 1 ? 1.1 : 0.3), run > 0.94 ? 1.5 - Math.max(0, k + 1.0) * 5 : Math.sin(t * 11) * 0.6)
      if (k > -0.85) { const f = (k + 0.85) / 0.85; x.fillStyle = '#ffffff'; x.beginPath(); if (f < 1) x.arc(150 + f * 6, y - 60 + (70 - y + 60) * f + Math.sin(Math.min(1, f * 1.3) * 3.1) * 12, 3.4 - f * 1.6, 0, 7); else x.arc(157 + (f - 1) * 90, 68 - (f - 1) * 110, 2.6, 0, 7); x.fill() }
      mood = 0.5
    } else if (k < 3.4) {
      // up, up against the floodlights
      const f = (k - 0.5) / 2.9
      const g = x.createLinearGradient(0, 0, 0, H); g.addColorStop(0, '#0a1428'); g.addColorStop(1, '#253a5e'); x.fillStyle = g; x.fillRect(0, 0, W, H)
      for (const fx of [60 - f * 50, 250 - f * 50]) { x.fillStyle = '#ffffff'; for (let j = 0; j < 12; j++) x.fillRect(fx + (j % 4) * 8, 30 + f * 34 + Math.floor(j / 4) * 8, 6, 6) ; x.fillStyle = '#4a5670'; x.fillRect(fx + 13, 56 + f * 34, 4, 90) }
      crowd(150 + f * 20, H, 9, f)
      x.fillStyle = '#ffffff'; x.beginPath(); x.arc(70 + f * 180, 120 - Math.sin(f * 3.0) * 74, 4, 0, 7); x.fill()
      mood = 0.24
    } else { crowd(0, H, 20, RUNS[i] > 2 ? 1 : 0.4); mood = 0.46 }
    strip(Math.max(0, need), Math.max(0, from))
  }

  return {
    /** Average brightness of what is on, for the light it throws. */
    get mood() { return mood },
    get level() { return level.value as number },
    /** `on` 0..1 picture strength, `t` evening clock. */
    show(t: number, on: number, dt: number) {
      frame.value = (frame.value as number) + 1
      level.value = on; wide.value = 1; tall.value = 1; dot.value = 0
      hiss.value = t < 0 && t + 72 < 3.1 ? 0.35 : 0.03
      since += dt
      if (on > 0 && since > 1 / 26) { since = 0; last = t; draw(t); map.needsUpdate = true }
    },
    /** `s` seconds after its mains went. */
    die(s: number) {
      frame.value = (frame.value as number) + 1
      const line = Math.min(1, s / 0.13), point = Math.min(1, Math.max(0, (s - 0.13) / 0.2))
      tall.value = Math.max(0.006, (1 - line) ** 2.2)
      wide.value = Math.max(0.004, 1 - point ** 1.6)
      level.value = s < 0.34 ? 1 - point * 0.4 : 0
      dot.value = s < 0.24 ? 0 : 0.85 * Math.exp(-(s - 0.24) * 1.9)
      mood = s < 0.34 ? 0.4 * (1 - s / 0.4) : 0
    },
  }
}
