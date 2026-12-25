import * as THREE from 'three/webgpu'
import { attribute, cameraViewMatrix, float, Fn, instanceIndex, Loop, max, mix, positionGeometry, positionWorld, normalWorldGeometry, smoothstep, texture, uint, uniform, uniformArray, varying, vec2, vec3, vec4 } from 'three/tsl'
import type { Layout, Opening } from './layout.ts'

export interface Glow {
  /** Openings that can shine, in the order the shaders know them. */
  lit: Opening[]
  indexOf: Map<number, number>
  /** rgb is what the window gives off, w is its lamp. Write here every frame. */
  power: THREE.Vector4[]
  lampAt: THREE.Vector3[]
  irradiance: (p: any, n: any) => any
  uPower: any
  uAt: any
  uSize: any
  uSky: any
  count: number
}

const LAMP = vec3(1.0, 0.6, 0.27)

/** Every lit window is a rectangle of light. There are few enough that each point can simply ask all of them. */
export function glow(L: Layout): Glow {
  const lit = L.openings.filter((o) => o.slug || o.dim > 0)
  const at = lit.map((o) => new THREE.Vector4(o.x, o.y, o.z - 0.2, 0))
  const size = lit.map((o) => new THREE.Vector4(o.w / 2, o.h / 2, o.w * o.h, 0))
  const power = lit.map(() => new THREE.Vector4(0, 0, 0, 0))
  const lampAt = lit.map((o) => {
    const inset = o.kind === 'shop' ? 0.12 : 0.27
    return new THREE.Vector3(o.x + o.w / 2 + inset, o.y + o.h / 2 - 0.14, o.z + 0.2)
  })
  const lamps = lampAt.map((v, i) => new THREE.Vector4(v.x, v.y, v.z, lit[i].slug ? 1 : 0))
  const uAt: any = uniformArray(at, 'vec4')
  const uSize: any = uniformArray(size, 'vec4')
  const uPower: any = uniformArray(power, 'vec4')
  const uLamp: any = uniformArray(lamps, 'vec4')
  const count = lit.length

  const irradiance = Fn(([p, n]: any[]) => {
    const sum = vec3(0).toVar()
    Loop(count, ({ i }: any) => {
      const a = uAt.element(i)
      const s = uSize.element(i)
      const w = uPower.element(i)
      const d = p.sub(a.xyz)
      // The nearest part of the rectangle does most of the lighting, so aim at that rather than at the middle.
      const q = vec3(d.x.sub(d.x.clamp(s.x.mul(-0.72), s.x.mul(0.72))), d.y.sub(d.y.clamp(s.y.mul(-0.72), s.y.mul(0.72))), d.z).negate()
      const r2 = max(q.dot(q), 0.0009)
      const inv = r2.inverseSqrt()
      const out = d.z.mul(inv).clamp(0, 1)
      const face = n.dot(q).mul(inv).mul(0.94).add(0.06).clamp(0, 1)
      sum.addAssign(w.xyz.mul(out.mul(face).mul(s.z).div(r2.add(s.z.mul(0.42)).mul(Math.PI))))
      // The little lamp outside: a shade pointing down and out, close to the plaster.
      const l = uLamp.element(i)
      const e = l.xyz.sub(p)
      const e2 = max(e.dot(e), 0.004)
      const ei = e2.inverseSqrt()
      const cone = smoothstep(-0.12, 0.75, e.y.mul(ei))
      sum.addAssign(LAMP.mul(w.w.mul(l.w).mul(cone).mul(n.dot(e).mul(ei).mul(0.8).add(0.2).clamp(0, 1)).mul(0.62).div(e2.add(0.05))))
    })
    return sum
  })
  return { lit, indexOf: new Map(lit.map((o, i) => [o.i, i])), power, lampAt, irradiance: irradiance as any, uPower, uAt, uSize, uSky: uniform(new THREE.Color('#2b4068')), count }
}

