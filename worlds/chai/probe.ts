import * as THREE from 'three/webgpu'
import { pmremTexture } from 'three/tsl'
import { LOW } from './place.ts'

/**
 * What the steel, the glass and the tea can see: one small picture of the stall in every direction, taken from where they
 * stand. It is taken again as the morning changes, never every frame.
 */
export function probe(renderer: THREE.WebGPURenderer, scene: THREE.Scene, at: THREE.Vector3) {
  const target = new THREE.CubeRenderTarget(256, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter })
  const camera = new THREE.CubeCamera(0.03, 60, target)
  camera.position.copy(at)
  camera.layers.enable(LOW)
  scene.add(camera)
  const eyes = camera.children as THREE.PerspectiveCamera[]
  let face = -1
  let done: (() => void) | null = null
  const without = (hide: THREE.Object3D[], draw: () => void) => {
    const was = hide.map((o) => o.visible)
    for (const o of hide) o.visible = false
    draw()
    hide.forEach((o, i) => { o.visible = was[i] })
  }
  return {
    texture: target.texture,
    at,
    /** Radiance from a direction, blurred like a surface of that roughness. */
    see: (dir: any, rough: any = 0.12) => (pmremTexture(target.texture, dir, rough) as any).rgb,
    take(hide: THREE.Object3D[]) {
      without(hide, () => camera.update(renderer as any, scene))
      ;(target.texture as any).needsPMREMUpdate = true
    },
    /** Looks round again, one direction a frame, so that nobody feels it. */
    renew(then: () => void) { if (face < 0) { face = 0; done = then } },
    get busy() { return face >= 0 },
    turn(hide: THREE.Object3D[]) {
      if (face < 0) return
      const old = renderer.getRenderTarget()
      without(hide, () => {
        target.texture.generateMipmaps = face === 5
        renderer.setRenderTarget(target as any, face)
        renderer.render(scene, eyes[face])
      })
      renderer.setRenderTarget(old)
      if (++face < 6) return
      face = -1
      ;(target.texture as any).needsPMREMUpdate = true
      done?.()
    },
  }
}
export type Probe = ReturnType<typeof probe>
