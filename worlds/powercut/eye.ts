// An eye, not a fade. Two kinds of receptor with their own patience, a retina that keeps the shape of the last
// bright thing, colour that leaves and comes back blue, and the loss of small detail.
import * as THREE from 'three/webgpu'
import { NodeMaterial, NodeUpdateType, QuadMesh, RenderTarget, RendererUtils } from 'three/webgpu'
import {
  Fn, clamp, dot, float, floor, fract, hash, log2, max, mix, passTexture, pow, screenCoordinate, screenSize, screenUV, smoothstep, sqrt, texture, uniform, uv, vec2, vec3, vec4,
} from 'three/tsl'
import { clamp as keep, damp } from '@core/feel'

const u = {
  gain: uniform(1), rods: uniform(0), rodGain: uniform(1), low: uniform(0.0035), high: uniform(0.045), acuity: uniform(0), noise: uniform(0), ghost: uniform(0), dazzle: uniform(0),
  squash: uniform(0.62), pivot: uniform(0.3), dt: uniform(1 / 60), up: uniform(4), down: uniform(0.35), frame: uniform(0), lids: uniform(0), veil: uniform(0), rise: uniform(0), wipe: uniform(0), blue: uniform(0), under: uniform(0),
}

/** What the retina has been staring at, small and slow. */
class Retina extends (THREE.Node as any) {
  a = new RenderTarget(160, 96, { depthBuffer: false, type: THREE.HalfFloatType })
  b = new RenderTarget(160, 96, { depthBuffer: false, type: THREE.HalfFloatType })
  old = texture(this.a.texture)
  now: any
  quad = new (QuadMesh as any)()
  mat: NodeMaterial | null = null
  keep: any
  constructor(public source: any) {
    super('vec4')
    this.updateBeforeType = NodeUpdateType.FRAME
    this.now = passTexture(this as any, this.b.texture)
  }
  updateBefore(frame: any) {
    const { renderer } = frame
    this.keep = RendererUtils.resetRendererState(renderer, this.keep)
    const t = this.a; this.a = this.b; this.b = t
    this.old.value = this.a.texture
    this.now.value = this.b.texture
    this.quad.material = this.mat!
    renderer.setRenderTarget(this.b)
    this.quad.render(renderer)
    RendererUtils.restoreRendererState(renderer, this.keep)
  }
  setup(builder: any) {
    if (!this.mat) {
      this.mat = new NodeMaterial()
      this.mat.fragmentNode = Fn(() => {
        const at = uv()
        const s = vec2(1 / 160, 1 / 96).mul(0.3)
        const seen = this.source.sample(at.add(s)).rgb.add(this.source.sample(at.sub(s)).rgb).add(this.source.sample(at.add(s.mul(vec2(1, -1)))).rgb).add(this.source.sample(at.add(s.mul(vec2(-1, 1)))).rgb).mul(0.25)
        const l = clamp(dot(seen, vec3(0.25, 0.65, 0.1)).mul(u.gain).mul(0.42).sub(0.06), 0, 1)
        const was = this.old.sample(at).r.mul(u.wipe.oneMinus())
        const k = l.greaterThan(was).select(u.up, u.down).mul(u.dt).min(1)
        return vec4(mix(was, l, k), 0, 0, 1)
      })()
    }
    builder.getNodeProperties(this).source = this.source
    return this.now
  }
}

