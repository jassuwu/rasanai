import * as THREE from 'three/webgpu'
import {
  Fn, acos, attribute, cameraViewMatrix, clamp, cos, dFdx, dFdy, dot, exp, float, length, max, mix, normalLocal, normalView, normalize,
  positionLocal, positionViewDirection, pow, smoothstep, sqrt, texture, uniform, uv, vec2, vec4,
} from 'three/tsl'
import { GRAIN, leanOf, type Nap } from './nap'
import { ATLAS } from './sofa'

const PI = Math.PI
interface Lie { T: any; open: any; crest: any; order: any; step: any }
/** Shared by all the velvet in the room. */
export const cloth = {
  /** Colour deep between the fibres, along their sides, and at the tips where they catch light. */
  deep: uniform(new THREE.Color('#041d17')),
  body: uniform(new THREE.Color('#173f2c')),
  tip: uniform(new THREE.Color('#93bfab')),
  /** Where the soft light in the room comes from, world space. */
  fill: uniform(new THREE.Vector3(0.5, 0.45, 0.75).normalize()),
  gloss: uniform(1.35),
  /** How much of the light that looks straight down the fibres is lost among them. */
  swallow: uniform(0.95),
  /** The same for the eye. */
  hide: uniform(0.3),
  /** The bright line where the cloth curves away and you see the fibre tips edge on: in the sun, and in soft light. */
  rim: uniform(new THREE.Vector2(0.55, 0.32)),
  /** Single fibres, a fifth of a millimetre wide. Only from close by, and hardly then. */
  thread: uniform(0.45),
  /** How far fibres must lie down before they shine together, how much they shine before that, and how much of the tips' colour is in the cloth itself. */
  combed: uniform(0.02),
  loose: uniform(0.12),
  flank: uniform(0.16),
  /** Where two lies meet there is a step in the pile: how far it tips the cloth, and how bright the side of it is that faces a light. */
  relief: uniform(0.55),
  line: uniform(0),
}
const by = <T>(day: T, lamp: T) => ({ day, lamp })
/** In the sun the cloth is all colour. The lamp comes in low across it, so there the pile is dark until a stroke turns it to the light. */
export const DRESS = {
  deep: by(new THREE.Color('#041d17'), new THREE.Color('#02120f')), body: by(new THREE.Color('#173f2c'), new THREE.Color('#0b2e26')), tip: by(new THREE.Color('#93bfab'), new THREE.Color('#bfb676')),
  gloss: by(1.35, 3.2), rim: by(0.55, 0.12), hide: by(0.3, 0), swallow: by(0.95, 1), combed: by(0.02, 0.3), loose: by(0.12, 0.03), flank: by(0.16, 0.008), relief: by(0.55, 0.9), line: by(0.1, 0.8),
}
export function dress(lamp: number) {
  const of = (d: { day: number; lamp: number }) => d.day + (d.lamp - d.day) * lamp
  for (const k of ['deep', 'body', 'tip'] as const) (cloth[k] as any).value.lerpColors(DRESS[k].day, DRESS[k].lamp, lamp)
  ;(cloth.rim as any).value.x = of(DRESS.rim)
  for (const k of ['gloss', 'hide', 'swallow', 'combed', 'loose', 'flank', 'relief', 'line'] as const) (cloth[k] as any).value = of(DRESS[k])
}

/**
 * Light scattered by a layer of leaning fibres. Each fibre is a cylinder; the layer thins the light on the way in and
 * on the way out by how broadside it stands to each direction (Lommel and Seeliger's law with a cross-section that
 * depends on the lean). Look or shine along the fibres and it goes dark; across them and it glows.
 */
class Pile extends THREE.LightingModel {
  T: any; open: any; crest: any; order: any; step: any; TV: any; sV: any; NV: any; edge: any
  constructor(p: Lie) { super(); this.T = p.T; this.open = p.open; this.crest = p.crest; this.order = p.order; this.step = p.step }

  start(builder: any) {
    this.T = this.T.toVar('fibre')
    this.TV = dot(this.T, positionViewDirection).toVar()
    this.sV = sqrt(max(float(1).sub(this.TV.mul(this.TV).mul(0.93)), 0.0)).toVar()
    this.NV = clamp(dot(normalView, positionViewDirection), 0.05, 1).toVar()
    this.edge = pow(smoothstep(0.35, 1, float(1).sub(this.NV)), 2).toVar()
    super.start(builder)
  }

