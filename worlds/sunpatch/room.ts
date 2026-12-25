import * as THREE from 'three/webgpu'
import {
  asin, atan, attribute, cameraPosition, cameraViewMatrix, equirectUV, float, floor as whole, fract, hash, mix, mx_noise_float, normalWorld, positionGeometry, positionLocal, positionWorld, sin, smoothstep,
  texture, uniform, uv, vec2, vec3,
} from 'three/tsl'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { hdri, maps, model, part, surface } from '@core/assets'
import { random } from '@core/feel'
import type { Stage } from '@core/stage'
import { ROOM, boards } from './floor.ts'
import { noise } from './grain.ts'
import { GLASS_ROW, W, curtainEdge, hemLine, light, pleat, through } from './sun.ts'

export { ROOM }
export interface Room {
  clock(hour: number): void
  /** The light itself, seen by looking at it. */
  disc: THREE.Mesh
  outside: { bright: any; tint: any; pale: any }
  floor: THREE.MeshPhysicalNodeMaterial
  mug: THREE.Object3D
  book: THREE.Object3D
}

/** A wall in metres: the picture on it keeps its real size whatever the piece. */
function sheet(w: number, h: number, u0 = 0, v0 = 0) {
  const g = new THREE.PlaneGeometry(w, h, 1, 1)
  const t = g.attributes.uv as THREE.BufferAttribute
  for (let i = 0; i < t.count; i++) t.setXY(i, u0 + t.getX(i) * w, v0 + t.getY(i) * h)
  return g
}
const box = (w: number, h: number, d: number, x: number, y: number, z: number, r = 0.003) => {
  const g = new RoundedBoxGeometry(w, h, d, 2, Math.min(r, w / 2.2, h / 2.2, d / 2.2)).translate(x, y, z)
  return g.index ? g.toNonIndexed() : g
}

function oldPaint(base: string, under: string, wear = 1) {
  const m = new THREE.MeshPhysicalNodeMaterial({ metalness: 0 })
  const p = positionWorld
  // Along and up any painted face, whichever way it looks.
  const a = p.x.add(p.z.mul(0.62)), b = p.y.add(p.z.mul(0.31))
  const big = noise(a.mul(9), b.mul(5), 'r').mul(0.5).add(0.5)
  const brush = noise(a.mul(160), b.mul(9), 'g')
  const chip = noise(a.mul(38), b.mul(38), 'b').add(noise(a.mul(120), b.mul(120), 'a').mul(0.5)).smoothstep(0.62, 0.68).mul(wear)
  // As uniforms, so that every painted thing is the same shader.
  const c = uniform(new THREE.Color(base)), u = uniform(new THREE.Color(under))
  m.colorNode = mix((c as any).mul(big.mul(0.22).add(0.84)), u, chip)
  m.roughnessNode = float(0.42).add(big.mul(0.16)).add(chip.mul(0.3)).add(brush.mul(0.05))
  return m
}

function rug() {
  const w = 1.42, l = 2.05
  const g = new THREE.PlaneGeometry(w, l, 90, 130).rotateX(-Math.PI / 2)
  const p = g.attributes.position as THREE.BufferAttribute
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), z = p.getZ(i)
    let y = 0.0075
    // It has been walked over and never quite straightened.
    y += 0.017 * Math.exp(-(((z + x * 0.35 - 0.35) / 0.055) ** 2)) * Math.max(0, 1 - ((x - 0.25) / 0.55) ** 2)
    y += 0.008 * Math.exp(-(((z - x * 0.2 + 0.42) / 0.05) ** 2)) * Math.max(0, 1 - ((x + 0.3) / 0.4) ** 2)
    const cx = Math.max(0, x - 0.5) / 0.21, cz = Math.max(0, z - 0.8) / 0.22
    y += 0.05 * (cx * cz) ** 1.4
    const edge = Math.min(w / 2 - Math.abs(x), l / 2 - Math.abs(z))
    if (edge < 0.004) y -= 0.006
    p.setY(i, y)
  }
  g.computeVertexNormals()
  return { g, w, l }
}

