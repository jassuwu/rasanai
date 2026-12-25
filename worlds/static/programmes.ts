import * as THREE from 'three/webgpu'
import { drift, random, wander } from '@core/feel'

/** Pictures the transmitters send. Drawn once, y down, so they can be sampled straight by the raster. */
function sheet(w: number, h: number, draw: (c: CanvasRenderingContext2D) => void) {
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const c = canvas.getContext('2d')!
  draw(c)
  const t = new THREE.CanvasTexture(canvas)
  t.flipY = false
  t.colorSpace = THREE.SRGBColorSpace
  t.wrapS = t.wrapT = THREE.RepeatWrapping
  return t
}

/** An engineer's card for a station that does not exist. */
export function testCard() {
  return sheet(768, 576, (c) => {
    c.fillStyle = '#6f7274'
    c.fillRect(0, 0, 768, 576)
    c.strokeStyle = '#d8d8d2'
    c.lineWidth = 3
    for (let x = 0; x <= 768; x += 48) { c.beginPath(); c.moveTo(x, 0); c.lineTo(x, 576); c.stroke() }
    for (let y = 0; y <= 576; y += 48) { c.beginPath(); c.moveTo(0, y); c.lineTo(768, y); c.stroke() }
    c.save()
    c.beginPath()
    c.arc(384, 288, 238, 0, 7)
    c.clip()
    c.fillStyle = '#17181a'
    c.fillRect(0, 0, 768, 576)
    const bars = ['#d9d9d4', '#d3c81f', '#1fc4c8', '#25b53a', '#bb2fb4', '#c42a24', '#2a35b8']
    bars.forEach((b, i) => { c.fillStyle = b; c.fillRect(146 + i * 68, 144, 69, 118) })
    for (let i = 0; i < 6; i++) { const v = Math.round((i / 5) ** 1.1 * 235); c.fillStyle = `rgb(${v},${v},${v})`; c.fillRect(146 + i * 79.4, 334, 80, 62) }
    c.fillStyle = '#e8e8e2'
    c.fillRect(146, 82, 476, 62)
    c.fillStyle = '#101113'
    c.font = '700 40px Helvetica, Arial, sans-serif'
    c.textAlign = 'center'
    c.textBaseline = 'middle'
    c.fillText('HOLLOW HILL', 384, 114)
    // definition gratings
    for (let x = 146; x < 622; x++) { const f = 0.08 + ((x - 146) / 476) * 0.75; const v = Math.round(127 + 105 * Math.sin((x - 146) * f)); c.fillStyle = `rgb(${v},${v},${v})`; c.fillRect(x, 262, 1, 72) }
    c.fillStyle = '#e8e8e2'
    c.fillRect(300, 396, 168, 48)
    c.fillStyle = '#101113'
    c.font = '700 30px Helvetica, Arial, sans-serif'
    c.fillText('CLOSED', 384, 421)
    c.fillStyle = '#d8d8d2'
    c.fillRect(382, 262, 4, 72)
    c.fillRect(300, 296, 168, 4)
    c.restore()
    c.strokeStyle = '#f0f0ea'
    c.lineWidth = 5
    c.beginPath()
    c.arc(384, 288, 238, 0, 7)
    c.stroke()
    for (let i = 0; i < 16; i++) { c.fillStyle = i % 2 ? '#0d0d0e' : '#f0f0ea'; c.fillRect(i * 48, 0, 48, 20); c.fillRect(i * 48, 556, 48, 20) }
  })
}

