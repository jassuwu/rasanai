import * as THREE from 'three/webgpu'
import {
  Fn, atan, attribute, cos, mx_worley_noise_float, positionWorld, cross, dot, float, fract, instancedBufferAttribute, mix, normalLocal, normalView, positionLocal,
  positionPrevious, sin, smoothstep, textureLoad, transformNormalToView, uniform, varying, vec2, vec3, ivec2,
} from 'three/tsl'
import { CELL, COUNT, GRID, HALF, MOUTH, SKIN } from './sim/units'
import type { Grains } from './sim/grains'

/** One long grain lying along x: tapered, a little bent, with the bite at one end where the germ was. */
function grainGeometry() {
  const rings: [number, number, number][] = [
    // along, radius, lift of the centre line
    [-1, 0.16, -0.1], [-0.86, 0.56, -0.05], [-0.5, 0.92, 0.01], [0.02, 1, 0.03], [0.5, 0.93, 0.01], [0.8, 0.66, -0.06], [0.95, 0.3, -0.16],
  ]
  const SIDES = 6
  const L = 0.0036, W = 0.00096, T = 0.00082
  const p: number[] = [], index: number[] = [], along: number[] = []
  for (const [x, r, y] of rings) for (let s = 0; s < SIDES; s++) {
    const a = ((s + 0.5) / SIDES) * Math.PI * 2
    let py = Math.sin(a) * r, pz = Math.cos(a) * r
    let px = x
    if (x > 0.7 && py > 0) { px -= 0.16 * (py / r); py *= 0.72 }
    p.push(px * L, (py + y) * T, pz * W)
    along.push(x)
  }
  const a0 = p.length / 3
  p.push(-1.04 * L, -0.1 * T, 0); along.push(-1.04)
  p.push(0.97 * L, -0.2 * T, 0); along.push(0.97)
  for (let k = 0; k < rings.length - 1; k++) for (let s = 0; s < SIDES; s++) {
    const a = k * SIDES + s, b = k * SIDES + ((s + 1) % SIDES), c = a + SIDES, d = b + SIDES
    index.push(a, b, c, b, d, c)
  }
  for (let s = 0; s < SIDES; s++) {
    index.push(a0, (s + 1) % SIDES, s)
    const e = (rings.length - 1) * SIDES
    index.push(a0 + 1, e + s, e + ((s + 1) % SIDES))
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3))
  g.setAttribute('along', new THREE.Float32BufferAttribute(along, 1))
  g.setIndex(index)
  g.computeVertexNormals()
  // outward winding, whatever the ring order did
  const n = g.attributes.normal, pos = g.attributes.position
  let out = 0
  for (let i = 0; i < n.count; i++) out += n.getY(i) * pos.getY(i) + n.getZ(i) * pos.getZ(i)
  if (out < 0) { for (let i = 0; i < index.length; i += 3) { const t = index[i]; index[i] = index[i + 1]; index[i + 1] = t } g.setIndex(index); g.computeVertexNormals() }
  return g
}

/** Light goes into a grain, wanders, and comes out warmer on the far side. */
class GrainLighting extends (THREE as any).PhysicalLightingModel {
  glow: any
  constructor(glow: any) { super(); this.glow = glow }
  direct(input: any, builder: any) {
    super.direct(input, builder)
    const nl = normalView.dot(input.lightDirection)
    const through = smoothstep(-1, 0.35, nl).mul(float(1).sub(nl.clamp(0, 1)))
    input.reflectedLight.directDiffuse.addAssign(input.lightColor.mul(this.glow).mul(through))
  }
}
class GrainMaterial extends THREE.MeshPhysicalNodeMaterial {
  glow: any = vec3(0.1)
  setupLightingModel() { return new GrainLighting(this.glow) as any }
}

const rot = Fn(([q, v]: any[]) => { const t = cross(q.xyz, v).mul(2).toVar(); return v.add(t.mul(q.w)).add(cross(q.xyz, t)) })
const noise = (n: any, k: number) => fract(sin(n.mul(k)).mul(43758.5453))

