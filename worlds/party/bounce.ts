import * as THREE from 'three/webgpu'

/**
 * What the chrome, the glass and the dark corners can see: a very small picture of the room in every direction. It is
 * taken again, one direction a frame, whenever the door has moved or the bulb has changed.
 */
export function bounce(renderer: THREE.WebGPURenderer, scene: THREE.Scene, at: THREE.Vector3, fill = 0.3) {
  const cube = new THREE.CubeRenderTarget(96, { type: THREE.HalfFloatType })
  const cam = new THREE.CubeCamera(0.06, 14, cube), pm = new THREE.PMREMGenerator(renderer as any)
  cam.position.copy(at); scene.add(cam)
  const env = pm.fromCubemap(cube.texture as any)
  const eyes = cam.children as THREE.PerspectiveCamera[]
  scene.environment = env.texture; scene.environmentIntensity = fill
  let face = -1, stale = 0, gap = 0, bulb = 1
  return {
    env: env.texture,
    /** All six at once, before anyone is looking. */
    now() { cam.update(renderer as any, scene); pm.fromCubemap(cube.texture as any, env as any) },
    step(dt: number, g: number, b: number) {
      stale += dt
      if (face < 0) { if (stale > 0.25 && (Math.abs(g - gap) > 0.03 || Math.abs(b - bulb) > 0.06 || (g > 0.05 && stale > 2.5))) { face = 0; gap = g; bulb = b } else return }
      const old = renderer.getRenderTarget()
      renderer.setRenderTarget(cube as any, face); renderer.render(scene, eyes[face]); renderer.setRenderTarget(old)
      if (++face === 6) { face = -1; stale = 0; pm.fromCubemap(cube.texture as any, env as any) }
    },
  }
}
