// The sky over one street, by the height of the real sun. The same function paints the dome, lights the ground through
// the environment, and tints the air.
import * as THREE from 'three/webgpu'
import { Fn, dot, exp, float, floor, fract, max, mix, normalize, cameraPosition, positionLocal, positionWorld, pow, smoothstep, uniform, vec2, vec3 } from 'three/tsl'
import { clamp } from '@core/feel'
import { vnoise, hash2 } from './flour'

interface Key {
  /** degrees of the sun over the horizon */
  at: number
  zenith: string
  /** horizon under the sun, and at its back */
  near: string
  away: string
  /** the light that casts shadows: before sunrise it is the bright band itself */
  key: string
  power: number
  /** brightness of the whole dome */
  sky: number
  exposure: number
  cloud: string
}

const KEYS: Key[] = [
  { at: -24, zenith: '#0a1026', near: '#141a30', away: '#10142a', key: '#8fa6e0', power: 0.17, sky: 1.5, exposure: 2.6, cloud: '#1a1e33' },
  { at: -14, zenith: '#142650', near: '#5a4c66', away: '#182a52', key: '#a9a6cc', power: 0.26, sky: 1.5, exposure: 2.9, cloud: '#3a4064' },
  { at: -9.5, zenith: '#25498e', near: '#fba970', away: '#2d4a8c', key: '#ffb98e', power: 1, sky: 1.42, exposure: 3.2, cloud: '#8484ae' },
  { at: -5, zenith: '#3d62a4', near: '#ffb27c', away: '#5b72a8', key: '#ffb68a', power: 1.35, sky: 1.55, exposure: 2.4, cloud: '#dd9f92' },
  { at: -0.5, zenith: '#5b83b8', near: '#ffc88c', away: '#a5a3b4', key: '#ffb277', power: 2.4, sky: 1.5, exposure: 1.65, cloud: '#ffc09a' },
  { at: 6, zenith: '#4f86c8', near: '#ffe0b0', away: '#a9bfd6', key: '#ffbe80', power: 6.4, sky: 1.2, exposure: 1.5, cloud: '#ffe6cc' },
  { at: 20, zenith: '#3f7cc6', near: '#dfe9ee', away: '#a8c6e2', key: '#ffdcae', power: 7.4, sky: 1.15, exposure: 1.5, cloud: '#ffffff' },
  { at: 60, zenith: '#3472c0', near: '#cfe2ee', away: '#b4cfe6', key: '#fff4e2', power: 7, sky: 1.3, exposure: 1.25, cloud: '#ffffff' },
]

export interface Sky {
  dome: THREE.Mesh
  /** where the shadow-casting light comes from */
  toKey: THREE.Vector3
  key: THREE.Color
  exposure: number
  /** 0 by day .. 1 when lamps matter */
  dark: number
  /** 0 while there is any dawn left in it .. 1 deep night */
  night: number
  zenith: THREE.Color
  near: THREE.Color
  /** call when the hour moves; bakes the light from the sky again when it has moved enough */
  set(sun: THREE.Vector3): void
  /** whatever was baked did not come out: do it again */
  forget(): void
  color: (dir: any) => any
  /** the colour distance turns into, along the view ray */
  haze: any
}

