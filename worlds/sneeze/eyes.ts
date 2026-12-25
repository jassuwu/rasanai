import * as THREE from 'three/webgpu'
import {
  Fn, If, Loop, convertToTexture, dot, exp, float, length, max, mix, mx_noise_float, normalize, pow, rtt, screenUV, sin, smoothstep, texture, uniform, uv, vec2, vec3, vec4,
} from 'three/tsl'
import { random } from '@core/feel'
import { SUN_COLOR } from './sun.ts'

/** Everything between the room and the person looking at it: tears, lids, lashes, the nose, blood. */
export const eyes = {
  /** 0 open .. 1 shut, each lid on its own */
  upper: uniform(0), lower: uniform(0),
  /** water along the lower lid and over the lens */
  wet: uniform(0), slide: uniform(0),
  /** direct sun on the face, and how squarely it is being looked at */
  sun: uniform(0), stare: uniform(0),
  /** the pressure behind the picture */
  push: uniform(0), pulse: uniform(0),
  noseUp: uniform(0), noseSide: uniform(0), scrunch: uniform(0), flare: uniform(0),
  /** sun direction in view space */
  sunView: uniform(new THREE.Vector3(0.5, 0.4, -0.7)),
  aspect: uniform(1.6), time: uniform(0),
  tremble: uniform(0),
}

/** Real lashes: uneven, in little wet groups, curling away. Drawn once, far out of focus. r is the upper row, g the lower. */
function lashes() {
  const W = 2048, H = 512
  const rnd = random(19)
  const draw = (count: number, reach: number, thick: number, blur: number) => {
    const c = document.createElement('canvas'); c.width = W; c.height = H
    const x = c.getContext('2d')!
    x.fillStyle = '#000'; x.fillRect(0, 0, W, H)
    x.filter = `blur(${blur}px)`
    x.fillStyle = '#fff'
    for (let i = 0; i < count; i++) {
      const u = (i + rnd.range(-0.35, 0.35)) / count
      const clump = Math.round(u * count / 3.4) * 3.4 / count
      const x0 = u * W, len = H * reach * rnd.range(0.55, 1) * (1 - Math.pow(Math.abs(u - 0.5) * 2, 4) * 0.35)
      const tip = (u + (clump - u) * 0.72 + (u - 0.5) * 0.1) * W + rnd.range(-6, 6)
      const bow = rnd.range(-14, 14), w = thick * rnd.range(0.7, 1.25)
      x.beginPath(); x.moveTo(x0 - w, -14); x.quadraticCurveTo((x0 + tip) / 2 + bow - w * 0.6, len * 0.5, tip, len)
      x.quadraticCurveTo((x0 + tip) / 2 + bow + w * 0.6, len * 0.5, x0 + w, -14); x.fill()
    }
    return x.getImageData(0, 0, W, H).data
  }
  const a = draw(74, 0.94, 11, 6), b = draw(58, 0.62, 8, 7)
  const out = new Uint8Array(W * H * 4)
  for (let i = 0; i < W * H; i++) { out[i * 4] = a[i * 4]; out[i * 4 + 1] = b[i * 4]; out[i * 4 + 3] = 255 }
  const t = new THREE.DataTexture(out, W, H, THREE.RGBAFormat)
  t.wrapS = THREE.ClampToEdgeWrapping
  t.generateMipmaps = true
  t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter
  t.needsUpdate = true
  return t
}

const E = eyes
let drag: any[] = [], dragging = true
const glare = uniform(1)
/** Open, dry eyes drag nothing across the picture, so nothing is made for them. */
export function rested() {
  const much = E.upper.value * 1.5 + E.wet.value * 0.8 - 0.004
  glare.value = Math.min(1, Math.max(0, much * 50))
  if (much > 0 === dragging) return
  dragging = much > 0
  for (const d of drag) d.autoUpdate = dragging
}
const SKIN = vec3(0.42, 0.215, 0.125)