/** A picture of how far everything sticks out of the wall. Its mips are soft contact shadows for free. */
export function reliefMap(renderer: THREE.WebGPURenderer, L: Layout, meshes: THREE.Object3D[]) {
  const x0 = L.left - 1.5, x1 = L.right + 1.5, y0 = -0.5, y1 = L.roof + 3.5
  const wide = 1536
  const target = new THREE.RenderTarget(wide, Math.round((wide * (y1 - y0)) / (x1 - x0)), { type: THREE.HalfFloatType, format: THREE.RedFormat, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, depthBuffer: true })
  if (L.tall) target.setSize(768, Math.round((768 * (y1 - y0)) / (x1 - x0)))
  const cam = new THREE.OrthographicCamera(x0, x1, y1, y0, 0.1, 20)
  cam.position.set(0, 0, 8)
  const scene = new THREE.Scene()
  const material = new THREE.MeshBasicNodeMaterial()
  material.fragmentNode = vec4(positionWorld.z.max(-0.3), 0, 0, 1)
  material.blending = THREE.NoBlending
  scene.overrideMaterial = material
  function render() {
    const homes = meshes.map((m) => m.parent)
    meshes.forEach((m) => scene.add(m))
    const before = renderer.getRenderTarget()
    renderer.setRenderTarget(target)
    renderer.render(scene, cam)
    renderer.setRenderTarget(before)
    meshes.forEach((m, i) => homes[i]?.add(m))
  }
  const height = (p: any, lod: any) => {
    const at = vec2(p.x.sub(x0).div(x1 - x0), float(1).sub(p.y.sub(y0).div(y1 - y0)))
    const known = p.x.sub((x0 + x1) / 2).abs().lessThan((x1 - x0) / 2 - 0.2)
    return known.select((texture(target.texture, at) as any).level(lod).r, p.z)
  }
  return { render, height }
}

export interface Skins { plaster: THREE.Texture; plasterN: THREE.Texture; peeled: THREE.Texture; peeledN: THREE.Texture }

