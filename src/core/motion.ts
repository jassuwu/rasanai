import * as THREE from 'three/webgpu'
import { positionLocal, positionPrevious, select, subBuild } from 'three/tsl'

type N = any

/**
 * A material that moves its own vertices (a sleeve that hangs, a sofa that gives, dust, wind) leaves three believing that they were
 * somewhere else a frame ago: where they would be without the material. So the thing claims to be moving all the time, and
 * the upscaler, which only sharpens what it can follow, never settles on it: soft edges, steps, dark dots.
 *
 * Here the place of a frame ago is moved by the same amount. A material that keeps its own books (it assigns
 * positionPrevious itself, for things that really move) is left alone, which shows in the shader as a value that has changed.
 */
// ?motion=old leaves it as three has it, to compare.
const P = (THREE.NodeMaterial as any).prototype
if (!P.setupPosition.steady && new URLSearchParams(location.search).get('motion') !== 'old') {
  const setup = P.setupPosition
  P.setupPosition = function (this: any, builder: any) {
    if (!this.positionNode || !builder.needsPreviousData?.()) return setup.call(this, builder)
    // three makes these three calls in one go, with the material's own step last.
    const own = this.positionNode
    this.positionNode = null
    try { setup.call(this, builder) } finally { this.positionNode = own }
    const from = (positionLocal as N).toVar(), was = (positionPrevious as N).toVar()
    ;(positionLocal as N).assign((subBuild as N)(own, 'POSITION', 'vec3'))
    ;(positionPrevious as N).assign(select((positionPrevious as N).equal(was).all(), was.add((positionLocal as N).sub(from)), positionPrevious))
    return positionLocal
  }
  P.setupPosition.steady = true
}