export function look(color: any) {
  const src: any = convertToTexture(color)

  // What is bright enough to flare, small; then dragged up and down across the lashes and the edge of the tears.
  const bright: any = rtt(Fn(() => {
    // Weighed down by its own brightness, so one hot pixel on a knuckle does not become a row of lights.
    const sum = vec4(0).toVar()
    for (const [x, y] of [[-1, -1], [1, -1], [-1, 1], [1, 1], [0, 0]]) {
      const c = src.sample(uv().add(vec2(x, y).mul(vec2(0.0022, 0.0035)))).rgb
      const l = dot(c, vec3(0.2126, 0.7152, 0.0722))
      sum.addAssign(vec4(c.mul(smoothstep(1.6, 5, l)).min(26), 1).div(l.add(1)))
    }
    return vec4(sum.rgb.div(sum.a), 1)
  })(), null, null, { resolutionScale: 1 / 8 } as any)
  const streaks: any = rtt(Fn(() => {
    const at = uv()
    const sum = vec3(0).toVar()
    const reach = E.upper.mul(0.42).add(0.05)
    for (const [slant, tint, gain] of [[0.0, [1, 0.93, 0.82], 1], [0.16, [1, 0.8, 0.62], 0.55], [-0.13, [0.88, 0.95, 1], 0.5]] as const) {
      Loop(22, ({ i }: any) => {
        const k = float(i).add(0.5).div(22).mul(2).sub(1)
        const d = k.mul(k.abs()).mul(reach)
        sum.addAssign(bright.sample(at.add(vec2(d.mul(slant), d))).rgb.mul(vec3(...tint)).mul(exp(k.abs().mul(-3.2))).mul(gain / 22))
      })
    }
    return vec4(sum, 1)
  })(), null, null, { resolutionScale: 1 / 4 } as any)
  const lashTex = lashes()
  drag = [bright, streaks]

  // A texture and not an expression: bloom and film both read it, and this is far too much work to do twice.
  return convertToTexture(Fn(() => {
    const at = screenUV
    const px = at.x.sub(0.5).mul(E.aspect).toVar()              // screen heights from the middle, y up
    const py = float(1).sub(at.y).toVar()
    const wide = at.x.sub(0.5).mul(2)

    // --- lids: two soft curves that meet a little below the middle
    const shake = sin(E.time.mul(61)).mul(0.6).add(sin(E.time.mul(97).add(1)).mul(0.4)).mul(E.tremble).mul(0.006)
    // shut is a little further than touching, or the blur of the two edges leaves a crack between them
    const press = smoothstep(0.93, 1, E.upper).mul(0.034)
    const uy = mix(float(1.34), float(0.47), E.upper).sub(wide.mul(wide).mul(mix(float(0.34), float(0.05), E.upper))).add(shake).sub(press)
    const ly = mix(float(-0.3), float(0.47), E.lower).add(wide.mul(wide).mul(mix(float(0.22), float(0.045), E.lower))).add(shake.mul(0.5)).add(press)
    const above = py.sub(uy), below = ly.sub(py)

    // --- tears: a full lower lid is a small lens lying on its side
    // dry eyes, which is most of the time, have no use for any of it
    const n1 = float(0).toVar(), n2 = float(0).toVar(), pool = float(0).toVar()
    const depth = E.wet.mul(0.12).add(0.012)
    If(E.wet.greaterThan(0.002), () => {
      n1.assign(mx_noise_float(vec3(px.mul(3.1), py.mul(2.1).add(E.slide), E.time.mul(0.12))))
      n2.assign(mx_noise_float(vec3(px.mul(7.7).add(4), py.mul(4.3).add(E.slide.mul(1.9)), E.time.mul(0.21))))
      const ripple = mx_noise_float(vec3(px.mul(5), E.time.mul(0.5), 2)).mul(0.25).add(1)
      pool.assign(smoothstep(depth.mul(ripple), 0, below.negate()))
    })
    const film = vec2(n1.add(n2.mul(0.5)), n2.sub(n1.mul(0.6))).mul(E.wet).mul(0.0105)
    const lens = pool.mul(pool).mul(E.wet.mul(0.9).add(0.1))

    // --- pressure: the picture swells from the middle and beats
    const r2 = px.mul(px).add(py.sub(0.5).mul(py.sub(0.5)))
    const swell = E.push.mul(0.055).add(E.pulse.mul(0.012)).mul(float(1).sub(r2.mul(0.9)))
    const base = vec2(at.x.sub(0.5), at.y.sub(0.5)).mul(float(1).sub(swell)).add(0.5)
    const bent = base.add(vec2(film.x.add(lens.mul(n2).mul(0.05)), film.y.sub(lens.mul(0.11)))).clamp(0.001, 0.999)
    const split = film.mul(0.22).add(vec2(0, lens.mul(0.012))).add(vec2(px, py.sub(0.5).negate()).mul(E.push.mul(0.0035)))
    const c = vec3(src.sample(bent.add(split)).r, src.sample(bent).g, src.sample(bent.sub(split)).b).toVar()
    // the pool is far too close to be in focus
    const blur = (p: any) => src.sample(p).level(0)
    If(lens.greaterThan(0.001), () => {
      const smear = lens.mul(0.022)
      const soft4 = blur(bent.add(vec2(smear, smear.mul(0.4)))).rgb.add(blur(bent.sub(vec2(smear, smear.mul(0.4)))).rgb).add(blur(bent.add(vec2(smear.mul(-0.4), smear))).rgb).add(blur(bent.sub(vec2(smear.mul(-0.4), smear))).rgb).mul(0.25)
      c.assign(mix(c, soft4, lens.mul(3).clamp(0, 0.8)))
    })
    // water spreads whatever is bright
    const spread = streaks.sample(base).rgb
    c.addAssign(spread.mul(E.upper.mul(1.5).add(E.wet.mul(0.8))).mul(glare))
    c.addAssign(vec3(SUN_COLOR.r, SUN_COLOR.g, SUN_COLOR.b).mul(E.sun).mul(E.stare.mul(0.5).add(0.05)).mul(0.26))
    c.mulAssign(float(1).add(pool.mul(E.wet).mul(0.22)))

    // --- lids and lashes, over everything
    const soft = mix(float(0.1), float(0.026), max(E.upper, E.lower))
    const upLid = smoothstep(soft.negate(), soft, above), lowLid = smoothstep(soft.negate(), soft, below)
    const fan = (len: any): any => at.x.sub(0.5).mul(float(1).sub(len.mul(0.16))).add(0.5)
    const lu = float(0.26).add(E.upper.mul(0.06)), ll = float(0.15)
    const du: any = above.negate().div(lu), dl: any = below.negate().div(ll)
    const inU = smoothstep(-0.06, 0.02, du).mul(step01(du)), inL = smoothstep(-0.06, 0.02, dl).mul(step01(dl))
    const uu = fan(du), vl = fan(dl)
    const drop = vec2(n2.mul(0.004), n1.mul(0.01)).mul(E.wet)
    // each colour bends a little differently round a hair, which is why lashes in the sun have edges of red and blue
    const tap = (o: number, b: number) => {
      const a = texture(lashTex, vec2(uu.add(o), du.clamp(0, 1)).add(drop)).bias(float(b)).r.mul(inU)
      const d = texture(lashTex, vec2(vl.mul(0.98).add(0.013).sub(o), dl.clamp(0, 1)).add(drop)).bias(float(b)).g.mul(inL)
      return float(1).sub(float(1).sub(a.mul(0.97)).mul(float(1).sub(d.mul(0.9))))
    }
    const hair: any = (vec3 as any)(tap(0.0016, 1.6), tap(0, 1.2), tap(-0.0014, 0.9)).mul(E.upper.mul(1.5).add(0.1).min(1))
    const lum = dot(c, vec3(0.3, 0.6, 0.1))
    c.mulAssign(vec3(1).sub(hair))
    // light that leaks round each hair
    c.addAssign(vec3(1, 0.62, 0.3).mul(hair.g.mul(hair.g.oneMinus()).mul(4)).mul(lum.min(9)).mul(0.055).mul(E.upper))
    const flesh = vec3(0.34, 0.052, 0.018).mul(E.sun.mul(E.stare.mul(0.9).add(0.25))).add(vec3(0.02, 0.0075, 0.004))
    const thin = exp(max(above, below).max(0).mul(-5.5)).mul(0.75).add(0.25)
    const vein = mx_noise_float(vec3(px.mul(2.3), py.mul(3.7), 7)).mul(0.22).add(1)
    const lid = flesh.mul(thin).mul(vein)
    const shut = float(1).sub(float(1).sub(upLid).mul(float(1).sub(lowLid)))
    c.assign(mix(c, lid, shut))

    // --- nose: always in the picture, usually ignored. Two eyes see straight past it, so it goes over the lower lid as well.
    const top = E.noseUp.mul(0.17).add(0.07)
    const shapeAt = (x: any, y: any) => {
      const nx = x.sub(E.noseSide.mul(0.05)), ny = y.sub(top)
      const tip = length(vec2(nx.mul(0.98), ny.add(0.125))).sub(0.125)
      const wing = length(vec2(nx.abs().sub(E.flare.mul(0.02).add(0.13)), ny.add(0.165).sub(E.flare.mul(0.016)).mul(0.8))).sub(0.078)
      const cheek = ny.add(0.2).add(nx.mul(nx).mul(0.7))
      return meld(meld(tip, wing, 0.05), cheek, 0.11)
    }
    // the dome begins outside the edge, so that the blur of the edge has something lit in it
    const domeAt = (x: any, y: any) => { const k = float(1).sub(float(0.035).sub(shapeAt(x, y)).div(0.165).clamp(0, 1)); return float(1).sub(k.mul(k)).max(0.0001).sqrt().mul(0.17) }
    // nothing of it reaches higher than this, and it is a third of the work
    If(py.lessThan(top.add(0.1)), () => {
      const shape = shapeAt(px, py).toVar()
      const e = 0.004
      const h0 = domeAt(px, py).toVar()
      const folds = sin(py.sub(top).mul(125).add(px.abs().mul(50))).mul(smoothstep(0.1, 0.01, px.abs())).mul(E.scrunch).mul(smoothstep(-0.1, -0.16, py.sub(top)))
      const N = normalize(vec3(h0.sub(domeAt(px.add(e), py)).div(e), h0.sub(domeAt(px, py.add(e))).div(e).add(folds.mul(0.22)), 1))
      const L = E.sunView, facing = dot(N, L)
      const warm = vec3(SUN_COLOR.r, SUN_COLOR.g, SUN_COLOR.b).mul(E.sun.mul(0.85).add(0.2))
      // red goes further round a nose than green does
      const wrapped = vec3(facing.add(0.75).div(1.75), facing.add(0.52).div(1.52), facing.add(0.42).div(1.42)).max(0)
      const pores = mx_noise_float(vec3(px.mul(120), py.mul(120), 3)).mul(0.04).add(1)
      const skin = SKIN.mul(pores).mul(vec3(0.075, 0.062, 0.046).mul(4.6).mul(N.y.mul(0.55).add(N.z.mul(0.25)).add(0.55)).add(warm.mul(wrapped.mul(wrapped)).mul(4.2)))
        .add(warm.mul(pow(dot(N, normalize(L.add(vec3(0, 0, 1)))).max(0), 14)).mul(0.3))
        .add(vec3(0.42, 0.055, 0.016).mul(E.sun).mul(smoothstep(-0.07, 0.03, shape)).mul(facing.mul(0.5).add(0.5)))
      const there = smoothstep(0.03, -0.03, shape).mul(smoothstep(1, 0.9, E.upper)).mul(float(1).sub(lowLid.mul(0.8)))
      c.assign(mix(c, skin.mul(float(1).sub(lowLid.mul(0.25))), there))
    })
    // blood at the corners when it is held too long
    c.mulAssign(vec3(1, float(1).sub(r2.mul(E.push).mul(0.5)), float(1).sub(r2.mul(E.push).mul(0.72))).max(0))
    return vec4(c, 1)
  })())
}
const meld = (a: any, b: any, s: number): any => { const h = float(0.5).add(b.sub(a).div(s).mul(0.5)).clamp(0, 1); return mix(b, a, h).sub(h.mul(h.oneMinus()).mul(s)) }
const step01 = (d: any): any => smoothstep(1.0, 0.94, d)
