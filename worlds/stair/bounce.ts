// Light that has already hit something. No highlight, no edge, wraps round corners, and occlusion darkens it.
import * as THREE from 'three/webgpu'
import { normalView, renderGroup, uniform } from 'three/tsl'

export class Bounce extends THREE.Light {
  distance = 4
  /** Metres across the patch of wall it stands for. */
  size = 0.5
  constructor() { super('#fff', 0) }
}

class BounceNode extends (THREE.AnalyticLightNode as any) {
  static get type() { return 'StairBounceNode' }
  reach: any = uniform(4).setGroup(renderGroup)
  size: any = uniform(0.5).setGroup(renderGroup)
  update(frame: any) {
    super.update(frame)
    const l = (this as any).light as Bounce
    this.reach.value = l.distance
    this.size.value = l.size
  }
  setup(builder: any) {
    const to: any = (this as any).getLightVector(builder)
    const d2 = to.dot(to)
    const wrap = normalView.dot(to.normalize()).mul(0.62).add(0.38).max(0)
    const edge = d2.div(this.reach.mul(this.reach)).oneMinus().clamp(0, 1)
    builder.context.irradiance.addAssign((this as any).colorNode.mul(wrap).mul(edge.mul(edge)).div(d2.add(this.size.mul(this.size))))
  }
}
;(Bounce as any).registerNode(BounceNode)