  direct({ lightDirection: L, lightColor, reflectedLight }: any) {
    const { T, TV, sV, NV } = this
    const TL = dot(T, L).toVar()
    const sL = sqrt(max(float(1).sub(TL.mul(TL).mul(0.93)), 0))
    // Fibre tips stand proud of the cloth, so light just past the horizon still finds them.
    const mL = clamp(dot(normalView, L).add(0.1).div(1.1), 0, 1).toVar()
    const c = clamp(dot(L, positionViewDirection).sub(TL.mul(TV)).div(max(sL.mul(sV), 0.08)), -0.999, 0.999).toVar()
    const phi = acos(c), s = sqrt(float(1).sub(c.mul(c)))
    const front = float(PI).sub(phi).mul(c).add(s).div(PI)
    const through = s.sub(phi.mul(c)).div(PI)
    const geo = mL.div(sV.mul(mL).add(sL.mul(NV)).add(0.03)).toVar()
    const inward = float(1).sub(cloth.swallow.mul(smoothstep(-0.05, 0.92, TL)))
    const outward = float(1).sub(cloth.hide.mul(smoothstep(0.1, 0.98, TV)))
    const body = sL.mul(sV).mul(front.mul(0.9).add(through.mul(0.55)).add(0.12)).mul(geo).mul(inward).mul(outward).add(mL.mul(0.09)).mul(this.crest).mul(this.open).toVar()
    // The mirror cone of a cylinder, blurred by every fibre's own opinion.
    const cone = TL.add(TV)
    const gleam = exp(cone.mul(cone).mul(-3.4)).mul(max(cos(phi.mul(0.5)), 0)).mul(geo).mul(inward).mul(outward).mul(this.crest).mul(this.open)
    const hue = mix(mix(cloth.deep, cloth.body, smoothstep(0, 0.45, body)), mix(cloth.body, cloth.tip, cloth.flank), smoothstep(0.3, 1.05, body))
    reflectedLight.directDiffuse.addAssign(lightColor.mul(hue).mul(body))
    reflectedLight.directSpecular.addAssign(lightColor.mul(cloth.tip).mul(gleam).mul(cloth.gloss).mul(0.36).mul(this.order).add(cloth.tip.mul(lightColor).mul(this.edge).mul((cloth.rim as any).x).mul(smoothstep(-0.25, 0.55, dot(normalView, L))).mul(this.open).mul(this.open))
      .add(lightColor.mul(cloth.tip).mul(smoothstep(0.12, 0.75, dot(this.step, L))).mul(cloth.line).mul(this.crest).mul(this.open)))
  }

  indirect(builder: any) {
    const { ambientOcclusion, irradiance, reflectedLight } = builder.context
    const from = builder.context.indirectDiffuse && builder.material.transparent !== true ? builder.context.indirectDiffuse.toVar() : null
    const light = (from ? irradiance.mul(from.a.oneMinus()).add(from.rgb) : irradiance).mul(ambientOcclusion).div(PI)
    const W = normalize(cameraViewMatrix.mul(vec4(cloth.fill, 0)).xyz)
    const toward = dot(this.T, W)
    const inward = float(1).sub(cloth.swallow.mul(0.85).mul(smoothstep(-0.1, 0.95, toward)))
    // Soft light comes from all sides: into the tips you see the dark between them, against the lie their bright flanks.
    const outward = float(1.2).sub(smoothstep(-0.55, 0.95, this.TV).mul(0.77))
    const rim = this.edge.mul(this.open)
    const body = inward.mul(outward).mul(mix(1, this.crest, 0.6)).mul(this.open).toVar()
    const hue = (mix(cloth.deep, cloth.body, smoothstep(0, 0.5, body).mul(0.65).add(0.35)) as any).add((cloth.tip as any).mul(smoothstep(0.4, 1.1, body).mul(0.05)))
    // Never more than the cloth really returns: this light goes round the room again.
    reflectedLight.indirectDiffuse.addAssign(light.mul((hue as any).mul(body).mul(1.5).add((cloth.body as any).mul(0.45).mul(this.open)).add((mix(cloth.body as any, cloth.tip as any, 0.6) as any).mul(rim).mul((cloth.rim as any).y).mul(this.open)).min(0.34)))
  }
}

