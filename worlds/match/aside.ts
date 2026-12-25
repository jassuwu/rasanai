// Things too quick for the upscaler. It averages many frames, and a spark is in the same place for one: what comes out
// is a fortieth of a spark. So they are drawn in a scene of their own and laid over the finished picture.
import * as THREE from 'three/webgpu'
import * as TSL from 'three/tsl'

// The graph types cannot follow a shader this loose, so they are left out of it.
const { nodeObject, passTexture, screenUV, vec4 } = TSL as any
const { Node, NodeUpdateType, RendererUtils } = THREE as any

const size = new THREE.Vector2()
let saved: any

class Aside extends Node {
  static get type() { return 'Aside' }
  target = new THREE.RenderTarget(1, 1, { depthBuffer: false, type: THREE.HalfFloatType })
  out: any
  blank = false
  constructor(public scene: THREE.Scene, public camera: () => THREE.Camera | null, public busy: () => boolean) {
    super('vec4')
    this.out = (passTexture as any)(this, this.target.texture)
    this.updateBeforeType = NodeUpdateType.FRAME
  }
  updateBefore({ renderer }: any) {
    const camera = this.camera()
    const wanted = this.busy()
    if (!camera || (!wanted && this.blank)) return
    renderer.getDrawingBufferSize(size)
    saved = RendererUtils.resetRendererState(renderer, saved)
    const less = size.x > 2200 ? 1 : 0
    this.target.setSize(Math.max(1, size.x >> less), Math.max(1, size.y >> less))
    renderer.setClearColor(0, 0)
    renderer.setRenderTarget(this.target)
    renderer.render(this.scene, camera)
    RendererUtils.restoreRendererState(renderer, saved)
    this.blank = !wanted
  }
  setup() { return this.out }
}

export function aside() {
  const scene = new THREE.Scene()
  const me = {
    scene,
    camera: null as THREE.Camera | null,
    /** Whether there is anything to draw. Asked every frame. */
    busy: () => true,
    over(color: any) {
      const drawn = (nodeObject as any)(new Aside(scene, () => me.camera, () => me.busy()))
      return vec4(color.rgb.add(drawn.sample ? drawn.sample(screenUV).rgb : drawn.rgb), 1)
    },
  }
  return me
}
