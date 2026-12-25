import * as THREE from 'three/webgpu'
import { Fn, dot, equirectUV, float, length, mix, positionWorld, positionWorldDirection, saturate, smoothstep, texture, uniform, vec2, vec3 } from 'three/tsl'
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js'
import { clamp, drift } from '@core/feel'
import type { Stage } from '@core/stage'
import { canopyBytes } from './canopy.ts'
import { file } from '@core/files'

/** The day, by the hour: one motivated light at a time. Azimuth 0 is straight down the street, positive to the road side. */
interface Hour { h: number; az: number; el: number; sun: string; power: number; sky: number; leaf: number; exposure: number; lamp: number; haze: string; warmth: number }
const DAY: Hour[] = [
  { h: 0, az: 20, el: 24, sun: '#8fa6d8', power: 0.3, sky: 0.17, leaf: 1, exposure: 0.98, lamp: 1, haze: '#0b0f18', warmth: -0.12 },
  { h: 4, az: 62, el: 14, sun: '#8fa6d8', power: 0.3, sky: 0.18, leaf: 1, exposure: 1.05, lamp: 1, haze: '#1a2233', warmth: -0.1 },
  { h: 5.2, az: 66, el: 9, sun: '#ffb184', power: 9, sky: 0.3, leaf: 0.8, exposure: 1.15, lamp: 0, haze: '#8d8794', warmth: 0 },
  { h: 7.4, az: 64, el: 15, sun: '#ffc48c', power: 10, sky: 0.5, leaf: 1, exposure: 1, lamp: 0, haze: '#b9b6ae', warmth: 0.05 },
  { h: 10, az: 30, el: 26, sun: '#ffdcb0', power: 9, sky: 0.5, leaf: 1, exposure: 1.02, lamp: 0, haze: '#c3c8c6', warmth: 0.05 },
  { h: 11.2, az: 1, el: 22, sun: '#ffe0ba', power: 8.8, sky: 0.5, leaf: 1, exposure: 1, lamp: 0, haze: '#c5cac8', warmth: 0.05 },
  { h: 15.5, az: 0, el: 20, sun: '#ffd096', power: 8.8, sky: 0.46, leaf: 1, exposure: 1, lamp: 0, haze: '#cdbfa6', warmth: 0.1 },
  { h: 17.2, az: 0, el: 12, sun: '#ffbb7a', power: 11, sky: 0.36, leaf: 0.95, exposure: 1.05, lamp: 0, haze: '#c79f78', warmth: 0.08 },
  { h: 18.2, az: -1, el: 7.5, sun: '#ffa062', power: 9, sky: 0.27, leaf: 0.85, exposure: 1.15, lamp: 0, haze: '#8f6c66', warmth: 0.1 },
  { h: 19.1, az: -14, el: 12, sun: '#8fa6d8', power: 0.3, sky: 0.18, leaf: 1, exposure: 1, lamp: 1, haze: '#232c40', warmth: -0.12 },
  { h: 24, az: 20, el: 24, sun: '#8fa6d8', power: 0.3, sky: 0.17, leaf: 1, exposure: 0.98, lamp: 1, haze: '#0b0f18', warmth: -0.1 },
]
const SKIES: [number, string][] = [[4.1, 'qwantani_night_puresky'], [6.4, 'qwantani_dawn_puresky'], [16.4, 'kloofendal_43d_clear_puresky'], [18.9, 'qwantani_sunset_puresky'], [25, 'qwantani_night_puresky']]
/** Small copies of the library's skies: here they are only seen in pieces, between leaves. */
async function hdri(id: string) {
  const t = await new HDRLoader().loadAsync(file(`/worlds/cement/${id}.hdr`))
  t.mapping = THREE.EquirectangularReflectionMapping
  t.name = id
  // A clear sky alone turns every wet thing navy. Under trees, between walls, a good part of it comes off greyer things.
  const px = t.image.data as Uint16Array, { toHalfFloat: put, fromHalfFloat: get } = THREE.DataUtils
  for (let i = 0; i < px.length; i += 4) { const r = get(px[i]), g = get(px[i + 1]), b = get(px[i + 2]), y = r * 0.3 + g * 0.59 + b * 0.11; px[i] = put(Math.min(65000, r + (y * 1.02 - r) * 0.45)); px[i + 1] = put(Math.min(65000, g + (y - g) * 0.45)); px[i + 2] = put(Math.min(65000, b + (y * 0.96 - b) * 0.45)) }
  return t as THREE.DataTexture
}
export const skyFor = (h: number) => SKIES.find(([to]) => h < to)![1]

