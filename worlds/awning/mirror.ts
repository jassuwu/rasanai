import * as THREE from 'three/webgpu'
import { texture } from './tsl'
import type { Stage } from '@core/stage'

/** Things that lie on the ground and must not appear in their own reflection. */
export const GROUND = 2
/** Things too small or too far under cover to be worth drawing twice. */
export const NOMIRROR = 3

/**
 * The street upside down. A wet road is flat, so one mirrored picture gives what screen-space reflections cannot:
 * the lamp heads and signs above the frame. Mips stand in for roughness.
 */
export function mirror(st: Stage, size = 0.42) {
  const target = new THREE.RenderTarget(960, 600, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, depthBuffer: true })
  target.texture.name = 'street upside down'
  const cam = new THREE.PerspectiveCamera()
  cam.layers.enableAll()
  cam.layers.disable(GROUND)
  cam.layers.disable(NOMIRROR)
  const at = new THREE.Vector3(), look = new THREE.Vector3(), up = new THREE.Vector3(), q = new THREE.Quaternion()
  st.resize((w, h) => {
    const k = Math.min(1, Math.sqrt(1.3e6 / (w * h)))
    target.setSize(Math.round(w * k * size * 2), Math.round(h * k * size * 2))
  })
  st.camera.layers.enable(GROUND)
  st.camera.layers.enable(NOMIRROR)

  const f = {
    target, node: texture(target.texture), cam,
    render() {
      const c = st.camera
      c.updateMatrixWorld()
      c.getWorldPosition(at)
      c.getWorldQuaternion(q)
      look.set(0, 0, -1).applyQuaternion(q).add(at)
      up.set(0, 1, 0).applyQuaternion(q)
      at.y = -at.y; look.y = -look.y; up.y = -up.y
      cam.position.copy(at)
      // An ordinary camera cannot mirror, so this picture comes out flipped left to right. `reflected` flips it back.
      cam.up.copy(up)
      cam.lookAt(look)
      cam.projectionMatrix.copy(c.projectionMatrix)
      cam.projectionMatrixInverse.copy(c.projectionMatrixInverse)
      cam.updateMatrixWorld()
      const was = st.renderer.getRenderTarget()
      st.renderer.setRenderTarget(target)
      st.renderer.render(st.scene, cam)
      st.renderer.setRenderTarget(was)
    },
  }
  return f
}
