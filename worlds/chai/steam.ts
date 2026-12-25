import * as THREE from 'three/webgpu'
import { cameraPosition, dot, exp, float, Fn, instancedBufferAttribute, max, mix, mx_fractal_noise_float, normalize, positionGeometry, positionWorld, pow, sin, smoothstep, uniform, uv, vec2, vec3, vec4 } from 'three/tsl'
import { beam, GOLD, light, SUN } from './place.ts'

/**
 * Steam as tall ragged sheets that always face you. Each one is a scroll of warped noise; what makes it steam is the
 * light: almost nothing from the front, a lot when the bulb is behind it.
 */
const V2: any = vec2, V3: any = vec3, N3: any = mx_fractal_noise_float

export function steam(count = 14) {
  const at = new THREE.InstancedBufferAttribute(new Float32Array(count * 4), 4).setUsage(THREE.DynamicDrawUsage)
  const look = new THREE.InstancedBufferAttribute(new Float32Array(count * 4), 4).setUsage(THREE.DynamicDrawUsage)
  const m = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide })
  const time = uniform(0)
  const gust = new THREE.InstancedBufferAttribute(new Float32Array(count * 2), 2).setUsage(THREE.DynamicDrawUsage)
  const wind = instancedBufferAttribute(gust as any) as any
  const a = instancedBufferAttribute(at as any) as any          // foot xyz, height
  const l = instancedBufferAttribute(look as any) as any        // width, density, seed, speed
  m.positionNode = Fn(() => {
    const g = positionGeometry
    const h = g.y
    const right: any = normalize(V3(cameraPosition.z.sub(a.z), 0, a.x.sub(cameraPosition.x)))
    // it leaves straight and loses its way as it climbs
    const t = time.mul(l.w).add(l.z.mul(17)), stray = sin(h.mul(5.5).sub(t.mul(2.6))).mul(0.55).add(sin(h.mul(11).sub(t.mul(4.1)).add(l.z)).mul(0.25)).mul(h.mul(h.oneMinus().mul(0.4).add(0.6)))
    // a column with nothing in it has no width either, or its noise is worked out for every pixel it does not change
    const w = l.x.mul(mix(0.42, 1.5, pow(h, 0.8))).mul(l.y.greaterThan(0.004).select(float(1), float(0)))
    const lean = V3(wind.x, 0, wind.y).mul(h.mul(h)).mul(a.w)
    return a.xyz.add(right.mul(g.x.mul(w).add(stray.mul(l.x)))).add(V3(0, h.mul(a.w), 0)).add(lean)
  })()
  const t = time.mul(l.w).add(l.z.mul(17))
  const u = uv() as any
  const p: any = V2(u.x.sub(0.5).mul(l.x.mul(12).add(1.5)).add(l.z.mul(9)), u.y.mul(a.w.mul(6).add(2.2)))
  const warp: any = V2(N3(V3(p.mul(0.7).sub(V2(0, t.mul(0.8))), t.mul(0.2)), 2), N3(V3(p.mul(0.7).add(7).sub(V2(0, t.mul(0.8))), t.mul(0.2)), 2))
  const n = N3(V3(p.add(warp.mul(1.35)).sub(V2(0, t.mul(1.7))), t.mul(0.35).add(l.z)), 3)
  // by daylight only the thick parts still show
  const wisp = smoothstep(mix(-0.42, -0.26, light.morning as any), 0.72, n)
  const side = smoothstep(0, 0.36, u.x).mul(smoothstep(1, 0.64, u.x))
  const ends = smoothstep(0, 0.07, u.y).mul(pow(u.y.oneMinus(), 1.35))
  const dens = wisp.mul(side).mul(ends).mul(l.y)
  const to = light.bulbAt.sub(positionWorld)
  const eye = normalize(positionWorld.sub(cameraPosition))
  const c = max(dot(eye, normalize(to)), 0)
  const phase = float(0.055).add(pow(c, 5).mul(0.36)).add(pow(c, 28).mul(1.1))
  const lit = (light.bulb as any).mul(light.power).div(dot(to, to).add(0.02)).mul(phase).add((light.sky as any).mul(mix(0.62, 0.9, light.morning as any)))
    // the sun is behind it too, and steam is the only thing here that can show where the light goes
    .add(GOLD.mul(beam(positionWorld)).mul(pow(max(dot(eye, vec3(SUN.x, SUN.y, SUN.z)), 0), 2).mul(0.55).add(0.1)))
  m.colorNode = vec4(lit, float(1).sub(exp(dens.negate())))
  const geo = new THREE.InstancedBufferGeometry()
  const plane = new THREE.PlaneGeometry(1, 1, 1, 28).translate(0, 0.5, 0)
  geo.setIndex(plane.index)
  geo.setAttribute('position', plane.attributes.position)
  geo.setAttribute('uv', plane.attributes.uv)
  geo.setAttribute('normal', plane.attributes.normal)
  geo.instanceCount = count
  const mesh = new THREE.Mesh(geo, m)
  mesh.frustumCulled = false
  mesh.renderOrder = 20
  let used = 0
  return {
    mesh,
    /** A column of steam. Returns a setter so that whoever owns the heat can move it. */
    column(o: { x: number; y: number; z: number; height: number; width: number; density: number; speed?: number }) {
      const i = used++
      if (i >= count) throw new Error('more steam than was asked for')
      at.setXYZW(i, o.x, o.y, o.z, o.height)
      gust.setXY(i, 0.1, 0)
      look.setXYZW(i, o.width, o.density, i * 1.37 + 0.2, o.speed ?? 0.5)
      return {
        blow(x: number, z: number) { gust.setXY(i, x, z); gust.needsUpdate = true },
        move(x: number, y: number, z: number) { at.setXYZ(i, x, y, z); at.needsUpdate = true },
        set(density: number, height?: number, width?: number) { look.setY(i, density); if (width !== undefined) look.setX(i, width); if (height !== undefined) { at.setW(i, height); at.needsUpdate = true } look.needsUpdate = true },
      }
    },
    step(t: number) { time.value = t },
  }
}
export type Steam = ReturnType<typeof steam>
