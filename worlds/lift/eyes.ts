import * as THREE from 'three/webgpu'
import { fwidth, lights, smoothstep, uniform, uv, vec3 } from 'three/tsl'
import type { Person } from '@core/people'

type N = any
/**
 * One small light in everybody's eyes. All the lamps of a lift at once leave a bright point each, and on an iris that is
 * three pixels wide those points melt into a pale disc: a blind stare. So eyes see this light and no other, and its point
 * goes when the iris is too small to hold it.
 */
export const spark = new THREE.PointLight('#fff1dc', 0, 9, 0.7)
/** how much of the iris a pixel may cover, from a clear point to none */
export const fine = { near: uniform(0.026), far: uniform(0.07), least: uniform(0.01) }
const seen: N = lights([spark])

export function eyes(p: Person) {
  const m = p.parts.eyes.material as N
  if (m.userData.lift) return p
  m.userData.lift = true
  m.lightsNode = seen
  const real = m.light, own = Object.create(real)
  own.direct = (o: N, b: N) => {
    const point: N = vec3(0).toVar()
    real.direct({ ...o, reflectedLight: { ...o.reflectedLight, directSpecular: point } }, b)
    const f: N = fwidth(uv())
    o.reflectedLight.directSpecular.addAssign(point.mul(smoothstep(fine.far, fine.near, f.x.max(f.y)).max(fine.least)))
  }
  m.light = own
  return p
}
