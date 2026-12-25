import * as THREE from 'three/webgpu'
import { acos, clamp, dot, exp, float, Fn, Loop, max, mix, normalize, smoothstep, uniform, uniformArray, vec3 } from './tsl'
import { lamps, P } from './place'

const pos = lamps.map((l) => new THREE.Vector4(l.at.x, l.at.y, l.at.z, l.rain))
const col = lamps.map((l) => new THREE.Vector4(l.color.r * l.power, l.color.g * l.power, l.color.b * l.power, 0))

/** One set of numbers for the whole weather. Shaders, physics and sound all read these. */
export const U = {
  /** What is falling right now, 0..1. */
  rain: uniform(0),
  /** How soaked the street is. Lags the rain by many seconds. */
  wet: uniform(0),
  /** How far the puddles have filled. */
  pool: uniform(0),
  sky: uniform(new THREE.Color('#26384c')),
  horizon: uniform(new THREE.Color('#5d7183')),
  flash: uniform(0),
  /** Wind coming in at you from across the street, 0..1. It comes and goes. */
  gust: uniform(0),
  /** What the first wind lifts off a road that has not been wet for days. */
  dust: uniform(0),
  lampP: uniformArray(pos, 'vec4'),
  lampC: uniformArray(col, 'vec4'),
}

/** Moves or dims a lamp for everything that is lit by formula: rain, spray, haze, ropes of water. */
export function setLamp(i: number, at: THREE.Vector3 | null, power: number) {
  if (at) { pos[i].x = at.x; pos[i].y = at.y; pos[i].z = at.z }
  const c = lamps[i].color
  col[i].set(c.r * power, c.g * power, c.b * power, 0)
}

export const LAMPS = lamps.length

/**
 * Light that a drop at `p` throws toward the eye. A water sphere bends most light only a little, so a drop is
 * brilliant when a lamp stands behind it and almost invisible otherwise: this is why rain needs backlight.
 */
export const throughDrop: any = Fn(([p, ray, sharp]: any) => {
  const sum: any = vec3(0).toVar()
  for (let i = 0; i < LAMPS; i++) {
    const l: any = U.lampP.element(i)
    const d: any = l.xyz.sub(p)
    const d2 = dot(d, d)
    const angle = acos(clamp(dot(d.div(d2.sqrt()), ray), -1, 1))
    const lobe = exp(angle.mul(sharp).negate()).add(0.018)
    sum.addAssign((U.lampC.element(i) as any).xyz.mul(l.w).mul(lobe).div(d2.add(0.4)))
  }
  return sum
})

/** How much open sky a point under or near the awning can see. Stands in for the bounce nobody has time to trace. */
export const openSky: any = Fn(([p]: any) => {
  const under = smoothstep(P.edgeZ - 0.5, P.edgeZ + 0.9, p.z)
    .mul(smoothstep(P.awnL - 0.6, P.awnL + 0.7, p.x)).mul(smoothstep(P.awnR + 0.6, P.awnR - 0.7, p.x))
  const lane = smoothstep(-7.5, -11, p.z).mul(smoothstep(7, 0, p.y))
  return float(1).sub(under.mul(0.8)).mul(float(1).sub(lane.mul(0.5)))
})

/** Lamps that only have to light walls and stones. A lamp of three's own is written out again in every material there is. */
const FAR_LAMPS = [1, 2, 3, 4, 8]
const farP = uniformArray(FAR_LAMPS.map((i) => pos[i]), 'vec4')
const farC = uniformArray(FAR_LAMPS.map((i) => new THREE.Vector4(col[i].x, col[i].y, col[i].z, 16).multiply(new THREE.Vector4(i === 4 ? 0.5 : 1, i === 4 ? 0.5 : 1, i === 4 ? 0.5 : 1, 1))), 'vec4')
const farLamps: any = Fn(([p, n]: any) => {
  const sum: any = vec3(0).toVar()
  Loop(FAR_LAMPS.length, ({ i }: any) => {
    const c: any = farC.element(i), to: any = (farP.element(i) as any).xyz.sub(p), d2 = dot(to, to)
    const edge = float(1).sub(d2.mul(d2).div(65536)).clamp(0, 1)
    sum.addAssign(c.xyz.mul(max(dot(n, to), 0)).div(d2.mul(d2.sqrt()).max(0.01)).mul(edge.mul(edge)))
  })
  return sum
})

/** The dusk itself, as a light: blue from above, a little of the street's own warmth from below. */
export function dusk(scene: THREE.Scene, positionWorld: any, normalWorld: any) {
  const light: any = new THREE.AmbientLight('#ffffff', 1)
  const n = normalWorld
  const open = openSky(positionWorld)
  const up = n.y.mul(0.5).add(0.5)
  // under canvas the only sky left is the strip in front
  const front = max(n.z.negate(), 0).mul(0.55).add(0.18)
  const above = mix(front, up.mul(up).mul(0.85).add(0.15), open)
  const bounce = vec3(1.0, 0.55, 0.26).mul(float(1).sub(up)).mul(0.04)
  light.colorNode = vec3(U.sky as any).mul(above).mul(3.4).add(bounce).add(vec3(0.75, 0.85, 1).mul(U.flash).mul(above).mul(5)).add(farLamps(positionWorld, n))
  scene.add(light)
  return light
}

export const toward: any = (p: any, eye: any) => normalize(p.sub(eye))
