import * as THREE from 'three/webgpu'
import { Fn, float, interleavedGradientNoise, max, positionWorld, reference, screenCoordinate, sin, smoothstep, texture, uniform, vec2, vogelDiskSample } from 'three/tsl'
import { clamp as clip, lerp, smooth } from '@core/feel'
import type { Stage } from '@core/stage'
import { GOBO, goboTexture } from './drawn'
import { cloth, dress } from './velvet'

/** The window the sun uses is behind your left shoulder, in the wall opposite the sofa. */
export const WINDOW_Z = 2.4
/** The foot of the lamp, on its table past the far arm. */
export const LAMP = { x: -1.24, y: 0.761, z: 0.02 }

const uSunDir = uniform(new THREE.Vector3(0.57, 0.31, 0.76).normalize())
const uSun = uniform(new THREE.Color(0, 0, 0))
/** Daylight on the lace of the far window, and on everything else a little. */
export const uSky = uniform(new THREE.Color(1, 1, 1))
/** 0 dark .. 1 lit, with the filament's own slowness. */
export const uLamp = uniform(0)

let gobo: THREE.Texture | null = null
/** Sunlight that made it through lace to this point in the room. */
export function through(at: any, st: Stage) {
  gobo ??= goboTexture()
  const k = max(float(WINDOW_Z).sub(at.z), 0).div(max((uSunDir as any).z, 0.05))
  const q = at.add((uSunDir as any).mul(k))
  const loose = smoothstep(2.2, 0.7, q.y)
  // the curtains hang in a draught
  const sway = sin(st.uTime.mul(0.61).add(q.x.mul(2.3))).mul(0.55).add(sin(st.uTime.mul(0.37).add(q.y.mul(1.7)).add(q.x)).mul(0.6)).mul(loose).mul(0.011)
  return (texture(gobo, vec2(q.x.sub(GOBO.x).add(sway).div(GOBO.size), q.y.sub(GOBO.y).div(GOBO.size))) as any).level(0).r
}

/**
 * Five looks at the shadow, each frame turned a little further round. Standing still, as three has them, they print the
 * soft edge as dots; turning, the frames before and after fill the gaps.
 */
const turn = uniform(0).onFrameUpdate(({ frameId }: any) => frameId % 16) as any
const soft = Fn(({ depthTexture, shadowCoord, shadow }: any) => {
  const reach = (reference('radius', 'float', shadow) as any).div((reference('mapSize', 'vec2', shadow) as any).x)
  const phi = (interleavedGradientNoise((screenCoordinate as any).xy.add(turn.mul(5.588238))) as any).mul(Math.PI * 2)
  let sum: any = float(0)
  for (let i = 0; i < 5; i++) sum = sum.add((texture(depthTexture, shadowCoord.xy.add((vogelDiskSample as any)(i, 5, phi).mul(reach))) as any).compare(shadowCoord.z))
  return sum.mul(0.2)
})

const mix3 = (out: THREE.Color, stops: [number, number, number, number][], k: number) => {
  let i = 0
  while (i < stops.length - 2 && k > stops[i + 1][0]) i++
  const a = stops[i], b = stops[i + 1], t = clip((k - a[0]) / (b[0] - a[0]))
  return out.setRGB(lerp(a[1], b[1], t), lerp(a[2], b[2], t), lerp(a[3], b[3], t))
}
const SUN: [number, number, number, number][] = [[0, 1, 0.71, 0.38], [0.35, 1, 0.64, 0.31], [0.62, 1, 0.52, 0.2], [0.85, 0.72, 0.24, 0.07], [1, 0, 0, 0]]
const SKY: [number, number, number, number][] = [[0, 0.92, 0.98, 1.02], [0.5, 0.95, 0.86, 0.74], [0.8, 0.62, 0.42, 0.42], [1, 0.46, 0.52, 0.72], [1.4, 0.34, 0.43, 0.7], [2, 0.19, 0.26, 0.5]]

const PANE = new THREE.Vector3(-2.35, 1.35, 1.45), PANE_AT = new THREE.Vector3(0, 0.5, 0)
const BOUNCE = new THREE.Vector3(0.35, 0.28, 1.5), BOUNCE_AT = new THREE.Vector3(-0.85, 0.62, 0)

export type Light = ReturnType<typeof daylight>