export async function room(st: Stage): Promise<Room> {
  const { scene } = st
  const rnd = random('room')
  const [floor, plaster, hess, linen, planks, sky, plant, chair, specs, clock, tea, frame, shelf, basket, lamp] = await Promise.all([
    boards(), surface('painted_plaster_wall', { tint: '#efe6d2', normal: 0.8 }), maps('hessian_230'), maps('rough_linen'),
    surface('distressed_painted_planks', { tint: '#b3bfae', roughness: 0.9 }), hdri('suburban_garden'),
    model('potted_plant_02'), model('painted_wooden_chair_01'), model('round_spectacles'), model('wall_clock'),
    part('tea_set_01', 'tea_set_01_cup_small_01'), model('hanging_picture_frame_01'), model('painted_wooden_shelves'),
    model('wicker_basket_01'), model('modern_ceiling_lamp_01'),
  ])
  scene.add(floor.mesh)
  const put = (o: THREE.Object3D, x: number, y: number, z: number, turn = 0, scale = 1) => { o.position.set(x, y, z); o.rotation.y = turn; o.scale.setScalar(scale); scene.add(o); return o }
  const add = (g: THREE.BufferGeometry, m: THREE.Material, cast = false) => { const o = new THREE.Mesh(g, m); o.receiveShadow = true; o.castShadow = cast; scene.add(o); return o }

  // --- walls. None of them may cast: the light function already knows about them.
  const { x0, x1, z1, h } = ROOM
  const T = 2.2, P = 1.5, DADO = 0.92
  const wall = (w: number, hh: number, x: number, y: number, z: number, ry: number, u = 0) => {
    const g = sheet(w, hh, u, y - hh / 2).rotateY(ry).translate(x, y, z)
    const t = g.attributes.uv as THREE.BufferAttribute
    const boardy = y + hh / 2 <= DADO + 0.01
    for (let i = 0; i < t.count; i++) boardy ? t.setXY(i, t.getX(i) / P, t.getY(i) / P) : t.setXY(i, t.getX(i) / T, t.getY(i) / T)
    return add(g, boardy ? planks : plaster)
  }
  const oL = W.x0 - 0.01, oR = W.x1 + 0.01, oB = W.y0 - 0.03, oT = W.y1 + 0.01
  const split = (w: number, x: number, z: number, ry: number, u = 0) => { wall(w, DADO, x, DADO / 2, z, ry, u); wall(w, h - DADO, x, (h + DADO) / 2, z, ry, u) }
  split(oL - x0, (x0 + oL) / 2, 0, 0)
  split(x1 - oR, (x1 + oR) / 2, 0, 0, 3)
  wall(oR - oL, oB, (oL + oR) / 2, oB / 2, 0, 0, 1.9)
  wall(oR - oL, h - oT, (oL + oR) / 2, (h + oT) / 2, 0, 0, 1.9)
  split(z1, x0, z1 / 2, Math.PI / 2)
  const door = { z: 3.55, w: 0.86, h: 2.05 }
  split(door.z - door.w / 2, x1, (door.z - door.w / 2) / 2, -Math.PI / 2)
  split(z1 - door.z - door.w / 2, x1, (z1 + door.z + door.w / 2) / 2, -Math.PI / 2, 4)
  wall(door.w, h - door.h, x1, (h + door.h) / 2, door.z, -Math.PI / 2, 2)
  split(x1 - x0, (x0 + x1) / 2, z1, Math.PI)
  const deep = -W.sash
  for (const s of [-1, 1]) add(sheet(deep, oT - oB).rotateY((-s * Math.PI) / 2).translate(s < 0 ? oL : oR, (oT + oB) / 2, -deep / 2), plaster)
  add(sheet(oR - oL, deep).rotateX(Math.PI / 2).translate(0, oT, -deep / 2), plaster)
  const ceiling = new THREE.MeshStandardNodeMaterial({ roughness: 1, color: '#cbc6ba' })
  add(sheet(x1 - x0, z1).rotateX(Math.PI / 2).translate((x0 + x1) / 2, h, z1 / 2), ceiling)

  // --- joinery
  const paint = oldPaint('#d8d2c2', '#7d6a52')
  const parts: THREE.BufferGeometry[] = []
  const f = W.frame, zs = W.sash
  parts.push(
    box(f + 0.02, W.y1 - W.y0 + 0.04, 0.06, W.x0 + f / 2 - 0.005, (W.y0 + W.y1) / 2, zs), box(f + 0.02, W.y1 - W.y0 + 0.04, 0.06, W.x1 - f / 2 + 0.005, (W.y0 + W.y1) / 2, zs),
    box(W.x1 - W.x0, f, 0.06, 0, W.y0 + f / 2, zs), box(W.x1 - W.x0, f, 0.06, 0, W.y1 - f / 2, zs),
    box(W.mullion, W.y1 - W.y0, 0.05, 0, (W.y0 + W.y1) / 2, zs), box(0.034, W.y1 - W.y0 - 0.02, 0.028, 0, (W.y0 + W.y1) / 2, zs + 0.035, 0.006),
  )
  for (let k = 1; k < W.rows; k++) parts.push(box(W.x1 - W.x0 - 0.02, W.bar, 0.034, 0, W.y0 + f + k * GLASS_ROW, zs, 0.006))
  // architrave, stool and apron
  const a = 0.095
  parts.push(
    box(a, oT - oB + 0.16, 0.024, oL - a / 2 + 0.012, (oT + oB) / 2 + 0.06, 0.012, 0.007), box(a, oT - oB + 0.16, 0.024, oR + a / 2 - 0.012, (oT + oB) / 2 + 0.06, 0.012, 0.007),
    box(oR - oL + a * 2, a, 0.028, 0, oT + a / 2 - 0.012, 0.014, 0.007), box(0.022, oT - oB + 0.16, 0.036, oL - a + 0.018, (oT + oB) / 2 + 0.06, 0.018, 0.008), box(0.022, oT - oB + 0.16, 0.036, oR + a - 0.018, (oT + oB) / 2 + 0.06, 0.018, 0.008),
    box(oR - oL + a * 2 + 0.05, 0.028, deep + 0.06, 0, oB - 0.006, -deep / 2 + 0.035, 0.009), box(oR - oL + a * 2 - 0.04, 0.07, 0.018, 0, oB - 0.055, 0.01, 0.005),
  )
  // skirting and dado rail, with a gap for the door
  const run = (w: number, x: number, z: number, along: boolean) => {
    const s = (hh: number, d: number, y: number, r: number) => parts.push(along ? box(w, hh, d, x, y, z, r) : box(d, hh, w, x, y, z, r))
    s(0.135, 0.02, 0.0675, 0.008); s(0.02, 0.028, 0.012, 0.009); s(0.042, 0.03, DADO, 0.011); s(0.016, 0.044, DADO + 0.024, 0.007)
  }
  run(oL - a - x0, (x0 + oL - a) / 2, 0.008, true)
  run(x1 - oR - a, (x1 + oR + a) / 2, 0.008, true)
  run(z1, x0 + 0.008, z1 / 2, false)
  run(door.z - door.w / 2 - 0.09, x1 - 0.008, (door.z - door.w / 2 - 0.09) / 2, false)
  run(z1 - door.z - door.w / 2 - 0.09, x1 - 0.008, (z1 + door.z + door.w / 2 + 0.09) / 2, false)
  run(x1 - x0, (x0 + x1) / 2, z1 - 0.008, true)
  for (const s of [-1, 1]) parts.push(box(0.026, door.h + 0.09, 0.09, x1 - 0.012, (door.h + 0.09) / 2, door.z + s * (door.w / 2 + 0.045), 0.007))
  parts.push(box(0.026, 0.09, door.w + 0.18, x1 - 0.012, door.h + 0.045, door.z, 0.007))
  add(mergeGeometries(parts)!, paint)

  // window furniture: a bolt somebody has painted over twice
  const iron = new THREE.MeshPhysicalNodeMaterial({ metalness: 1, roughness: 0.42, color: '#5d4a30' })
  const rod = new THREE.CylinderGeometry(0.0055, 0.0055, 1.5, 12).translate(0.012, 1.42, zs + 0.058)
  const knob = new THREE.SphereGeometry(0.015, 20, 14).scale(1, 1.25, 1).translate(0.012, 1.12, zs + 0.078)
  add(mergeGeometries([rod, knob, new THREE.CylinderGeometry(0.004, 0.006, 0.02, 10).rotateX(Math.PI / 2).translate(0.012, 1.12, zs + 0.066)])!, iron)

  // the door, open a hand's width onto a dark hall
  const leaf = new THREE.Group()
  const panels = [box(0.036, door.h - 0.01, door.w - 0.01, 0, door.h / 2, door.w / 2, 0.004)]
  for (const [y, hh] of [[0.52, 0.72], [1.42, 0.86]]) for (const z of [0.25, 0.61]) for (const s of [-1, 1]) {
    panels.push(box(0.012, hh, 0.27, s * 0.0165, y, z, 0.01), box(0.012, hh - 0.075, 0.195, s * 0.0215, y, z, 0.012))
  }
  const doorMesh = new THREE.Mesh(mergeGeometries(panels)!, oldPaint('#cdc6b4', '#6b5842'))
  const handle = new THREE.Mesh(new THREE.SphereGeometry(0.027, 24, 16).scale(0.8, 1, 1).translate(-0.06, 1.0, door.w - 0.07), new THREE.MeshPhysicalNodeMaterial({ metalness: 1, roughness: 0.3, color: '#a98242' }))
  leaf.add(doorMesh, handle)
  leaf.position.set(x1 + 0.02, 0, door.z - door.w / 2 + 0.005)
  leaf.rotation.y = 0.36
  leaf.traverse((o) => { o.receiveShadow = true })
  scene.add(leaf)
  const hall = new THREE.MeshStandardNodeMaterial({ color: '#3b342b', roughness: 1, side: THREE.DoubleSide })
  hall.emissiveNode = light.hall.mul(0.5)
  add(new THREE.BoxGeometry(1.2, 2.4, 2.4).translate(x1 + 0.63, 1.2, door.z), hall)

  // --- the curtain: washed too many times, so it stops short of the sill
  const cloth = new THREE.PlaneGeometry(1, 1, 150, 46)
  const cp = cloth.attributes.position as THREE.BufferAttribute
  for (let i = 0; i < cp.count; i++) cp.setXY(i, cp.getX(i) + 0.5, cp.getY(i) + 0.5)
  const drops = [0, 1].map((k) => { const g = cloth.clone(); g.setAttribute('drop', new THREE.Float32BufferAttribute(new Float32Array(cp.count).fill(k), 1)); return g })
  {
    // Both drops are one piece of cloth to the shader: 1 is the left one.
    const left = attribute('drop', 'float') as any
    const m = new THREE.MeshPhysicalNodeMaterial({ side: THREE.DoubleSide, roughness: 0.95, metalness: 0 })
    const k = positionGeometry.xy
    const top = float(2.74)
    const y = mix(hemLine(mix(k.x.mul(0.36).add(0.56), k.x.mul(0.6).sub(0.87), left)), top, k.y)
    const x = mix(mix(float(0.56), float(0.93), k.x), mix(float(-0.9), curtainEdge(y), k.x), left)
    const ridge = pleat(x, y)
    const blow = light.breeze.mul(k.y.oneMinus().pow(2)).mul(sin(x.mul(5).add(2)).mul(0.3).add(1))
    const pos = vec3(x, y, ridge.sub(0.5).mul(mix(float(0.062), float(0.034), k.y)).add(W.curtain).add(blow))
    m.positionNode = pos
    // Pleats decide the shading, so take the slope from the pleat itself.
    const eps = 0.004
    const slope = pleat(x.add(eps), y).sub(pleat(x.sub(eps), y)).mul(mix(float(0.062), float(0.034), k.y)).div(eps * 2)
    const n = vec3(slope.negate(), 0.02, 1).normalize()
    m.normalNode = n.transformDirection(cameraViewMatrix)
    const weave = texture(linen.map, vec2(x, y).mul(3.7)).r.mul(0.9).add(0.55)
    const tint = vec3(0.80, 0.74, 0.62)
    m.colorNode = tint.mul(weave)
    const front = through(positionWorld, { curtain: false, glass: false })
    const hem = y.sub(hemLine(x))
    const layers = smoothstep(0.05, 0.056, hem).mul(0.4).add(0.6)
    const steep = float(1).div(slope.mul(slope).add(1).sqrt())
    m.emissiveNode = light.beam.mul(front).mul(light.L.z.negate()).mul(0.105).mul(steep.mul(0.75).add(0.25)).mul(layers).mul(weave).mul(vec3(1, 0.92, 0.76))
      .add(light.sky.mul(0.10).mul(weave).mul(layers).mul(smoothstep(-0.66, -0.6, x).mul(smoothstep(0.66, 0.6, x))))
    add(mergeGeometries(drops)!, m).frustumCulled = false
  }
  const pole = new THREE.CylinderGeometry(0.011, 0.011, 2.1, 16).rotateZ(Math.PI / 2).translate(0, 2.765, W.curtain)
  const rings = Array.from({ length: 16 }, (_, i) => new THREE.TorusGeometry(0.019, 0.0024, 8, 20).rotateY(Math.PI / 2 + rnd.range(-0.3, 0.3)).translate(i < 11 ? -0.88 + i * 0.058 : 0.58 + (i - 11) * 0.075, 2.756, W.curtain))
  add(mergeGeometries([pole, ...rings, new THREE.SphereGeometry(0.022, 20, 14).translate(1.06, 2.765, W.curtain), new THREE.SphereGeometry(0.022, 20, 14).translate(-1.06, 2.765, W.curtain)])!, iron)

  // --- outside: a garden, thrown far out of focus and well over exposed
  const bright = uniform(4.2), tint = uniform(new THREE.Color(1, 1, 1)), pale = uniform(0)
  const far = new THREE.MeshBasicNodeMaterial({ side: THREE.BackSide, fog: false })
  const dir = positionWorld.sub(vec3(0, 1.2, 1)).normalize()
  const turned = vec3(dir.x.mul(-0.6).sub(dir.z.mul(0.8)), dir.y, dir.x.mul(0.8).sub(dir.z.mul(0.6)))
  const garden = ((texture as any)(sky, equirectUV(turned as any)).level(2.4).rgb as any).min(vec3(6)).toVar()
  // After dark: a glow round whatever shines, stars where there is sky, and one house that is still up.
  const open = smoothstep(0.35, 1.1, garden.dot(vec3(0.3, 0.6, 0.1))).mul(smoothstep(0.05, 0.3, dir.y))
  const toward = dir.dot(light.L).max(0)
  const halo = toward.pow(1400).mul(1.5).add(toward.pow(160).mul(0.16)).add(toward.pow(14).mul(0.022))
  const net = dir.mul(46), knot = whole(net) as any, h1 = hash(knot.dot(vec3(1, 57, 113)).add(2000)), h2 = hash(knot.dot(vec3(31, 7, 71)).add(4000))
  const star = smoothstep(0.16, 0.02, (fract(net) as any).sub(vec3(h2.mul(0.5).add(0.25), h1.mul(37).fract().mul(0.5).add(0.25), h2.mul(91).fract().mul(0.5).add(0.25))).length()).mul(smoothstep(0.86, 1, h1)).mul(open)
  const az = (atan as any)(dir.x, dir.z.negate()), el = asin(dir.y) as any
  const lamplit = (a: number, e: number, w: number, t: number) => smoothstep(w, w * 0.8, az.sub(a).abs() as any).mul(smoothstep(t, t * 0.85, el.sub(e).abs()))
  const awake = lamplit(-0.395, 0.152, 0.011, 0.0135).add(lamplit(-0.366, 0.152, 0.011, 0.0135)).add(lamplit(-0.13, 0.118, 0.008, 0.012).mul(0.5))
  const outdoors = mix(garden, garden.dot(vec3(0.25, 0.6, 0.15)).mul(vec3(0.92, 0.98, 1.12)), pale)
  far.colorNode = outdoors.mul(bright).mul(tint).add(light.night.mul(light.beam.mul(halo).add(vec3(0.75, 0.85, 1).mul(star).mul(0.9)).add(vec3(1, 0.5, 0.15).mul(awake).mul(1.1))))
  const dome = new THREE.Mesh(new THREE.SphereGeometry(26, 40, 24), far)
  dome.position.set(0, 0, -4)
  dome.renderOrder = 2
  scene.add(dome)

  // the thing that shines
  const burn = new THREE.MeshBasicNodeMaterial({ fog: false })
  // The last of the moon melts into the sky it stands in.
  burn.colorNode = light.beam.mul(60).add((tint as any).mul(bright).mul(0.4))
  const disc = new THREE.Mesh(new THREE.CircleGeometry(1, 40), burn)
  scene.add(disc)

  // --- what people left here
  const weave = new THREE.MeshPhysicalNodeMaterial({ roughness: 1, metalness: 0 })
  const r = rug()
  const across = uv().x, down = uv().y
  const wuv = vec2(across.mul(r.w / 0.2), down.mul(r.l / 0.2))
  const knit = texture(hess.map, wuv)
  const stripe = (at: number, w: number) => smoothstep(w + 0.0025, w - 0.0025, down.sub(0.5).abs().sub(at).abs().add(knit.r.mul(0.004)))
  const madder = vec3(0.27, 0.062, 0.035), indigo = vec3(0.035, 0.055, 0.095), ecru = vec3(0.5, 0.41, 0.28), ochre = vec3(0.42, 0.22, 0.06)
  let dye: any = mix(madder, madder.mul(0.6), mx_noise_float(vec3(across.mul(3), down.mul(40), 1)).mul(0.5).add(0.5))
  dye = mix(dye, indigo, stripe(0.30, 0.036)); dye = mix(dye, ecru, stripe(0.246, 0.008)); dye = mix(dye, ecru, stripe(0.354, 0.008))
  dye = mix(dye, ochre, stripe(0.14, 0.013)); dye = mix(dye, indigo, stripe(0.11, 0.005)); dye = mix(dye, ecru, stripe(0.03, 0.006)); dye = mix(dye, ecru, stripe(0.455, 0.016)); dye = mix(dye, indigo, stripe(0.42, 0.006))
  weave.colorNode = dye.mul(knit.r.mul(1.7).add(0.3)).mul(mx_noise_float(vec3(across.mul(5), down.mul(7), 4)).mul(0.18).add(1))
  weave.normalMap = hess.normalMap.clone()
  weave.normalNode = null as any
  const nm = hess.normalMap.clone(); nm.repeat.set(r.w / 0.2, r.l / 0.2); nm.needsUpdate = true
  weave.normalMap = nm
  weave.normalScale.set(1.5, 1.5)
  weave.sheen = 0.5; weave.sheenRoughness = 0.6; weave.sheenColor.set('#7a5a45')
  const mat = new THREE.Mesh(r.g, weave)
  mat.receiveShadow = true; mat.castShadow = true
  const carpet = new THREE.Group()
  carpet.add(mat)
  const threads: THREE.BufferGeometry[] = []
  for (let v = 0; v < 6; v++) for (let s = 0; s < 4; s++) {
    const bend = rnd.range(-0.012, 0.012), len = rnd.range(0.045, 0.068)
    const c = new THREE.CatmullRomCurve3([new THREE.Vector3(0, 0.0065, 0), new THREE.Vector3(bend * 0.2 + rnd.range(-0.001, 0.001), 0.0055, len * 0.3), new THREE.Vector3(bend * 0.7 + rnd.range(-0.003, 0.003), 0.0022 + rnd() * 0.002, len * 0.7), new THREE.Vector3(bend + rnd.range(-0.006, 0.006), 0.0012 + rnd() * 0.002, len)])
    const t = new THREE.TubeGeometry(c, 7, 0.00085, 4)
    t.setAttribute('kind', new THREE.Float32BufferAttribute(new Float32Array(t.attributes.position.count).fill(v), 1))
    threads.push(t)
  }
  const wool = new THREE.MeshStandardNodeMaterial({ roughness: 1 })
  wool.colorNode = vec3(0.52, 0.44, 0.31).mul(mx_noise_float(positionWorld.mul(300)).mul(0.3).add(0.9))
  for (let v = 0; v < 6; v++) {
    const g = mergeGeometries(threads.slice(v * 4, v * 4 + 4))!
    const n = 52
    const im = new THREE.InstancedMesh(g, wool, n)
    const q = new THREE.Object3D()
    for (let i = 0; i < n; i++) {
      const end = i % 2 ? 1 : -1
      q.position.set((rnd() - 0.5) * (r.w - 0.01), rnd() * 0.001, end * (r.l / 2 - 0.004))
      q.rotation.set(0, (end < 0 ? Math.PI : 0) + rnd.normal() * 0.22, 0)
      q.updateMatrix()
      im.setMatrixAt(i, q.matrix)
    }
    im.castShadow = im.receiveShadow = true
    carpet.add(im)
  }
  put(carpet, -1.12, 0, 2.28, 0.10)

  const green = plant.getObjectByName('potted_plant_02_leaves') as THREE.Mesh
  const lm = (green.material as THREE.MeshStandardNodeMaterial).clone() as any
  const photo = texture(lm.map, uv())
  lm.emissiveNode = photo.rgb.mul(vec3(1.25, 1.35, 0.5)).mul(light.beam).mul(through(positionWorld)).mul(normalWorld.dot(light.L).abs().mul(0.13))
  green.material = lm
  put(plant, -1.38, 0, 0.55, 2.2, 0.98)

  // Picture glass: only the sheen of it. The real thing bends light nobody would see bent, and takes seconds to build.
  const sheen = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false })
  sheen.colorNode = light.sky.mul(cameraPosition.sub(positionWorld).normalize().dot(normalWorld).abs().oneMinus().pow(4).mul(0.22).add(0.012))
  for (const o of [clock, frame]) o.traverse((x) => { const m = x as THREE.Mesh; if (m.isMesh && /glass/i.test((m.material as THREE.Material).name)) { m.material = sheen; m.castShadow = false } })

  put(chair, 1.62, 0, 0.72, -0.62)
  // a cardigan over the back of it would go here; for now the chair is just pulled out, the way chairs are
  put(shelf, x1 - 0.24, 0, 1.95, -Math.PI / 2)
  put(basket, -2.1, 0, 3.9, 0.4)
  put(lamp, -0.1, h - 0.95, 2.7)
  put(frame, x0 + 0.012, 1.42, 1.75, Math.PI / 2)
  frame.rotation.z = 0.0

  const face = clock
  put(face, 1.42, 1.72, 0.008, 0)
  const pivot = (name: string, restAngle: number) => {
    const o = face.getObjectByName(name)!
    const g = new THREE.Group()
    g.position.set(0, 0.16, 0)
    o.parent!.add(g)
    o.position.sub(g.position)
    g.add(o)
    return (turn: number) => { g.rotation.z = restAngle - turn * Math.PI * 2 }
  }
  const minute = pivot('wall_clock_minute_hand', Math.atan2(0.042, 0.026)), hourHand = pivot('wall_clock_hours_hand', Math.atan2(-0.032, 0.023))
  const second = pivot('wall_clock_second_hand', Math.atan2(0.008, -0.052))

  const book = paperback()
  put(book, 0.02, 0, 1.62, 0.62)
  put(specs, 0.24, 0, 1.36, 2.5)
  const mug = put(tea, -0.32, 0, 1.24, 0.9, 1.06)

  let shown = -1
  st.tick((_, t) => {
    const s = Math.floor(t)
    if (s !== shown) { shown = s; second((s % 60) / 60) }
  })
  void fract; void positionLocal; void cameraPosition
  return {
    clock(hour) { minute(hour % 1); hourHand((hour % 12) / 12) },
    disc, outside: { bright, tint, pale }, floor: floor.material, mug, book,
  }
}

