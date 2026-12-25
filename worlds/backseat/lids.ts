import * as THREE from 'three/webgpu'
import { abs, convertToTexture, exp, float, floor, Fn, fract, If, Loop, luminance, max, mix, rtt, screenUV, sin, smoothstep, uniform, uv, vec2, vec3, vec4 } from 'three/tsl'
import { clamp, damp } from '@core/feel'
import { flat } from './noise.ts'

type N = any
/** Everything the eyelids know. `shut` 0 wide open, 1 closed. The rest is light, measured in the scene. */
export const lids = {
  shut: uniform(0),
  /** What comes through skin: how strong, and where on the lid it falls. */
  glow: uniform(new THREE.Color(0, 0, 0)), at: uniform(new THREE.Vector2(0.5, 0.6)), wide: uniform(0.5),
  /** Wet lashes smear bright lamps into tall streaks. */
  smear: uniform(0),
  heavy: uniform(0),
  aspect: uniform(1.6),
  time: uniform(0),
}
const hash = (x: N): N => fract(sin(x.mul(127.1)).mul(43758.5453))

export function lidPass(color: N): N {
  const tex: N = color.isTextureNode ? color : convertToTexture(color)
  // Two tiny copies of the picture. One is all an eyelid can see; the other is tall streaks.
  const small: N = (rtt as any)(Fn(() => {
    const s: N = vec3(0).toVar()
    Loop(16, ({ i }: any) => { const k: N = float(i); s.addAssign(tex.sample((uv() as N).add(vec2(k.mod(4).sub(1.5).div(4 * 48), floor(k.div(4)).sub(1.5).div(4 * 30)))).level(0).rgb.min(6)) })
    return vec4(s.div(16), 1)
  })(), 48, 30, { type: THREE.HalfFloatType })
  // And what the lid makes of that one: milk.
  const milk: N = (rtt as any)(Fn(() => {
    const s: N = vec4(0).toVar()
    Loop(48, ({ i }: any) => {
      const k: N = float(i), a: N = k.mul(2.399963), r: N = k.add(0.5).div(48).sqrt().mul(0.24), w: N = exp(r.mul(r).mul(-40))
      s.addAssign(vec4(small.sample((uv() as N).add(vec2(a.cos().mul(0.7), a.sin()).mul(r))).level(0).rgb.mul(w), w))
    })
    return vec4(s.rgb.div(s.a), 1)
  })(), 48, 30, { type: THREE.HalfFloatType })
  // Gathered first, so that a lamp two pixels wide leaves a streak and not a string of beads.
  const bright: N = (rtt as any)(Fn(() => {
    const s: N = vec3(0).toVar()
    Loop(16, ({ i }: any) => { const k: N = float(i); s.addAssign(max(tex.sample((uv() as N).add(vec2(k.mod(4).sub(1.5).div(4 * 240), floor(k.div(4)).sub(1.5).div(4 * 60)))).level(0).rgb.sub(1.1), 0).min(14)) })
    return vec4(s.div(16), 1)
  })(), 240, 60, { type: THREE.HalfFloatType })
  const smearTex: N = (rtt as any)(Fn(() => {
    const s: N = vec3(0).toVar()
    Loop(45, ({ i }: any) => { const o: N = float(i).sub(22).div(60); s.addAssign(bright.sample((uv() as N).add(vec2(o.mul(0.05), o))).level(0).rgb.mul(exp(abs(o).mul(-10)).mul(smoothstep(0.367, 0.18, abs(o))))) })
    return vec4(s.div(7), 1)
  })(), 240, 60, { type: THREE.HalfFloatType })

  // Kept as a picture of its own. The stage reads what it is given twice, for the glow and for the film, and would work it out twice.
  return convertToTexture(Fn(() => {
    const p: N = screenUV
    // up is up from here on
    const x: N = p.x.sub(0.5).mul(2), y: N = float(1).sub(p.y)
    const shut: N = lids.shut
    const seen: N = tex.sample(p).rgb.toVar()
    const wet: N = smearTex.sample(p).rgb.mul(lids.smear)
    const dimmed: N = seen.mul(mix(float(1), float(0.72), shut)).add(wet).toVar()
    const result: N = dimmed.min(40).toVar()

    // The lid comes down as an arc and flattens; the lower one rises a little to meet it.
    const edge: N = mix(float(1.42), float(0.2), shut).sub(x.mul(x).mul(mix(float(0.30), float(0.05), shut)))
    const lower: N = mix(float(-0.30), float(0.215), smoothstep(0.1, 1, shut)).add(x.mul(x).mul(mix(float(0.24), float(0.02), shut)))
    const blur: N = mix(float(0.17), float(0.07), shut)
    const below: N = edge.sub(y)
    const over: N = smoothstep(blur, blur.mul(-0.35), below)
    const under: N = smoothstep(blur.mul(0.9), blur.mul(-0.3), y.sub(lower))
    // Between the lids there is nothing but the night, and that is most of the picture for most of the way.
    ;(If as any)(below.lessThan(0.27).or(y.sub(lower).lessThan(0.17)).or(shut.greaterThan(0.84)), () => {

    // Lashes: far too close to be sharp. Two rows, each hair with its own length and lean.
    const comb = (count: number, seed: number, len: number, fan: number, soft: number): N => {
      const px: N = x.mul((lids.aspect as N).mul(0.5)).sub(below.mul(x).mul(fan))
      const q: N = px.mul(count).add(seed)
      const cell: N = floor(q)
      const h: N = hash(cell.add(seed * 3.7)), h2: N = hash(cell.add(seed * 9.1 + 4))
      const L: N = h.mul(0.6).add(0.55).mul(len)
      const k: N = below.div(L)
      const lean: N = h2.sub(0.5).mul(0.7).mul(k.mul(k)).add(h.sub(0.5).mul(0.4))
      const w: N = float(0.17).mul(float(1).sub(k.clamp(0, 1).mul(0.75)))
      const d: N = abs(fract(q).sub(0.5).add(lean))
      return smoothstep(w.add(soft), w.mul(0.35), d).mul(smoothstep(1.05, 0.55, k)).mul(smoothstep(-0.12, 0.02, below))
    }
    const lash: N = max(comb(15, 2.3, 0.2, 0.5, 0.36), comb(23, 7.9, 0.14, 0.62, 0.42).mul(0.8)).mul(smoothstep(0.05, 0.4, shut)).mul(0.93)
    // A few of the lower ones, short.
    const lashLow: N = (() => {
      const up: N = y.sub(lower)
      const q: N = x.mul((lids.aspect as N).mul(0.5)).mul(19).add(up.mul(x).mul(5))
      const h: N = hash(floor(q).add(31))
      const k: N = up.div(h.mul(0.05).add(0.045))
      return smoothstep(0.42, 0.05, abs(fract(q).sub(0.5))).mul(smoothstep(1, 0.4, k)).mul(smoothstep(-0.08, 0.01, up)).mul(smoothstep(0.35, 0.7, shut)).mul(0.7)
    })()

    // Skin with light behind it. Red gets through, a little orange when it is strong, and it is never even.
    const aspect: N = lids.aspect
    const drift: N = vec2((lids.time as N).mul(0.05), (lids.time as N).mul(-0.03))
    const mottled: N = flat.plain(p.mul(vec2(aspect, 1)).mul(2.3).add(drift)).add(flat.other(p.mul(vec2(aspect, 1)).mul(1.9).sub(drift.mul(1.7)))).mul(0.16)
      .add(flat.other(p.mul(vec2(aspect, 1)).mul(7).sub(drift)).mul(0.07)).add(1)
    const through: N = luminance(milk.sample(p).level(0).rgb).mul(0.2)
    const off: N = p.sub(lids.at).mul(vec2(aspect, 1)).div(lids.wide)
    const pool: N = exp(off.dot(off).negate())
    const level: N = (lids.glow as N).mul(pool.mul(0.9).add(0.16)).add(vec3(1, 0.62, 0.4).mul(through)).mul(mottled)
    const red: N = level.r.mul(vec3(1, 0.085, 0.03)).add(level.r.mul(level.r).mul(vec3(0.25, 0.14, 0.03))).add(vec3(0.0030, 0.0008, 0.0009).mul(mottled))
    // Rims of the lids catch almost nothing while they are open.
    const skin: N = red.mul(smoothstep(0.2, 1, shut).mul(0.96).add(0.04))

    const hair: N = float(1).sub(lash.mul(float(1).sub(over))).mul(float(1).sub(lashLow))
    const opened: N = dimmed.mul(hair).add(skin.mul(0.25).mul(float(1).sub(hair)))
    // They meet with nothing between them, not even a dial.
    const closed: N = max(max(over, under), smoothstep(0.86, 0.97, shut))
    // Not even the moon shows through as a disc.
    const past: N = opened.min(closed.oneMinus().pow(2).mul(40).add(0.4))
    result.assign((mix as any)(past, skin, closed))
    })
    return vec4(result, 1)
  })())
}

