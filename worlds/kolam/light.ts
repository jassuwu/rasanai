// Two motivated lights: the bright band over the end of the street, and the flame inside the door.
import * as THREE from 'three/webgpu'
import { uniform } from 'three/tsl'
import { clamp, drift } from '@core/feel'
import { sun } from './clock'
import type { Ground } from './ground'
import { FLAME } from './house'
import type { Sky } from './sky'

export interface Lights {
  /** what a white thing at the pinch would look like, for the grains in the air */
  onGrain: THREE.Color
  exposure: number
  /** the flame stands up for a moment, 0..1 */
  swell: number
  set(ms: number): void
  update(t: number, at: THREE.Vector3, flicker: { value: number }): void
}

export function makeLights(scene: THREE.Scene, sky: Sky, ground: Ground): Lights {
  const keyColor = uniform(new THREE.Color())
  const key = new THREE.DirectionalLight('#fff', 1)
  ;(key as any).colorNode = ground.shadedKey(keyColor)
  key.castShadow = true
  key.shadow.mapSize.set(2048, 2048)
  Object.assign(key.shadow.camera, { left: -2.6, right: 2.6, top: 2.2, bottom: -1.7, near: 0.5, far: 22 })
  key.shadow.radius = 4
  key.shadow.bias = -0.0005
  key.shadow.normalBias = 0.004

  const lamp = new THREE.SpotLight('#ff9240', 1, 12, 1.2, 0.5, 2)
  lamp.position.copy(FLAME)
  lamp.target.position.set(0.4, 0.0, -0.3)
  lamp.castShadow = true
  lamp.shadow.mapSize.set(1024, 1024)
  lamp.shadow.camera.near = 0.13
  lamp.shadow.radius = 3
  lamp.shadow.bias = -0.0012
  const flare = uniform(1)
  ;(lamp as any).colorNode = ground.shadedLamp(flare)
  // the same flame on the walls of the room and the inside of the frame
  const glow = new THREE.PointLight('#ff8a38', 1, 7, 2)
  glow.position.copy(FLAME).add(new THREE.Vector3(-0.02, 0.05, 0))
  scene.add(key, key.target, lamp, lamp.target, glow)
  ground.lamp.value.copy(FLAME)

  const sunAt = new THREE.Vector3(), d = new THREE.Vector3(), d2 = new THREE.Color()
  let then = 0
  const l: Lights = {
    onGrain: new THREE.Color(), exposure: 1, swell: 0,
    set(ms) {
      sky.set(sun(ms, sunAt))
      // Before sunrise the light is a wide glow, not a point: only what stands close by gives a shadow with an edge.
      const up = clamp((Math.asin(sunAt.y) * 57.3 + 1) / 6)
      key.shadow.camera.near = 9.7 + (0.5 - 9.7) * up
      key.shadow.camera.updateProjectionMatrix()
      keyColor.value.copy(sky.key)
      key.target.position.set(0, 0, -0.3)
      key.position.copy(sky.toKey).multiplyScalar(12).add(key.target.position)
      ground.toKey.value.copy(sky.toKey)
      l.exposure = sky.exposure
    },
    update(t, at, flicker) {
      l.swell = Math.max(0, l.swell - l.swell * (1 - Math.exp(-2.4 * (t - then)))); then = t
      const f = (1 + l.swell * 0.42) * (0.9 + drift(t * 2.3, 3) * 0.09 + drift(t * 8.5, 4) * 0.045)
      flicker.value = f
      flare.value = 1
      // a flame is no weaker by day, but eyes that have the sun in them make little of it
      const pale = 0.4 + 0.6 * sky.dark
      lamp.intensity = 3.4 * f * pale
      glow.intensity = 0.55 * f * pale
      d.copy(FLAME).sub(at)
      const near = Math.max(0.2, d.lengthSq())
      l.onGrain.set('#ff9240').multiplyScalar((lamp.intensity / near) * 0.08).add(keyColor.value.clone().multiplyScalar(0.42)).add(d2.copy(sky.zenith).multiplyScalar(0.7)).addScalar(0.02)
    },
  }
  return l
}
