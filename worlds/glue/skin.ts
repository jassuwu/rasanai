// This palm in particular: the shared hand, plus finer lines, the give of skin that is stuck to something, and the
// blood leaving where it is pulled. Its lighting reads its own description of the skin, so that is what gets changed.
import * as THREE from 'three/webgpu'
import { float, mix, normalGeometry, normalView, positionGeometry, positionLocal, smoothstep, texture, varying, vec2, vec3 } from 'three/tsl'
import type { Hand } from '@core/hand'
import { MAP } from './field'
import type { Give } from './give'
import { onMap, tip } from './relief'

export function dressPalm(h: Hand, print: THREE.Texture, give: Give) {
  const m = h.material as any, N: any = normalGeometry, P: any = positionGeometry, step: any = smoothstep
  const at: any = varying(P.xz, 'vGlueMap')
  const palmar: any = (varying as any)(step(0.05, 0.5, N.y.negate()).mul(step(0.03, 0.005, P.z)), 'vGluePalm')
  const lift: any = (texture(give.texture, onMap(P.xz)) as any).level(0).xyz
  m.positionNode = (m.positionNode ?? positionLocal).add(lift.mul(step(-0.2, 0.4, N.y.negate())))
  const up = (o: any): any => (texture(give.texture, onMap(at).add(o)) as any).y, e = 0.012
  const tent = vec2(up(vec2(e, 0)).sub(up(vec2(-e, 0))).div(2 * e * MAP.w), up(vec2(0, e)).sub(up(vec2(0, -e))).div(2 * e * MAP.h))
  const fine = (o: any): any => (texture(print, onMap(at).add(o)) as any).b, t = 1.4 / 2048, depth = 0.00009
  const line = vec2(fine(vec2(t, 0)).sub(fine(vec2(-t, 0))).div(2 * t * MAP.w), fine(vec2(0, t)).sub(fine(vec2(0, -t))).div(2 * t * MAP.h)).mul(depth)
  m.normalNode = tip(m.normalNode ?? normalView, at, line.mul(palmar).sub(tent))
  const pull = step(0.0002, 0.0016, (texture(give.texture, onMap(at)) as any).xyz.length())
  const tinted = (c: any): any => {
    const k = c.mul(mix(vec3(1), vec3(0.8, 0.66, 0.62), fine(vec2(0, 0)).oneMinus().mul(palmar)))
    return mix(k, k.mul(vec3(1.1, 1.17, 1.15)), pull)
  }
  if (m.colorNode) m.colorNode = tinted(vec3(m.colorNode))
  const model = m.setupLightingModel
  m.setupLightingModel = function (...a: unknown[]) {
    const lights = model.apply(this, a), was = lights.f
    if (was) lights.f = () => { const f = was(); return { ...f, albedo: tinted(f.albedo), fine: normalView } }
    return lights
  }
  m.needsUpdate = true
  void float
}
