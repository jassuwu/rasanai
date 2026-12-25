import * as THREE from 'three/webgpu'
import {
  abs, atan, perspectiveDepthToViewZ, convertToTexture, dot, exp, float, Fn, fract, length, max, min, mix, mrt, normalize, output, pass, rtt, screenUV,
  smoothstep, uniform, uv, vec2, vec3, vec4,
} from './tsl'
import type { Buffers } from '@core/stage'
import { LAMPS, U } from './mood'
import { P } from './place'

export const NEAR = 0.05, FAR = 90

/**
 * Water is not drawn with the street. It is added after temporal upscaling, at full resolution, for two reasons: a drop
 * that lives for one frame would be averaged away, and a rope of water has to bend the finished picture behind it.
 *
 *   far   : rain, splashes, spray. Light added over the street, hidden by the street's own depth.
 *   sheet : ropes and films. Writes where to look instead of what to show.
 *   near  : drops between you and the curtain, on the hand.
 */
export function film() {
  const far = new THREE.Scene()
  const sheet = new THREE.Scene()
  const near = new THREE.Scene()
  // The stage jitters its camera for temporal upscaling. Water is never averaged, so it needs a steady copy.
  const eye = new THREE.PerspectiveCamera()
  eye.matrixAutoUpdate = false
  const invProj = uniform(new THREE.Matrix4())
  const world = uniform(new THREE.Matrix4())
  const at = uniform(new THREE.Vector3())
  const mist = uniform(1)
  /** Filled in when the stage builds its picture: street depth, and a small blurred copy of the street for drops to bend. */
  const passes: { far?: any; sheet?: any; near?: any } = {}
  const see: { viewZ: any; small: any } = { viewZ: null, small: null }

  function hdr(color: any, g: Buffers) {
    const scene = color.isTextureNode ? color : convertToTexture(color)
    // Asked for by screen position: rain has no uv of its own, and without one every drop reads the same corner of the depth.
    see.viewZ = perspectiveDepthToViewZ((g.depth as any).sample(screenUV).r, NEAR, FAR)
    const hazy: any = Fn(() => {
    const ndc = vec2(screenUV.x.mul(2).sub(1), screenUV.y.oneMinus().mul(2).sub(1))
    const v4: any = (invProj as any).mul(vec4(ndc, 0.5, 1))
    const viewRay: any = v4.xyz.div(v4.w)
    const ray: any = normalize((world as any).mul(vec4(normalize(viewRay), 0)).xyz)
    // viewZ is measured along the axis, haze is measured along the ray
    const dist: any = min((g.viewZ as any).negate().div(max(normalize(viewRay).z.negate(), 0.05)), 70).toVar()

    // Air full of water. Nothing under the awning, so it starts where the ray leaves it.
    const start = float(P.edgeZ).sub(at.z).div(min(ray.z, -0.02)).clamp(0, 60)
    const inside = max(dist.sub(start), 0)
    const density = mix(0.006, 0.026, U.rain).add(U.dust.mul(smoothstep(0.35, -0.12, ray.y)).mul(0.05)).mul(mist)
    const veil = exp(inside.mul(density).negate()).oneMinus()
    const skyward = smoothstep(-0.1, 0.55, ray.y)
    const air: any = mix(vec3(U.horizon as any), vec3(U.sky as any), skyward).mul(0.36).mul(mix(vec3(1), vec3(1.25, 0.86, 0.55), U.dust)).add(vec3(0.7, 0.8, 1).mul(U.flash).mul(0.5)).toVar()
    const glow: any = vec3(0).toVar()
    // in the thickest of it the far lamps drown too, or the end of the lane is a bright hole; nothing at the usual one
    const drown: any = density.mul(float(1).sub(float(1).div(mist))).mul(1.5).toVar()
    for (let i = 0; i < LAMPS; i++) {
      if (i === 5) continue
      const l: any = U.lampP.element(i)
      const to = l.xyz.sub(at)
      const t0 = dot(to, ray)
      const h: any = max(length(to.sub(ray.mul(t0))), 0.09)
      const span = atan(dist.sub(t0).div(h)).add(atan(t0.sub(start).div(h))).max(0).div(h)
      glow.addAssign((U.lampC.element(i) as any).xyz.mul(span).mul(exp(h.div(t0.abs().add(1)).mul(-3.2)).mul(1.5).add(0.12)).div(t0.sub(start).max(0).mul(drown).add(1)))
    }
    return scene.sample(screenUV).rgb.mul(veil.oneMinus()).add(air.mul(veil)).add(glow.mul(density).mul(0.032))
    })()

    const farPass: any = passes.far = pass(far, eye)
    const rained = farPass.getTextureNode('output')
    const f = rained.sample(screenUV)
    const base: any = convertToTexture(vec4(hazy.mul(f.a.oneMinus()).add(f.rgb), 1))
    const small: any = rtt(vec4(base.sample(uv()).rgb.min(9), 1), 320, 200, { generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, type: THREE.HalfFloatType } as any)

    see.small = small

    const sheetPass: any = passes.sheet = pass(sheet, eye)
    sheetPass.setMRT(mrt({ output, bend: vec4(0) }))
    const lit = sheetPass.getTextureNode('output').sample(screenUV)
    const bend = sheetPass.getTextureNode('bend').sample(screenUV)
    const shift = bend.xy
    const far2 = length(shift)
    const look = mirrorUV(screenUV.add(shift))
    const bent = mix(base.sample(look).rgb, small.sample(look).level(bend.z).rgb, smoothstep(0.012, 0.05, far2))
    const through = mix(base.sample(screenUV).rgb, bent.mul(bend.w).add(lit.rgb), lit.a)

    const nearPass: any = passes.near = pass(near, eye)
    const n = nearPass.getTextureNode('output').sample(screenUV)
    return vec4(through.mul(n.a.oneMinus()).add(n.rgb), 1)
  }

  return {
    far, sheet, near, eye, hdr, mist, see,
    /** A drop is a pixel wide at any size, so a dense screen gets no more out of drawing them denser. `lines` is the height of the picture. */
    fit(lines: number) {
      passes.far?.setResolutionScale(Math.min(1, 860 / lines))
      passes.sheet?.setResolutionScale(Math.min(1, 1240 / lines))
      passes.near?.setResolutionScale(Math.min(1, 1000 / lines))
    },
    /** After the head has moved, before the stage jitters its camera. */
    sync(camera: THREE.PerspectiveCamera) {
      camera.updateMatrixWorld()
      eye.projectionMatrix.copy(camera.projectionMatrix)
      eye.projectionMatrixInverse.copy(camera.projectionMatrixInverse)
      eye.near = camera.near; eye.far = camera.far
      eye.matrix.copy(camera.matrixWorld)
      eye.matrixWorld.copy(camera.matrixWorld)
      eye.matrixWorldInverse.copy(camera.matrixWorldInverse)
      invProj.value.copy(camera.projectionMatrixInverse)
      world.value.copy(camera.matrixWorld)
      at.value.copy(camera.position)
    },
  }
}

/** Off the edge of the picture the best guess is the picture again, turned round. */
const mirrorUV = (at: any) => abs(fract(at.mul(0.5).add(0.5)).mul(2).sub(1))

export type Film = ReturnType<typeof film>
