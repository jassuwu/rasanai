import * as THREE from 'three/webgpu'
import { attribute, dot, Fn, fract, screenCoordinate, float, Loop, luminance, mix, normalWorld, normalWorldGeometry, positionWorld, texture, texture3D, uniform, vec2, vec3, vec4, vogelDiskSample } from 'three/tsl'
import type { CarFile } from './load.ts'

// Soft light through each window. The hard light is three shadow casting lamps outside, on a treadmill.
export type Side = 'left' | 'right' | 'front' | 'back'
export const sky = { left: uniform(new THREE.Color()), right: uniform(new THREE.Color()), front: uniform(new THREE.Color()), back: uniform(new THREE.Color()) }
/** Dashboard lamps, bounced round the front of the cabin. */
export const dashGlow = uniform(new THREE.Color('#7fae6a'))
/** What the instruments do for the two faces in front of them. More, once it is properly dark and your eyes have had time. */
export const dials = uniform(1)
export const dashAt = uniform(new THREE.Vector3(0.3, 0.72, -0.72))

/** Dash lamps are too weak to be worth a real light: a cosine lobe with a falloff is all a child can see of them. */
export const dashLight: any = Fn(() => {
  const to: any = (dashAt as any).sub(positionWorld)
  const d2 = to.dot(to).add(0.02)
  return (dashGlow as any).mul(to.normalize().dot(normalWorld as any).mul(0.8).add(0.2).max(0)).div(d2).mul(0.05)
})()

const mixWindows = (w: any) => (sky.left as any).mul(w.x).add((sky.right as any).mul(w.y)).add((sky.front as any).mul(w.z)).add((sky.back as any).mul(w.w))

/** For baked parts. */
/** What no window sees still gets a little, off the ceiling and off each other. Without it the backs of the seats are holes. Eyes that have been in the dark for hours see it without much colour. */
export const bounced = uniform(0.15)
const between: any = Fn(() => { const all: any = mixWindows(vec4(1)); return (mix as any)(all, vec3(0.88, 1, 1.12).mul(luminance(all)), 0.7).mul((normalWorldGeometry as any).y.mul(0.35).add(0.75)).mul(bounced) })()
export const bakedLight: any = Fn(() => { const s: any = attribute('seen', 'vec4'); return mixWindows(s.mul((s as any).max(0).pow(0.6))).add(between) })()

/** For people and anything else that moves. */
export function gridLight(car: CarFile): any {
  const g = car.grid()
  const size = g.hi.clone().sub(g.lo)
  return Fn(() => {
    const p: any = (positionWorld as any).add((normalWorld as any).mul(0.05)).sub(g.lo).div(size).clamp(0.03, 0.97)
    const at = (b: number) => texture3D(g.texture, vec3(p.x, p.y, p.z.mul((g.slabs - 1) / (g.slabs * 4)).add((b + 0.5 / g.slabs) / 4)), 0) as any
    const n: any = normalWorld
    const w = at(0).add(at(1).mul(n.x)).add(at(2).mul(n.y)).add(at(3).mul(n.z)).max(0)
    return mixWindows(w).add(between.mul(0.5))
  })()
}

/**
 * Street lamps are half a metre long, so their edges are soft. The taps overlap, so there is no grain to see, and they
 * stay where they are, so that nothing crawls along the edge while it crosses the ceiling.
 */
const softShadow = (taps: number) => Fn(({ depthTexture, shadowCoord, shadow }: any) => {
  const px = vec2(shadow.radius / shadow.mapSize.x)
  // A shadow map has steps in it. Turned a little from one pixel to the next, they never line up into a saw.
  const turn: any = fract(fract(dot(screenCoordinate.xy, vec2(0.06711056, 0.00583715))).mul(52.9829189)).sub(0.5).mul(1.3)
  const s: any = float(0).toVar()
  Loop(taps, ({ i }: any) => {
    // More of them near the middle: the edge starts and ends gently, or the upscaler draws a thread along it.
    const k: any = float(i), r: any = k.add(0.5).div(taps).pow(0.72), t: any = k.mul(2.399963).add(0.6).add(turn)
    s.addAssign((texture(depthTexture, shadowCoord.xy.add(vec2(t.cos(), t.sin()).mul(r).mul(px))) as any).compare(shadowCoord.z))
  })
  return s.div(taps)
})

export interface Beam {
  light: THREE.SpotLight
  at: any
  /** Aims the cone so that it just holds the car. Strength is what arrives at the car, whatever the distance. */
  put(x: number, y: number, z: number, strength: number, color: THREE.Color): void
}

/** What the glass does to light on its way in: rain throws beads of shade and sparkle. */
export const rainShade = { amount: uniform(0), map: null as THREE.Texture | null }

export function beam(scene: THREE.Scene, o: { size?: number; soft?: number; taps?: number; lift?: number; reach?: number; aim?: [number, number, number]; glass?: any } = {}): Beam {
  const light = new THREE.SpotLight('#ffffff', 0, 0, 0.4, 0.25, 2)
  const at = uniform(new THREE.Vector3(0, 5, 0))
  light.castShadow = true
  light.shadow.mapSize.setScalar(o.size ?? 512)
  light.shadow.radius = o.soft ?? 8
  light.shadow.bias = -0.0009
  light.shadow.normalBias = o.lift ?? 0.012
  ;(light.shadow as any).filterNode = softShadow(o.taps ?? 20)
  if (o.glass) (light as any).colorNode = Object.assign(() => o.glass(at), { getCacheKey: () => 7 }) // three calls it, but also asks it for a key
  const aim = new THREE.Vector3(...(o.aim ?? [0, 0.72, 0.1]))
  light.target.position.copy(aim)
  scene.add(light, light.target)
  return {
    light, at,
    put(x, y, z, strength, color) {
      light.position.set(x, y, z)
      ;(at as any).value.copy(light.position)
      const d = light.position.distanceTo(aim)
      light.angle = Math.min(1.1, Math.asin(Math.min(0.94, (o.reach ?? 1.25) / d)) * 1.08)
      light.shadow.camera.near = Math.max(0.25, d - 2)
      light.shadow.camera.far = d + 2
      light.intensity = strength * d * d
      light.color.copy(color)
    },
  }
}
