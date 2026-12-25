import * as THREE from 'three/webgpu'
import {
  attribute, cameraPosition, cameraProjectionMatrix, cameraViewMatrix, clamp, cross, dot, float, Fn, max, mix, normalize, positionGeometry,
  positionPrevious, positionViewDirection, pow, screenSize, smoothstep, uniform, varying, vec3, vec4,
} from 'three/tsl'

/** Light on a hair runs along it: bright where the hair lies across the light, brightest looking toward the lamp. */
class StrandModel extends (THREE as any).LightingModel {
  constructor(public f: () => { along: any; tint: any; out: any }, public gloss: any) { super() }
  direct({ lightDirection, lightColor, reflectedLight }: any) {
    const { along, tint, out } = this.f()
    // a hair is only as bright as the skin it stands on: round the dark side of an arm there is nothing to light it
    const day = smoothstep(-0.3, 0.45, dot(out, lightDirection))
    const tl = dot(along, lightDirection)
    const tv = dot(along, positionViewDirection)
    const sinL = float(1).sub(tl.mul(tl)).max(0).sqrt()
    const sinV = float(1).sub(tv.mul(tv)).max(0).sqrt()
    const cone = max(sinL.mul(sinV).sub(tl.mul(tv)), 0)
    const through = pow(clamp(dot(lightDirection.negate(), positionViewDirection), 0, 1), 3)
    reflectedLight.directDiffuse.addAssign(lightColor.mul(day).mul(tint.mul(sinL).mul(through.mul(3.1).add(0.12)).add(vec3(1, 0.86, 0.7).mul(pow(cone, 30).mul(0.19).mul(this.gloss)))))
  }
  indirect(builder: any) {
    const { irradiance, reflectedLight } = builder.context
    reflectedLight.indirectDiffuse.addAssign(irradiance.mul(this.f().tint).mul(0.25))
  }
}

const SEGMENTS = 6

/**
 * Very many very thin things, each a curve with a root, a direction it leaves in and a direction it ends in.
 * Used for the hair on the arm and for the lint standing on the glass.
 */
export interface Strands {
  mesh: THREE.Mesh
  /** x y z length */
  root: Float32Array
  /** direction at the root, and half width in metres */
  from: Float32Array
  /** direction at the tip, and brightness */
  to: Float32Array
  /** which way the surface under it faces */
  skin: Float32Array
  touch(): void
}

export function strands(count: number, colours: { root: string; tip: string }, gloss = 1): Strands {
  const g = new THREE.InstancedBufferGeometry()
  const pos: number[] = []
  const index: number[] = []
  for (let i = 0; i <= SEGMENTS; i++) for (const s of [-1, 1]) pos.push(s, i / SEGMENTS, 0)
  for (let i = 0; i < SEGMENTS; i++) { const k = i * 2; index.push(k, k + 1, k + 2, k + 1, k + 3, k + 2) }
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.setIndex(index)
  g.instanceCount = count
  const make = (name: string) => {
    const a = new Float32Array(count * 4)
    const b = new THREE.InstancedBufferAttribute(a, 4)
    b.setUsage(THREE.DynamicDrawUsage)
    g.setAttribute(name, b)
    return { a, b }
  }
  const root = make('sRoot')
  const from = make('sFrom')
  const to = make('sTo')
  const skin = make('sSkin')
  const was = make('sWas')
  const last = new Float32Array(count * 4)
  let first = true

  const u = { gloss: uniform(gloss) }
  const m = new THREE.NodeMaterial()
  // Soft in the picture but solid to the lens and to the upscaler. See-through things have no distance and no movement of
  // their own, and a hair that is blurred like the wall behind it is fur.
  m.blending = THREE.CustomBlending
  m.blendSrc = THREE.SrcAlphaFactor
  m.blendDst = THREE.OneMinusSrcAlphaFactor
  m.side = THREE.DoubleSide
  m.forceSinglePass = true
  m.lights = true
  m.userData.isStrand = true
  const R: any = attribute('sRoot', 'vec4')
  const F: any = attribute('sFrom', 'vec4')
  const T: any = attribute('sTo', 'vec4')
  const k = positionGeometry.y
  // a quadratic curve: leaves along `from`, arrives along `to`
  const centre = R.xyz.add(F.xyz.mul(k.sub(k.mul(k).mul(0.5))).add(T.xyz.mul(k.mul(k).mul(0.5))).mul(R.w))
  const along: any = normalize((mix as any)(F.xyz, T.xyz, k))
  const depth = max(cameraViewMatrix.mul(vec4(centre, 1)).z.negate(), 0.02)
  // never thinner than most of a pixel, but then only as visible as it deserves
  const pixel = depth.mul(2).div((cameraProjectionMatrix as any).element(1).element(1)).div(screenSize.y)
  const real = F.w.mul(1.2).mul(float(1).sub(k.mul(k).mul(0.88)))
  const drawn = max(real, pixel.mul(0.5))
  const side = normalize(cross(along, cameraPosition.sub(centre)))
  m.positionNode = Fn(() => {
    const p = centre.add(side.mul(positionGeometry.x).mul(drawn)).toVar()
    ;(positionPrevious as any).assign(p.sub(R.xyz).add((attribute('sWas', 'vec4') as any).xyz))
    return p
  })()
  m.normalNode = positionViewDirection

  const vCover = varying(pow(clamp(real.div(drawn), 0, 1), 0.62).mul(R.w.greaterThan(0).select(1, 0)), 'sCover')
  const vAlong: any = varying(along, 'sAlong')
  const vK = varying(k, 'sK')
  const vTone: any = varying(T.w, 'sTone')
  const vOut: any = varying((attribute('sSkin', 'vec4') as any).xyz, 'sOut')
  // uniforms and not constants, so that hair and lint are one shader
  const rootColour: any = uniform(new THREE.Color(colours.root))
  const tipColour: any = uniform(new THREE.Color(colours.tip))
  const tint: any = mix(rootColour, tipColour, vK).mul(vTone)
  m.colorNode = tint
  m.opacityNode = vCover.mul(mix(0.95, 0.55, vK))
  // The early pass keeps distance, slope and movement, none of which can be blended.
  const setup = (m as any).setup
  ;(m as any).setup = function (builder: any) {
    builder.renderer.getMRT()?.setBlendMode('output', new (THREE as any).BlendMode(THREE.NoBlending))
    return setup.call(this, builder)
  }
  ;(m as any).setupLightingModel = () => new StrandModel(() => ({ along: normalize(cameraViewMatrix.mul(vec4(vAlong, 0)).xyz), tint, out: normalize(cameraViewMatrix.mul(vec4(vOut, 0)).xyz) }), u.gloss)

  const mesh = new THREE.Mesh(g, m)
  mesh.frustumCulled = false
  mesh.renderOrder = 4
  mesh.receiveShadow = true
  return {
    mesh, root: root.a, from: from.a, to: to.a, skin: skin.a,
    touch() {
      was.a.set(first ? root.a : last)
      last.set(root.a)
      first = false
      for (const x of [root, from, to, skin, was]) x.b.needsUpdate = true
    },
  }
}