/**
 * The muscle. Holding lets the lids fall: they hesitate, then go. Letting go lifts them, slower the sleepier you are.
 * A quick press is a blink. Tired eyes blink by themselves and sometimes start to close.
 */
export function eyelids() {
  let v = 0
  let own = 0, ownFor = 0, next = 3.5
  const e = {
    shut: 0, shutFor: 0, openFor: 0, sleepy: 0, held: false,
    /** Someone else's limit: carried and pretending, they do not open far. */
    most: 0,
    /** How bright it is out there, 0..1. Light opens you a little, dark lets you sink. */
    step(dt: number, down: boolean, rnd: () => number) {
      e.held = down
      next -= dt
      if (next < 0 && !down && e.shut < 0.3) { own = 1; ownFor = 0.09 + e.sleepy * 0.22 * rnd(); next = 2.2 + rnd() * (6.5 - e.sleepy * 2.5) }
      if (own) { ownFor -= dt; if (ownFor < 0) own = 0 }
      const droop = e.most > 0 ? e.most : 0.16 * e.sleepy
      const want = down ? 1.02 : own ? 0.97 : droop
      // Heavier near the bottom, sticky at the very end.
      const closing = want > e.shut
      const hz = closing ? (own ? 5.2 : 1.05 + 1.3 * e.shut) : (own || e.shutFor < 0.35 ? 3.4 : 1.35 - 0.6 * e.sleepy) * (0.45 + 0.55 * clamp((1.05 - e.shut) * 5))
      const w = hz * 6.283
      const c = 2 * w * 0.94
      const n = Math.max(1, Math.ceil(dt * 240))
      for (let i = 0; i < n; i++) { v += (w * w * (want - e.shut) - c * v) * (dt / n); e.shut += v * (dt / n) }
      if (e.shut > 1) { e.shut = 1; v = Math.min(v, 0) }
      if (e.shut < 0) { e.shut = 0; v = Math.max(v, 0) }
      if (e.shut > 0.93) { e.shutFor += dt; e.openFor = 0 } else { e.openFor += dt; if (e.shut < 0.6) e.shutFor = 0 }
      e.sleepy = damp(e.sleepy, clamp(0.25 + e.sleepyWant), 0.12, dt)
      ;(lids.shut as any).value = e.shut
      ;(lids.heavy as any).value = e.sleepy
      const half = Math.max(0, 1 - Math.abs(e.shut - 0.55) / 0.42)
      ;(lids.smear as any).value = 0.014 + Math.pow(half, 1.8) * (e.most > 0 ? 0.12 : 0.8)
    },
    sleepyWant: 0,
    /** Somebody tapped. */
    blink(seconds = 0.15) { own = 1; ownFor = seconds },
  }
  return e
}
export type Eyelids = ReturnType<typeof eyelids>
