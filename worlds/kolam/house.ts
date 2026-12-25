// The front of one house: limewashed wall with red and white bands, a red-oxide step polished by feet, a teak door left
// open, a lamp on the floor inside it, and the bench where the grandfather sits later.
import * as THREE from 'three/webgpu'
import { Fn, abs, float, floor, fract, mix, normalWorld, positionLocal, positionWorld, sin, normalMap, smoothstep, step, texture, uniform, uv, vec2, vec3, dot, clamp, max } from 'three/tsl'
import { maps, model } from '@core/assets'
import { random } from '@core/feel'
import { vnoise } from './flour'
import { block, metric, merged, rod, solid, tube, turned } from './make'

export const FACE = -1.02
export const STEP_TOP = 0.105
export const DOOR = { z0: -1.12, z1: -0.12, top: 1.92 }
/** the flame of the brass lamp */
export const FLAME = new THREE.Vector3(-1.24, 0.415, -0.66)

export interface House {
  root: THREE.Group
  /** 0..1 how brightly the flame burns this frame */
  flicker: { value: number }
}

const luma = (c: any) => dot(c, vec3(0.3, 0.5, 0.2))

export async function makeHouse(): Promise<House> {
  const root = new THREE.Group()
  const [plaster, cement, wood, oldwood, brassMaps] = await Promise.all([
    maps('white_rough_plaster', { repeat: 0.62 }), maps('smooth_concrete_floor', { repeat: 0.7 }), maps('dark_wood', { repeat: [0.9, 0.9] }),
    maps('brown_planks_03', { repeat: 0.6 }), maps('rust_coarse_01', { repeat: 6 }),
  ])

  // --- wall: many coats of limewash, the last one the blue-green of half the houses in the delta
  const wash = new THREE.MeshPhysicalNodeMaterial({ normalMap: plaster.normalMap, aoMap: plaster.aoMap, roughness: 0.93 })
  wash.normalScale.set(0.75, 0.75)
  wash.colorNode = Fn(() => {
    const p: any = positionWorld
    const at: any = vec2(p.z.add(p.x), p.y)
    const t = luma(texture(plaster.map, uv())).mul(1.5).toVar()
    const age = vnoise(at.mul(2.1)).mul(0.6).add(vnoise(at.mul(7)).mul(0.4)).toVar()
    const c: any = mix(vec3(0.2, 0.42, 0.42), vec3(0.34, 0.55, 0.52), age).toVar()
    // earlier coats show where hands and rain have been
    c.assign(mix(c, vec3(0.72, 0.68, 0.58), smoothstep(0.62, 0.74, vnoise(at.mul(5.3)).mul(0.7).add(t.mul(0.3)))))
    c.mulAssign(t.mul(0.75).add(0.38))
    // the painted base: red oxide, with white uprights put on by eye
    const wob = vnoise(vec2(at.x.mul(6), 3)).sub(0.5).mul(0.02)
    const base = smoothstep(0.006, -0.006, p.y.sub(0.46).add(wob).add(vnoise(at.mul(60)).sub(0.5).mul(0.01)))
    const s = fract(at.x.div(0.21).add(vnoise(vec2(p.y.mul(5), floor(at.x.div(0.21)))).sub(0.5).mul(0.12)))
    const white = smoothstep(0.03, 0.07, s).mul(smoothstep(0.5, 0.46, s)).mul(smoothstep(0.24, 0.42, vnoise(at.mul(vec2(34, 9))).add(p.y.mul(0.5)).add(0.12)))
    c.assign(mix(c, mix(vec3(0.33, 0.075, 0.045), vec3(0.78, 0.73, 0.64), white).mul(t.mul(0.8).add(0.35)), base))
    // splash and dust from the ground up
    const splash = smoothstep(0.34, 0.0, p.y.add(vnoise(at.mul(8)).mul(0.16)))
    c.assign(mix(c, vec3(0.13, 0.062, 0.04), splash.mul(0.62)))
    return c
  })()

  // --- red oxide: polished where people walk, chalky where they do not
  const oxide = new THREE.MeshPhysicalNodeMaterial({ normalMap: cement.normalMap })
  oxide.normalScale.set(0.35, 0.35)
  oxide.colorNode = Fn(() => {
    const p: any = positionWorld
    const t = luma(texture(cement.map, uv())).mul(3.4)
    const c: any = vec3(0.155, 0.046, 0.03).mul(t.mul(0.7).add(0.5)).toVar()
    const lip = smoothstep(0.03, 0.0, abs(p.x.add(0.66))).mul(smoothstep(0.35, 0.7, vnoise(p.xz.mul(14)))).mul(step(0.05, p.y))
    c.assign(mix(c, vec3(0.27, 0.16, 0.115), lip.mul(0.5)))
    c.mulAssign(smoothstep(-0.02, 0.05, p.y).mul(0.5).add(0.5))
    return c
  })()
  oxide.roughnessNode = Fn(() => {
    const p: any = positionWorld
    const walked = smoothstep(0.62, 0.1, abs(p.z.add(0.6)))
    return mix(float(0.62), float(0.26), walked.mul(vnoise(p.xz.mul(6)).mul(0.5).add(0.5))).add(luma(texture(cement.map, uv())).mul(0.5))
  })()

  // the grain runs up the door, not across it
  const upright: any = (uv() as any).yx
  const teak = new THREE.MeshPhysicalNodeMaterial()
  teak.normalNode = normalMap(texture(wood.normalMap!, upright))
  teak.roughnessNode = texture(wood.roughnessMap!, upright).g.mul(0.85)
  teak.colorNode = Fn(() => {
    const p: any = positionWorld
    const t = texture(wood.map, upright).rgb
    // hands have polished it at the height of hands, feet have greyed the bottom
    return mix(t.mul(vec3(0.55, 0.5, 0.45)), vec3(0.2, 0.15, 0.12), smoothstep(0.35, 0.05, p.y).mul(0.4))
  })()
  const plank = new THREE.MeshPhysicalNodeMaterial({ map: oldwood.map, normalMap: oldwood.normalMap, roughnessMap: oldwood.roughnessMap, color: '#6b4530' })

  const { z0, z1, top } = DOOR
  const walls = [
    block([FACE - 0.24, -0.1, z1 + 0.1], [FACE, 3.1, 7], 0.02),
    block([FACE - 0.24, -0.1, -9.5], [FACE, 3.1, z0 - 0.1], 0.02),
    block([FACE - 0.24, top + 0.12, z0 - 0.12], [FACE, 3.1, z1 + 0.12], 0.02),
  ]
  wash.userData.seen = new THREE.Color(0.44, 0.5, 0.44); oxide.userData.seen = new THREE.Color(0.19, 0.058, 0.038); teak.userData.seen = new THREE.Color(0.13, 0.07, 0.042); plank.userData.seen = new THREE.Color(0.1, 0.055, 0.035)
  root.add(solid(walls, wash))
  root.add(solid([
    block([FACE - 0.06, -0.1, -1.36], [-0.66, STEP_TOP, 0.34], 0.022, { wear: 0.003, seed: 2, segments: 5 }),
    block([-4.2, -0.1, -2.6], [FACE + 0.01, 0.118, 1.2], 0.004),
  ], oxide))

  // --- the frame, with the mouldings a village carpenter knows by heart
  const frame: THREE.BufferGeometry[] = []
  for (const [z, s] of [[z0, -1], [z1, 1]] as const) {
    const lo = Math.min(z, z + s * 0.115), hi = Math.max(z, z + s * 0.115)
    frame.push(block([FACE - 0.13, 0.05, lo], [FACE + 0.035, top + 0.12, hi], 0.006))
    frame.push(block([FACE + 0.03, 0.05, z + s * 0.022 - 0.008], [FACE + 0.05, top + 0.02, z + s * 0.022 + 0.008], 0.007))
    frame.push(block([FACE + 0.03, 0.05, z + s * 0.09 - 0.012], [FACE + 0.056, top + 0.1, z + s * 0.09 + 0.012], 0.009))
    for (let i = 0; i < 17; i++) { const g = new THREE.SphereGeometry(0.0105, 10, 8); g.scale(0.6, 1.35, 1); g.translate(FACE + 0.036, 0.3 + i * 0.1, z + s * 0.056); frame.push(metric(g)) }
    frame.push(block([FACE + 0.02, 0.1, lo - 0.004], [FACE + 0.062, 0.27, hi + 0.004], 0.008))
  }
  frame.push(block([FACE - 0.13, top, z0 - 0.17], [FACE + 0.05, top + 0.13, z1 + 0.17], 0.008))
  frame.push(block([FACE + 0.02, top + 0.11, z0 - 0.2], [FACE + 0.085, top + 0.15, z1 + 0.2], 0.01))
  root.add(solid(frame, teak))

  // the threshold beam, rubbed with turmeric, marked with vermilion
  const sill = new THREE.MeshPhysicalNodeMaterial({ normalMap: wood.normalMap, roughness: 0.72 })
  sill.colorNode = Fn(() => {
    const p: any = positionWorld
    const t = luma(texture(wood.map, uv())).mul(5).add(0.4)
    // rubbed on with a wet palm, worn off again by feet: soft edges, no two alike
    const bend = vec2(vnoise(p.zy.mul(38)), vnoise(p.zy.mul(38).add(7))).sub(0.5).mul(0.07), rub = p.zy.add(bend)
    const rubbed = smoothstep(0.16, 0.62, vnoise(rub.mul(vec2(9, 24))).mul(0.55).add(vnoise(rub.mul(vec2(31, 60))).mul(0.25)).add(vnoise(p.zy.mul(vec2(170, 330))).mul(0.2)).add(0.1))
    const c: any = mix(vec3(0.1, 0.05, 0.03), vec3(0.4, 0.2, 0.018), rubbed.mul(0.92)).mul(t).toVar()
    const cell = p.z.div(0.105)
    const q = vec2(fract(cell).sub(0.5).mul(0.105), p.y.sub(0.146))
    const wob = vnoise(vec2(floor(cell), 4)).sub(0.5).mul(0.006)
    const d = vec2(q.x.add(wob), q.y).length().add(vnoise(p.zy.mul(260)).sub(0.5).mul(0.004))
    const front = step(0.4, normalWorld.x)
    c.assign(mix(c, vec3(0.8, 0.76, 0.68), smoothstep(0.0165, 0.0145, d).mul(front).mul(0.85)))
    return mix(c, vec3(0.42, 0.018, 0.012), smoothstep(0.0115, 0.0095, d).mul(front))
  })()
  sill.userData.seen = new THREE.Color(0.36, 0.2, 0.05)
  root.add(solid(block([FACE - 0.1, 0.05, z0 - 0.01], [FACE + 0.045, 0.185, z1 + 0.01], 0.012, { wear: 0.0015, seed: 5 }), sill))

  // the far leaf of the door, folded back into the room
  const leaf: THREE.BufferGeometry[] = [block([FACE - 0.62, 0.2, z0 - 0.005], [FACE - 0.12, top - 0.02, z0 + 0.032], 0.004)]
  for (const y of [0.32, 0.86, 1.4]) leaf.push(block([FACE - 0.55, y, z0 + 0.024], [FACE - 0.19, y + 0.44, z0 + 0.044], 0.014))
  root.add(solid(leaf, teak))

  // --- the room behind: only ever seen by its own lamp
  const room = new THREE.MeshPhysicalNodeMaterial({ color: '#7d6a4a', normalMap: plaster.normalMap, roughness: 0.95 })
  root.add(solid([
    block([-4.3, 0, -2.7], [-4.2, 3, 1.3], 0.004), block([-4.3, 0, -2.75], [FACE - 0.2, 3, -2.62], 0.004), block([-4.3, 0, 1.2], [FACE - 0.2, 3, 1.3], 0.004),
    block([-4.3, 2.7, -2.75], [FACE - 0.1, 2.85, 1.3], 0.004),
  ], room))

  // --- thinnai: the raised bench along the front, with its pillar
  root.add(solid([
    block([FACE - 0.02, -0.1, -5.2], [-0.42, 0.47, -1.62], 0.03, { wear: 0.004, seed: 7, segments: 4 }),
  ], wash), solid(block([FACE - 0.02, 0.462, -5.23], [-0.39, 0.515, -1.59], 0.02, { wear: 0.003, seed: 7, segments: 4 }), oxide))
  const pillar = turned([[0, 0], [92, 0], [94, 14], [80, 26], [84, 60], [70, 78], [62, 130], [66, 400], [64, 900], [58, 1300], [66, 1330], [58, 1350], [84, 1400], [88, 1440], [60, 1452], [0, 1452]], 28)
  const posts: THREE.BufferGeometry[] = []
  for (const z of [-1.76, -3.4, -5.05]) { const g = pillar.clone(); g.translate(-0.53, 0.512, z); posts.push(metric(g)) }
  root.add(solid(posts, teak))

  // --- eave: rafters and country tiles
  const roof: THREE.BufferGeometry[] = [block([-0.6, 1.96, -9], [-0.46, 2.1, 7], 0.012)]
  for (let i = 0; i < 26; i++) { const g = block([-0.04, -0.04, -0.03], [1.55, 0.04, 0.03], 0.006); g.rotateZ(-0.36); g.translate(FACE - 0.05, 2.62, -8.6 + i * 0.6); roof.push(g) }
  root.add(solid(roof, plank))
  const clayTile = new THREE.MeshPhysicalNodeMaterial({ color: '#7a3a24', roughness: 0.95, normalMap: cement.normalMap })
  const rnd = random('tiles')
  const one = new THREE.CylinderGeometry(0.052, 0.066, 0.3, 10, 1, true, 0, Math.PI)
  one.rotateZ(Math.PI / 2); one.rotateX(Math.PI / 2 * 0)
  const spots: THREE.Matrix4[] = []
  const e = new THREE.Euler(), quat = new THREE.Quaternion(), v = new THREE.Vector3(), sc = new THREE.Vector3()
  for (let row = 0; row < 7; row++) for (let i = 0; i < 118; i++) {
    const u = row * 0.235
    e.set(rnd.normal() * 0.05, rnd.normal() * 0.05, -0.36 + rnd.normal() * 0.03)
    v.set(FACE + 1.47 - u * Math.cos(0.36), 2.15 + u * Math.sin(0.36) + rnd.normal() * 0.004, -8.9 + i * 0.128)
    spots.push(new THREE.Matrix4().compose(v, quat.setFromEuler(e), sc.setScalar(rnd.range(0.94, 1.06))))
  }
  const roofTiles = new THREE.InstancedMesh(one, clayTile, spots.length)
  spots.forEach((m, i) => { roofTiles.setMatrixAt(i, m); roofTiles.setColorAt(i, new THREE.Color().setHSL(0.03 + rnd() * 0.02, 0.3 + rnd() * 0.3, 0.3 + rnd() * 0.45)) })
  roofTiles.castShadow = roofTiles.receiveShadow = true
  ;(clayTile as any).side = THREE.DoubleSide
  root.add(roofTiles, solid(block([FACE - 0.1, 2.6, -9], [FACE + 0.1, 2.75, 7], 0.01), plank))

  // --- the lamp: kuthuvilakku, a small one, oiled every morning
  const flicker = uniform(1)
  const brass = new THREE.MeshPhysicalNodeMaterial({ metalness: 1, color: '#c08a3c' })
  brass.colorNode = Fn(() => {
    const p: any = positionLocal
    const t = luma(texture(brassMaps.map, uv())).mul(2)
    const tarnish = smoothstep(0.45, 0.85, vnoise(p.xy.mul(90)).mul(0.5).add(t.mul(0.4)))
    return mix(vec3(0.8, 0.57, 0.15), vec3(0.26, 0.18, 0.07), tarnish.mul(0.6))
  })()
  brass.envMapIntensity = 2.2; brass.userData.seen = new THREE.Color(0.55, 0.36, 0.11)
  brass.roughnessNode = float(0.24).add(vnoise((positionLocal as any).xy.mul(70)).mul(0.22))
  const lamp = new THREE.Group()
  lamp.position.set(FLAME.x, 0.118, FLAME.z)
  const stem = turned([[0, 0], [76, 0], [78, 5], [74, 10], [60, 14], [42, 20], [26, 30], [16, 42], [14, 52], [25, 57], [26, 63], [15, 69], [13, 84], [20, 92], [29, 103], [20, 114], [13, 122], [12, 150], [17, 158], [26, 168], [17, 178], [12, 186], [12, 212], [20, 219], [24, 226], [16, 233], [26, 241], [48, 250], [62, 264], [66, 274], [63.5, 275], [58, 267], [42, 259], [16, 256], [13, 264], [18, 276], [22, 286], [14, 298], [10, 304], [17, 314], [19, 325], [12, 338], [7, 352], [9, 360], [6, 372], [0, 386]], 48, true)
  // five lips for five wicks
  const pos = stem.attributes.position
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i), r = Math.hypot(x, z)
    if (y > 0.25 && y < 0.277 && r > 0.03) {
      const a5 = Math.atan2(z, x), k = Math.pow(Math.max(0, Math.cos(a5 * 2.5)) , 6) * ((r - 0.03) / 0.03)
      pos.setXYZ(i, x * (1 + k * 0.34), y + k * 0.003, z * (1 + k * 0.34))
    }
  }
  stem.computeVertexNormals()
  const body = solid(stem, brass)
  lamp.add(body)
  const oil = solid(new THREE.CircleGeometry(0.052, 32).rotateX(-Math.PI / 2).translate(0, 0.267, 0), new THREE.MeshPhysicalNodeMaterial({ color: '#3a2106', roughness: 0.06, metalness: 0 }))
  lamp.add(oil)
  const wick = new THREE.MeshPhysicalNodeMaterial({ color: '#1b120c', roughness: 1 })
  root.add(lamp)

  const flame = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending })
  const seat = (uv() as any)
  flame.colorNode = Fn(() => {
    const q = seat.sub(vec2(0.5, 0)).toVar()
    const y = q.y
    const w = smoothstep(0, 0.22, y).mul(smoothstep(1.02, 0.2, y)).mul(0.3).add(0.008)
    const sway = sin(y.mul(3.2).add(flicker.mul(9))).mul(y).mul(0.05)
    const d = abs(q.x.add(sway)).div(w)
    const core = smoothstep(1, 0.15, d).mul(smoothstep(0, 0.05, y))
    const hot = smoothstep(0.75, 0.1, d).mul(smoothstep(0.1, 0.42, y)).mul(smoothstep(0.98, 0.5, y))
    const blue = smoothstep(1, 0.3, d).mul(smoothstep(0.24, 0.05, y))
    return vec3(1, 0.3, 0.045).mul(core.mul(3)).add(vec3(1, 0.56, 0.17).mul(hot.mul(4.5))).add(vec3(0.05, 0.12, 0.6).mul(blue.mul(0.8))).mul(flicker.mul(0.5).add(0.5))
  })()
  flame.opacityNode = float(1)
  const wicks: THREE.BufferGeometry[] = [], tongues = new THREE.Group()
  const lit = [0, 1, 2, 3, 4]
  for (const i of lit) {
    const a = (i / 5) * Math.PI * 2, r = 0.081
    wicks.push(tube([[Math.cos(a) * 0.045, 0.268, Math.sin(a) * 0.045], [Math.cos(a) * 0.064, 0.274, Math.sin(a) * 0.064], [Math.cos(a) * r, 0.283, Math.sin(a) * r]], 0.0018, { round: 6 }))
    const card = new THREE.Mesh(new THREE.PlaneGeometry(0.024, 0.036 + (i % 3) * 0.004), flame)
    card.position.set(Math.cos(a) * r, 0.299, Math.sin(a) * r)
    card.onBeforeRender = (_r, _s, camera) => { card.rotation.y = Math.atan2(camera.position.x - card.getWorldPosition(v).x, camera.position.z - v.z) }
    tongues.add(card)
  }
  lamp.add(solid(wicks, wick), tongues)
  // jasmine and crossandra strung before anyone was awake, wound twice below the dish, one end left hanging
  const buds: THREE.BufferGeometry[] = [], fire: THREE.BufferGeometry[] = [], rj = random('garland')
  for (let i = 0; i < 118; i++) {
    const u = i / 118, wound = Math.min(1, u / 0.74), a = wound * Math.PI * 4.2, tail = Math.max(0, u - 0.74) / 0.26
    const r = 0.021 + Math.sin(a * 0.5) * 0.004 + tail * 0.008, y = 0.219 - wound * 0.02 - Math.sin(a) * 0.004 - tail * 0.085
    const b = new THREE.SphereGeometry(rj.range(0.0034, 0.0048), 7, 5)
    b.scale(1, rj.range(1, 1.5), 1); b.rotateX(rj() * 3); b.rotateZ(rj() * 3)
    b.translate(Math.cos(a) * r + rj.normal() * 0.0018, y + rj.normal() * 0.0018, Math.sin(a) * r + rj.normal() * 0.0018)
    ;(Math.floor(i / 5) % 4 === 3 ? fire : buds).push(b)
  }
  lamp.add(solid(buds, new THREE.MeshPhysicalNodeMaterial({ color: '#d9d2b8', roughness: 0.8, sheen: 0.4 })), solid(fire, new THREE.MeshPhysicalNodeMaterial({ color: '#c4501a', roughness: 0.8 })))

  // --- things people leave by a door
  const [pot, tulsi] = await Promise.all([model('brass_pot_02'), model('potted_plant_01')])
  pot.position.set(-0.78, STEP_TOP, 0.16); pot.scale.setScalar(0.62); pot.rotation.y = 0.7
  tulsi.position.set(1.46, 0.0, -1.5); tulsi.rotation.y = 1.1; tulsi.scale.setScalar(1.25)
  root.add(pot, tulsi)
  // a coconut-rib broom against the wall
  const ribs: THREE.BufferGeometry[] = [], rb = random('broom')
  for (let i = 0; i < 90; i++) { const a = rb() * 6.28, r = Math.sqrt(rb()) * 0.016, s = 1 + rb() * 1.6; ribs.push(rod([Math.cos(a) * r, 0.62, Math.sin(a) * r], [Math.cos(a) * r * s * 2.2, rb() * 0.05, Math.sin(a) * r * s * 2.2], 0.0009, 4)) }
  const ribBroom = solid(ribs, new THREE.MeshPhysicalNodeMaterial({ color: '#8d6b3e', roughness: 0.9 }))
  ribBroom.position.set(FACE + 0.13, 0.0, 0.62); ribBroom.rotation.z = 0.17
  root.add(ribBroom)
  const tie = solid(new THREE.TorusGeometry(0.0175, 0.004, 8, 20).rotateX(Math.PI / 2).translate(0, 0.52, 0), new THREE.MeshPhysicalNodeMaterial({ color: '#a83a2a', roughness: 0.9 }))
  ribBroom.add(tie)
  // rubber slippers, kicked off
  root.add(slippers())
  void merged; void clamp; void max
  return { root, flicker: flicker as any }
}

