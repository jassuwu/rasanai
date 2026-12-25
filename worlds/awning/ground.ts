import * as THREE from 'three/webgpu'
import {
  abs, cameraPosition, cameraProjectionMatrix, cameraViewMatrix, dot, exp, float, Fn, fract, max, mix, mx_noise_float, normalize, positionWorld,
  pow, reflect, screenCoordinate, smoothstep, texture, vec2, vec3, vec4,
} from './tsl'
import { maps } from '@core/assets'
import type { Stage } from '@core/stage'
import { block, Kit } from './kit'
import type { mirror } from './mirror'
import { GROUND } from './mirror'
import { openSky, U } from './mood'
import { P } from './place'
import { exposed, FIELD, type Waves } from './waves'

/** A fixed dither that temporal upscaling turns into blur. */
const speckle = (t: any) => fract(float(52.9829189).mul(fract(dot(screenCoordinate.xy.add(t.mul(60).mod(64).floor().mul(5.588238)), vec2(0.06711056, 0.00583715)))))

/** What a wet, flat-ish surface shows of the street above it. `n` is a world normal, `y` the height of the surface. */
export function reflected(glass: ReturnType<typeof mirror>, st: Stage) {
  return Fn(([n, rough, y]: any) => {
    const p = positionWorld
    const eye = normalize(p.sub(cameraPosition))
    const r = reflect(eye, n)
    const flip = vec3(r.x, max(r.y, 0.03).negate(), r.z)
    const sum: any = vec3(0).toVar()
    const j = speckle(st.uTime)
    const taps = 5
    for (let i = 0; i < taps; i++) {
      // A rough wet surface smears light toward you far more than sideways: that is the long lamp on the road.
      const k = float(i).add(j).div(taps).mul(2).sub(1)
      const way = vec3(flip.x.add(k.mul(k).sub(0.33).mul(rough).mul(0.05)), flip.y.mul(exp(k.mul(rough).mul(1.9))), flip.z)
      const q: any = p.add(way.mul(9)).sub(vec3(0, float(y).mul(2), 0))
      const clip: any = cameraProjectionMatrix.mul(cameraViewMatrix.mul(vec4(q, 1)))
      const at = clip.xy.div(max(clip.w, 0.01)).mul(vec2(-0.5, -0.5)).add(0.5)
      const inside = smoothstep(-0.02, 0.03, at.x).mul(smoothstep(1.02, 0.97, at.x)).mul(smoothstep(-0.1, 0.02, at.y))
      sum.addAssign(mix(vec3(U.horizon as any).mul(0.25), glass.node.sample(at.clamp(0.002, 0.998)).level(rough.mul(5.5).add(0.3)).rgb.min(24), inside))
    }
    return sum.div(taps)
  })
}

export const film02 = (n: any, power = 5) => {
  const c = max(dot(n, normalize(cameraPosition.sub(positionWorld))), 0)
  return float(0.02).add(pow(float(1).sub(c), power).mul(0.98))
}

const asView = (n: any) => normalize(cameraViewMatrix.mul(vec4(n, 0)).xyz)