/** Goes into the stage as its `hdr` pass. Takes real light, gives back what is perceived. */
export function perceive(color: any) {
  const retina = new Retina(color) as any
  return Fn(() => {
    const px = vec2(1).div(screenSize)
    const cell = screenCoordinate.xy.add(u.frame.mul(vec2(31.7, 57.3)))
    const h1 = hash(cell.x.floor().add(cell.y.floor().mul(4099)))
    const night = vec3(0.06, 0.52, 0.72)
    const base: any = color.sample(screenUV).rgb.toVar()
    // whichever colour is strongest decides, or a red door would fall into the night before the green wall beside it
    const most = (c: any) => max(c.r, c.g, c.b)
    const rodAt = (l: any) => u.rods.mul(smoothstep(log2(u.high), log2(u.low), log2(l.add(1e-7))))
    const w0: any = rodAt(most(base)).toVar()
    // fewer, coarser receptors: neighbours are pooled, and the pool jitters
    const r = max(w0.mul(u.acuity), u.rise.mul(1.6)).mul(screenSize.y.div(900))
    const a = h1.mul(6.283)
    const cs = vec2(a.cos(), a.sin())
    let sum: any = base.mul(1.4)
    for (let i = 0; i < 6; i++) {
      const g = i * 2.39996, d = Math.sqrt((i + 0.7) / 6)
      const o = vec2(Math.cos(g) * d, Math.sin(g) * d)
      const turned = vec2(cs.x.mul(o.x).sub(cs.y.mul(o.y)), cs.y.mul(o.x).add(cs.x.mul(o.y)))
      // a flame must not smear over the dark
      const near: any = color.sample(screenUV.add(turned.mul(r).mul(px))).rgb.toVar()
      sum = sum.add(near.min(base.mul(6).add(0.004)))
    }
    const pool: any = sum.div(7.4)
    // a star is one receptor's business and does not get averaged away
    const alone = smoothstep(1.5, 3, dot(base, night).div(dot(pool, night).add(1e-7))).mul(float(1).sub(u.rise))
    const c: any = mix(pool, base, alone).toVar()
    // still full of the lit room, it cannot make out anything dim. What the upscaler holds on to for a few frames goes with it
    c.mulAssign(smoothstep(u.veil.mul(0.2), u.veil.add(1e-6), most(c)))
    const scot = dot(c, night)
    // a flame in somebody else's window stays the colour of a flame
    const ember = smoothstep(1.0, 2.1, c.r.div(c.b.add(1e-6))).mul(smoothstep(0.0005, 0.0025, c.r))
    const w = rodAt(most(c))
    // tired of nothing, they answer to ratios: a doorway and the wall beside it can both be seen
    const felt = pow(scot.mul(u.rodGain).max(1e-6).div(u.pivot), u.squash).mul(u.pivot)
    // next to a flame the night looks less blue than it does alone
    const cold = mix(mix(vec3(0.36, 0.55, 1.0), vec3(0.47, 0.6, 0.86), u.blue), vec3(1.0, 0.56, 0.22), ember)
    const seen: any = mix(c.mul(u.gain), cold.mul(felt).mul(1.45), w.mul(0.93)).toVar()
    // beside a flame the night's receptors give up long before the day's have anything to say. A torch across the street
    // falls in between, and would look darker than the wall it shines on
    const held = pow(scot.min(u.high).mul(u.rodGain).max(1e-6).div(u.pivot), u.squash).mul(u.pivot)
    seen.addAssign(cold.mul(held).mul(1.35).mul(u.under.sub(w).max(0)).mul(u.under.greaterThan(0).select(smoothstep(0.05, 0.015, most(c)), 0)))
    // the grain of seeing in the dark: soft, crawling, strongest where there is almost nothing
    const s: any = screenUV.mul(vec2(screenSize.x.div(screenSize.y), 1)).mul(380)
    const beat = floor(u.frame.div(5))
    const blob = (k: number, at: any): any => {
      const q: any = at.add(vec2(hash(beat.add(k)), hash(beat.add(k + 700))).mul(97)).add(50)
      const i: any = floor(q), f: any = smoothstep(vec2(0), vec2(1), fract(q))
      const n = (o: any) => { const c: any = i.add(o); return hash(c.x.add(c.y.mul(1153)).add(k * 7919)) }
      return mix(mix(n(vec2(0, 0)), n(vec2(1, 0)), f.x), mix(n(vec2(0, 1)), n(vec2(1, 1)), f.x), f.y).sub(0.5)
    }
    const grain = blob(1, s).add(blob(19, s.mul(0.43)).mul(0.8))
    const level = dot(seen, vec3(0.3, 0.5, 0.2))
    seen.addAssign(vec3(0.62, 0.78, 1.0).mul(grain.mul(sqrt(max(level, 0.0)).mul(0.045).add(0.004)).mul(u.noise).mul(w0)))
    // what the retina calls black is not black
    seen.addAssign(vec3(0.0052, 0.0062, 0.0085).mul(u.noise).mul(w0.mul(0.6).add(0.4)))
    // the last bright thing, still there: green-white, then violet, then gone
    const g = retina.r
    const tint = mix(mix(vec3(0.1, 0.12, 0.3), vec3(0.34, 0.12, 0.36), smoothstep(0.05, 0.3, g)), vec3(0.42, 0.62, 0.5), smoothstep(0.3, 0.8, g))
    const room = float(1).div(level.mul(9).add(1))
    seen.addAssign(tint.mul(pow(g, 1.25)).mul(u.ghost).mul(room))
    // and it is tired where it stared
    seen.mulAssign(float(1).sub(g.mul(0.35).mul(u.ghost.min(1))))
    seen.addAssign(seen.mul(u.dazzle))
    const slit = float(1).sub(u.lids).mul(0.62)
    const lid = smoothstep(slit, slit.sub(0.16), screenUV.y.sub(0.5).abs())
    return vec4(max(seen, vec3(0)).mul(mix(float(1), lid, u.lids.mul(8).min(1))), 1)
  })()
}

