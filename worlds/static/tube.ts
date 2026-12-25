import * as THREE from 'three/webgpu'
import {
  abs, clamp, dot, exp, float, floor, Fn, fract, hash, If, length, max, mix, pow, sin, smoothstep, texture, uniform, uv, vec2, vec3, vec4,
} from 'three/tsl'
import { clamp as clip, damp, smooth, wander } from '@core/feel'
import { reducedMotion, type Stage } from '@core/stage'
import type { Charge } from './charge'
import { bumps } from './noise'
import { HX, HY, PX, PY } from './place'
import type { Reception } from './reception'

const W = 720
const H = 540
export const LINES = 288
/** What a cold cathode-ray white looks like next to a sodium lamp. */
const WHITE = [0.8, 0.94, 1.22]

/** The trail next to snow at about 0.3: the flash under the nail, the afterglow the window must still read through, the shimmer of a long rub. */
const FLASH = 0.5
const GLOW = 0.085
const SHIMMER = 0.012

export type Power = 'on' | 'warming' | 'folding' | 'off'

export interface Tube {
  /** The lit phosphor, y down, with mipmaps: sample a high level to know what the walls receive. */
  picture: any
  power: Power
  /** Seconds in the present state. */
  since: number
  /** Mean radiance of the whole picture, worked out rather than read back. */
  level: number
  /** 0..1, the coil's magnetic wobble, for the sound. */
  degauss: number
  /** 0..1 high voltage on the anode. */
  voltage: number
  /** 0..1 how much of the old light the phosphor still holds. */
  after: any
  toggle(on: boolean): void
  step(dt: number, t: number): void
}

const target = (mips: boolean) => {
  const rt = new THREE.RenderTarget(W, H, { type: THREE.HalfFloatType, depthBuffer: false })
  rt.texture.generateMipmaps = mips
  rt.texture.minFilter = mips ? THREE.LinearMipmapLinearFilter : THREE.LinearFilter
  rt.texture.magFilter = THREE.LinearFilter
  rt.texture.wrapS = rt.texture.wrapT = THREE.ClampToEdgeWrapping
  return rt
}

