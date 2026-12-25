import * as THREE from 'three/webgpu'
import { random } from '@core/feel'

/** Holiday photographs that have hung in the sun for some years: the three of you, from behind. */
export function snapshot(where: 'beach' | 'hill') {
  const W = 512, H = 768, r = random('snap ' + where), beach = where === 'beach'
  const c = document.createElement('canvas'), x = (c.width = W, c.height = H, c.getContext('2d')!)
  x.fillStyle = '#d9d0ba'; x.fillRect(0, 0, W, H)
  const L = 74, T = 96, w = W - L * 2, h = H - T * 2.1
  x.save(); x.beginPath(); x.rect(L, T, w, h); x.clip()
  const wash = (y0: number, y1: number, a: string, b: string) => { const g = x.createLinearGradient(0, T + h * y0, 0, T + h * y1); g.addColorStop(0, a); g.addColorStop(1, b); x.fillStyle = g; x.fillRect(L, T + h * y0, w, h * (y1 - y0) + 1) }
  wash(0, 0.5, '#8fa9b0', '#d8cdb0')
  const ground = beach ? 0.58 : 0.66
  if (beach) { wash(0.42, 0.6, '#5f8a8c', '#8fa89a'); x.strokeStyle = 'rgba(240,236,220,.7)'; for (let i = 0; i < 7; i++) { x.lineWidth = 1 + i * 0.6; x.beginPath(); for (let k = 0; k <= 24; k++) x.lineTo(L + (w * k) / 24, T + h * (0.47 + i * 0.02) + r.range(-2, 2) * (1 + i * 0.3)); x.stroke() } }
  else for (let i = 0; i < 4; i++) { x.fillStyle = ['#93a49c', '#7d9384', '#637c64', '#50683f'][i]; x.beginPath(); x.moveTo(L, T + h); for (let k = 0; k <= 30; k++) x.lineTo(L + (w * k) / 30, T + h * (0.36 + i * 0.08) - Math.sin(k * (0.16 + i * 0.07) + i * 2.1) * h * 0.045 + r.range(-1.5, 1.5)); x.lineTo(L + w, T + h); x.fill() }
  wash(ground, 1, beach ? '#cdb58a' : '#7c8248', beach ? '#b3935f' : '#5c6234')
  for (let i = 0; i < 900; i++) { x.fillStyle = r.chance(0.5) ? 'rgba(60,45,25,.10)' : 'rgba(255,240,205,.10)'; x.fillRect(L + r() * w, T + h * (ground + r() * (1 - ground)), r.range(2, 9), r.range(1, 3)) }
  // Him, her, and between them the short one.
  const one = (px: number, tall: number, top: string, low: string, hair: string, long: boolean) => {
    const foot = T + h * 0.86, u = tall / 7.4, at = L + w * px
    x.fillStyle = 'rgba(50,40,30,.28)'; x.beginPath(); x.ellipse(at + u * 1.6, foot, u * 2.4, u * 0.4, 0, 0, 7); x.fill()
    x.fillStyle = low; x.beginPath(); x.moveTo(at - u * 0.85, foot - u * 3.7); x.lineTo(at + u * 0.85, foot - u * 3.7); x.lineTo(at + u * (long ? 1.25 : 0.7), foot - u * (long ? 0.7 : 0)); x.lineTo(at + u * 0.12, foot - (long ? u * 0.6 : 0)); x.lineTo(at, foot - u * (long ? 0.65 : 2.8)); x.lineTo(at - u * 0.12, foot - (long ? u * 0.6 : 0)); x.lineTo(at - u * (long ? 1.25 : 0.7), foot - u * (long ? 0.7 : 0)); x.fill()
    x.fillStyle = top; x.beginPath(); x.moveTo(at - u * 0.95, foot - u * 3.5); x.quadraticCurveTo(at - u * 1.15, foot - u * 5.9, at - u * 0.4, foot - u * 6.1); x.lineTo(at + u * 0.4, foot - u * 6.1); x.quadraticCurveTo(at + u * 1.15, foot - u * 5.9, at + u * 0.95, foot - u * 3.5); x.fill()
    x.fillStyle = hair; x.beginPath(); x.ellipse(at, foot - u * 6.75, u * 0.52, u * 0.66, 0, 0, 7); x.fill(); if (long) { x.beginPath(); x.ellipse(at, foot - u * 6.2, u * 0.4, u * 0.3, 0, 0, 7); x.fill() }
  }
  const arm = (a: number, ay: number, b: number, by: number, col: string, t: number) => { x.strokeStyle = col; x.lineWidth = t; x.lineCap = 'round'; x.beginPath(); x.moveTo(L + w * a, T + h * ay); x.lineTo(L + w * b, T + h * by); x.stroke() }
  one(0.36, h * 0.36, '#48617c', '#5b4a3a', '#2a211c', false); one(0.66, h * 0.335, '#a8503c', '#d3b98a', '#33241c', true); one(0.51, h * 0.2, '#d9b13c', '#3f5a78', '#3a2a1f', false)
  arm(0.42, 0.6, 0.468, 0.72, '#b98a68', 8); arm(0.6, 0.61, 0.552, 0.72, '#b98a68', 7)
  // The sun has been at it.
  x.fillStyle = 'rgba(226,190,130,.20)'; x.fillRect(L, T, w, h)
  const glare = x.createRadialGradient(L + w * 0.86, T + h * 0.08, 0, L + w * 0.86, T + h * 0.08, w * 0.9); glare.addColorStop(0, 'rgba(255,226,170,.6)'); glare.addColorStop(1, 'rgba(255,226,170,0)'); x.fillStyle = glare; x.fillRect(L, T, w, h)
  x.restore()
  x.strokeStyle = 'rgba(90,75,50,.5)'; x.lineWidth = 3; x.strokeRect(L, T, w, h)
  // Out of focus by about as much as a holiday.
  const soft = document.createElement('canvas'); soft.width = W; soft.height = H
  const y = soft.getContext('2d')!; y.filter = 'blur(1.6px)'; y.drawImage(c, 0, 0)
  const t = new THREE.CanvasTexture(soft)
  t.colorSpace = THREE.SRGBColorSpace; t.flipY = false; t.anisotropy = 8
  return t
}
