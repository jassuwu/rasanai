import * as THREE from 'three/webgpu'

/**
 * A flat reflection rendered through the surface itself, as if it were a window into the mirrored room. The picture is
 * locked to the surface, so fog, smears and wet patches can blur it in place, and it costs only the pixels of the surface.
 */
export class Planar {
  camera = new THREE.PerspectiveCamera(50, 1, 0.05, 12)
  target: THREE.RenderTarget
  hide: THREE.Object3D[] = []
  private bounds = [0, 0, 0, 0, 1]
  private local = new THREE.Vector3()

  /** `origin` is the corner where u and v are 0; `u` and `v` are its edges in metres; they must turn anticlockwise seen from behind. */
  constructor(private origin: THREE.Vector3, private u: THREE.Vector3, private v: THREE.Vector3, width: number, height: number) {
    this.target = new THREE.RenderTarget(width, height, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter })
    this.target.texture.name = 'planar'
    const x = u.clone().normalize(), y = v.clone().normalize(), z = x.clone().cross(y)
    this.camera.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, z))
    this.camera.updateProjectionMatrix = () => {
      const [l, r, t, b, n] = this.bounds
      const c = this.camera as any
      c.projectionMatrix.makePerspective(l, r, t, b, n, n + 9, c.coordinateSystem, c.reversedDepth)
      c.projectionMatrixInverse.copy(c.projectionMatrix).invert()
    }
  }

  render(renderer: THREE.WebGPURenderer, scene: THREE.Scene, eye: THREE.Vector3) {
    const z = this.local.set(0, 0, 1).applyQuaternion(this.camera.quaternion)
    // the camera looks out of the surface, so the surface normal is -z
    const d = -(eye.x - this.origin.x) * z.x - (eye.y - this.origin.y) * z.y - (eye.z - this.origin.z) * z.z
    if (d < 0.02) return
    const p = this.camera.position.copy(eye).addScaledVector(z, 2 * d)
    const ox = this.origin.x - p.x, oy = this.origin.y - p.y, oz = this.origin.z - p.z
    const uw = this.u.length(), vh = this.v.length()
    const l = (ox * this.u.x + oy * this.u.y + oz * this.u.z) / uw, b = (ox * this.v.x + oy * this.v.y + oz * this.v.z) / vh
    this.bounds[0] = l; this.bounds[1] = l + uw; this.bounds[2] = b + vh; this.bounds[3] = b; this.bounds[4] = d
    this.camera.updateProjectionMatrix()
    this.camera.updateMatrixWorld()
    const seen: boolean[] = []
    this.hide.forEach((o, i) => { seen[i] = o.visible; o.visible = false })
    const before = renderer.getRenderTarget()
    renderer.setRenderTarget(this.target)
    renderer.render(scene, this.camera)
    renderer.setRenderTarget(before)
    this.hide.forEach((o, i) => { o.visible = seen[i] })
  }
}
