import * as THREE from 'three/webgpu'
import { cameraPosition, dot, Fn, If, normalize, normalWorld, positionWorld, pow, smoothstep, uniform, vec3 } from 'three/tsl'

/** The one place where the stall is measured. Metres. The stream falls in the plane z = 0. */
export const TOP = 0.9
export const FRONT = 0.2
export const BACK = -0.44
export const LEFT = -1.75
export const RIGHT = 1.75

/** Where a long pour crosses it, whichever hand is up. */
export const BULB = new THREE.Vector3(0, 1.91, -0.36)

/**
 * Who is drawn for whom. The counter only mirrors what stands above it, so whatever lies on the road is no business of its
 * mirror; and the tea that throws a glass's shadow is only there for the lamp.
 */
export const LOW = 1, SHADE = 2

/** Shared by every hand-written material, so that the bulb is the same bulb everywhere. */
export const light = {
  bulbAt: uniform(BULB.clone()),
  bulb: uniform(new THREE.Color(1, 0.56, 0.24)),
  /** Radiant power reaching one metre away. */
  power: uniform(1),
  /** The sky as a soft light from the street side. */
  sky: uniform(new THREE.Color(0.05, 0.085, 0.16)),
  /** 0 blue hour .. 1 the sun is on the wall across the street. */
  morning: uniform(0),
  /** How strong the first sun is where it lands, and how far across the road it has come. */
  sun: uniform(0),
  reach: uniform(-14),
  /** Whoever drives by behind the men, and how bright. */
  passing: uniform(new THREE.Vector3(-20, 0.9, -5)),
  pass: uniform(0),
}

/**
 * A colour or a number that belongs to one thing. Written straight into a material it makes a shader of its own, which
 * a first visit pays for with a second of compiling; held apart like this, things that differ only by it share one.
 */
export const tone = (c: string) => uniform(new THREE.Color(c)) as any
export const own = (n: number) => uniform(n) as any

/** The first sun stands in the lane at the end of the row across the street: low, to the left, and behind everybody. */
export const SUN = new THREE.Vector3(-0.775, 0.185, -0.605).normalize()
export const GOLD = vec3(1, 0.45, 0.125) as any
/** What of it gets past the corner of that lane: a wedge that opens as the morning goes on. */
export const beam = (at: any) => {
  const past = at.x.sub(at.z.add(9.4).mul(SUN.x / SUN.z)) as any, edge = light.reach as any
  return smoothstep(edge.add(0.8), edge.sub(0.8), past).mul(light.sun as any) as any
}

/** The sun down one side of something, brightest where it is soft and stands on end. */
export const sunside = (albedo: any, n: any = normalWorld) => Fn(() => {
  const out = vec3(0).toVar()
  If((light.sun as any).greaterThan(0.004), () => {
    const at = positionWorld as any, eye = normalize((cameraPosition as any).sub(at)) as any
    const side = dot(n, vec3(SUN.x, SUN.y, SUN.z)).add(0.1).max(0) as any
    const thin = pow(dot(n, eye).abs().oneMinus().clamp(0, 1), 2) as any
    out.assign(albedo.mul(0.8).add(0.05).mul(GOLD).mul(beam(at)).mul(side.mul(0.75).add(thin.mul(smoothstep(0, 0.35, side)).mul(2.5))))
  })
  return out
})() as any

/** The street behind somebody, seen as a line of light along his edges: the lit bus, the shop that is open, whoever drives by. */
export function edgelight(albedo: any, amount: any, n: any = normalWorld) {
  const at = positionWorld as any, eye = normalize((cameraPosition as any).sub(at)) as any
  const graze = pow(dot(n, eye).abs().oneMinus().clamp(0, 1), 2.6) as any
  const from = (l: any) => smoothstep(-0.3, 0.75, dot(n, l)) as any
  const to = (light.passing as any).sub(at)
  const bus = from(normalize((vec3 as any)(3.6, 2.3, -6).sub(at))).mul((vec3 as any)(0.62, 0.86, 0.86))
  const shop = from(normalize((vec3 as any)(-4.4, 1.7, -8).sub(at))).mul((vec3 as any)(1.15, 0.56, 0.2))
  const lamp = from(normalize(to)).mul((vec3 as any)(1, 0.74, 0.42)).mul(light.pass as any).mul(9).div(dot(to, to).add(1.2))
  const night = bus.add(shop).mul((light.morning as any).mul(-0.6).add(1)).add(lamp).mul(graze)
  return albedo.mul(0.72).add(0.028).mul(night).add(sunside(albedo, n)).mul(amount)
}
