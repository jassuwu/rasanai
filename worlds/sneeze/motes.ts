import * as THREE from 'three/webgpu'
import {
  Fn, If, cameraPosition, dot, float, fract, hash, instanceIndex, instancedArray, length, max, mix, positionWorld, pow, smoothstep, uniform, uv, varying, vec3, vec4,
} from 'three/tsl'
import { air, wind } from './air.ts'
import { SUN, SUN_COLOR, sun, sunMask } from './sun.ts'

/** Dust you can count. Only the grains standing in the sun exist as far as anyone can tell. */
export function motes(scene: THREE.Scene, renderer: THREE.WebGPURenderer, count = 6400) {
  const P = instancedArray(count, 'vec4'), V = instancedArray(count, 'vec4')
  const dt = uniform(0)
  const box = { x: [-2.6, 3.4], y: [0.1, 4.2], z: [-6.6, 0.25] }
  const place = (seed: any) => {
    const h = (k: number) => hash(seed.add(k))
    // half of them close enough to matter
    const near = h(9).lessThan(0.45)
    const far = vec3(mix(float(box.x[0]), box.x[1], h(1)), mix(float(box.y[0]), box.y[1], h(2)), mix(float(box.z[0]), box.z[1], h(3)))
    const close = vec3(mix(float(-1.5), 0.55, h(1)), mix(float(0.7), 1.75, h(2)), mix(float(-1.9), 0.1, h(3)))
    return near.select(close, far)
  }
  const init = Fn(() => {
    P.element(instanceIndex).assign(vec4(place(float(instanceIndex).mul(1.37)), hash(instanceIndex.add(77))))
    V.element(instanceIndex).assign(vec4(0))
  })().compute(count)
  const step = Fn(() => {
    const p = P.element(instanceIndex).toVar(), v = V.element(instanceIndex).toVar()
    const w = wind(p.xyz)
    const own = p.w.mul(6.28)
    const idle = vec3(own.add(air.time.mul(0.23)).sin(), own.mul(1.7).add(air.time.mul(0.19)).cos().mul(0.7).sub(0.25), own.mul(2.3).add(air.time.mul(0.21)).sin()).mul(0.006)
    const want = idle.add(w.swirl.mul(air.churn.mul(0.5).add(0.011))).add(w.blast.mul(0.5)).add(w.pull)
    v.xyz.assign(mix(want, v.xyz, float(-7).mul(dt).exp()))
    p.xyz.addAssign(v.xyz.mul(dt))
    const eaten = length(p.xyz.sub(air.nose)).lessThan(0.085)
    const lost = p.x.lessThan(box.x[0]).or(p.x.greaterThan(box.x[1])).or(p.y.lessThan(box.y[0])).or(p.y.greaterThan(box.y[1])).or(p.z.lessThan(box.z[0])).or(p.z.greaterThan(box.z[1]))
    If(eaten.or(lost), () => { p.xyz.assign(place(float(instanceIndex).mul(1.37).add(fract(air.time.mul(0.37)).mul(913)))) })
    P.element(instanceIndex).assign(p); V.element(instanceIndex).assign(v)
  })().compute(count)

  const m = new THREE.SpriteNodeMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending })
  const at = P.element(instanceIndex)
  m.positionNode = at.xyz
  const away = max(length(at.xyz.sub(cameraPosition)), 0.05)
  const real = mix(float(0.0003), 0.00085, pow(at.w, 6))
  // never thinner than a pixel; what it gains in size it gives back in light
  const size = max(real, away.mul(0.0007))
  m.scaleNode = size.mul(2) as any
  const thin = varying(real.div(size).pow(2))
  const lit = varying(sunMask(at.xyz, 0.02))
  const twinkle = varying(at.w.mul(91).add(air.time.mul(at.w.mul(2.2).add(0.4))).sin().mul(0.4).add(0.7))
  const phase = varying(pow(max(dot(at.xyz.sub(cameraPosition).div(away), vec3(SUN.x, SUN.y, SUN.z)), 0), 3).mul(2.6).add(0.3))
  const round = smoothstep(0.5, 0.12, uv().sub(0.5).length())
  m.colorNode = vec4(vec3(SUN_COLOR.r, SUN_COLOR.g, SUN_COLOR.b).mul(lit).mul(phase).mul(twinkle).mul(thin.mul(0.9).add(0.02)).mul(sun.power.mul(0.3)).mul(round), 1)
  const s = new THREE.Sprite(m as any) as any
  s.count = count
  s.frustumCulled = false
  s.renderOrder = 60
  scene.add(s)
  let made = false
  return {
    step(d: number) {
      if (!made) { renderer.compute(init); made = true }
      dt.value = Math.min(d, 0.05)
      renderer.compute(step)
    },
  }
}
void positionWorld
