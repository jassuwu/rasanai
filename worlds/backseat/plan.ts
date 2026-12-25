import * as THREE from 'three/webgpu'
import { Fn, normalWorld, positionWorld, smoothstep, uniform, vec3 } from 'three/tsl'

type N = any
/**
 * The way from the kerb to the bed, laid out on one straight line (along -x), because you see all of it looking
 * back over a shoulder: street, gate, porch, hall, stairs, landing, your room.
 */
export const PLAN = {
  street: -0.42, yard: -0.3, floor: 0.1, rise: 0.19, run: 0.29, steps: 14,
  kerb: -1.7, wall: -3.4, porch: -5.1, front: -6.2, stairs: -10.0,
  get landing() { return this.stairs - this.run * this.steps }, get upper() { return this.floor + this.rise * this.steps },
  room: -15.4, back: -20.3,
  /** The bed is made the way the back seat was: same blanket, same knees. Add this to anything in the car. */
  bed: new THREE.Vector3(-18.85, 2.86, 0.5),
}

export interface Bulb { at: any; color: any; from: number; to: number }
const bulb = (x: number, y: number, z: number, from: number, to: number): Bulb => ({ at: uniform(new THREE.Vector3(x, y, z)), color: uniform(new THREE.Color(0, 0, 0)), from, to })
export const bulbs = {
  porch: bulb(-5.6, 2.55, 0, -6.25, 4), hall: bulb(-8.1, 2.5, 0, -10.6, -6.3), /** What of the hall comes up the stairs. */ spill: bulb(-8.1, 2.5, 0, -15.42, -10.58), stairs: bulb(-14.85, 4.9, 0.2, -15.42, -6.4), crack: bulb(-15.7, 4.3, 0.2, -20.6, -15.5), moon: bulb(-17.4, 4.2, -2.4, -20.6, -15.5),
  /** The landing, back off the wall beside your bed: what there is to see a face by. */
  pillow: bulb(-18.7, 3.05, 0.35, -20.6, -15.5),
}
/** Bounce, for rooms that are never baked: a bulb seen by everything in its own stretch of the house. */
export const roomLight: N = Fn(() => {
  let e: N = vec3(0.0022, 0.0026, 0.0042)
  const p: N = positionWorld, n: N = normalWorld
  for (const b of Object.values(bulbs)) {
    const to: N = b.at.sub(p), d2: N = to.dot(to)
    const inside: N = smoothstep(b.to + 0.1, b.to - 0.02, p.x).mul(smoothstep(b.from - 0.1, b.from + 0.02, p.x))
    e = e.add(b.color.mul(to.normalize().dot(n).mul(0.42).add(0.58).div(d2.mul(0.55).add(1.2)).add(0.03)).mul(inside)) // and what comes back off the walls
  }
  return e.mul(0.42)
})()