export function wallMaterial(L: Layout, light: Glow, t: Skins, height: (p: any, lod: any) => any) {
  const m = new THREE.MeshStandardNodeMaterial({ metalness: 0 })
  const tint: any = attribute('tint', 'vec3')
  const skin: any = attribute('skin', 'float')
  const P: any = positionWorld
  const N: any = normalWorldGeometry
  const an = N.abs()
  const front = an.z.greaterThan(0.5)
  const side = an.x.greaterThan(0.5)
  const at = front.select(P.xy, side.select(P.zy, P.xz))
  const isWall = float(1).sub(smoothstep(0.2, 0.3, skin))
  const isStone = float(1).sub(smoothstep(1.2, 1.3, skin))
  const isShutter = smoothstep(4.5, 4.6, skin)

  const fine = texture(t.plaster, at.mul(0.5)).rgb as any
  const peeled = texture(t.peeled, at.mul(0.72)).rgb as any
  // The same scans, enormously enlarged, are the best source of weather there is.
  const wide = texture(t.peeled, at.mul(0.061).add(0.37)).g as any
  const wider = texture(t.plaster, at.mul(0.045)).g as any
  const streak = texture(t.plaster, vec2(at.x.mul(1.45), at.y.mul(0.05)).add(0.21)).g as any

  const above = height(P.add(vec3(0, 0.55, 0)), 4.2).max(height(P.add(vec3(0, 1.15, 0)), 4.6).mul(0.7))
  const drip = smoothstep(0.02, 0.22, above.sub(P.z)).mul(smoothstep(0.405, 0.335, streak))
  const foot = smoothstep(1.7, 0.1, P.y.add(wide.sub(0.5)))
  const mould = smoothstep(L.roof - 0.9, L.roof + 0.95, P.y.add(streak.sub(0.366).mul(11)))
  const flake = smoothstep(0.62, 0.2, wide.add(wider.sub(0.366).mul(2.4)).sub(foot.mul(0.18)))

  const bare = smoothstep(0.72, 0.42, peeled.g)
  const painted = tint.mul(fine.g.mul(1.55).add(0.02)).mul(mix(float(1), peeled.g.mul(1.15), 0.3))
  const patch = mix(tint.mul(peeled.g.mul(1.35)), vec3(0.2, 0.19, 0.17).mul(peeled.g.mul(1.6).add(0.25)), bare)
  const wall = mix(painted, patch, flake)
  const stone = tint.mul(fine.g.mul(1.3)).mul(mix(float(0.72), float(1.05), peeled.g))
  const dirt = float(1).sub(drip.mul(0.55)).mul(float(1).sub(mould.mul(0.62))).mul(float(1).sub(foot.mul(0.42)))
  const plain = tint.mul(fine.g.mul(0.5).add(0.72))
  const albedo = mix(plain, mix(stone, wall, isWall), isStone).mul(mix(float(1), dirt, isStone)).toVar()
  m.colorNode = albedo
  m.roughnessNode = mix(mix(float(0.42), float(0.6), smoothstep(2.2, 2.4, skin)), float(0.93), isStone)

  const na = texture(t.plasterN, at.mul(0.5)).xy.mul(2).sub(1) as any
  const nb = texture(t.peeledN, at.mul(0.72)).xy.mul(2).sub(1) as any
  const bend: any = (mix(na.mul(0.9), nb.mul(1.25), flake) as any).mul(isStone).mul(1.2)
  const ribs = P.y.mul(Math.PI * 2 / 0.095).sin().mul(0.55).mul(isShutter)
  const nw = front.select(N.add(vec3(bend.x, bend.y.add(ribs), 0)), side.select(N.add(vec3(0, bend.y, bend.x)), N.add(vec3(bend.x, 0, bend.y)))).normalize().toVar()
  m.normalNode = cameraViewMatrix.mul(vec4(nw, 0)).xyz.normalize()

  const rise = (lod: number, reach: number, up: number) => float(1).sub(height(P.add(vec3(N.x.mul(reach), N.y.mul(reach).add(up), 0)), lod).sub(P.z).sub(N.z.mul(0.01)).mul(reach > 0.2 ? 1.5 : 3).clamp(0, 0.72))
  const ao = rise(2.2, 0.03, 0).mul(rise(3.6, 0.1, 0.03)).mul(rise(4.8, 0.25, 0.2)).toVar()
  const sky = light.uSky.mul(1.55).mul(nw.y.mul(0.42).add(0.58)).mul(rise(4.6, 0.25, 0.75)).mul(mix(float(0.55), float(1), smoothstep(0, 11, P.y)))
  // What comes back up from the wet street: warm by the shops, gone by the third floor.
  const bounce = vec3(0.42, 0.27, 0.16).mul(nw.y.mul(-0.4).add(0.6)).mul(smoothstep(9, 0, P.y)).mul(0.22)
  m.aoNode = ao
  m.emissiveNode = albedo.mul(light.irradiance(P.add(N.mul(0.01)), nw).mul(3.2).mul(ao.mul(0.55).add(0.45)).add(sky.add(bounce).mul(ao)))
  return m
}