class VelvetMaterial extends THREE.MeshStandardNodeMaterial {
  pile!: () => Lie
  setupLightingModel() { return new Pile(this.pile()) as any }
}

export function velvet(nap: Nap, noise: THREE.Texture) {
  const m = new VelvetMaterial({ roughness: 1, metalness: 0 })
  m.name = 'velvet'
  const S = normalize(attribute('along', 'vec3') as any), T = normalize(attribute('across', 'vec3') as any)
  const at = uv()
  const cell = 1 / 512

  // The seams, the piping and the frame are the same cloth, only nobody can stroke them: one shader, one flag.
  // The other number is how open the pile stands: in a fold it is squeezed shut, and no light comes out.
  const how = attribute('how', 'vec2') as any, stroked = how.x
  const pit = (p: any) => { const d = (texture(nap.dent, p) as any).level(0).rgb; return d.x.mul(0.55).add(d.y.mul(0.45)).max(d.z) }
  const sink = positionLocal.sub(normalLocal.mul(pit(at).mul(stroked)))
  m.positionNode = sink
  m.castShadowPositionNode = sink
  const e = cell * 1.3, w = 2 * e * ATLAS
  const bump = Fn(() => {
    const du = pit(at.add(vec2(e, 0))).sub(pit(at.sub(vec2(e, 0)))).div(w)
    const dv = pit(at.add(vec2(0, e))).sub(pit(at.sub(vec2(0, e)))).div(w)
    return S.mul(du).add(T.mul(dv)).mul(stroked)
  })() as any

  const lie = (p: any) => mix(vec2(0.1, 0.45), leanOf(texture(nap.field, p)) as any, stroked) as any
  const g = at.mul(ATLAS / GRAIN)

  // Everything about the cloth at this pixel, worked out once.
  const here = Fn(() => {
    const t = lie(at).toVar()
    const press = clamp((texture(nap.dent, at) as any).level(0).x.mul(90), 0, 1).mul(stroked)
    const flat = clamp(length(t), 0, 0.97)
    // where neighbouring fibres lie different ways the pile parts, and you see the step between them
    const texel = 1.6 / nap.size
    const px = length(lie(at.add(vec2(texel, 0)))), py = length(lie(at.add(vec2(0, texel))))
    const tall = (l: any) => sqrt(float(1).sub(clamp(l, 0, 0.97).mul(clamp(l, 0, 0.97)))).mul(0.0019)
    const ridge = vec2(tall(px).sub(tall(flat)), tall(py).sub(tall(flat))).div(texel * ATLAS).clamp(-0.9, 0.9)
    return vec4(t.mul(press.mul(0.25).add(1)), ridge)
  })().toVar('lie') as any

  const N = normalize(normalLocal.add(bump).sub(S.mul(here.z).add(T.mul(here.w)).mul(cloth.relief)))
  m.normalNode = normalize(cameraViewMatrix.mul(vec4(N, 0)).xyz)

  m.pile = () => {
    const t = here.xy
    // A pile is under a millimetre: from a metre away there is nothing to see but how it lies.
    const span = max(length(dFdx(at)), length(dFdy(at))).mul(ATLAS)
    const fine = smoothstep(0.0006, 0.00015, span)
    const dir = t.div(max(length(t), 0.05)).mul(0.0009 / GRAIN)
    const one = texture(noise, g) as any, two = texture(noise, g.add(dir)) as any
    const thread = one.a.add(two.a).mul(0.5).sub(0.5).mul(fine)
    const lean = t.add(one.rg.sub(0.5).mul(fine).mul(0.09)).toVar()
    const l = length(lean)
    const s = lean.mul(clamp(float(0.985).div(max(l, 1e-4)), 0, 1))
    const up = sqrt(max(float(1).sub(dot(s, s)), 0.02))
    const fibre = normalize(S.mul(s.x).add(T.mul(s.y)).add(N.mul(up)))
    return { T: normalize(cameraViewMatrix.mul(vec4(fibre, 0)).xyz), open: how.y, crest: thread.mul(cloth.thread).add(1), order: smoothstep(cloth.combed as any, 0.62, length(t)).mul(0.95).add(cloth.loose), step: cameraViewMatrix.mul(vec4(S.mul(here.z).add(T.mul(here.w)).negate(), 0)).xyz }
  }
  return m
}
