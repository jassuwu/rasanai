// The palm's relief, read the same way by the skin and by the film that dried on it.
import * as THREE from 'three/webgpu'
import { abs, dFdx, dFdy, max, positionView, sign, texture, vec2, vec3 } from 'three/tsl'
import { MAP } from './field'
import { picture } from '@core/picture'

export async function loadPrint(): Promise<THREE.Texture> {
  const t = await picture(`${import.meta.env.BASE_URL}worlds/glue/palm.webp`)
  t.colorSpace = THREE.NoColorSpace
  t.flipY = false
  t.generateMipmaps = true
  t.minFilter = THREE.LinearMipmapLinearFilter
  t.anisotropy = 8
  t.needsUpdate = true
  return t
}

/** Map metres to 0..1 on any texture that covers the map. */
export const onMap = (at: any) => at.sub(vec2(MAP.x0, MAP.z0)).div(vec2(MAP.w, MAP.h))

/** Tips a view-space normal by the slope of a height over the map. `slope` is metres of height per metre of map. */
export const tip = (n: any, at: any, slope: any): any => {
  const px: any = dFdx(positionView as any), py: any = dFdy(positionView as any)
  const ax: any = dFdx(at), ay: any = dFdy(at)
  const by = (a: any, b: any) => vec3(a.y.mul(b.z).sub(a.z.mul(b.y)), a.z.mul(b.x).sub(a.x.mul(b.z)), a.x.mul(b.y).sub(a.y.mul(b.x)))
  const r1: any = by(py, n), r2: any = by(n, px)
  const det: any = px.x.mul(r1.x).add(px.y.mul(r1.y)).add(px.z.mul(r1.z))
  const hx: any = slope.x.mul(ax.x).add(slope.y.mul(ax.y)), hy: any = slope.x.mul(ay.x).add(slope.y.mul(ay.y))
  const grad = r1.mul(hx).add(r2.mul(hy)).mul(sign(det))
  return max(abs(det), 1e-14).mul(n).sub(grad).normalize()
}

/** Slope of it all, how deep in a crease 0..1, a finer line 0..1, and ridge -1..1. Heights in metres. */
export const relief: any = (print: THREE.Texture, at: any, ridge: any, crease: any, line: any) => {
  const u = onMap(at), e = 1.2 / 2048, f = (e * MAP.w) / MAP.h
  const h = (o: any) => { const s: any = texture(print, u.add(o)); return s.r.sub(0.5).mul(2).mul(ridge).sub(s.g.oneMinus().mul(crease)).sub(s.b.oneMinus().mul(line)) }
  const c: any = texture(print, u)
  const dx = h(vec2(e, 0)).sub(h(vec2(-e, 0))).div(2 * e * MAP.w)
  const dz = h(vec2(0, f)).sub(h(vec2(0, -f))).div(2 * f * MAP.h)
  return { slope: vec2(dx, dz), crease: c.g.oneMinus(), line: c.b.oneMinus(), ridge: c.r.sub(0.5).mul(2) }
}
