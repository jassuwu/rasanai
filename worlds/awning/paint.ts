import * as THREE from 'three/webgpu'
import { materialColor, float, materialRoughness, mix, mx_noise_float, normalWorld, positionWorld, smoothstep, texture, uniform, vec2, vec3 } from './tsl'
import { surface } from '@core/assets'
import { random } from '@core/feel'
import { exposed } from './waves'
import { U } from './mood'

/**
 * Old walls: rain runs down from the sills, dirt climbs up from the pavement, and wet plaster goes dark and shiny.
 * What differs from wall to wall is a uniform, not a number in the code, so that they all share one shader.
 */
export function weathered(m: THREE.MeshPhysicalNodeMaterial, o: { grime?: number; soak?: number; dry?: boolean } = {}) {
  const p = positionWorld
  const along = p.x.add(p.z)
  const runs = mx_noise_float(vec2(along.mul(5.5), p.y.mul(0.35))).mul(0.5).add(mx_noise_float(vec2(along.mul(17), p.y.mul(0.7))).mul(0.3)).add(0.5)
  const foot = smoothstep(1.3, 0, p.y.add(mx_noise_float(vec2(along.mul(3), 3)).mul(0.4)))
  const dirt = runs.mul(0.55).add(foot.mul(0.7)).clamp(0, 1).mul(uniform(o.grime ?? 0.6))
  const up = smoothstep(0.2, 0.8, normalWorld.y)
  const reach = exposed(p.x, p.z).mul(uniform(o.dry ? 0 : 1))
  const wet = U.wet.mul(reach).mul(runs.mul(0.6).add(foot.mul(0.8)).add(up).add(0.15).clamp(0, 1)).mul(uniform(o.soak ?? 1))
  m.colorNode = materialColor.mul(mix(vec3(1), vec3(0.42, 0.38, 0.33), dirt)).mul(mix(float(1), float(0.5), wet))
  m.roughnessNode = mix(materialRoughness, float(0.32), wet.mul(0.9))
  return m
}

export async function plaster(id: string, tint?: string, repeat = 1) {
  return weathered(await surface(id, { tint, repeat }))
}

/** A soft picture used as light: a window with somebody home, a shop with its tubes on. */
export function glow(canvas: HTMLCanvasElement, power: number, tint = '#ffffff') {
  const t = new THREE.CanvasTexture(canvas)
  t.colorSpace = THREE.SRGBColorSpace
  t.anisotropy = 8
  const m = new THREE.MeshBasicNodeMaterial()
  const c = new THREE.Color(tint)
  m.colorNode = texture(t).rgb.mul(vec3(c.r, c.g, c.b)).mul(power)
  m.userData.glow = true
  m.name = 'glow'
  return m
}

export function sheet(w: number, h: number, draw: (c: CanvasRenderingContext2D, w: number, h: number) => void) {
  const canvas = document.createElement('canvas')
  canvas.width = w; canvas.height = h
  draw(canvas.getContext('2d')!, w, h)
  return canvas
}

