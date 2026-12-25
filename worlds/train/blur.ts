import * as THREE from 'three/webgpu'
import { float, Fn, fract, int, interleavedGradientNoise, Loop, mix, perspectiveDepthToViewZ, rtt, screenCoordinate, screenSize, screenUV, sin, smoothstep, uniform, vec2, vec3, vec4 } from './tsl.ts'
import type { Buffers } from '@core/stage'

type N = any

/**
 * A shutter. Everything smears along its own path, over whatever stands behind it, for as long as the shutter is open.
 * When the eye follows a face, the face has no path and the world behind it does: that is the whole trick of this place.
 */
export function shutter(near: number, far: number) {
  /** Seconds open, divided by the frame time every frame. */
  const open = uniform(1)
  const frame = uniform(0)
  const edge = uniform(0.42)
  /** Warm air over the line: seconds for the shimmer, and how hot the evening still is. */
  const heat = uniform(new THREE.Vector2(0, 1))
  /** Where the sun is in the picture, and how much of it reaches the lens. Its light spills over everything near it. */
  const sun = uniform(new THREE.Vector3(0.5, 0.5, 0)), sunTint = uniform(new THREE.Vector3())
  const grid = { w: 176, h: 99 }
  const pass = (color: N, g: Buffers): N => {
    const at = (uv: N) => (g.velocity.sample(uv).xy as N).mul(vec2(0.5, -0.5)).mul(open)
    const longer = (a: N, b: N) => a.dot(a).greaterThanEqual(b.dot(b)).select(a, b)
    const tile: N = rtt(Fn(() => {
      const best = vec2(0).toVar()
      for (let y = -2; y <= 2; y++) for (let x = -2; x <= 2; x++) best.assign(longer(best, at(screenUV.add(vec2(x / 5 / grid.w, y / 5 / grid.h)))))
      return vec4(best, 0, 1)
    })(), grid.w, grid.h)
    const wide: N = rtt(Fn(() => {
      const best = vec2(0).toVar()
      // The train runs across the picture, so look much further sideways than up.
      for (let y = -1; y <= 1; y++) for (const x of [-5, -4, -3, -2, -1, 0, 1, 2, 3, 4, 5]) {
        const v = tile.sample(screenUV.add(vec2(x / grid.w, y / grid.h))).xy.toVar()
        // Only what can reach this far counts.
        const reach = v.x.abs().mul(0.5 * grid.w).add(1.2)
        best.assign(reach.greaterThanEqual(Math.abs(x)).select(longer(best, v), best))
      }
      return vec4(best, 0, 1)
    })(), grid.w, grid.h)
    const smeared: N = rtt(Fn(() => {
      const bare = screenUV
      const deep = (perspectiveDepthToViewZ as any)(g.depth.sample(bare).r, float(near), float(far)).negate()
      const wave = vec2(sin(bare.y.mul(310).sub(heat.x.mul(7.3)).add(sin(bare.x.mul(61).add(heat.x.mul(1.9))).mul(2.2))), sin(bare.y.mul(190).sub(heat.x.mul(5.1)).add(bare.x.mul(83))))
      const here = bare.add(wave.mul(vec2(0.0006, 0.00042)).mul(smoothstep(90, 700, deep)).mul(smoothstep(2400, 2000, deep)).mul(heat.y))
      const c = color.sample(here).toVar()
      // One pixel with the sun in it would come out as a row of dots, one for every look. Past white it adds nothing anyway.
      const calm = (x: N) => vec4(x.rgb.min(vec3(3.5)), 1)
      const noise = fract(interleavedGradientNoise(screenCoordinate.xy.add(frame.mul(5.588238))))
      const v = wide.sample(here.add(vec2(noise.sub(0.5), fract(noise.mul(7.13)).sub(0.5)).mul(vec2(0.7 / grid.w, 0.7 / grid.h)))).xy.toVar()
      const cap = float(0.075)
      const len = v.length().max(1e-6)
      v.mulAssign(len.min(cap).div(len))
      const px = v.mul(screenSize).length().toVar()
      const sum = vec4(c).toVar()
      const z = (uv: N) => (perspectiveDepthToViewZ as any)(g.depth.sample(uv).r, float(near), float(far)).negate()
      ;(px as N).greaterThan(0.8)
      // More looks where the smear is long, or its grain shows.
      const taps = int(px.div(4.5).clamp(5, 22))
      const run = () => {
        const zc = z(here).toVar()
        const vc = at(here).mul(screenSize).length().toVar()
        const total = float(1).div(vc.max(1)).toVar()
        sum.assign(calm(sum).mul(total))
        ;(Loop as any)({ start: int(0), end: taps, type: 'int', condition: '<' }, ({ i }: any) => {
          const k = float(i).add(noise).div(float(taps)).sub(0.5).toVar()
          const uv = here.add(v.mul(k))
          const far2 = px.mul(k).abs()
          const vi = at(uv).mul(screenSize).length()
          const zi = z(uv)
          const soft = zc.min(zi).mul(0.04).add(0.12)
          const front = float(1).sub(zi.sub(zc).div(soft)).clamp(0, 1)
          const behind = float(1).sub(zc.sub(zi).div(soft)).clamp(0, 1)
          const cone = (l: N) => float(1).sub(far2.div(l.mul(0.5).max(0.5))).clamp(0, 1)
          const drum = (l: N) => float(1).sub(smoothstep(0.95, 1.05, far2.div(l.mul(0.5).max(0.5))))
          const w = front.mul(cone(vi)).add(behind.mul(cone(vc))).add(drum(vi).mul(drum(vc)).mul(2))
          sum.addAssign(calm(color.sample(uv)).mul(w))
          total.addAssign(w)
        })
        sum.divAssign(total)
      }
      ;(TSLIf as any)(px.greaterThan(0.8), run)
      return vec4(sum.rgb, px)
    })())
    return Fn(() => {
      const bare = screenUV
      const s0 = smeared.sample(bare).toVar()
      const sum = s0.rgb.toVar()
      // The smear is drawn with grain; where there is a smear, its neighbours settle it.
      ;(TSLIf as any)((s0.a as N).greaterThan(3), () => {
        const p = vec2(1).div(screenSize).toVar()
        const near4 = vec3(0).toVar()
        for (const [x, y] of [[-1, -1], [1, -1], [-1, 1], [1, 1], [0, -1.6], [0, 1.6], [-1.6, 0], [1.6, 0]]) near4.addAssign(smeared.sample(bare.add(p.mul(vec2(x, y)))).rgb)
        sum.assign(mix(sum, sum.add(near4).div(9), smoothstep(3, 10, s0.a)))
      })
      const d = bare.sub(sun.xy).mul(vec2(screenSize.x.div(screenSize.y), 1)).length()
      const spill = d.mul(-8).exp().mul(0.03).add(d.mul(-2.3).exp().mul(0.0085)).mul(sun.z)
      sum.addAssign((sunTint as N).mul(spill))
      // The lens gives less light to its corners. Done here, in light, so that the sun stays the sun wherever it hangs.
      const off = bare.sub(0.5).mul(vec2(screenSize.x.div(screenSize.y).min(1.8), 1))
      return vec4(sum.mul(float(1).div(off.dot(off).mul(edge).add(1).pow(2))), 1)
    })()
  }
  return { pass, open, frame, edge, heat, sun, sunTint }
}
import { If as TSLIf } from './tsl.ts'

export type Shutter = ReturnType<typeof shutter>
export type _ = THREE.Texture
