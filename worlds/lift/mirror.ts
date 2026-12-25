import * as THREE from 'three/webgpu'
import { texture, uniform } from 'three/tsl'
import type { Stage } from '@core/stage'

/** 0 is seen by everyone, 1 only in the steel (your own body), 2 only by your eyes (the front wall, your hands). */
export const LAYER = { both: 0, mirror: 1, direct: 2 } as const
export function layer(o: THREE.Object3D, n: number) { o.traverse((c) => c.layers.set(n)) }

/** Room above and below the picture, so that a smear can reach things just out of frame, like the ceiling lights. */
const OVERSCAN = 1.24
/** And a little at the sides, for the dents. */
const ASIDE = 1.06
const halton = (i: number, b: number) => { let f = 1, r = 0; while (i > 0) { f /= b; r += f * (i % b); i = Math.floor(i / b) } return r - 0.5 }
const WOBBLE = Array.from({ length: 8 }, (_, i) => [halton(i + 1, 2), halton(i + 1, 3)])

/**
 * One flat mirror, drawn once a frame, before anything that shows it. It is drawn into the same kind of target as the
 * main picture, with no outputs of its own, so everything in it uses shaders that exist already. Brushed metal blurs what
 * is far from it and keeps what is close: that distance comes out of the depth buffer. Edges are smoothed by moving the
 * camera a part of a pixel each frame and letting the stage average it.
 */
export function mirror(st: Stage) {
  const depth = new THREE.DepthTexture(16, 16)
  const rt = new THREE.RenderTarget(16, 16, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, depthTexture: depth })
  rt.texture.name = 'output'
  const cam = new THREE.PerspectiveCamera()
  cam.layers.set(LAYER.both)
  cam.layers.enable(LAYER.mirror)
  const vp = uniform(new THREE.Matrix4())
  const eye = uniform(new THREE.Vector3())
  const plane = uniform(0)
  const focal = uniform(1)
  const rows = uniform(720), columns = uniform(1280)
  const aspect = uniform(1)
  const near = uniform(0.03), far = uniform(90)
  const at = new THREE.Vector3(), ahead = new THREE.Vector3(), up = new THREE.Vector3()
  const clear = new THREE.Color(0)
  // half the pixels of a sharp mirror: brushed steel hides the difference, and this pass costs more than all the rest of ours
  let quality = 0.8, tall = 0.62, n = 0
  const were: boolean[] = []

  // the smear only runs up and down, so that is where pixels can be saved: faces are told apart sideways
  const size = (w: number, h: number) => {
    const k = Math.min(1.3 * Math.min(devicePixelRatio, 1.25), 1900 / w, 1500 / h) * quality
    rt.setSize(Math.max(8, Math.round(w * k)), Math.max(8, Math.round(h * k * tall)))
    rows.value = rt.height
    columns.value = rt.width
  }
  st.resize(size)

  return {
    off: false,
    get size() { return rt.width + 'x' + rt.height },
    target: rt,
    color: (uv: any) => texture(rt.texture, uv) as any,
    /** Metres from the mirrored eye. Never filtered, so ask for it where you ask for the colour. */
    dist: (uv: any) => { const d = texture(depth, uv).r as any; return near.mul(far).div(far.sub(d.mul(far.sub(near)))) as any },
    vp, eye, plane, focal, rows, columns, aspect, cam,
    /** Tests only: another size, as shares of the usual width and height. */
    try(q: number, t: number) { quality = q; tall = t; size(innerWidth, innerHeight) },
    /** `z` is the plane; `hide` is whatever stands behind it. */
    render(z: number, hide: readonly THREE.Object3D[]) {
      if (this.off) return
      const { camera, renderer, scene } = st
      camera.updateMatrixWorld()
      at.setFromMatrixPosition(camera.matrixWorld)
      camera.getWorldDirection(ahead)
      up.set(0, 1, 0).applyQuaternion(camera.quaternion)
      eye.value.copy(at)
      plane.value = z
      cam.position.set(at.x, at.y, 2 * z - at.z)
      cam.up.set(up.x, up.y, -up.z)
      ahead.set(at.x + ahead.x, at.y + ahead.y, 2 * z - at.z - ahead.z)
      cam.lookAt(ahead)
      cam.near = near.value = camera.near
      cam.far = far.value = camera.far
      cam.aspect = aspect.value = (camera.aspect * ASIDE) / OVERSCAN
      const t = Math.tan((camera.fov * Math.PI) / 360) * OVERSCAN
      cam.fov = (Math.atan(t) * 360) / Math.PI
      const j = WOBBLE[n++ % WOBBLE.length]
      cam.setViewOffset(rt.width, rt.height, j[0], j[1], rt.width, rt.height)
      cam.updateMatrixWorld()
      focal.value = 0.5 / t
      vp.value.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse)

      were.length = 0
      for (const o of hide) { were.push(o.visible); o.visible = false }
      const target = renderer.getRenderTarget(), m = renderer.getMRT(), bg = scene.background
      scene.background = clear
      renderer.setMRT(null)
      renderer.setRenderTarget(rt)
      renderer.render(scene, cam)
      renderer.setRenderTarget(target)
      renderer.setMRT(m)
      scene.background = bg
      hide.forEach((o, i) => { o.visible = were[i] })
    },
  }
}
export type Mirror = ReturnType<typeof mirror>