/** Face down and open, the spine taking the strain. */
function paperback() {
  const g = new THREE.Group()
  const half = 0.122, long = 0.192
  const roof = (k: number) => 0.0305 - 0.0195 * Math.pow(k, 1.5) - 0.004 * k
  const n = 22
  const strip = (lift: (k: number) => number, over: number) => {
    const pos: number[] = [], uvs: number[] = [], ix: number[] = []
    for (let i = -n; i <= n; i++) {
      const k = Math.abs(i) / n
      const x = Math.sign(i) * k * (half + over)
      for (const e of [-1, 1]) { pos.push(x, Math.max(0.0008, lift(k)), e * (long / 2 + over)); uvs.push((i + n) / (2 * n), e * 0.5 + 0.5) }
      if (i < n) { const a = (i + n) * 2; ix.push(a, a + 1, a + 2, a + 2, a + 1, a + 3) }
    }
    const o = new THREE.BufferGeometry()
    o.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); o.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2)); o.setIndex(ix); o.computeVertexNormals()
    return o
  }
  const cover = new THREE.MeshPhysicalNodeMaterial({ roughness: 0.55, side: THREE.DoubleSide })
  const u = uv()
  const crease = mx_noise_float(vec3(u.x.mul(9), u.y.mul(6), 2)).smoothstep(0.5, 0.56).mul(0.4).add(smoothstep(0.012, 0.003, u.x.sub(0.5).abs().sub(0.03).abs()).mul(0.5))
  const edge = smoothstep(0.03, 0.0, u.x.min(u.x.oneMinus()).min(u.y.min(u.y.oneMinus())))
  const band = smoothstep(0.004, 0.0, u.y.sub(0.5).abs().sub(0.13))
  const right = smoothstep(0.53, 0.535, u.x)
  const words = smoothstep(0.4, 0.5, mx_noise_float(vec3(u.x.mul(70), u.y.mul(8).floor().mul(9), 5)).add(0.35)).mul(smoothstep(0.32, 0.2, u.y.mul(16).fract().sub(0.5).abs())).mul(smoothstep(0.62, 0.64, u.x)).mul(smoothstep(0.9, 0.88, u.x)).mul(band)
  const red = vec3(0.50, 0.135, 0.045), cream = vec3(0.70, 0.60, 0.42)
  cover.colorNode = mix(mix(mix(red, cream, band.mul(right)), vec3(0.06), words.mul(right)), vec3(0.72, 0.62, 0.48), crease.max(edge.mul(0.55)).clamp(0, 0.8))
  const top = new THREE.Mesh(strip((k) => roof(k) + 0.0006, 0.0025), cover)
  // the pages: the outer faces follow the cover, the inner ones hang under it
  const paper = new THREE.MeshPhysicalNodeMaterial({ roughness: 0.95, side: THREE.DoubleSide })
  const pos: number[] = [], uvs: number[] = [], ix: number[] = []
  const under = (k: number) => Math.max(0.0006, roof(k) - 0.0128 * (1 - 0.1 * k) - (k < 0.12 ? 0.006 * (1 - k / 0.12) : 0))
  const layers = 5
  for (const e of [-1, 1]) for (let i = -n; i <= n; i++) for (let j = 0; j <= layers; j++) {
    const k = Math.abs(i) / n
    const y = roof(k) + (under(k) - roof(k)) * (j / layers)
    pos.push(Math.sign(i) * k * half, y, (e * long) / 2 + e * Math.sin(k * 9 + j) * 0.0003); uvs.push(k, j / layers)
    if (i < n && j < layers) { const w = layers + 1; const a0 = (e > 0 ? (2 * n + 1) * w : 0) + (i + n) * w + j; ix.push(a0, a0 + 1, a0 + w, a0 + w, a0 + 1, a0 + w + 1) }
  }
  for (const s of [-1, 1]) for (let j = 0; j < layers; j++) {
    const b = pos.length / 3
    const y0 = roof(1) + (under(1) - roof(1)) * (j / layers), y1 = roof(1) + (under(1) - roof(1)) * ((j + 1) / layers)
    pos.push(s * half, y0, -long / 2, s * half, y1, -long / 2, s * half, y0, long / 2, s * half, y1, long / 2)
    uvs.push(0, j / layers, 0, (j + 1) / layers, 1, j / layers, 1, (j + 1) / layers); ix.push(b, b + 1, b + 2, b + 2, b + 1, b + 3)
  }
  const block = new THREE.BufferGeometry()
  block.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); block.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2)); block.setIndex(ix); block.computeVertexNormals()
  const sheetLine = mx_noise_float(vec3(u.y.mul(46), u.x.mul(2.5), 3)).mul(0.5).add(0.5)
  paper.colorNode = vec3(0.74, 0.64, 0.46).mul(sheetLine.mul(0.75).add(0.42))
  const inside = new THREE.Mesh(block, paper)
  const belly = new THREE.Mesh(strip((k) => under(k), 0), paper)
  for (const m of [top, inside, belly]) { m.castShadow = m.receiveShadow = true; g.add(m) }
  return g
}
