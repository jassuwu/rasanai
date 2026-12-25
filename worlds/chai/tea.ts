import * as THREE from 'three/webgpu'
import { attribute, cameraPosition, clamp, dot, exp, float, max, mix, normalWorld, normalize, positionWorld, pow, smoothstep, uniform, vec3 } from 'three/tsl'
import { beam, GOLD, light, SUN } from './place.ts'

/** Milky tea is a crowd of fat droplets in a brown dye: light goes in, wanders, and comes out orange. */
export const tea = {
  strong: uniform(new THREE.Color('#9a6836')),
  pulled: uniform(new THREE.Color('#cca673')),
  foam: uniform(new THREE.Color('#ead0ad')),
  /** Per metre. Blue dies first. */
  sigma: uniform(new THREE.Vector3(150, 228, 440)),
  glow: uniform(1),
  /** 0 .. 1 the slow beat at the top of a pull: the lamp is behind the rope, and everything else steps back. */
  beat: uniform(0),
}

export const bodyColor = (air: any) => mix(tea.strong, tea.pulled, clamp(air.mul(1.24), 0, 1))

/** Bulb light that has come through `depth` metres of tea, leaving toward the eye. */
export function through(depth: any, normal: any, at: any = positionWorld) {
  const toBulb = light.bulbAt.sub(at)
  const far = dot(toBulb, toBulb)
  const l = normalize(toBulb)
  const eye = normalize(at.sub(cameraPosition))
  const back = clamp(dot(normal, l).negate(), 0, 1)
  const path = depth.mul(back.mul(0.85).add(0.15))
  const lost = exp(tea.sigma.mul(path).negate())
  const ahead = float(0.3).add(pow(max(dot(eye, l), 0), 4).mul(1.5))
  return (light.bulb as any).mul(light.power).div(far).mul(lost).mul(ahead).mul(tea.glow).mul(smoothstep(-0.35, 0.55, back)).mul(0.32)
}

/** Light creeping round the edge of something soft. */
export function creep(albedo: any, normal: any, at: any = positionWorld) {
  const toBulb = light.bulbAt.sub(at)
  const n = dot(normal, normalize(toBulb))
  const wrap = pow(clamp(n.add(0.55).div(1.55), 0, 1), 2).sub(max(n, 0)).max(0)
  return albedo.mul(light.bulb).mul(light.power).div(dot(toBulb, toBulb)).mul(wrap).mul(0.3).mul(vec3(1, 0.72, 0.5))
}

/**
 * The lamp seen through a falling rope. Its edges are thin and let the light by, amber; through the middle hardly any of it
 * comes. The brass beside it draws one warm line down the side it stands on.
 */
function lantern(radius: any, normal: any) {
  const at = positionWorld as any, eye = normalize(at.sub(cameraPosition)) as any
  const to = (light.bulbAt as any).sub(at), far = dot(to, to) as any
  const across = dot(normal, eye).abs() as any
  const lost = exp((tea.sigma as any).mul(radius.mul(2.1).mul(across).add(0.0011)).negate())
  const ahead = float(0.3).add(pow(max(dot(eye, normalize(to)), 0), 7).mul(1.5))
  const behind = (light.bulb as any).mul(light.power).div(far.add(0.05)).mul(lost).mul(ahead).mul(pow(across.oneMinus(), 1.3).mul(0.85).add(0.15))
  const brass = pow(max(dot(normal, vec3(-0.682, -0.425, 0.594)), 0), 26)
  // and in the morning the sun stands on its left
  const early = GOLD.mul(beam(at)).mul(lost).mul(pow(across.oneMinus(), 1.3)).mul(smoothstep(-0.2, 0.7, dot(normal, vec3(SUN.x, SUN.y, SUN.z)))).mul(0.55)
  return behind.mul(0.62).add(early).add(vec3(1, 0.5, 0.17).mul(light.power).mul(brass).mul(0.16)).mul(tea.glow)
}

export function streamMaterial() {
  const m = new THREE.MeshPhysicalNodeMaterial({ roughness: 0.09, ior: 1.35, metalness: 0 })
  const info = attribute('info', 'vec4') as any
  const air = info.y
  const body = bodyColor(air)
  // against the lamp its own colour hardly counts
  const own = (tea.beat as any).mul(-0.66).add(1)
  m.colorNode = body.mul(own)
  m.roughnessNode = float(0.07).add(air.mul(0.12))
  m.emissiveNode = lantern(info.x, normalWorld).add(creep(body, normalWorld).mul(own))
  return m
}

export function dropMaterial(radius: any) {
  const m = new THREE.MeshPhysicalNodeMaterial({ roughness: 0.08, ior: 1.35 })
  const body = bodyColor(float(0.4))
  m.colorNode = body
  m.emissiveNode = through(radius.mul(2), normalWorld).add(creep(body, normalWorld))
  return m
}