export function makeSky(renderer: THREE.WebGPURenderer, scene: THREE.Scene): Sky {
  const u = {
    sun: uniform(new THREE.Vector3(0, 0, -1)), zenith: uniform(new THREE.Color()), near: uniform(new THREE.Color()),
    away: uniform(new THREE.Color()), cloud: uniform(new THREE.Color()), sky: uniform(1), disc: uniform(0), stars: uniform(0),
  }
  const color: any = Fn(([raw]: any) => {
    const d: any = normalize(raw).toVar()
    const up = max(d.y, 0)
    const flat: any = normalize(vec3(d.x, 0.0001, d.z))
    const s2 = normalize(vec3((u.sun as any).x, 0.0001, (u.sun as any).z))
    const facing = dot(flat, s2).mul(0.5).add(0.5)
    const horizon = mix(u.away, u.near, pow(facing, 4.4))
    const band = exp(up.mul(mix(float(-9), float(-7.2), pow(facing, 2))))
    const c: any = mix(u.zenith, horizon, band).toVar()
    // thin high cloud in rows, lit from underneath
    const q = d.xz.div(up.add(0.16)).toVar()
    const w = vnoise(q.mul(vec2(1.1, 3.4)).add(4.2)).mul(0.55).add(vnoise(q.mul(vec2(3.1, 8.5))).mul(0.3)).add(vnoise(q.mul(vec2(9, 19))).mul(0.15))
    const veil = smoothstep(0.52, 0.86, w).mul(smoothstep(0.02, 0.16, up)).mul(0.62)
    c.assign(mix(c, mix(u.cloud, horizon, 0.25), veil))
    const near = max(dot(d, normalize(u.sun)), 0)
    c.addAssign((u.near as any).mul(pow(near, 7).mul(0.35)))
    c.addAssign(vec3(1, 0.86, 0.62).mul(pow(near, 900).mul(26).add(pow(near, 60).mul(0.7))).mul(u.disc))
    const g = d.xz.div(d.y.add(1.2)).mul(190)
    const star = smoothstep(0.9965, 1, hash2(floor(g))).mul(smoothstep(0.42, 0.1, fract(g).sub(0.5).length()))
    c.addAssign(star.mul(u.stars).mul(smoothstep(0.02, 0.3, up)))
    // below the horizon the dome is only ever seen by the environment: warm, dim earth
    return mix(vec3(0.05, 0.032, 0.025), c, smoothstep(-0.04, 0.01, d.y)).mul(u.sky)
  })

  const material = new THREE.MeshBasicNodeMaterial({ side: THREE.BackSide, depthWrite: false, fog: false })
  material.colorNode = color(positionLocal)
  const dome = new THREE.Mesh(new THREE.SphereGeometry(70, 48, 32), material)
  dome.renderOrder = -10
  dome.frustumCulled = false
  scene.add(dome)

  const bakeScene = new THREE.Scene()
  const small = new THREE.Mesh(new THREE.SphereGeometry(8, 32, 24), material)
  bakeScene.add(small)
  let pmrem: THREE.PMREMGenerator | null = null
  let baked: THREE.RenderTarget | null = null
  let last = -999, bakedAt = -999

  const a = new THREE.Color(), b = new THREE.Color()
  const sky: Sky = {
    dome, toKey: new THREE.Vector3(), key: new THREE.Color(), exposure: 1, dark: 1, night: 0, zenith: u.zenith.value as any, near: u.near.value as any, color,
    // cooler than the sky behind it: air in shade between here and there
    haze: mix(color(normalize((positionWorld as any).sub(cameraPosition).mul(vec3(1, 0.15, 1)).add(vec3(0, 0.02, 0)))), (u.zenith as any).mul(u.sky), 0.34),
    forget() { last = bakedAt = -999 },
    set(sun) {
      const deg = Math.asin(sun.y) * (180 / Math.PI)
      if (Math.abs(deg - last) < 0.02) return
      last = deg
      let i = 0
      while (i < KEYS.length - 2 && deg > KEYS[i + 1].at) i++
      const p = KEYS[i], q = KEYS[i + 1], k = clamp((deg - p.at) / (q.at - p.at))
      const blend = (to: THREE.Color, name: 'zenith' | 'near' | 'away' | 'cloud' | 'key') => to.copy(a.set(p[name]).lerp(b.set(q[name]), k))
      const num = (name: 'power' | 'sky' | 'exposure') => p[name] + (q[name] - p[name]) * k
      blend(u.zenith.value as any, 'zenith'); blend(u.near.value as any, 'near'); blend(u.away.value as any, 'away'); blend(u.cloud.value as any, 'cloud')
      blend(sky.key, 'key').multiplyScalar(num('power'))
      sky.exposure = num('exposure')
      u.sky.value = num('sky')
      ;(u.sun.value as THREE.Vector3).copy(sun)
      u.disc.value = clamp((deg + 0.4) / 1.4)
      u.stars.value = clamp((-9 - deg) / 6) * 1.4
      sky.dark = clamp((8 - deg) / 14)
      sky.night = clamp((-12 - deg) / 7)
      // Before the sun is up the light still has a direction: the band over the end of the street.
      sky.toKey.set(sun.x, 0, sun.z).normalize().multiplyScalar(Math.cos(Math.max(sun.y, 0.12)))
      // deep in the night the only thing up there is a moon, and it stands high
      sky.toKey.y = Math.max(sun.y, 0.135) + clamp((-13 - deg) / 6) * 1.1
      sky.toKey.normalize()
      if (Math.abs(deg - bakedAt) < (Math.abs(deg) < 12 ? 0.35 : 1.2)) return
      bakedAt = deg
      pmrem ??= new THREE.PMREMGenerator(renderer)
      // always into the same texture: a new one would make every material compile again
      baked = pmrem.fromScene(bakeScene, 0.02, 0.1, 20, { renderTarget: baked } as any) as any
      scene.environment = baked!.texture
    },
  }
  return sky
}