export function grainMesh(grains: Grains) {
  const geometry = new THREE.InstancedBufferGeometry()
  const g = grainGeometry()
  geometry.index = g.index
  for (const k of Object.keys(g.attributes)) geometry.setAttribute(k, g.attributes[k])
  geometry.instanceCount = COUNT + SKIN
  geometry.setIndirect(grains.draw)
  grains.indices = g.index!.count
  const P = instancedBufferAttribute(grains.position, 'vec4') as any
  const B = instancedBufferAttribute(grains.before, 'vec4') as any
  const O = instancedBufferAttribute(grains.rotation, 'vec4') as any
  const id = B.w
  const r1 = noise(id, 0.1031), r2 = noise(id, 0.317), r3 = noise(id, 0.713), r4 = noise(id, 0.0917)
  const m = new GrainMaterial({ roughness: 0.38 })
  /** Real rice is this grey. Any lighter and the sun leaves no room for the shadows between the grains. */
  const uTone = uniform(0.68)
  /** 1 while a study holds the scene still, so that nothing claims to be moving. */
  const still = uniform(0)

  const shape = (p: any) => {
    // Some are whole, some lost an end in the mill.
    const broken = r4.greaterThan(0.9)
    const x = broken.select(p.x.min(float(0.0036).mul(r3.sub(0.35))), p.x)
    const bend = x.mul(x).mul(r2.sub(0.5).mul(48))
    return vec3(x.mul(mix(0.84, 1.12, r1)), p.y.mul(mix(0.88, 1.1, r3)).add(bend), p.z.mul(mix(0.88, 1.08, r2)))
  }
  m.positionNode = Fn(() => {
    const local = shape(positionLocal).toVar()
    const turned = rot(O, local).toVar()
    normalLocal.assign(rot(O, normalLocal))
    positionPrevious.assign(turned.add(mix(B.xyz, P.xyz, still)))
    return turned.add(P.xyz)
  })()
  m.castShadowPositionNode = Fn(() => rot(O, shape(positionLocal)).add(P.xyz))()

  // How deep it lies under the surface: light gets lost between grains long before the shadow map notices.
  const open = varying(P.w) as any
  const along = varying(attribute('along', 'float')) as any
  const chalk = varying(smoothstep(0.62, 0.98, r3).mul(0.8).add(smoothstep(0.93, 0.96, r1).mul(0.6)).clamp(0, 1)) as any
  const tone = varying(mix(vec3(0.86, 0.815, 0.715), vec3(0.96, 0.935, 0.87), r2)) as any
  const odd = varying(mix(vec3(1), vec3(0.72, 0.56, 0.36), smoothstep(0.984, 0.986, r1))) as any
  const core = float(1).sub(along.abs().sub(chalk.mul(0.35)).clamp(0, 1).pow(2))
  const body = tone.mul(odd)
  const albedo: any = mix(body.mul(vec3(0.9, 0.87, 0.8)), vec3(0.93, 0.91, 0.86).mul(odd), chalk.mul(core).mul(0.8))
  const buried = mix(vec3(0.3, 0.22, 0.14), vec3(1), open)
  m.colorNode = albedo.mul(buried).mul(uTone)
  // One that is falling turns its polished sides to the sun, and the sun shines through it from behind.
  const flying = varying(smoothstep(0.004, 0.012, P.xyz.sub(B.xyz).length())) as any
  m.roughnessNode = mix(float(0.33), float(0.52), chalk).sub(flying.mul(0.12))
  m.glow = mix(vec3(0.25, 0.2, 0.13), vec3(0.15, 0.13, 0.1), chalk).mul(odd).mul(open.mul(0.85).add(0.15)).mul(uTone).mul(mix(vec3(1), vec3(1.55, 1.85, 2.3), flying))
  m.specularIntensity = 0.75
  m.aoNode = open.mul(0.7).add(0.3)
  const mesh = new THREE.Mesh(geometry, m)
  mesh.frustumCulled = false
  mesh.castShadow = mesh.receiveShadow = true
  mesh.name = 'rice'
  mesh.userData.still = still
  mesh.userData.tone = uTone
  void dot; void vec2; void transformNormalToView
  return mesh
}

/** The rice under the rice. Only ever glimpsed in the moment before grains close over it. */
export function bedMesh(bedMap: THREE.DataTexture) {
  const g = new THREE.PlaneGeometry(HALF * 2, HALF * 2, GRID - 1, GRID - 1).rotateX(-Math.PI / 2)
  const m = new THREE.MeshPhysicalNodeMaterial({ roughness: 0.8 })
  const cell = ivec2(positionLocal.xz.add(HALF).div(CELL).clamp(1, GRID - 2))
  const h = (x: number, z: number) => textureLoad(bedMap, cell.add(ivec2(x, z))).x
  m.positionNode = Fn(() => {
    normalLocal.assign(vec3(h(-1, 0).sub(h(1, 0)), CELL * 2, h(0, -1).sub(h(0, 1))).normalize())
    const p = vec3(positionLocal.x, h(0, 0).sub(0.0014), positionLocal.z).toVar()
    positionPrevious.assign(p)
    return p
  })()
  const angle = atan(positionLocal.z, positionLocal.x)
  const edge = float(MOUTH).mul(float(1).add(cos(angle.mul(2).add(0.7)).mul(0.022)).add(cos(angle.mul(3).add(2)).mul(0.013)))
  m.maskNode = positionLocal.xz.length().lessThan(edge.add(0.012))
  // Cells the size of grains, in all three directions, so that a steep side does not turn into streaks.
  const gap = mx_worley_noise_float(positionWorld.mul(vec3(250, 400, 250)))
  m.colorNode = mix(vec3(0.36, 0.3, 0.21), vec3(0.13, 0.09, 0.055), smoothstep(0.15, 0.62, gap))
  const mesh = new THREE.Mesh(g, m)
  mesh.frustumCulled = false
  mesh.receiveShadow = true
  mesh.name = 'bed'
  return mesh
}