export function daylight(st: Stage) {
  const { scene } = st
  const sun = new THREE.DirectionalLight('#fff', 1)
  ;(sun as any).colorNode = Fn(() => (uSun as any).mul(through(positionWorld, st)))()
  sun.castShadow = true
  sun.userData.on = (uSun as any).r.greaterThan(0)
  sun.shadow.mapSize.set(2048, 2048)
  Object.assign(sun.shadow.camera, { left: -1.55, right: 1.55, top: 1.1, bottom: -1.1, near: 0.1, far: 5 })
  sun.shadow.bias = -0.0005
  sun.shadow.normalBias = 0.004
  sun.shadow.radius = 3.2
  scene.add(sun, sun.target)

  const lamp = new THREE.SpotLight('#ffbd80', 0, 7, 1.36, 0.8, 1.1)
  lamp.position.set(LAMP.x, LAMP.y + 0.27, LAMP.z)
  lamp.target.position.set(-0.1, 0.3, 0.12)
  lamp.castShadow = true
  lamp.shadow.autoUpdate = sun.shadow.autoUpdate = false
  lamp.shadow.mapSize.set(1024, 1024)
  // near enough that a hand at the switch is in it
  lamp.shadow.camera.near = 0.045
  lamp.shadow.bias = -0.0003
  lamp.shadow.normalBias = 0.006
  // what it lights behind itself throws no shadow you could see; the sofa gets all of the map
  lamp.shadow.focus = 0.75
  lamp.shadow.radius = 9
  ;(lamp.shadow as any).filterNode = soft
  const halo = new THREE.PointLight('#ff9a4a', 0, 4, 2)
  halo.position.set(LAMP.x, LAMP.y + 0.46, LAMP.z)
  lamp.userData.on = halo.userData.on = uLamp.greaterThan(0)
  scene.add(lamp, lamp.target, halo)

  // What is left when you take the sun away: sky through two curtained windows.
  const room = new THREE.HemisphereLight('#fff', '#fff', 1)
  const pane = new THREE.SpotLight('#fff', 0, 7, 0.9, 1, 1.2)
  scene.add(room, pane, pane.target)

  const c = new THREE.Color(), day = new THREE.Vector3(0.35, 0.5, 0.79).normalize(), dusk = new THREE.Vector3(0.5, 0.42, 0.75).normalize(), night = new THREE.Vector3(-0.62, 0.42, -0.66).normalize()
  let k = 0
  let lit = 0
  let want = 0, idle = 99
  const me = {
    sun, lamp,
    get sunColor() { return (uSun as any).value as THREE.Color },
    /** 0 four in the afternoon .. 1 the sun is gone .. 2 dark. */
    get day() { return k },
    get lit() { return lit },
    set(day01: number) { k = day01 },
    light(on: boolean) { want = on ? 1 : 0 },
    /** For looking at a moment without waiting for it. */
    snap() { lit = want; me.step(0) },
    /** `busy` when something that throws a shadow is moving. If nothing is, the sun's own creep is all there is, and ten times a second is plenty for that. */
    step(dt: number, busy = true) {
      const due = busy || ++idle > 5
      if (due) idle = 0
      const low = clip(k)
      const height = lerp(0.335, 0.03, Math.pow(low, 0.9)) // radians above the roofs
      const turn = lerp(0.62, 0.47, low)
      const v = (uSunDir as any).value as THREE.Vector3
      v.set(Math.sin(turn) * Math.cos(height), Math.sin(height), Math.cos(turn) * Math.cos(height))
      mix3((uSun as any).value, SUN, k).multiplyScalar(13.5 * (1 - 0.2 * low))
      sun.target.position.set(-0.15, 0.6, 0)
      sun.position.copy(sun.target.position).addScaledVector(v, 2.3)
      if (due && k < 1) sun.shadow.needsUpdate = true
      mix3((uSky as any).value, SKY, k)

      // a cold filament takes a moment
      lit += (want - lit) * (1 - Math.exp(-dt * (want ? 7 : 12)))
      const hot = lit * lit
      ;(uLamp as any).value = hot
      lamp.intensity = 42 * hot
      halo.intensity = 0.75 * hot
      if (due && lit > 0.001) lamp.shadow.needsUpdate = true

      const s = (uSky as any).value as THREE.Color
      room.color.copy(s).lerp(c.set('#ffb87a'), hot * 0.75)
      room.groundColor.copy(s).multiply(c.set('#c79b6e')).lerp(c.set('#a56233'), hot * 0.7)
      const gloom = smooth(k, 0.5, 1)
      room.intensity = lerp(lerp(0.85, 1.5, gloom), 0.25, hot)
      scene.environmentIntensity = 0.015 + 0.17 * s.g
      // Once the lamp is on, the inside of the far arm sees only what comes back off the carpet. From down there it
      // misses the seat, where it would fill in the drawing, and it comes at the arm across the pile, not down it.
      pane.position.lerpVectors(PANE, BOUNCE, hot); pane.target.position.lerpVectors(PANE_AT, BOUNCE_AT, hot)
      pane.color.copy(s).lerp(c.set('#ffb277'), hot)
      pane.intensity = lerp(lerp(3.2, 7, gloom), 18, hot)
      pane.angle = lerp(0.9, 0.42, hot)
      dress(hot)
      const f = (cloth.fill as any).value as THREE.Vector3
      f.copy(day).lerp(dusk, smooth(k, 0.4, 1)).lerp(night, hot).normalize()
    },
  }
  return me
}
