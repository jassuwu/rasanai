import * as THREE from 'three/webgpu'
import {
  attribute, cameraPosition, cameraProjectionMatrix, cameraViewMatrix, cross, exp, float, floor, Fn, fract, hash, instanceIndex, max, min, mix,
  mrt, normalize, positionGeometry, select, sin, smoothstep, uniform, varying, vec2, vec3, vec4, viewportSize,
} from './tsl'
import type { Stage } from '@core/stage'
import type { Film } from './film'
import { openSky, throughDrop, U } from './mood'
import { P } from './place'
import { drop, exposed, GRIDS } from './waves'

/** Seconds the shutter stays open. Everything that falls is as long as the distance it covers in this. */
export const SHUTTER = 1 / 62

const premultiplied = (m: THREE.NodeMaterial) => {
  m.transparent = true
  m.side = THREE.DoubleSide
  m.depthWrite = false
  m.blending = THREE.CustomBlending
  m.blendSrc = THREE.OneFactor; m.blendDst = THREE.OneMinusSrcAlphaFactor
  m.blendSrcAlpha = THREE.OneFactor; m.blendDstAlpha = THREE.OneMinusSrcAlphaFactor
  return m
}
export { premultiplied }

export const clipOf = (p: any) => cameraProjectionMatrix.mul(cameraViewMatrix.mul(vec4(p, 1)))

/** How far ahead of the eye a place is, measured the way the street's own depth is: along the view, not along the ray. */
export const ahead = (p: any) => cameraViewMatrix.mul(vec4(p, 1)).z.negate()

/** 1 where the street is behind this fragment, 0 where it is in front. Soft, so that nothing is sliced. */
export const behindStreet = (film: Film, dist: any, soft = 0.03) => smoothstep(0, soft, film.see.viewZ.negate().sub(dist))

const quad = () => {
  const g = new THREE.InstancedBufferGeometry()
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, 0, 0, 1, 0, 0, -1, 1, 0, 1, 1, 0]), 3))
  g.setIndex([0, 1, 2, 2, 1, 3])
  return g
}

