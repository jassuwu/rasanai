import * as THREE from 'three/webgpu'
import { clamp, damp, smooth } from '@core/feel'
import { roadAt, TRAIN, type Drive } from './drive.ts'
import type { Gaze } from './gaze.ts'
import { rain } from './glass.ts'
import { bounced, dashAt, dashGlow, dials, sky, type Beam } from './light.ts'
import { lids } from './lids.ts'
import { air, type Lamp, type Road } from './road.ts'

/**
 * How one lamp crosses the car. Three things happen, in this order, and all of them come from where the lamp is:
 *  - it leans in through the windscreen, over the shoulders in front, onto the seats and the blanket (high beam);
 *  - its reflection in the road comes up through the side glass and walks a window across the ceiling (low beam);
 *  - the whole car takes a breath of its colour (sky, one term for each window).
 * `half` is the half second: where the low light is while it crosses, from one end of the ceiling to the other.
 */
export function passing(road: Road, d: Drive, g: Gaze, high: [Beam, Beam], low: Beam) {
  const c = new THREE.Color(), acc = { left: new THREE.Color(), right: new THREE.Color(), front: new THREE.Color(), back: new THREE.Color() }
  const lid = new THREE.Color(), pool = new THREE.Vector2(0.5, 0.6)
  const white = new THREE.Color('#e8eeff'), red = new THREE.Color('#ff2414'), green = new THREE.Color('#1fffa0'), amber = new THREE.Color('#ff8a1e'), cream = new THREE.Color('#ffd596'), shopColor = new THREE.Color()
  const BASE = { motorway: new THREE.Color('#5e4230'), country: new THREE.Color('#14161d'), town: new THREE.Color('#6e4e34'), street: new THREE.Color('#4b4e5c') }
  const base = new THREE.Color().copy(BASE.motorway)
  const GLOW = { motorway: new THREE.Color('#4a2c12'), country: new THREE.Color('#15100c'), town: new THREE.Color('#6b4018'), street: new THREE.Color('#1d1b1a') }
  const HAZE = { motorway: new THREE.Color('#1c130d'), country: new THREE.Color('#070809'), town: new THREE.Color('#24170e'), street: new THREE.Color('#0b0b10') }
  const pass = { k: -1, level: 0, x: 0, id: null as Lamp['cell'] | null }
  // Headlights of somebody else: from behind on the motorway, from the front in town.
  const other = { on: false, z: 0, v: 0, x: 0, wait: 14 }
  const api = {
    /** Gain for everything out there, so that a bridge or the end of the road can take the light away. */
    gain: 1, pass, other,
    /** True when somebody else is placing the lamps: at home. */
    own: false,
    /** Light on the face, for closed eyes and for sound. */
    face: 0,
    /** 0..1, how long it has been dark out there. Eyes open wider for that, and dials begin to be enough. */
    dark: 0,
    step(dt: number, rnd: () => number) {
      const kind = roadAt(d.way)
      base.lerp(BASE[kind], 1 - Math.exp(-dt * 0.5))
      ;(air.glow as any).value.lerp(GLOW[kind], 1 - Math.exp(-dt * 0.3))
      ;(air.haze as any).value.lerp(HAZE[kind], 1 - Math.exp(-dt * 0.3))
      ;(air.thick as any).value = damp((air.thick as any).value, kind === 'motorway' ? 0.009 + d.rain * 0.012 : kind === 'town' ? 0.013 + d.rain * 0.008 : 0.012, 0.5, dt)
      ;(air.stars as any).value = damp((air.stars as any).value, kind === 'street' ? 1 : 0, 0.4, dt)
      ;(air.clouds as any).value = damp((air.clouds as any).value, kind === 'street' || kind === 'country' ? 0.25 : 0.55 + d.rain * 0.5, 0.3, dt)
      ;(bounced as any).value = damp((bounced as any).value, kind === 'street' || kind === 'country' ? 0.085 : 0.14, 0.4, dt)
      const cover = 1 - 0.75 * road.under
      const gain = api.gain * cover
      const home = api.own ? 1.3 : 1

      for (const k of ['left', 'right', 'front', 'back'] as const) acc[k].copy(base).multiplyScalar(k === 'front' ? 0.68 : k === 'back' ? 0.5 : 0.6)
      let first: Lamp | null = null
      const mine: [Lamp | null, Lamp | null] = [null, null]
      for (const l of road.lamps) {
        const q = l.cell.parity as 0 | 1
        if (!mine[q] || Math.abs(l.z) < Math.abs(mine[q]!.z)) mine[q] = l
        if (!first || Math.abs(l.z) < Math.abs(first.z)) first = l
        const side = l.x < 0 ? 'left' : 'right', opposite = l.x < 0 ? 'right' : 'left'
        const near = 1 / (1 + (l.z / (l.wide ?? l.y * 0.62)) ** 2)
        const p = l.power * gain
        c.copy(l.color)
        acc[side].addScaled(c, 0.95 * p * near)
        acc[opposite].addScaled(c, 0.12 * p * near)
        const ahead = l.z < 2 ? Math.exp(-Math.abs(l.z + 9) / 14) : Math.exp(-11 / 14) * Math.exp(-(l.z - 2) / 2)
        acc.front.addScaled(c, 0.4 * p * ahead)
        const behind = l.z > 1 ? smooth(l.z, 1, 5) * Math.exp(-l.z / 13) : 0
        acc.back.addScaled(c, 0.5 * p * behind)
      }

      if (!api.own) for (const q of [0, 1] as const) {
        const l = mine[q]
        if (!l) { high[q].light.intensity = 0; (q ? rain.colorB : rain.colorA as any).value.setScalar(0); continue }
        const len = l.cell.len
        const dist = Math.hypot(l.x, l.y, l.z)
        // Lanterns throw most of what they have downwards and along the road, not at the horizon.
        const e = (62 / (dist * dist)) * Math.pow(l.y / dist, 0.8)
        const edge = smooth(Math.abs(l.z), len * 0.98, len * 0.55)
        high[q].put(l.x, l.y, l.z, 6.2 * l.power * e * edge * gain, l.color)
        ;(q ? rain.lampB : rain.lampA as any).value.set(l.x, l.y, l.z)
        ;(q ? rain.colorB : rain.colorA as any).value.copy(l.color).multiplyScalar(2.6 * e * edge * gain)
      }

      // Shops, a crossing: light from the side, as wide as the thing it comes from. The strongest of them has the ceiling.
      let shop = 0, shopX = 1, shopZ = 0
      if (!api.own) for (const { glow: s, z } of road.glows) {
        if (Math.abs(z) > s.half) continue
        const w = Math.cos((z / s.half) * Math.PI / 2) ** 2 * s.k * gain, side = s.x < 0 ? 'left' : 'right'
        acc[side].addScaled(s.color, w); acc[side === 'left' ? 'right' : 'left'].addScaled(s.color, w * 0.18)
        acc.front.addScaled(s.color, w * (z < 0 ? 0.35 : 0.1))
        if (s.low && w > shop) { shop = w; shopX = s.x; shopZ = z; shopColor.copy(s.color) }
      }
      // A train: every carriage is a row of lit windows that goes through the car from one side to the other.
      const w = d.gate && !d.gate.open ? d.gate.waited : 0, rolling = smooth(w, TRAIN.from + 1.2, TRAIN.from + 2.6) * (1 - smooth(w, TRAIN.to - 2.4, TRAIN.to - 1))
      if (rolling > 0) {
        const k = ((w * TRAIN.speed) / 21) % 1, e = Math.sin(Math.PI * k) ** 0.7
        acc.front.addScaled(cream, rolling * (0.2 + 0.22 * e)); acc.left.addScaled(cream, rolling * 0.07); acc.right.addScaled(cream, rolling * 0.07)
        high[0].put(9 - 18 * k, 2.6, -10.5, 1.5 * rolling * e, cream)
      }

      // The walk across the ceiling. Slower than the lamp itself: a reflection keeps up with you for a while.
      let lowLevel = 0
      if (first) {
        const len = first.cell.len, half = len * 0.5
        const slow = kind === 'motorway' ? 0.44 : kind === 'town' ? 0.62 : 0.72
        const z = first.z * slow
        const k = clamp(first.z / half, -1, 1)
        const env = Math.pow(Math.max(0, 1 - k * k), 1.25)
        lowLevel = env * first.power * gain * (0.62 + 0.38 * d.rain)
        pass.k = k; pass.level = lowLevel; pass.x = first.x; pass.id = first.cell
        const far = Math.abs(first.x) * 0.72 + 0.35
        if (!api.own) low.put(Math.sign(first.x) * far, -0.62, z + 0.25, 3.6 * lowLevel, first.color)
      } else if (!api.own) low.light.intensity = 0

      if (shop > lowLevel) low.put(shopX * 2.4, 0.5, shopZ * 0.7 - 0.4, 3.4 * (shop - lowLevel), shopColor)
      // Another car. Its light is low, white, and long, and it has the ceiling whenever no lamp does.
      other.wait -= dt
      if (!other.on && other.wait < 0 && !d.arriving && kind !== 'street' && kind !== 'country' && !d.gate && d.slow > 90 && d.lights !== 'red') { other.on = true; other.x = kind === 'motorway' ? 1.4 : 3.1; other.z = kind === 'motorway' ? 34 : -46; other.v = kind === 'motorway' ? -5.2 : 17 }
      if (other.on) {
        other.z += other.v * dt * (other.v < 0 ? 1 : 0.6)
        const m = kind === 'motorway' ? smooth(other.z, 34, 16) * smooth(other.z, 2.6, 5) : smooth(other.z, -46, -20) * smooth(other.z, -2.4, -5)
        acc[other.z > 0 ? 'back' : 'front'].addScaled(white, 0.22 * m)
        // Both are nothing at the moment they change places, so nobody sees the change.
        const glare = 0.4 * m
        if (glare > lowLevel && Math.abs(other.z) > 2) low.put(other.x, 0.42, other.z, 2.1 * (glare - lowLevel), white)
        else if (glare > 0 && lowLevel > 0) low.light.intensity *= Math.max(0, lowLevel - glare) / (1 - glare) / lowLevel
        if (other.v < 0 ? other.z < 2 : other.z > -2) { other.on = false; other.wait = 18 + rnd() * 26 }
      }

      // Waiting at the light: everything red, then everything green, then on.
      if (d.lights === 'red') {
        d.red = damp(d.red, 1, 2.2, dt)
        // It hangs over the bonnet and lies on the wet road as well, so it comes in from above and from below.
        for (const k of ['left', 'right', 'front', 'back'] as const) acc[k].multiplyScalar(1 - 0.72 * d.red)
        acc.front.addScaled(red, 0.95 * d.red); acc.right.addScaled(red, 0.3 * d.red); acc.left.addScaled(red, 0.24 * d.red); acc.back.addScaled(red, 0.08 * d.red)
        for (const h of high) h.light.intensity *= 1 - 0.75 * d.red
        if (!api.own) low.put(0.75, 0.1, -4.6, 2.6 * d.red, red)
      } else if (d.lights === 'green') { d.red = damp(d.red, 0, 0.9, dt); acc.front.addScaled(green, 0.3 * d.red) } else d.red = damp(d.red, 0, 2, dt)
      if (d.on && d.v < 9) { acc.right.addScaled(amber, d.indicator > 0 ? 0.035 : 0); acc.left.addScaled(amber, d.indicator < 0 ? 0.05 : 0) }

      for (const k of ['left', 'right', 'front', 'back'] as const) (sky[k] as any).value.copy(acc[k]).multiplyScalar(home)
      ;(dashGlow as any).value.setRGB(0.17, 0.29, 0.25).multiplyScalar((d.on ? 1.12 : 1) * (1 + 1.4 * api.dark))
      ;(dials as any).value = 1 + 3.2 * api.dark
      void dashAt

      // Through the eyelids: how much falls on the face, and from where.
      const f = (x: THREE.Color) => x.r * 0.6 + x.g * 0.3 + x.b * 0.1
      const level = f(acc.left) * 0.55 + f(acc.front) * 0.5 + f(acc.right) * 0.3 + f(acc.back) * 0.12 + lowLevel * 0.55
      api.dark = damp(api.dark, smooth(level, 0.09, 0.03), level < 0.06 ? 0.3 : 1.2, dt)
      api.face = damp(api.face, level, level > api.face ? 5.5 : 2.6, dt)
      const across = pass.id ? 0.5 + (Math.atan2(pass.x, -(first?.z ?? 1) * 0.55 - 0.6) - (g.az.value * Math.PI) / 180) * 0.42 : 0.5
      pool.x = damp(pool.x, clamp(across, -0.35, 1.35), 3, dt)
      pool.y = damp(pool.y, 0.32 + 0.16 * Math.abs(pass.k), 2.5, dt)
      if (api.own) return
      ;(lids.at as any).value.copy(pool)
      lid.setRGB(1, 0.6, 0.4).multiplyScalar(0.004 + 0.13 * Math.pow(api.face, 1.25))
      ;(lids.glow as any).value.copy(lid)
    },
  }
  return api
}
export type Passing = ReturnType<typeof passing>
declare module 'three/webgpu' { interface Color { addScaled(c: Color, k: number): this } }
THREE.Color.prototype.addScaled = function (c: THREE.Color, k: number) { this.r += c.r * k; this.g += c.g * k; this.b += c.b * k; return this }
