import * as THREE from 'three/webgpu'
import { float, mix, mx_noise_float, positionGeometry, smoothstep } from 'three/tsl'
import { family, its } from './family.ts'

export interface Hard {
  color: THREE.ColorRepresentation | [number, number, number]
  rough: number
  metal?: number
  /** Cloudy patches in the colour: how fine, how strong. */
  blotch?: [number, number]
  /** Grain in the shine, finer one way than another if it was brushed: x, y, z, how strong. */
  grain?: [number, number, number, number]
  /** Fine wear that takes the shine off in streaks. */
  streak?: [number, number, number, number]
  /** Another colour below a height, with no shine: the sole of a shoe. */
  sole?: { color: [number, number, number]; y: number }
}

/**
 * Everything here that is simply hard: rails, screws, rubber, horn, shoe leather, the ceiling. One shader with
 * different numbers in it, because a stranger's machine has to compile each new shader before the door can open.
 */
export function hard(name: string, o: Hard) {
  const four = (v?: [number, number, number, number]) => new THREE.Vector4(...(v ?? [1, 1, 1, 0]))
  const own = {
    color: Array.isArray(o.color) ? new THREE.Color(...o.color) : new THREE.Color(o.color), blotch: new THREE.Vector2(...(o.blotch ?? [1, 0])), grain: four(o.grain), streak: four(o.streak),
    low: new THREE.Color(...(o.sole?.color ?? [0, 0, 0])), line: o.sole?.y ?? -9, rough: o.rough, metal: o.metal ?? 0,
  }
  return family('hard', new THREE.MeshStandardNodeMaterial({ name }), own, () => {
    const P: any = positionGeometry, u = Object.fromEntries(Object.entries(own).map(([k, v]) => [k, its(k, v)]))
    const sole = smoothstep(u.line, u.line.sub(0.004), P.y)
    const shine = u.rough.add(mx_noise_float(P.mul(u.grain.xyz)).mul(u.grain.w)).add(smoothstep(0.5, 0.8, mx_noise_float(P.mul(u.streak.xyz))).mul(u.streak.w))
    return {
      colorNode: mix(u.color.mul(mx_noise_float(P.mul(u.blotch.x)).mul(u.blotch.y).add(1)), u.low, sole),
      roughnessNode: mix(shine, float(0.85), sole).clamp(0.08, 1),
      metalnessNode: u.metal,
    }
  })
}