export function rain(st: Stage, film: Film) {
  const t = st.uTime
  const TOP = 7.2
  /** How far along the street you are looking, in metres sideways for every metre ahead. */
  const swing = uniform(0), aside = uniform(-1)

  /**
   * One falling drop, worked out from its number and the time alone. `band` is how far beyond the edge it falls.
   * Drops stand still in the world as your head turns; the ones that leave the picture on one side come back on the other.
   */
  const fall = (lo: any, hi: any, curve: any, kind?: any) => {
    const i = instanceIndex
    const r = (k: number): any => hash(i.mul(16).add(k))
    const d = r(1).mul(r(2)).mul(2.6).add(1.1) // millimetres
    const v = float(9.65).sub(exp(d.mul(-0.6)).mul(10.3))
    const turns = t.mul(v).div(TOP).add(r(3))
    const n = floor(turns)
    const re = (k: number): any => hash(i.mul(16).add(k).add(n.mul(977)))
    const depth = re(4).pow(curve).mul(float(hi).sub(lo)).add(lo)
    const wide = depth.add(1.4).mul(3.1)
    const mid = depth.add(1.2).mul(swing).add(P.eye.x)
    const here = fract(re(5).sub(mid.div(wide))).sub(0.5).mul(wide).add(mid)
    // up the lane there is only the lane, and it bends; past the ends of the canvas the street runs on
    const lane = mix(-4.7, 1.5, re(5)).add(depth.sub(13).max(0).mul(0.13))
    const street = aside.mul(re(5).mul(18).add(7)).add(P.eye.x)
    const x0 = kind ? select(kind.lessThan(0.5), here, select(kind.lessThan(1.5), lane, street)) : here
    const y = float(TOP).sub(fract(turns).mul(TOP))
    // a slant every drop shares, more when it blows, and a little of its own
    const lean = re(6).sub(0.5).mul(0.05).add(0.055).add(U.gust.mul(0.1)), lean2 = re(7).sub(0.5).mul(0.03).add(U.gust.mul(0.42))
    const at = vec3(x0.add(lean.mul(float(TOP / 2).sub(y))), y, float(P.edgeZ).sub(depth).add(lean2.mul(float(1.6).sub(y))))
    const way = normalize(vec3(lean, -1, lean2))
    const alive = re(8).lessThan(U.rain)
    return { at, way, v, d: d.mul(0.001), alive, seed: re(9) }
  }

  const ribbon = (f: ReturnType<typeof fall>, stretch = 1) => {
    const long = f.v.mul(SHUTTER * stretch)
    const p = f.at.sub(f.way.mul(long).mul(positionGeometry.y.sub(1).negate()))
    const eye = normalize(f.at.sub(cameraPosition))
    const side = normalize(cross(f.way, eye))
    const dist = f.at.sub(cameraPosition).length()
    const pixel = dist.mul(2).div((cameraProjectionMatrix as any).element(1).y).div(viewportSize.y)
    const half = max(f.d.mul(0.5), pixel.mul(0.62))
    const cover = min(f.d.mul(0.5).div(pixel.mul(0.62)), 1)
    const world = p.add(side.mul(half).mul(positionGeometry.x))
    return { clip: select(f.alive, clipOf(world), vec4(2, 2, 2, 1)), side, eye, dist, cover, world }
  }

  // --- the body of the rain: light, not lines. In front of you, up the lane, and away along the street when you look that way
  const FRONT = 13000, LANE = 5200, STREET = 5200
  const body = quad()
  {
    const m = premultiplied(new THREE.NodeMaterial())
    const kind = select(instanceIndex.lessThan(FRONT), 0, select(instanceIndex.lessThan(FRONT + LANE), 1, 2))
    const by = (a: number, b: number, c: number) => select(kind.lessThan(0.5), a, select(kind.lessThan(1.5), b, c))
    const f = fall(by(1.7, 6, -1.2), by(7.5, 26, 7), 1.1, kind)
    const b = ribbon(f)
    m.vertexNode = b.clip
    const light = throughDrop(f.at, b.eye, float(3.3)).mul(0.36).add(vec3(U.sky as any).mul(0.8)).add(vec3(0.8, 0.9, 1).mul(U.flash).mul(1.4))
    const tint = varying(light.mul(b.cover).mul(by(1.0, 0.95, 1.3)).mul(f.seed.mul(0.9).add(0.45)))
    const far = varying(b.dist)
    m.fragmentNode = Fn(() => {
      const v = positionGeometry.y, u = positionGeometry.x
      const shape = smoothstep(0, 0.22, v).mul(smoothstep(1, 0.7, v)).mul(float(1).sub(u.mul(u).mul(0.55)))
      return vec4(tint.mul(shape).mul(behindStreet(film, far)), 0)
    })() as any
    const mesh = new THREE.Mesh(body, m)
    mesh.frustumCulled = false
    film.far.add(mesh)
  }

  // --- the nearest drops are big enough to see through: a slip of the street, upside down
  {
    const m = new THREE.NodeMaterial()
    m.side = THREE.DoubleSide
    const f = fall(0.22, 2.4, 0.9)
    const b = ribbon(f, 1.1)
    m.vertexNode = b.clip
    const light = varying(throughDrop(f.at, b.eye, float(3)).mul(0.12).add(vec3(U.sky as any).mul(0.1)))
    const far = varying(b.dist), cover = varying(b.cover)
    const v = positionGeometry.y, u = positionGeometry.x
    const shape = smoothstep(0, 0.3, v).mul(smoothstep(1, 0.75, v)).mul(smoothstep(1, 0.8, u.abs()))
    const a = shape.mul(cover).mul(behindStreet(film, far)).mul(0.5)
    m.fragmentNode = mrt({
      output: vec4(light.mul(u.abs().mul(0.8).add(0.5)), a),
      bend: vec4(u.mul(-0.16), smoothstep(0, 1, v).sub(0.5).mul(0.1), 2.6, 1),
    }) as any
    m.alphaTest = 0
    const g = quad(); g.instanceCount = 1500
    const mesh = new THREE.Mesh(g, m)
    mesh.frustumCulled = false
    film.sheet.add(mesh)
  }

  // --- where they land: a crown, thrown up around the hole the drop made
  const cells: number[] = [], kinds: number[] = []
  const zone = (g: { s: number; t: number; k: number }, z: { x0: number; x1: number; z0: number; z1: number }, scale: number, gain: number) => {
    for (let iz = Math.floor(z.z0 / g.s); iz * g.s < z.z1; iz++) for (let ix = Math.floor(z.x0 / g.s); ix * g.s < z.x1; ix++) { cells.push(ix, iz, g.s, g.t); kinds.push(g.k, scale, gain) }
  }
  for (const g of GRIDS) zone(g, { x0: -5.4, x1: 4.4, z0: -7.5, z1: -0.62 }, g.k === 3 ? 1.7 : 1.15, 1.15)
  zone({ s: 0.29, t: 0.4, k: 7 }, { x0: -3.9, x1: 0.9, z0: -22, z1: -7.5 }, 1.7, 0.9)
  // farther along they are only sparks on the road, so fewer and larger do
  for (const [x0, x1] of [[-9.5, -5.4], [4.4, 8.5]]) for (const g of GRIDS.slice(1)) zone(g, { x0, x1, z0: -7.5, z1: 1.2 }, 1.8, 1.1)
  for (const [x0, x1] of [[-18, -9.5], [8.5, 17]]) zone(GRIDS[2], { x0, x1, z0: -7.5, z1: 1.2 }, 2.4, 1.2)
  {
    const cell = attribute('cell', 'vec4'), kind = attribute('kind', 'vec3')
    const d = drop(cell.x, cell.y, t, { s: cell.z, t: cell.w, k: kind.x }), scale = kind.y
    const life = d.big.mul(0.05).add(0.085)
    const k = d.age.div(life)
    const alive = d.there.and(k.lessThan(1)).and(exposed(d.at.x, d.at.y).greaterThan(0.5))
    const floorY = select(d.at.y.greaterThan(P.kerbZ), P.walkY, select(d.at.y.lessThan(P.farKerbZ).and(d.at.x.lessThan(P.laneL).or(d.at.x.greaterThan(P.laneR))), P.walkY, 0.012))
    // Seen from the side a crown is a small bright cup, so it is drawn as one: two walls, a lip, a few beads thrown off it.
    const tall = d.big.mul(0.026).add(0.013).mul(scale).mul(k.mul(float(1).sub(k)).mul(4))
    const wide = k.sqrt().mul(d.big.mul(0.021).add(0.013)).mul(scale)
    const c = vec3(d.at.x, floorY, d.at.y)
    const off = c.sub(cameraPosition)
    const dist = off.length()
    const eye = off.div(dist)
    const pixel = dist.mul(2).div((cameraProjectionMatrix as any).element(1).y).div(viewportSize.y)
    const hw = max(wide, pixel.mul(1.1)), hh = max(tall, pixel.mul(1.4))
    const across = normalize(cross(vec3(0, 1, 0), eye))
    const p = c.add(across.mul(hw).mul(positionGeometry.x)).add(vec3(0, 1, 0).mul(hh.mul(1.25)).mul(positionGeometry.y.sub(0.08)))
    const m = premultiplied(new THREE.NodeMaterial())
    m.vertexNode = select(alive, clipOf(p), vec4(2, 2, 2, 1))
    const tint = varying(throughDrop(c, eye, float(2.2)).mul(0.62).add(vec3(U.sky as any).mul(openSky(c)).mul(0.8)).mul(float(1).sub(k.mul(k))).mul(kind.z).mul(min(wide.div(hw), 1)).mul(min(tall.div(hh), 1).mul(0.7).add(0.3)))
    const far = varying(dist), seed = varying(d.big), kk = varying(k), fine = varying(smoothstep(5, 14, hw.div(pixel)))
    m.fragmentNode = Fn(() => {
      const u = positionGeometry.x, v = positionGeometry.y
      const wall = mix(0.4, 0.82, v.sqrt())
      const comb = sin(u.mul(floor(seed.mul(5)).add(7)).add(seed.mul(40))).mul(0.5).add(0.5)
      const height = comb.mul(0.35).add(0.62)
      const cup = smoothstep(0.24, 0.02, u.abs().sub(wall).abs()).mul(smoothstep(height, height.mul(0.55), v))
      const film2 = smoothstep(wall, wall.sub(0.1), u.abs()).mul(smoothstep(height.mul(0.8), 0, v)).mul(0.34)
      const lip = smoothstep(0.3, 0, vec2(u.mul(1.05), v.sub(0.08).mul(5)).length().sub(0.72).abs()).mul(0.7)
      const bead = smoothstep(0.5, 0.15, vec2(fract(u.mul(3.3).add(seed.mul(9))).sub(0.5).mul(1.6), v.sub(kk.mul(0.35).add(0.6)).mul(7)).length()).mul(smoothstep(1, 0.8, u.abs())).mul(0.8)
      // a few pixels across there is no cup to see, only a soft white tuft
      const tuft = exp(u.mul(u).mul(-4).sub(v.sub(0.1).mul(v.sub(0.1)).mul(5))).mul(smoothstep(1, 0.6, u.abs())).mul(smoothstep(1, 0.6, v)).mul(0.8)
      return vec4(tint.mul(mix(tuft, cup.add(film2).add(lip).add(bead), fine)).mul(behindStreet(film, far.sub(0.1), 0.03)), 0)
    })() as any
    const geo = quad()
    geo.setAttribute('cell', new THREE.InstancedBufferAttribute(new Float32Array(cells), 4))
    geo.setAttribute('kind', new THREE.InstancedBufferAttribute(new Float32Array(kinds), 3))
    geo.instanceCount = kinds.length / 3
    const mesh = new THREE.Mesh(geo, m)
    mesh.frustumCulled = false
    film.far.add(mesh)
  }

  return {
    /** The rain has to be where you look. Told once a frame which way that is. */
    face(look: THREE.Vector3, camera: THREE.PerspectiveCamera) {
      const yaw = Math.atan2(look.x, -look.z), half = Math.atan(Math.tan((camera.fov * Math.PI) / 360) * camera.aspect), most = 1.25
      const a = Math.tan(Math.max(-most, Math.min(most, yaw - half))), b = Math.tan(Math.max(-most, Math.min(most, yaw + half)))
      swing.value = (a + b) / 2
      aside.value = yaw < 0 ? -1 : 1
      body.instanceCount = FRONT + LANE + (Math.abs(yaw) + half > 0.75 ? STREET : 0)
    },
  }
}
