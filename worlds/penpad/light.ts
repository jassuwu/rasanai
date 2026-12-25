// Half past five. The last sun comes in low through the shop front, between the pens that stand in the window; the rest is tube light.
import * as THREE from 'three/webgpu'
import { abs, dot, floor, fract, max, min, mix, positionWorld, sin, smoothstep, sqrt, uniform, vec2, vec3 } from 'three/tsl'

export const SUN = new THREE.Vector3(-0.86, 0.345, 0.42).normalize()

export interface Lights {
  sun: THREE.DirectionalLight
  /** Someone walks past outside: -1 before, 1 after. */
  passer: { value: number }
  /** 0..1 the tube: it has a tired moment now and then. */
  tube: { value: number }
  sunColour: { value: THREE.Color }
}

export function lights(scene: THREE.Scene): Lights {
  const sun = new THREE.DirectionalLight('#ffffff', 1)
  sun.position.copy(SUN).multiplyScalar(1.4)
  sun.castShadow = true
  sun.shadow.mapSize.set(2048, 2048)
  Object.assign(sun.shadow.camera, { left: -0.42, right: 0.42, top: 0.36, bottom: -0.36, near: 0.4, far: 2.3 })
  sun.shadow.bias = -0.00025
  sun.shadow.normalBias = 0.00035
  sun.shadow.radius = 2.2

  // Instead of a doorway made of boxes: the doorway's shadow, worked out in the plane the light comes through.
  const side = new THREE.Vector3(0, 1, 0).cross(SUN).normalize()
  const up = SUN.clone().cross(side).normalize()
  const passer = uniform(-1)
  const w: any = positionWorld
  const p: any = vec2(dot(w, vec3(side.x, side.y, side.z)), dot(w, vec3(up.x, up.y, up.z)))
  const soft = 0.006
  // shutter guide on one side, a cloth edge on the other
  const wob = sin(p.y.mul(38)).mul(0.0022).add(sin(p.y.mul(97).add(1)).mul(0.0009))
  const left = smoothstep(-soft, soft, p.x.add(0.052).add(p.y.mul(0.1)))
  const right = smoothstep(soft * 1.6, -soft * 1.6, p.x.sub(0.2).sub(wob).sub(p.y.mul(0.06)))
  // a rack of pens on the sill, caps up. so low a sun draws them three times as long as they are
  const PITCH = 0.0175, n: any = floor(p.x.div(PITCH)), odd = (k: number): any => fract(sin(n.mul(12.9898).add(k)).mul(43758.5453))
  const tip = odd(1).mul(0.03).sub(0.013), stands = smoothstep(0.1, 0.2, odd(5))
  const across: any = fract(p.x.div(PITCH)).sub(0.5).mul(PITCH).add(odd(3).sub(0.5).mul(0.004)).add(p.y.sub(tip).mul(odd(7).sub(0.5)).mul(0.07))
  const below: any = tip.sub(p.y)
  // a round end, a cap a little wider than the barrel, and the clip standing off it
  const wide = min(sqrt(max(below, 0).mul(0.0105)), 0.0053).sub(smoothstep(0.036, 0.0375, below).mul(0.0008))
  const pen = smoothstep(0.0011, -0.0011, abs(across).sub(wide)).mul(smoothstep(-0.0004, 0.0012, below))
  const clip = smoothstep(0.0009, -0.0004, abs(across.sub(0.0071)).sub(0.0009)).mul(smoothstep(0.003, 0.0045, below)).mul(smoothstep(0.031, 0.029, below))
  const rail = smoothstep(0.0016, -0.0016, abs(p.y.add(0.079)).sub(0.006))
  const rack = max(max(pen, clip).mul(stands), rail)
  const walk = smoothstep(0.12, 0.02, abs(p.x.sub((passer as any).mul(0.75)).add(sin(p.y.mul(7)).mul(0.03)))).mul(0.93)
  const gate: any = min(left, right).mul(rack.mul(0.95).oneMinus()).mul(walk.oneMinus())
  const colour = uniform(new THREE.Color('#ffd3a0').multiplyScalar(8.6))
  ;(sun as any).colorNode = mix(vec3(0), colour as any, gate)
  scene.add(sun, sun.target)

  // the tube: a line of small cool lights is a line of light as far as paper is concerned
  const tube = uniform(1)
  for (const [x, i] of [[-0.42, 0.5], [0.02, 0.62], [0.46, 0.5]] as const) {
    const l = new THREE.PointLight('#cfe6e0', 1)
    l.position.set(x, 0.92, -0.78)
    ;(l as any).colorNode = vec3(0.72, 0.93, 0.86).mul(i * 1.45).mul(tube as any)
    scene.add(l)
  }
  return { sun, passer: passer as any, tube: tube as any, sunColour: colour as any }
}