/** Old panes: nothing but what they mirror. Laid over the rooms, so a dark window still has a street in it. */
export function glassMaterial(moon: THREE.Vector3) {
  const m = new THREE.MeshBasicNodeMaterial({ transparent: true, blending: THREE.AdditiveBlending, depthWrite: false })
  const tint: any = attribute('tint', 'vec3')
  const P: any = positionWorld
  const N: any = normalWorldGeometry
  const V = P.sub(uEye).normalize()
  const R = V.sub(N.mul(V.dot(N).mul(2)))
  const facing = V.dot(N).abs().oneMinus()
  const fresnel = facing.pow(5).mul(0.9).add(0.075)
  const up = R.y
  const sky = mix(vec3(0.05, 0.075, 0.14), vec3(0.012, 0.02, 0.05), smoothstep(-0.05, 0.6, up))
  // The buildings on this side, with a few people still up.
  const roof = R.x.mul(3.1).floor().mul(12.9898).sin().mul(43758.5453).fract().mul(0.16).add(0.02)
  const dark = smoothstep(roof.add(0.02), roof.sub(0.01), up)
  const cell = vec2(R.x.mul(150), up.mul(176))
  const on = cell.floor().dot(vec2(127.1, 311.7)).sin().mul(43758.5453).fract()
  const inside = cell.fract().sub(0.5).abs()
  const win = smoothstep(0.34, 0.24, inside.x).mul(smoothstep(0.36, 0.26, inside.y)).mul(smoothstep(0.8, 0.86, on)).mul(dark)
  const seen = mix(sky, vec3(0.008, 0.01, 0.016), dark).add(vec3(1.1, 0.55, 0.2).mul(win).mul(0.2))
  const glint = R.dot(vec3(moon.x, moon.y, moon.z).normalize()).max(0).pow(180).mul(2)
  m.colorNode = seen.add(vec3(0.5, 0.65, 1).mul(glint)).mul(fresnel).mul(tint).mul(3.2)
  m.opacityNode = float(1)
  return m
}
export const uEye: any = uniform(new THREE.Vector3(0, 6, 22))

/** Damp night air: what a lit window gives off hangs around it. One soft card per window, just in front of the balconies. */
export function haze(light: Glow, lamp: THREE.Vector3) {
  const n = light.count + 1, reach = 2.6
  const g = new THREE.InstancedBufferGeometry(), quad = new THREE.PlaneGeometry(2, 2)
  g.setIndex(quad.index); g.setAttribute('position', quad.attributes.position)
  const at = new Float32Array(n * 4), size = new Float32Array(n * 3)
  light.lit.forEach((o, i) => { at.set([o.x, o.y, 1.5, 0], i * 4); size.set([o.w / 2, o.h / 2, 1], i * 3) })
  // The street lamp has the biggest one of all.
  at.set([lamp.x, lamp.y, lamp.z + 0.05, 1], light.count * 4); size.set([0.1, 0.1, 0], light.count * 3)
  g.setAttribute('spot', new THREE.InstancedBufferAttribute(at, 4)); g.setAttribute('span', new THREE.InstancedBufferAttribute(size, 3))
  g.instanceCount = n
  const m = new THREE.MeshBasicNodeMaterial({ transparent: true, blending: THREE.AdditiveBlending, depthWrite: false })
  const spot: any = attribute('spot', 'vec4'), span: any = attribute('span', 'vec3'), corner: any = positionGeometry
  const off = corner.xy.mul(span.xy.add(mix(float(3.4), float(reach), span.z)))
  m.positionNode = vec3(off, 0).add(spot.xyz)
  const from: any = varying(off), half: any = varying(span.xy), room: any = varying(span.z)
  const give: any = varying((uint(instanceIndex) as any).lessThan(uint(light.count)).select(light.uPower.element((uint(instanceIndex) as any).min(uint(light.count - 1))).xyz, vec3(1.5, 0.72, 0.26)))
  // How far outside its rectangle. It only ever gets thinner on the way out: any dip shows as a ring.
  const d = from.length().mul(float(1).sub(float(1).div(from.div(half.mul(1.1)).length().max(1)))).div(mix(float(3.2), float(reach - 0.15), room)).min(1).toVar()
  const thin = float(1).sub(d).pow(3).div(d.mul(d).mul(9).add(1))
  m.colorNode = give.mul(thin).mul(uHaze).mul(mix(float(0.8), float(1), room)).mul(smoothstep(0, 1.2, positionWorld.y))
  const mesh = new THREE.Mesh(g, m)
  mesh.frustumCulled = false
  mesh.renderOrder = 5
  return mesh
}
export const uHaze: any = uniform(0.03)