function slippers() {
  const g = new THREE.Group()
  const sole = new THREE.Shape()
  const L = 0.13
  sole.moveTo(-L, 0)
  sole.bezierCurveTo(-L, -0.045, -0.05, -0.036, -0.01, -0.034)
  sole.bezierCurveTo(0.04, -0.034, 0.05, -0.05, 0.085, -0.048)
  sole.bezierCurveTo(0.13, -0.046, L + 0.008, -0.012, L, 0.01)
  sole.bezierCurveTo(L - 0.01, 0.04, 0.07, 0.046, 0.03, 0.042)
  sole.bezierCurveTo(-0.02, 0.038, -0.05, 0.036, -0.08, 0.036)
  sole.bezierCurveTo(-0.115, 0.034, -L, 0.02, -L, 0)
  const slab = new THREE.ExtrudeGeometry(sole, { depth: 0.012, bevelEnabled: true, bevelSize: 0.002, bevelThickness: 0.002, bevelSegments: 2, curveSegments: 24 })
  slab.rotateX(-Math.PI / 2)
  const blue = new THREE.MeshPhysicalNodeMaterial({ color: '#27496b', roughness: 0.72 })
  const white = new THREE.MeshPhysicalNodeMaterial({ color: '#b5ab98', roughness: 0.85 })
  const strap = [
    tube([[0.066, 0.012, -0.002], [0.056, 0.034, 0], [0.02, 0.046, 0.024], [-0.03, 0.02, 0.036]], 0.0045, { round: 8, along: 24 }),
    tube([[0.066, 0.012, -0.002], [0.056, 0.034, -0.004], [0.02, 0.046, -0.026], [-0.03, 0.02, -0.035]], 0.0045, { round: 8, along: 24 }),
  ]
  for (const [x, z, turn, flip] of [[-0.53, -1.5, 2.2, 1], [-0.4, -1.42, 1.75, -1]] as const) {
    const s = new THREE.Group()
    const a = solid(slab, white), b = solid(strap.map((t) => t.clone()), blue)
    s.add(a, b)
    s.scale.z = flip
    s.position.set(x, 0.003, z); s.rotation.y = turn
    g.add(s)
  }
  return g
}