/** Tomorrow's weather over a coast nobody has been to. */
export function weatherMap() {
  const w = 960
  const h = 576
  return sheet(w, h, (c) => {
    // Land where the noise says so. It wraps sideways because the forecast pans for ever.
    const image = c.createImageData(w, h)
    const ground = (x: number, y: number) => {
      const a = (x / w) * Math.PI * 2
      const px = Math.cos(a) * 1.5
      const pz = Math.sin(a) * 1.5
      const v = (s: number, k: number) => wander(px * k + 40, s) * 0.5 + wander(pz * k + 80, s + 1) * 0.5 + wander((y / h) * 2.4 * k + px * 0.8, s + 2) * 0.7
      return v(3, 1.1) + v(9, 2.7) * 0.42 + v(17, 6.3) * 0.2 + v(23, 13) * 0.09 - Math.abs(y / h - 0.52) * 0.9 + 0.13
    }
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const g = ground(x, y)
      const i = (y * w + x) * 4
      const land = g > 0
      const edge = Math.min(1, Math.abs(g) * 22)
      const shade = land ? 0.82 + Math.min(0.35, g * 0.7) : 0.9 - Math.min(0.3, -g * 0.3)
      const rgb = land ? [142, 158, 88] : [34, 66, 118]
      for (let k = 0; k < 3; k++) image.data[i + k] = (rgb[k] * shade) * edge + 220 * (1 - edge) * (land ? 1 : 0.55)
      image.data[i + 3] = 255
    }
    c.putImageData(image, 0, 0)

    const r = random('isobars')
    c.strokeStyle = 'rgba(245,245,240,.85)'
    c.lineWidth = 3
    const lows = [[250, 250], [730, 330]]
    for (const [cx, cy] of lows) for (let k = 1; k < 7; k++) {
      c.beginPath()
      for (let i = 0; i <= 90; i++) {
        const a = (i / 90) * Math.PI * 2
        const rad = k * 36 * (1 + 0.22 * Math.sin(a * 2 + cx) + 0.1 * Math.sin(a * 3 + k * 0.4))
        const x = cx + Math.cos(a) * rad * 1.25
        const y = cy + Math.sin(a) * rad * 0.85
        if (i) c.lineTo(x, y); else c.moveTo(x, y)
      }
      c.stroke()
    }
    c.font = '700 54px Helvetica, Arial, sans-serif'
    c.textAlign = 'center'
    c.textBaseline = 'middle'
    c.fillStyle = '#fff'
    c.fillText('L', 250, 250)
    c.fillText('L', 730, 330)
    // a front, with its teeth
    c.lineWidth = 7
    c.strokeStyle = c.fillStyle = '#f4f4ee'
    c.beginPath()
    for (let i = 0; i <= 40; i++) { const k = i / 40; const x = 260 + k * 330; const y = 262 + Math.sin(k * 2.4) * 150; if (i) c.lineTo(x, y); else c.moveTo(x, y) }
    c.stroke()
    for (let i = 1; i < 10; i++) { const k = i / 10; const x = 260 + k * 330; const y = 262 + Math.sin(k * 2.4) * 150; c.beginPath(); c.moveTo(x - 15, y); c.lineTo(x + 15, y); c.lineTo(x + 2, y + 28); c.fill() }

    // clouds, suns, temperatures
    const cloud = (x: number, y: number, drops: number) => {
      c.fillStyle = '#f2f2ee'
      for (const [dx, dy, s] of [[-22, 4, 17], [0, -8, 23], [23, 4, 18], [0, 8, 18]]) { c.beginPath(); c.arc(x + dx, y + dy, s, 0, 7); c.fill() }
      c.fillStyle = '#9fd0ff'
      for (let i = 0; i < drops; i++) { c.beginPath(); c.arc(x - 18 + i * 18, y + 38 + (i % 2) * 8, 6, 0, 7); c.fill() }
    }
    const spot = (x: number, y: number, n: number) => {
      c.fillStyle = '#ecd23a'
      c.beginPath(); c.arc(x, y, 23, 0, 7); c.fill()
      c.fillStyle = '#17181a'
      c.font = '700 29px Helvetica, Arial, sans-serif'
      c.fillText(String(n), x, y + 1)
    }
    cloud(130, 170, 3); cloud(430, 400, 3); cloud(620, 150, 0); cloud(860, 220, 3); cloud(560, 300, 2)
    for (let i = 0; i < 8; i++) spot(70 + i * 118 + r.range(-16, 16), 120 + r.range(0, 340), r.int(-3, 9))
    c.font = '600 25px Helvetica, Arial, sans-serif'
    c.fillStyle = '#f6f6f2'
    const names = ['Orrin', 'Little Vael', 'Sund', 'Marrowby', 'Tarn Head', 'Isle of Etter', 'Coldwick', 'Nesh']
    names.forEach((n, i) => c.fillText(n, 100 + i * 112, 90 + ((i * 197) % 400)))
    void drift
  })
}