/** Curtains with a lamp behind them. Every window is a different evening. */
export function windowLight(seed: number) {
  const r = random('window' + seed)
  return sheet(192, 288, (c, w, h) => {
    const warm = r.pick([[255, 190, 110], [255, 170, 86], [255, 214, 150], [240, 200, 150]])
    const lx = r.range(0.2, 0.8) * w, ly = r.range(0.25, 0.6) * h
    const g = c.createRadialGradient(lx, ly, 4, lx, ly, h * 0.95)
    g.addColorStop(0, `rgb(${warm.join()})`)
    g.addColorStop(0.35, `rgb(${warm.map((x) => x * 0.55 | 0).join()})`)
    g.addColorStop(1, `rgb(${warm.map((x, i) => x * [0.2, 0.14, 0.1][i] | 0).join()})`)
    c.fillStyle = g; c.fillRect(0, 0, w, h)
    if (r.chance(0.45)) { // a shelf and things on it
      c.fillStyle = 'rgba(20,10,5,.75)'
      const y = h * r.range(0.6, 0.72)
      c.fillRect(0, y, w, 5)
      for (let x = 8; x < w - 10;) { const a = r.range(6, 22), b = r.range(14, 46); c.fillRect(x, y - b, a, b); x += a + r.range(2, 16) }
    }
    const open = r.range(0.12, 0.42) * w
    for (const side of [0, 1]) {
      const wide = side ? w - open * r.range(0.5, 1.1) : open * r.range(0.5, 1.1)
      const from = side ? wide : 0, to = side ? w : wide
      for (let x = from; x < to; x += 1) {
        const f = 0.5 + 0.5 * Math.sin(x * 0.42 + Math.sin(x * 0.11) * 3)
        const edge = Math.min(1, (side ? x - from : to - x) / 6)
        c.fillStyle = `rgba(${90 + f * 60 | 0},${48 + f * 36 | 0},${22 + f * 18 | 0},${0.55 + 0.35 * edge})`
        c.fillRect(x, 0, 1.2, h)
      }
    }
    c.fillStyle = 'rgba(0,0,0,.18)'; c.fillRect(0, 0, w, 10)
  })
}

/** Paint on tin, letters a little uneven, thirty summers old. */
export function signboard(text: string, o: { w: number; h: number; ground: string; ink: string; font?: string; small?: string; seed?: number; vertical?: boolean; wear?: number }) {
  const px = 320
  return sheet(Math.round(o.w * px), Math.round(o.h * px), (c, w, h) => {
    const r = random('sign' + text)
    c.fillStyle = o.ground; c.fillRect(0, 0, w, h)
    c.fillStyle = o.ink; c.strokeStyle = o.ink
    c.textAlign = 'center'; c.textBaseline = 'middle'
    const face = o.font ?? '"Gill Sans", "Futura", "Trebuchet MS", sans-serif'
    if (o.vertical) {
      const step = h / (text.length + 0.7)
      c.font = `600 ${Math.round(Math.min(step * 0.92, w * 0.78))}px ${face}`
      for (let i = 0; i < text.length; i++) c.fillText(text[i], w / 2 + r.range(-1, 1), step * (i + 0.9))
    } else {
      const big = o.small ? h * 0.52 : h * 0.62
      c.font = `600 ${Math.round(big)}px ${face}`
      const k = Math.min(1, (w * 0.86) / c.measureText(text).width)
      c.save(); c.translate(w / 2, o.small ? h * 0.4 : h * 0.53); c.scale(k, 1); c.fillText(text, 0, 0); c.restore()
      if (o.small) { c.font = `500 ${Math.round(h * 0.17)}px ${face}`; c.fillText(o.small, w / 2, h * 0.8) }
      c.lineWidth = Math.max(2, h * 0.018); c.strokeRect(h * 0.06, h * 0.06, w - h * 0.12, h - h * 0.12)
    }
    const wear = o.wear ?? 1
    for (let i = 0; i < 260 * wear; i++) {
      c.globalAlpha = r.range(0.05, 0.35)
      c.fillStyle = r.chance(0.3) ? '#2a160c' : o.ground
      c.fillRect(r.range(0, w), r.range(0, h), r.range(0.5, 5), r.range(0.5, r.chance(0.2) ? 40 : 5))
    }
    c.globalAlpha = 1
    const g = c.createLinearGradient(0, 0, 0, h)
    g.addColorStop(0, 'rgba(0,0,0,.25)'); g.addColorStop(0.2, 'rgba(0,0,0,0)'); g.addColorStop(1, 'rgba(30,16,6,.35)')
    c.fillStyle = g; c.fillRect(0, 0, w, h)
  })
}

export function printed(canvas: HTMLCanvasElement, roughness = 0.55) {
  const t = new THREE.CanvasTexture(canvas)
  t.colorSpace = THREE.SRGBColorSpace
  t.anisotropy = 8
  return new THREE.MeshPhysicalNodeMaterial({ map: t, roughness, metalness: 0 })
}