/** log10 of the most an eye can turn the light up, and how much of that the quick half of it can do. */
const MOST = 2.85, CONES = 1.02

export interface Eye {
  /** log10 of how much the light is turned up. 0 in a lit room, about 2.8 after a minute of nothing. */
  readonly gain: number
  readonly open: number
  /** 0..1 how far the slow half has come, whatever it is looking at. */
  readonly ready: number
  /**
   * Light reaching the eye now, where 1 is the lit living room, and how much more a flame adds to it. A flame blinds
   * the patch of eye it falls on; the rest of the eye keeps most of its night.
   */
  see(light: number, flame: number, dt: number, sky?: number): void
  /** Pretend it has been sitting here for this long. */
  settle(light: number, seconds: number): void
  /** Straight out of a lit room. */
  reset(): void
}

export const tune = u
export function eye(): Eye {
  let cones = 0
  let rods = 0
  // the slow chemistry: how far the rods could go if it were dark this instant
  let ready = 0
  let bleach = 1
  let frame = 0
  let glare = 0
  let fire = 0, night = 0, before = 0, day = 0
  // the first notch of the dark comes in seconds and is what finds the doorway
  let quick = 0, wipe = 0
  const need = (light: number) => keep(-Math.log10(Math.max(1e-6, light)), -0.15, MOST)
  function step(ambient: number, flame: number, dt: number) {
    const want = need(ambient + flame), still = need(ambient)
    fire = damp(fire, keep(flame / 0.03), flame > 0.02 ? 16 : 3, dt)
    const have = cones + rods
    glare = damp(glare, keep((have - want) * 0.9, 0, 2.2), have - want > glare ? 30 : 3.2, dt)
    if (want < have) {
      // light hurts at once and is dealt with quickly
      const k = 1 - Math.exp(-dt * (5.5 + 9 * fire))
      const drop = (have - want) * k
      const fromRods = Math.min(rods, drop * 0.75)
      rods -= fromRods
      cones = Math.max(-0.15, cones - (drop - fromRods))
    } else {
      cones = damp(cones, Math.max(cones, Math.min(want, CONES)), 0.42, dt)
      rods = damp(rods, Math.min(Math.max(0, want - CONES), ready), 1.4, dt)
    }
    quick = damp(quick, ambient < 0.02 ? 1 : 0, ambient < 0.02 ? 0.42 : 6, dt)
    const most = Math.min(MOST, CONES + ready + 0.36 * quick * (1 - ready / (MOST - CONES))) - fire * 0.35
    const see = Math.min(still - fire * keep((still - 1.5) * 1.15, 0.3, 1.55), most)
    night = damp(night, see - glare * fire * 0.6, see > night ? 1.7 : 5 + 14 * fire, dt)
    // starlight on the balcony is still darkness as far as the chemistry goes
    const r = (ambient < 0.02 ? MOST - CONES : Math.max(0, still - CONES)) * (1 - 0.2 * fire)
    if (r >= ready - 0.02) { bleach = damp(bleach, 0, 0.2, dt); ready = Math.min(damp(ready, MOST - CONES, 0.055 * (1 - bleach), dt), (MOST - CONES) * (1 - 0.15 * fire)) }
    else {
      // a tube light undoes a minute in a second or two, a candle takes its time
      const harm = (ready - r) ** 2
      ready = damp(ready, r, 0.16 * harm, dt)
      bleach = Math.min(1, bleach + (harm * 0.3 + (ambient > 0.2 ? 0.05 : 0)) * dt)
    }
  }
  return {
    get gain() { return cones + rods },
    get open() { return rods / (MOST - CONES) },
    get ready() { return (ready / (MOST - CONES)) * keep(cones / CONES) },
    see(light, flame, dt, sky = 0) {
      step(light, flame, dt)
      frame++
      u.veil.value = light < before * 0.4 ? 0.05 : Math.max(0, u.veil.value - dt * 0.17)
      u.rise.value = light > before * 2.5 + 0.02 ? 1 : Math.max(0, u.rise.value - dt / 0.12)
      before = light
      const g = cones + rods, n = Math.max(g, night)
      // out of doors the street comes back slowly enough for half the picture to be seen by day and half by night
      const lit = keep((light - 0.017) / 0.012) * sky
      day = damp(day, lit, lit > day ? 30 : 3, dt)
      const both = Math.max(fire, day)
      const dim = keep((n - 0.25) / 0.9)
      u.gain.value = 10 ** g
      // a flare takes the rods away altogether for a moment; without that the room turns blue around it
      u.rods.value = keep((n - 1.0) / 0.75) * (1 - fire * keep(glare * 1.6)) * (1 - day)
      u.blue.value = fire * (1 - sky)
      u.under.value = u.rods.value * fire * sky
      // under an open sky there is more to tell apart: roofs sink, stars stand out
      u.squash.value = 0.62 + 0.22 * sky * keep((n - 1.6) / 1.1)
      u.wipe.value = wipe > 0 ? 1 : 0
      if (dt > 0) wipe--
      u.rodGain.value = 10 ** n
      u.low.value = 0.0035 * (0.00002 / 0.0035) ** both
      u.high.value = 0.045 * (0.0005 / 0.045) ** both
      u.acuity.value = 1.2 + 1.9 * keep((n - CONES) / 1.6)
      u.noise.value = dim * (1.25 - 0.5 * keep((n - CONES) / 1.6))
      u.ghost.value = keep((g - 0.12) / 0.5) * 0.5 * (1 - 0.86 * fire)
      u.dazzle.value = Math.min(1.6, glare * 0.35)
      u.dt.value = dt
      u.up.value = 5
      u.down.value = 0.3 + 1.5 * fire
      u.frame.value = frame % 4096
    },
    reset() { day = 0; cones = 0; rods = 0; ready = 0; bleach = 1; glare = 0; fire = 0; night = 0; quick = 0; wipe = 3 },
    settle(light, seconds) { for (let s = 0; s < seconds; s += 0.1) step(light, 0, 0.1) },
  }
}
/** 0 open, 1 shut. */
export const lids = (v: number) => { u.lids.value = v }
