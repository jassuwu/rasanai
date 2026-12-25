import * as THREE from 'three/webgpu'
import { cameraPosition, float, Fn, If, Loop, max, mix, normalize, positionWorld, pow, smoothstep, uniformArray, vec2, vec3 } from 'three/tsl'
import { beam, GOLD, light, SUN } from './place.ts'

/**
 * Long shadows without a shadow map: at this hour everything that stands is a stroke on the ground. Each one is a place,
 * how wide it is, and how tall: the three men, three poles, the dog, whoever rides by, and what stands on the counter.
 */
const list = Array.from({ length: 12 }, () => new THREE.Vector4(0, 60, 0.1, 0))
const standing = uniformArray(list, 'vec4') as any
export const stands = (i: number, x: number, z: number, wide: number, tall: number) => { list[i].set(x, z, wide, tall) }
;[[-9, -7.9], [-2.9, -8], [6.7, -7.9]].forEach(([x, z], i) => stands(3 + i, x, z, 0.1, 7))
;[[-1.38, -0.55, 0.038, 2.4], [-0.66, -0.2, 0.15, 1.72], [0.66, -0.2, 0.11, 1.3], [0.4, -0.36, 0.04, 1.03]].forEach(([x, z, r, h], i) => stands(8 + i, x, z, r, h))

const flat = Math.hypot(SUN.x, SUN.z), SX = SUN.x / flat, SZ = SUN.z / flat, RISE = SUN.y / flat

/** 1 where nobody is in the way of the sun, 0 behind somebody. */
const clear = Fn(([at]: any) => {
  const open = float(1).toVar()
  ;(Loop as any)(list.length, ({ i }: any) => {
    const o = standing.element(i), d = o.xy.sub(at.xz)
    const along = d.x.mul(SX).add(d.y.mul(SZ)), across = d.x.mul(SZ).sub(d.y.mul(SX)).abs()
    // a head is narrower than a shawl, and the farther a shadow falls the softer it is
    const y = at.y.add(along.mul(RISE)), soft = along.max(0).mul(0.03).add(0.03)
    const wide = o.z.mul(mix(1, 0.42, smoothstep(0.79, 0.87, y.div(o.w.max(0.01)))))
    open.mulAssign(max(max(smoothstep(wide.sub(soft), wide.add(soft), across), smoothstep(o.w.sub(soft), o.w.add(soft), y)), smoothstep(0.04, -0.04, along)))
  })
  return open
})

/** First sun along the ground: it lies on everything rough, and what is wet throws it on. */
export const gild = (albedo: any, wet: any = 0, open: any = 1) => Fn(() => {
  const out = vec3(0).toVar()
  If((light.sun as any).greaterThan(0.004), () => {
    const at = positionWorld as any, eye = normalize(at.sub(cameraPosition)) as any
    const lit = beam(at).mul((clear as any)(at)).mul(open)
    const back = max((vec3 as any)(eye.x, eye.y.negate(), eye.z).dot(vec3(SUN.x, SUN.y, SUN.z)), 0) as any
    out.assign(GOLD.mul(lit).mul(albedo.mul(0.3).add(pow(back, 5).mul(wet))))
  })
  return out
})() as any
void vec2