export function tube(st: Stage, air: Reception, front: Charge): Tube {
  const u = {
    seed: uniform(0), t: uniform(0), dt: uniform(1 / 60),
    w: uniform(1), h: uniform(1), at: uniform(new THREE.Vector2()), soft: uniform(0.003), thin: uniform(0), gain: uniform(1),
    wobble: uniform(0), purity: uniform(0), hold: uniform(new THREE.Vector3(31, 29, 33)), cold: uniform(0), nerve: uniform(0),
  }
  const beam = target(false)
  const glow = [target(true), target(true)]
  const last = texture(glow[0].texture)
  const fresh = texture(beam.texture)

  const scan = new THREE.NodeMaterial()
  scan.fragmentNode = Fn(() => {
    const q: any = uv().mul(2).sub(1).toVar()
    const r = length(q)
    // the degaussing coil drags the beam round while its field dies away
    q.addAssign(q.mul(u.wobble).mul(sin(r.mul(6.5).sub(u.t.mul(21))).mul(0.07)))
    q.addAssign(vec2(q.y.negate(), q.x).mul(u.wobble).mul(sin(u.t.mul(17)).mul(0.03)))
    q.subAssign(u.at)
    const size = vec2(u.w, u.h)
    const p = q.div(size)
    const over = max(abs(q).sub(size), 0).div(u.soft)
    const inside = exp(over.x.mul(over.x).add(over.y.mul(over.y)).negate())
    const s: any = clamp(p.mul(0.5).add(0.5), 0, 1).toVar()

    const line = floor(s.y.mul(LINES))
    const roll = (k: any) => hash(k)
    // snow has the bandwidth of the video amplifier: grains one line tall and a little wider than that
    const nudge = roll(line.add(u.seed.mul(3571))).mul(7)
    const gx = s.x.mul(430).add(nudge)
    const cell = floor(gx)
    const f = smoothstep(0.1, 0.9, fract(gx))
    const key = line.mul(1031).add(u.seed.mul(77347))
    const fine = mix(roll(key.add(cell)), roll(key.add(cell).add(1)), f)
    const gx2 = gx.div(5.3)
    const cell2 = floor(gx2)
    const broad = mix(roll(key.add(cell2).add(9973)), roll(key.add(cell2).add(9974)), smoothstep(0, 1, fract(gx2)))
    const grain = pow(clamp(fine.mul(0.8).add(broad.mul(0.36)).sub(0.08), 0, 1), 3.3).mul(1.12)
    const tinge = vec3(roll(key.add(cell2).add(271)), roll(key.add(cell2).add(577)), roll(key.add(cell2).add(911))).sub(0.5)

    const got = air.signal(s, line, u.seed, u.t)
    const hum = sin(s.y.mul(5.2).sub(u.t.mul(1.1))).mul(0.055).add(1)
    const noisy = grain.mul(vec3(1).add(tinge.mul(0.4))).mul(air.u.snow).mul(air.bar(s))
    let light: any = got.rgb.mul(got.a).add(noisy).mul(hum)
    // when the picture folds there is no room left for detail, only light
    light = mix(light, vec3(dot(light, vec3(0.333)).mul(0.25).add(0.3)), u.thin)
    // a magnetised mask lands the wrong beam on the wrong dot, in slow stains
    const stain = vec3(sin(q.x.mul(2.4).add(q.y.mul(1.3)).add(0.4)), sin(q.x.mul(-1.9).add(q.y.mul(2.6)).add(2.2)), sin(q.x.mul(1.2).sub(q.y.mul(3.1)).add(4.1)))
    light = light.mul(vec3(1).add(stain.mul(u.purity)))
    // Skin dragging charge off the front of the glass wakes the phosphor behind it. Nobody sees that while the beam is on.
    const cold = vec3(0).toVar()
    If(u.cold.greaterThan(0), () => {
      const spot: any = uv().sub(0.5).mul(vec2(PX / HX, PY / HY)).add(0.5)
      const woken: any = front.light.sample(spot)
      const place = spot.mul(vec2(HX * 2, HY * 2))
      // charge is never spread evenly, and it will not keep still
      const nerve = bumps(place.mul(64).add(vec2(u.nerve.mul(1.9), u.nerve.mul(-1.3))), 'b').mul(0.3).add(bumps(place.mul(170).add(vec2(u.nerve.mul(-3.1), u.nerve.mul(2.3))), 'g').mul(0.3)).add(1).max(0.2)
      const flash = vec3(0.6, 1, 0.68).mul(woken.r).mul(FLASH)
      const after = mix(vec3(0.03, 0.42, 0.36), vec3(0.1, 0.92, 0.36), smoothstep(0.1, 0.75, woken.g)).mul(pow(max(woken.g, 0), 0.85)).mul(GLOW)
      const twinkle = smoothstep(-0.2, 0.9, bumps(place.mul(110).add(vec2(u.nerve.mul(2.7), u.nerve.mul(1.7))), 'a')).mul(1.7).add(0.35)
      cold.assign(flash.add(after).mul(nerve).add(vec3(0.05, 0.55, 0.38).mul(woken.b).mul(twinkle).mul(SHIMMER)).mul(u.cold))
    })
    return vec4(light.mul(vec3(...WHITE)).mul(inside).mul(u.gain).min(60).add(cold), 1)
  })()

  const fade = new THREE.NodeMaterial()
  fade.fragmentNode = Fn(() => {
    const now = fresh.sample(uv()).rgb
    const was = last.sample(uv())
    const kept = was.rgb.mul(exp(u.hold.mul(u.dt).negate()))
    // alpha remembers for a minute what the phosphor soaked up
    const soak = max(was.a.mul(exp(u.dt.mul(-0.05))), clamp(dot(now, vec3(0.33)).mul(0.5), 0, 1).mul(0.9))
    return vec4(max(now, kept), mix(was.a, soak, clamp(u.dt.mul(5), 0, 1)))
  })()

  const quadA = new THREE.QuadMesh(scan)
  const quadB = new THREE.QuadMesh(fade)
  const picture: any = texture(glow[1].texture)
  let flip = 0
  let field = 0
  let clock = 0
  let owed = 0
  let turns = 0

  const me: Tube = {
    picture, power: 'on', since: 99, level: 0, degauss: 0, voltage: 1, after: uniform(0),
    toggle(on) {
      if (on === (me.power === 'on' || me.power === 'warming')) return
      me.power = on ? 'warming' : 'folding'
      me.since = 0
    },
    step(dt, t) {
      me.since += dt
      const s = me.since
      let level = 0
      if (me.power === 'on' || me.power === 'warming') {
        // The picture arrives too big, too soft and too dim, then the high voltage catches up with it.
        const warm = me.power === 'on' ? 1 : smooth(s, 0.35, 2.6)
        me.degauss = me.power === 'on' ? 0 : Math.exp(-s / 0.42) * smooth(s, 0, 0.04)
        me.voltage = me.power === 'on' ? 1 : smooth(s, 0.1, 1.1)
        const surge = me.power === 'on' ? 0 : Math.exp(-(((s - 1.5) / 0.5) ** 2)) * 0.12
        const breathe = 1 + 0.03 * wander(t * 1.3, 3) + 0.018 * wander(t * 4.1, 4)
        u.w.value = 1.02 + (1 - warm) * 0.1
        u.h.value = 1.02 + (1 - warm) * 0.14
        u.at.value.set(0, 0)
        u.soft.value = 0.004 + (1 - warm) * 0.05
        u.thin.value = (1 - warm) * 0.35
        u.gain.value = (warm ** 1.6 + surge) * breathe
        const shaky = reducedMotion ? 0 : 1
        u.wobble.value = me.power === 'on' ? 0 : Math.exp(-Math.max(0, s - 0.4) / 0.38) * shaky
        u.purity.value = me.power === 'on' ? 0 : Math.exp(-Math.max(0, s - 0.5) / 0.5) * 0.7
        level = air.level * u.gain.value
        me.after.value = damp(me.after.value, warm, 1.2, dt)
        if (me.power === 'warming' && s > 5) me.power = 'on'
      } else {
        me.degauss = 0
        me.voltage = 0
        u.wobble.value = u.purity.value = 0
        // Height goes first, all at once. Width follows, slower as it nears the middle. Then a dot that will not leave.
        const h = Math.max(0.0035, (1 - smooth(s, 0.015, 0.17)) ** 1.5)
        const w = Math.max(0.006, 1 - smooth(s, 0.13, 0.6) ** 0.55 * (1 - 0.006))
        const dot = smooth(s, 0.5, 0.75)
        u.w.value = w * (1 + 0.03 * smooth(s, 0.05, 0.14))
        u.h.value = h
        u.thin.value = smooth(s, 0.04, 0.16)
        u.at.value.set(dot * 0.012 * wander(s * 0.5, 7), dot * 0.02 + dot * 0.01 * wander(s * 0.4, 8))
        u.soft.value = 0.004 + 0.007 * smooth(s, 0.03, 0.2) + dot * (0.012 + 0.03 * smooth(s, 0.8, 7))
        const packed = Math.min(26, 1 / Math.max(0.03, Math.sqrt(w * h)) ** 1.15)
        const linger = Math.exp(-Math.max(0, s - 0.62) / 1.5) * 0.6 + Math.exp(-Math.max(0, s - 0.62) / 4) * 0.12
        u.gain.value = s > 14 ? 0 : packed * (s < 0.62 ? 1 - 0.25 * smooth(s, 0.2, 0.62) : 0.75 * linger / 0.72)
        level = Math.min(1.1 * air.level, u.gain.value * Math.max(w, 0.02) * Math.max(h, 0.02) * 0.4)
        me.after.value *= Math.exp(-dt * (s < 1.5 ? 0.55 : s < 8 ? 0.14 : 0.03))
        if (me.power === 'folding' && s > 14) me.power = 'off'
      }
      me.level = level

      // Fifty fields a second would strobe against the screen's own sixty; twenty-seven just looks alive.
      clock += dt
      if (clock > 1 / 27 || me.power === 'folding') { clock %= 1 / 27; field = (field + 1) % 997; u.seed.value = field }
      u.t.value = t % 1000
      u.cold.value = me.power === 'on' || me.power === 'warming' ? 0 : smooth(s, 0.5, 1.6)
      u.nerve.value = reducedMotion ? 0 : (t * 2.2) % 1600
      // A dead tube with nothing alight in it is a black picture. Its memory only has to be kept, not drawn sixty times a second.
      owed += dt
      if (me.power === 'off' && !front.alight && ++turns % 10) return
      u.dt.value = clip(owed, 0.001, 0.3)
      owed = 0
      const { renderer } = st
      const before = renderer.getRenderTarget()
      renderer.setRenderTarget(beam)
      quadA.render(renderer)
      const into = glow[flip]
      last.value = glow[1 - flip].texture
      renderer.setRenderTarget(into)
      quadB.render(renderer)
      renderer.setRenderTarget(before)
      picture.value = into.texture
      flip = 1 - flip
    },
  }
  void float
  return me
}