function canopy(): THREE.DataTexture {
  const t = new THREE.DataTexture(canopyBytes(), 512, 512, THREE.RGBAFormat, THREE.UnsignedByteType)
  t.wrapS = t.wrapT = THREE.RepeatWrapping
  t.minFilter = THREE.LinearMipmapLinearFilter
  t.magFilter = THREE.LinearFilter
  t.generateMipmaps = true
  t.needsUpdate = true
  return t
}

export async function daylight(st: Stage, hour: number) {
  const { scene } = st
  const sun = new THREE.DirectionalLight('#fff', 1)
  sun.castShadow = true
  sun.shadow.mapSize.set(2048, 2048)
  Object.assign(sun.shadow.camera, { left: -2.3, right: 2.3, top: 2.3, bottom: -2.3, near: 0.5, far: 26 })
  sun.shadow.bias = -0.0004
  sun.shadow.normalBias = 0.004
  sun.shadow.radius = 3.6
  const u = {
    color: uniform(new THREE.Color()), dir: uniform(new THREE.Vector3(0, 1, 0)), across: uniform(new THREE.Vector2()), leaf: uniform(1), open: uniform(0),
    a: uniform(new THREE.Vector2()), b: uniform(new THREE.Vector2()), sky: uniform(1), haze: uniform(new THREE.Color()),
  }
  const leaves = canopy()
  /** Sun left after the trees, anywhere in the street. */
  const dapple = Fn(([p]: any): any => {
    const flat = u.dir.xz.normalize()
    const at = p.xz.sub(u.dir.xz.mul(p.y.div(u.dir.y.max(0.05))))
    const s = vec2(dot(at, u.across), dot(at, flat).mul(u.dir.y.max(0.3)))
    const high = texture(leaves, s.div(2.7).add(u.a)).r
    const low = texture(leaves, vec2(s.y, s.x).div(3.9).sub(u.a.mul(1.3)).add(0.4)).a
    const twigs = texture(leaves, s.div(1.7).add(u.b)).g
    const gaps = texture(leaves, s.div(5.3).add(u.a.mul(0.4)).add(vec2(0.213, 0.594))).b
    const light = saturate(high.mul(gaps.mul(0.9).add(0.4)).add(low.mul(gaps).mul(0.6)).add(smoothstep(0.6, 0.86, gaps.add(u.open)).mul(0.85))).mul(twigs.mul(0.85).add(0.15))
    return mix(float(1), light, u.leaf)
  }) as any
  ;(sun as any).colorNode = (u.color as any).mul(dapple(positionWorld))
  scene.add(sun, sun.target)

  const lamp = new THREE.SpotLight('#ffc487', 0, 16, 0.5, 0.4, 2)
  lamp.castShadow = true
  lamp.shadow.mapSize.set(2048, 2048)
  lamp.shadow.bias = -0.0003
  lamp.shadow.normalBias = 0.003
  lamp.shadow.radius = 3
  lamp.shadow.camera.near = 0.4
  lamp.position.set(-1.06, 3.34, -4.35)
  lamp.target.position.set(0.02, 0, -0.6)
  // The lamp hangs among the low branches, so the night has leaf shadows too, thrown long and seen from one point.
  const under = positionWorld.xz.sub(vec2(-1.06, -4.35)).div(float(3.34).sub(positionWorld.y).max(0.3))
  const shade = texture(leaves, under.div(0.74).add(u.b.mul(1.6)).add(vec2(0.12, 0.31))).bias(float(2)).g.mul(texture(leaves, vec2(under.y, under.x).div(1.35).add(u.b)).bias(float(2.5)).g.mul(0.6).add(0.4))
  // Its tin shade cuts a pool out of the dark, just big enough for the work.
  const pool = smoothstep(0.94, 0.62, length(under.mul(3.34).add(vec2(-1.06, -4.35)).sub(vec2(0.04, -0.12)))).mul(0.97).add(0.03)
  ;(lamp as any).colorNode = (Fn as any)(([_seen]: any) => vec3(shade.mul(0.9).add(0.1).mul(pool)))
  scene.add(lamp, lamp.target)

  const key = { dir: new THREE.Vector3(), color: new THREE.Color(), haze: new THREE.Color(), lamp: 0, near: 0, sky: 0, hour: 0, sunPower: 0 }
  const ca = new THREE.Color()
  const focus = new THREE.Vector3()

  function at(h: number) {
    h = clamp(h, 0, 24)
    let i = 1
    while (DAY[i].h < h) i++
    const a = DAY[i - 1], b = DAY[i], k = (h - a.h) / (b.h - a.h)
    const n = (x: 'az' | 'el' | 'power' | 'sky' | 'leaf' | 'exposure' | 'lamp' | 'warmth') => a[x] + (b[x] - a[x]) * k
    const az = THREE.MathUtils.degToRad(n('az')), el = THREE.MathUtils.degToRad(n('el'))
    key.dir.set(Math.sin(az) * Math.cos(el), Math.sin(el), -Math.cos(az) * Math.cos(el))
    key.color.set(a.sun).lerp(ca.set(b.sun), k)
    key.haze.set(a.haze).lerp(ca.set(b.haze), k)
    key.sunPower = n('power')
    key.sky = n('sky')
    key.lamp = clamp((n('lamp') - 0.55) / 0.2)
    key.near = key.lamp > 0.5 ? 1 : 0
    key.hour = h
    u.color.value.copy(key.color).multiplyScalar(key.sunPower)
    u.dir.value.copy(key.dir)
    u.across.value.set(-key.dir.z, key.dir.x).normalize()
    u.leaf.value = n('leaf')
    scene.environmentIntensity = key.sky
    u.sky.value = key.sky * 1.5
    u.haze.value.copy(key.haze)
    // Whoever stays past an hour that changes the sky gets the new one when it has arrived.
    if (above && skyFor(h) !== above) { above = skyFor(h); void hdri(above).then((t) => { if (skyFor(key.hour) === t.name) { dome.value = t; scene.environment = t } }).catch(() => {}) }
    return { exposure: n('exposure'), warmth: n('warmth') }
  }

  let above = skyFor(hour)
  const sky = await hdri(above), dome = texture(sky, equirectUV(positionWorldDirection)) as any
  scene.environment = sky
  // Low down, the air is brighter than the sky behind it.
  ;(scene as any).backgroundNode = mix(dome.rgb.min(6).mul(u.sky), u.haze, smoothstep(0.34, 0.02, positionWorldDirection.y).mul(0.85))

  st.tick((dt, t) => {
    // Gusts: the crown rocks slowly, the twigs shiver over it.
    const gust = 0.5 + 0.5 * drift(t * 0.11, 40)
    u.a.value.set(drift(t * 0.23, 41) * 0.018 * (0.4 + gust), drift(t * 0.27, 42) * 0.014 * (0.4 + gust))
    u.b.value.set(drift(t * 0.6, 43) * 0.016 * (0.3 + gust) + u.a.value.x, drift(t * 0.7, 44) * 0.012 * (0.3 + gust))
    // Whole texels, or every edge of every shadow crawls when the light follows someone walking.
    const texel = 4.6 / 2048 * 8
    sun.target.position.set(0, 0, Math.round(focus.z / texel) * texel)
    sun.position.copy(sun.target.position).addScaledVector(key.dir, 14)
    lamp.intensity = key.lamp * 70
  }, 60)

  return { sun, lamp, key, at, dapple, focus, leaves, u }
}
export type Daylight = Awaited<ReturnType<typeof daylight>>