export async function ground(st: Stage, glass: ReturnType<typeof mirror>, field: Waves) {
  const [tar, sett, slab, kerb] = await Promise.all([
    maps('asphalt_02', { displacement: true }), maps('cobblestone_01', { displacement: true }), maps('concrete_pavement'), maps('granite_wall'),
  ])
  const group = new THREE.Group()
  const shine = reflected(glass, st)
  const x = positionWorld.x, z = positionWorld.z
  const near = max(float(1).sub(cameraPosition.sub(positionWorld).length().div(9)), 0)

  /** Slopes of the simulated water. Along the street it goes on for ever, folded back on itself where the simulation ends. */
  const ripples = Fn(() => {
    const along = abs(fract(x.sub(FIELD.x + 0.25).div(FIELD.w - 0.5).mul(0.5)).mul(2).sub(1)).oneMinus()
    const at = vec2(along.mul(1 - 0.5 / FIELD.w).add(0.25 / FIELD.w), z.sub(FIELD.z).div(FIELD.d))
    const d = 1.2 / FIELD.nx, e = 1.2 / FIELD.nz
    const inside = smoothstep(0, 0.05, at.y).mul(smoothstep(1, 0.97, at.y))
    const dx = field.node.sample(at.add(vec2(d, 0))).r.sub(field.node.sample(at.sub(vec2(d, 0))).r)
    const dz = field.node.sample(at.add(vec2(0, e))).r.sub(field.node.sample(at.sub(vec2(0, e))).r)
    return vec2(dx, dz).mul(inside)
  })

  // --- the road: patched asphalt in front, setts up the lane
  const road = new THREE.MeshPhysicalNodeMaterial({ metalness: 0 })
  road.name = 'road'
  {
    const lane = smoothstep(-6.75, -6.95, z.add(mx_noise_float(vec2(x.mul(3), 1.7)).mul(0.08))).toVar()
    const uvA = vec2(x, z.negate()).div(1.7), uvC = vec2(x.add(0.3), z.negate()).div(1.9)
    const a = texture(tar.map, uvA), c = texture(sett.map, uvC)
    const an = texture(tar.normalMap, uvA).xyz.mul(2).sub(1), cn = texture(sett.normalMap, uvC).xyz.mul(2).sub(1)
    const high = mix(texture(tar.displacementMap!, uvA).r.mul(0.5).add(0.2), texture(sett.displacementMap!, uvC).r, lane)
    // a cambered road, two gutters, and sixty years of settling
    const across = abs(z.sub((P.kerbZ + P.farKerbZ) / 2)).div((P.kerbZ - P.farKerbZ) / 2)
    const gutter = smoothstep(0.7, 1, across).mul(float(1).sub(lane))
    const dips = mx_noise_float(vec2(x.mul(0.55).add(3.1), z.mul(0.8))).mul(0.5).add(mx_noise_float(vec2(x.mul(1.7), z.mul(2.1))).mul(0.22))
    const height = high.mul(0.42).add(dips.mul(0.62)).sub(gutter.mul(0.5)).add(0.28)
    // a dry street still keeps yesterday's water where it always stands
    const level = U.pool.mul(0.52).sub(0.01)
    const pool = smoothstep(0.05, -0.05, height.sub(level)).toVar()
    const wetSpots = smoothstep(-0.15, 0.15, U.wet.mul(1.6).sub(mx_noise_float(vec2(x.mul(9), z.mul(9))).mul(0.35).add(0.5))).toVar()
    const wet = max(wetSpots, pool).toVar()

    const flow = gutter.mul(U.pool)
    const drift2 = vec2(mx_noise_float(vec3(x.mul(4.4).add(st.uTime.mul(2.6)), z.mul(17), st.uTime.mul(0.7))), mx_noise_float(vec3(x.mul(3).add(st.uTime.mul(2.2)), z.mul(31), st.uTime.mul(0.5).add(9))).mul(1.5))
    const wind = vec2(mx_noise_float(vec3(x.mul(5), z.mul(9), st.uTime.mul(1.3))), mx_noise_float(vec3(x.mul(5), z.mul(9).add(40), st.uTime.mul(1.3))))
    const r: any = ripples()
    const beaten = vec2(mx_noise_float(vec3(x.mul(31), z.mul(31), st.uTime.mul(9))), mx_noise_float(vec3(x.mul(31).add(70), z.mul(31), st.uTime.mul(9)))).mul(U.rain).mul(0.02)
    const water = r.mul(0.42).add(drift2.mul(flow).mul(0.06)).add(wind.mul(0.006)).add(beaten.mul(float(1).sub(near).mul(0.8).add(0.1)))
    const rock = mix(an.xy, cn.xy.mul(1.2), lane)
    const slope = mix(rock.mul(mix(0.8, 0.26, wet)), rock.mul(0.03).add(vec2(water.x.negate(), water.y)), pool)
    const n: any = normalize(vec3(slope.x, 1, slope.y.negate())).toVar()

    const dry = mix(a.rgb, c.rgb.mul(vec3(0.86, 0.8, 0.76)), lane)
    const dark = dry.mul(mix(vec3(1), vec3(0.32, 0.31, 0.32), wet))
    road.colorNode = mix(dark, dark.mul(0.3), pool)
    const rough = mix(mix(float(0.88), float(0.44), wet), float(0.1), pool)
    road.roughnessNode = rough
    road.normalNode = asView(n)
    const smear = mix(float(0.62), float(0.07).add(U.rain.mul(0.16)), pool)
    road.emissiveNode = shine(mix(normalize(vec3(slope.x.mul(0.5), 1, slope.y.mul(-0.5))), n, pool), smear, 0).mul(film02(n)).mul(wet).mul(mix(0.8, 1, pool))
    road.specularIntensity = 0.7
  }
  const plane = new THREE.Mesh(new THREE.PlaneGeometry(80, 62), road)
  plane.rotation.x = -Math.PI / 2
  plane.position.set(0, 0, -24)
  plane.receiveShadow = true
  plane.layers.set(GROUND)
  group.add(plane)

  // --- the pavement you are standing on
  const walk = new THREE.MeshPhysicalNodeMaterial({ metalness: 0 })
  walk.name = 'pavement'
  {
    const at = vec2(x, z.negate()).div(1.8)
    const col = texture(slab.map, at), nor = texture(slab.normalMap, at).xyz.mul(2).sub(1), arm = texture(slab.roughnessMap, at)
    const blot = mx_noise_float(vec2(x.mul(2.3), z.mul(2.9))).mul(0.5).add(mx_noise_float(vec2(x.mul(9), z.mul(11))).mul(0.2))
    const out = exposed(x, z.add(0.0))
    // spray reaches in a hand's width, feet carry it further
    const splash = smoothstep(P.edgeZ + 0.5, P.edgeZ - 0.05, z.add(blot.mul(0.5))).mul(smoothstep(P.awnL - 0.2, P.awnL + 0.3, x)).mul(smoothstep(P.awnR + 0.2, P.awnR - 0.3, x))
    const damp = smoothstep(0.62, 0.2, blot.add(0.45).add(z.mul(0.22))).mul(0.55)
    const nap = catShape(x, z)
    const wet = max(out, splash, damp.mul(float(1).sub(nap))).mul(smoothstep(0.1, 0.7, U.wet)).toVar()
    const film = smoothstep(0.45, 0.62, out.max(splash).mul(0.4).add(blot.mul(0.62)).add(arm.r.oneMinus().mul(0.8))).mul(U.pool).toVar()
    const r: any = ripples()
    const slope = mix(nor.xy.mul(mix(1, 0.6, wet)), nor.xy.mul(0.08).add(vec2(r.x.negate(), r.y).mul(1.2)), film)
    const n: any = normalize(vec3(slope.x, 1, slope.y.negate()))
    const grime = float(1).sub(smoothstep(0.5, 1.35, z).mul(0.45)).mul(blot.mul(0.25).add(0.95))
    walk.colorNode = col.rgb.mul(vec3(0.82, 0.76, 0.7)).mul(grime).mul(mix(float(1), float(0.36), wet)).mul(mix(float(1), float(0.7), film)).mul(float(1).add(nap.mul(0.18).mul(U.wet)))
    walk.roughnessNode = mix(mix(arm.g.mul(0.95), float(0.5), wet), float(0.1), film)
    walk.normalNode = asView(n)
    walk.aoNode = arm.r.mul(openSky(positionWorld).mul(0.35).add(0.65))
    walk.emissiveNode = shine(n, mix(float(0.7), float(0.14), film), P.walkY).mul(film02(n)).mul(wet).mul(mix(0.6, 1, film))
    walk.specularIntensity = 0.7
  }
  const slabTop = new THREE.Mesh(new THREE.PlaneGeometry(60, P.wallZ - P.kerbZ - 0.16), walk)
  slabTop.rotation.x = -Math.PI / 2
  slabTop.position.set(0, P.walkY, (P.wallZ + P.kerbZ + 0.16) / 2)
  slabTop.receiveShadow = true
  slabTop.layers.set(GROUND)
  group.add(slabTop)

  // --- kerb stones, laid by hand and driven over since
  const stone = new THREE.MeshPhysicalNodeMaterial({ metalness: 0 })
  stone.name = 'kerb'
  {
    const at = vec2(x, z.add(positionWorld.y)).div(1.4)
    const c = texture(kerb.map, at).rgb
    const wet = smoothstep(0.1, 0.7, U.wet)
    stone.colorNode = mix(vec3(dot(c, vec3(0.33))), c, 0.35).mul(1.15).mul(mix(float(1), float(0.36), wet))
    stone.roughnessNode = mix(float(0.85), float(0.24), wet)
  }
  const kit = new Kit()
  let s = 7
  const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647
  for (const [zc, y] of [[P.kerbZ + 0.08, P.walkY], [P.farKerbZ - 0.08, P.walkY - 0.02]] as const) {
    for (let at = -22; at < 22;) {
      const w = 0.72 + rnd() * 0.35
      const far = zc < -3
      if (!(far && at + w > P.laneL + 0.1 && at < P.laneR - 0.1)) kit.add(stone, block(w - 0.012, 0.3, 0.17, 0.014, 2), at + w / 2, y - 0.15 + (rnd() - 0.5) * 0.012, zc, 0, (rnd() - 0.5) * 0.03, (rnd() - 0.5) * 0.008)
      at += w
    }
  }
  const kerbs = kit.build({ cast: false })
  kerbs.traverse((o) => o.layers.set(GROUND))
  group.add(kerbs)

  // the pavement across the road
  for (const [l, r2] of [[-22, P.laneL - 0.05], [P.laneR + 0.05, 22]] as const) {
    const far = new THREE.Mesh(new THREE.PlaneGeometry(r2 - l, P.farKerbZ - P.farZ), walk)
    far.rotation.x = -Math.PI / 2
    far.position.set((l + r2) / 2, P.walkY - 0.02, (P.farKerbZ + P.farZ) / 2 - 0.08)
    far.receiveShadow = true
    far.layers.set(GROUND)
    group.add(far)
  }
  st.scene.add(group)
  return { group, road, walk }
}

/** Where a cat lay until a minute ago: the only dry stone in the damp, the size and shape of a loaf with a tail. */
const catShape: any = Fn(([x, z]: any) => {
  const p = vec2(x.sub(-0.62), z.sub(0.16))
  const a = 0.5, c = Math.cos(a), s = Math.sin(a)
  const q = vec2(p.x.mul(c).add(p.y.mul(s)), p.y.mul(c).sub(p.x.mul(s)))
  const wob = mx_noise_float(q.mul(22)).mul(0.012)
  const body = q.div(vec2(0.2, 0.125)).length()
  const head = q.sub(vec2(-0.19, -0.035)).div(vec2(0.075, 0.068)).length()
  const ring = q.sub(vec2(0.12, 0.06))
  const tail = abs(ring.div(vec2(0.15, 0.1)).length().sub(1)).mul(0.12).div(0.024).add(smoothstep(0.02, -0.06, ring.y).mul(4)).add(smoothstep(0.03, -0.05, ring.x).mul(4))
  return smoothstep(1.12, 0.88, body.min(head).min(tail).add(wob.mul(6)))
})
