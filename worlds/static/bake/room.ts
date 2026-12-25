import * as THREE from 'three/webgpu'
import {
  bumpMap, clamp, color, float, Fn, fract, mix, mx_noise_float, positionLocal, positionWorld, smoothstep, texture, uniform, uv, vec2, vec3,
} from 'three/tsl'
import { maps, model, part, surface } from '@core/assets'
import { random } from '@core/feel'
import type { Stage } from '@core/stage'
import { crochet, lace, newspaper, paper } from './cloth'
import { CABINET } from '../place'

export interface Room {
  /** The street lamp outside, through the gap in the curtains. */
  street: THREE.SpotLight
  /** What the walls hand back to each other. */
  fill: THREE.HemisphereLight
  clock: THREE.Vector3
  second: THREE.Object3D
  /** How hard the lit window glows. Turned up while the glass is taking its picture of the room. */
  pane: { value: number }
}

const BACK = -0.56
const LEFT = -2.05
const RIGHT = 2.15
const REAR = 3.7
const CEILING = 2.5
const TV_TOP = CABINET + 0.4567

export async function room(st: Stage): Promise<Room> {
  const { scene } = st
  const add = <T extends THREE.Object3D>(o: T, x = 0, y = 0, z = 0, turn = 0) => { o.position.set(x, y, z); o.rotation.y = turn; scene.add(o); return o }
  const solid = (g: THREE.BufferGeometry, m: THREE.Material, cast = true) => { const o = new THREE.Mesh(g, m); o.castShadow = cast; o.receiveShadow = true; return o }

  const [boards, plaster, veneer, velvet, wool, clockModel, elephant, glasses, tea, plant, chair, sofa, frame, photo, books, stand] = await Promise.all([
    surface('old_wooden_floor_02', { repeat: 2.2, roughness: 0.8 }), maps('white_plaster_02', { repeat: 2 }), maps('dark_wood', { repeat: [1, 1] }),
    maps('velour_velvet', { repeat: [3, 3] }), maps('wool_boucle', { repeat: [3, 2] }),
    model('mantel_clock_01'), model('carved_wooden_elephant'), model('round_spectacles'), part('tea_set_01', 'tea_set_01_cup_small_01'), model('potted_plant_02'), model('ArmChair_01'), model('sofa_03'),
    model('fancy_picture_frame_01'), model('standing_picture_frame_01'), model('book_encyclopedia_set_01'), model('side_table_tall_01'),
  ])

  // --- walls
  const figure = paper()
  const wallpaper = () => {
    const m = new THREE.MeshPhysicalNodeMaterial()
    const at = uv().mul(vec2(1 / 0.38, 1 / 0.38))
    const f = texture(figure, at)
    const old = mx_noise_float(positionWorld.mul(1.3)).mul(0.5).add(0.5)
    const fine = texture(plaster.map, uv().mul(0.9)).r
    const ground = mix(color('#6f6a4e'), color('#82795a'), old)
    const satin = mix(color('#a3966f'), color('#938a66'), old)
    // a stain above the skirting, and every strip hung a hair out of line with the last
    const joint = smoothstep(0.012, 0.0, fract(uv().x.div(0.57)).sub(0.5).abs().sub(0.4985).abs())
    m.colorNode = mix(mix(ground, color('#5d5c44'), f.g.mul(0.55)), satin, f.r.mul(0.8)).mul(fine.mul(0.35).add(0.72)).mul(joint.mul(-0.16).add(1)).mul(smoothstep(-0.2, 0.5, positionWorld.y).mul(0.22).add(0.78))
    m.roughnessNode = mix(0.86, 0.5, f.r).add(old.mul(0.06))
    m.normalNode = bumpMap(f.r.mul(0.0011).add(f.g.mul(0.0006)).add(fine.mul(0.0012)), float(1))
    return m
  }
  const papered = wallpaper()
  papered.name = 'wall'
  boards.name = 'floor'
  const plane = (w: number, h: number) => { const g = new THREE.PlaneGeometry(w, h); const t = g.attributes.uv; for (let i = 0; i < t.count; i++) t.setXY(i, t.getX(i) * w, t.getY(i) * h); return g }
  const width = RIGHT - LEFT
  const depth = REAR - BACK
  const midX = (LEFT + RIGHT) / 2
  const midZ = (BACK + REAR) / 2
  add(solid(plane(width, CEILING), papered, false), midX, CEILING / 2, BACK)
  add(solid(plane(depth, CEILING), papered, false), LEFT, CEILING / 2, midZ, Math.PI / 2)
  add(solid(plane(depth, CEILING), papered, false), RIGHT, CEILING / 2, midZ, -Math.PI / 2)
  add(solid(plane(width, CEILING), papered, false), midX, CEILING / 2, REAR, Math.PI)
  const white = new THREE.MeshPhysicalNodeMaterial({ color: '#b9b09a', roughness: 0.9, normalMap: plaster.normalMap })
  white.name = 'ceiling'
  const lid = add(solid(plane(width, depth), white, false), midX, CEILING, midZ)
  lid.rotation.set(Math.PI / 2, 0, 0)
  const floor = add(solid(plane(width, depth), boards, false), midX, 0, midZ)
  floor.rotation.set(-Math.PI / 2, 0, 0)
  const paint = new THREE.MeshPhysicalNodeMaterial({ roughness: 0.42 })
  paint.name = 'paint'
  paint.colorNode = color('#8d8268').mul(mx_noise_float(positionWorld.mul(vec3(3, 40, 3))).mul(0.06).add(1))
  const moulding = (l: number) => {
    const s = new THREE.Shape([[0, 0], [0.02, 0], [0.02, 0.11], [0.014, 0.118], [0.016, 0.128], [0.008, 0.14], [0, 0.145]].map(([x, y]) => new THREE.Vector2(x, y)))
    const g = new THREE.ExtrudeGeometry(s, { depth: l, bevelEnabled: false, steps: 1 })
    g.translate(0, 0, -l / 2)
    return g
  }
  add(solid(moulding(width), paint), midX, 0, BACK, -Math.PI / 2)
  add(solid(moulding(depth), paint), LEFT, 0, midZ, 0)
  add(solid(moulding(depth), paint), RIGHT, 0, midZ, Math.PI)

  // --- the cabinet: varnished veneer, a step in the top, two sliding doors
  const varnish = (tint: string, along = 1, rough = 0.34) => {
    const m = new THREE.MeshPhysicalNodeMaterial()
    const raw = texture(veneer.map, positionLocal.xy.mul(vec2(1.1, 1.6)).add(positionLocal.z.mul(vec2(0.13, 1.6))).mul(along)).rgb
    // the scan is a red mahogany; this is teak that has had forty summers
    const grain = mix(raw, vec3(raw.r.mul(0.62), raw.r.mul(0.42), raw.r.mul(0.26)), 0.82).mul(1.5)
    const wear = mx_noise_float(positionLocal.mul(9)).mul(0.5).add(0.5)
    const smear = mx_noise_float(positionLocal.mul(vec3(30, 30, 90))).mul(0.5).add(0.5)
    m.colorNode = grain.mul(color(tint)).mul(wear.mul(0.3).add(0.75))
    m.name = 'teak'
    m.userData.tint = tint
    m.roughnessNode = clamp(float(rough).add(smear.mul(0.13)).add(wear.mul(0.08)), 0.1, 1)
    return m
  }
  const dark = varnish('#c9b79a')
  const cabinet = new THREE.Group()
  const box = (w: number, h: number, d: number, x: number, y: number, z: number, m: THREE.Material, r = 0.006) => { const o = solid(rounded(w, h, d, r), m); o.position.set(x, y, z); cabinet.add(o); return o }
  const CW = 1.62
  const front = 0.085
  const deep = front - BACK - 0.02
  const cz = front - deep / 2
  box(CW, 0.026, deep, 0, CABINET - 0.013, cz, dark, 0.007)
  box(CW - 0.05, 0.02, deep - 0.05, 0, CABINET - 0.036, cz - 0.01, varnish('#7d5f4d'))
  box(CW - 0.04, 0.02, deep - 0.03, 0, 0.15, cz, dark)
  for (const x of [-CW / 2 + 0.03, -0.14, CW / 2 - 0.03]) box(0.022, CABINET - 0.19, deep - 0.05, x, 0.15 + (CABINET - 0.19) / 2, cz - 0.01, dark)
  const doors = varnish('#bfa684', 1)
  box(0.62, CABINET - 0.2, 0.014, -CW / 2 + 0.36, 0.16 + (CABINET - 0.2) / 2, front - 0.04, doors, 0.003)
  box(0.02, CABINET - 0.19, deep - 0.06, -0.14, 0.15 + (CABINET - 0.19) / 2, cz - 0.01, dark)
  box(CW - 0.08, CABINET - 0.19, 0.012, 0, 0.15 + (CABINET - 0.19) / 2, BACK + 0.04, varnish('#6a4b3c'))
  for (const x of [-CW / 2 + 0.12, CW / 2 - 0.12]) for (const z of [BACK + 0.1, front - 0.09]) { const leg = solid(new THREE.CylinderGeometry(0.02, 0.012, 0.15, 14), dark); leg.position.set(x, 0.072, z); leg.rotation.set(z > -0.2 ? -0.12 : 0.12, 0, x > 0 ? 0.12 : -0.12); cabinet.add(leg) }
  const brass = new THREE.MeshPhysicalNodeMaterial({ color: '#8f7340', metalness: 1, roughness: 0.42 })
  brass.name = 'brass'
  const pull = solid(new THREE.CylinderGeometry(0.016, 0.016, 0.004, 24).rotateX(Math.PI / 2), brass)
  pull.position.set(-0.29, 0.36, front - 0.032)
  cabinet.add(pull)
  scene.add(cabinet)

  // --- things people put down
  add(clockModel, -0.545, CABINET, -0.17, 0.32)
  const ear = add(photo, -0.79, CABINET, -0.33, 1.95)
  ear.traverse((o) => { o.castShadow = true })
  add(elephant, -0.055, TV_TOP + 0.0032, -0.13, -0.5)
  const news = solid(foldedPaper(), new THREE.MeshPhysicalNodeMaterial({ map: newspaper(), roughness: 0.95, side: THREE.DoubleSide, name: 'news' }))
  add(news, 0.585, CABINET + 0.001, -0.13, -0.42)
  add(glasses, 0.56, CABINET + 0.0155, -0.1, 2.5)
  add(tea, 0.415, CABINET, -0.005, 0.9)
  add(books, 0.62, CABINET, -0.42, -0.06).scale.setScalar(0.94)
  add(stand, 1.14, 0, -0.26, 0.3)
  add(plant, 1.14, 0.76, -0.26, 1.1).scale.setScalar(0.72)
  add(frame, -0.62, 1.42, BACK + 0.014).rotation.z = -0.018
  add(sofa, 0.3, 0, 3.15, Math.PI)
  add(chair, -1.3, 0, 1.55, 2.35)

  // --- the doily, hung over the front edge of the set
  const net = crochet()
  net.colorSpace = THREE.NoColorSpace
  const thread = new THREE.MeshPhysicalNodeMaterial({ roughness: 0.94, side: THREE.DoubleSide, alphaTest: 0.32 })
  thread.name = 'lace'
  thread.userData.yarn = net
  const yarn = texture(net, uv())
  thread.opacityNode = yarn.r
  thread.colorNode = mix(color('#8f866f'), color('#ded5bf'), yarn.r).mul(mx_noise_float(positionWorld.mul(700)).mul(0.13).add(0.95))
  thread.normalNode = bumpMap(yarn.r.mul(0.0012), float(1))
  const doily = solid(draped(0.205, TV_TOP + 0.0014, -0.004), thread)
  doily.position.set(-0.055, 0, -0.132)
  scene.add(doily)

  // --- rabbit ears
  const chrome = new THREE.MeshPhysicalNodeMaterial({ color: '#b9b6ae', metalness: 1, roughness: 0.22 })
  chrome.name = 'chrome'
  const aerial = new THREE.Group()
  const base = solid(new THREE.SphereGeometry(0.043, 28, 14, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 0.62, 1), new THREE.MeshPhysicalNodeMaterial({ color: '#1b1815', roughness: 0.36, name: 'plastic' }))
  aerial.add(base)
  for (const [tilt, turn, long] of [[0.62, 0.1, 0.62], [-0.5, -0.12, 0.7]]) {
    const rod = new THREE.Group()
    let y = 0.012
    for (const [k, r] of [[0.36, 0.0028], [0.33, 0.0021], [0.31, 0.0015]]) { const l = long * k; const s = solid(new THREE.CylinderGeometry(r, r, l, 10), chrome); s.position.y = y + l / 2; y += l; rod.add(s) }
    const tip = solid(new THREE.SphereGeometry(0.0042, 12, 8), chrome); tip.position.y = y; rod.add(tip)
    rod.position.set(Math.sign(tilt) * -0.01, 0.018, 0)
    rod.rotation.set(turn, 0, -tilt)
    aerial.add(rod)
  }
  add(aerial, 0.175, TV_TOP, -0.22, 0.25)

  // --- rug
  const rug = new THREE.MeshPhysicalNodeMaterial({ roughness: 1, normalMap: wool.normalMap })
  rug.name = 'rug'
  const edge: any = positionLocal.xy.abs()
  const border = smoothstep(0.0, 0.01, edge.x.sub(1.05)).max(smoothstep(0.0, 0.01, edge.y.sub(0.72)))
  const inner = texture(figure, positionLocal.xy.mul(1.35)).r
  rug.colorNode = mix(mix(color('#4c1f1a'), color('#7a5a38'), inner.mul(0.8)), mix(color('#1e2230'), color('#6a4d33'), texture(figure, positionLocal.xy.mul(3.1)).r), border).mul(texture(wool.map, uv().mul(1)).r.mul(0.7).add(0.5))
  const mat = add(solid(new THREE.BoxGeometry(2.4, 1.7, 0.012), rug), -0.05, 0.006, 1.35, 0)
  mat.rotation.set(-Math.PI / 2, 0, 0.05)

  // --- window, curtains, the lamp in the road
  const open = lace()
  open.wrapS = open.wrapT = THREE.RepeatWrapping
  const WY = 1.52
  const WZ = 1.0
  const drape = new THREE.MeshPhysicalNodeMaterial({ map: velvet.map, normalMap: velvet.normalMap, roughness: 0.95, side: THREE.DoubleSide })
  drape.color.set('#6e4a3a')
  drape.name = 'drape'
  for (const s of [-1, 1]) { const o = solid(curtain(0.5, 1.95, s * 3 + 5), drape); add(o, RIGHT - 0.09, 1.22, WZ + s * 0.52, -Math.PI / 2) }
  const rail = solid(new THREE.CylinderGeometry(0.012, 0.012, 1.7, 12).rotateX(Math.PI / 2), brass)
  add(rail, RIGHT - 0.09, 2.2, WZ)
  const blaze = uniform(1)
  const pane = new THREE.MeshBasicNodeMaterial()
  const net2 = texture(open, uv().mul(vec2(1.4, 1.9))).r
  const lampSide = smoothstep(0.62, 0.08, uv().sub(vec2(0.62, 0.72)).length())
  pane.colorNode = mix(color('#1c1206'), color('#ff9a3c'), lampSide.mul(0.9).add(0.08)).mul(net2.mul(0.8).add(0.35)).mul(0.5).mul(blaze)
  const glow = new THREE.Mesh(new THREE.PlaneGeometry(0.62, 1.3), pane)
  add(glow, RIGHT - 0.012, WY, WZ, -Math.PI / 2)

  // the light under the door somebody left on upstairs
  const door = new THREE.Group()
  const leaf = solid(rounded(0.82, 2.0, 0.04, 0.004), paint); leaf.position.y = 1.012; door.add(leaf)
  for (const y of [0.55, 1.45]) { const p = solid(rounded(0.56, 0.72, 0.012, 0.004), paint); p.position.set(0, y, -0.024); door.add(p) }
  const crack = new THREE.Mesh(new THREE.PlaneGeometry(0.78, 0.01).rotateY(Math.PI), new THREE.MeshBasicNodeMaterial())
  ;(crack.material as THREE.MeshBasicNodeMaterial).colorNode = color('#ffb066').mul(1.4)
  crack.position.set(0, 0.006, -0.022)
  door.add(crack)
  add(door, -1.25, 0, REAR - 0.03)

  const street = new THREE.SpotLight('#ffab5e', 60, 0, 0.26, 0.2, 2)
  street.name = 'street'
  street.position.set(5.0, 3.05, 2.55)
  street.target.position.set(0.05, 0.86, 0.02)
  street.castShadow = true
  street.shadow.mapSize.set(2048, 2048)
  street.shadow.bias = -0.0005
  street.shadow.radius = 4
  street.shadow.camera.near = 3.1
  street.shadow.camera.far = 9
  // It comes past a glazing bar and through the net, so on the wall it is a window with flowers in it.
  ;(street as any).colorNode = Fn(([c]: any) => {
    const q: any = c.xy.sub(0.5).mul(2)
    const sash = smoothstep(0.86, 0.74, q.x.abs()).mul(smoothstep(0.93, 0.84, q.y.abs()))
    const thin = smoothstep as any
    const bars = thin(0.018, 0.05, q.x.sub(0.06).abs()).mul(thin(0.018, 0.05, q.y.sub(0.16).abs())).mul(0.9).add(0.1)
    const flowers = (texture(open, q.mul(vec2(0.62, 0.62))) as any).level(2.2).r
    const folds: any = mx_noise_float((vec2 as any)(q.x.mul(5.5), 4.4)).mul(0.24).add(0.84)
    return vec3(sash.mul(bars).mul(flowers.mul(-0.78).add(1)).mul(folds))
  })
  // the walls, the ceiling and the TV are on the lamp's side of the window; only the room may shade it
  scene.add(street, street.target)

  const fill = new THREE.HemisphereLight('#8fa6cc', '#5a4c3c', 0)
  scene.add(fill)
  void uniform; void random
  scene.userData.pictures = { figure, lace: open, plaster: plaster.map.image, wool: wool.map.image, veneer: veneer.map.image, veneerNormal: veneer.normalMap.image }
  return { street, fill, clock: new THREE.Vector3(-0.545, CABINET + 0.09, -0.12), second: clockModel, pane: blaze }
}

/** A box whose edges have been handled. */
function rounded(w: number, h: number, d: number, r: number) {
  const k = Math.min(r, w / 2.01, h / 2.01, d / 2.01)
  const g = new THREE.BoxGeometry(w, h, d, 3, 3, 3)
  const p = g.attributes.position
  const n = g.attributes.normal
  const half = new THREE.Vector3(w / 2, h / 2, d / 2)
  const v = new THREE.Vector3()
  const c = new THREE.Vector3()
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i)
    // pull the two inner rows out to where the bevel starts
    for (const a of ['x', 'y', 'z'] as const) { const s = Math.abs(v[a] / half[a]); if (s < 0.99) v[a] = Math.sign(v[a]) * (half[a] - k) }
    c.set(THREE.MathUtils.clamp(v.x, -half.x + k, half.x - k), THREE.MathUtils.clamp(v.y, -half.y + k, half.y - k), THREE.MathUtils.clamp(v.z, -half.z + k, half.z - k))
    v.sub(c)
    if (v.lengthSq() > 1e-12) v.normalize(); else v.fromBufferAttribute(n, i)
    n.setXYZ(i, v.x, v.y, v.z)
    v.multiplyScalar(k).add(c)
    p.setXYZ(i, v.x, v.y, v.z)
  }
  return g
}

/** A round cloth lying on a shelf at height `y`, whose far part has gone over the edge at local `z`. */
function draped(radius: number, y: number, edge: number) {
  const rings = 44
  const spokes = 120
  const pos: number[] = []
  const uvs: number[] = []
  const index: number[] = []
  const lip = 0.007
  const cut = edge + 0.132
  for (let i = 0; i <= rings; i++) for (let j = 0; j <= spokes; j++) {
    const a = (j / spokes) * Math.PI * 2
    const r = (i / rings) * radius
    const x = Math.cos(a) * r
    let z = Math.sin(a) * r
    let h = y + 0.0009 * Math.sin(x * 70 + z * 40) + 0.0006 * Math.sin(z * 95)
    const over = z - cut
    if (over > 0) {
      const t = Math.min(over / lip, Math.PI / 2)
      const down = Math.max(0, over - lip * (Math.PI / 2))
      const fold = Math.sin(x * 62 + 1.2) * 0.5 + Math.sin(x * 27) * 0.5
      z = cut + lip * Math.sin(t) + 0.001 + down * (0.1 + 0.11 * fold)
      h = y - lip * (1 - Math.cos(t)) - down * (0.985 - 0.03 * fold)
    }
    pos.push(x, h, z)
    uvs.push(0.5 + (Math.cos(a) * i) / rings / 2, 0.5 + (Math.sin(a) * i) / rings / 2)
    if (i < rings && j < spokes) { const k = i * (spokes + 1) + j; index.push(k, k + 1, k + spokes + 1, k + 1, k + spokes + 2, k + spokes + 1) }
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2))
  g.setIndex(index)
  g.computeVertexNormals()
  const n = g.attributes.normal
  if (n.getY(10) < 0) for (let i = 0; i < n.count; i++) n.setXYZ(i, -n.getX(i), -n.getY(i), -n.getZ(i))
  return g
}

function curtain(w: number, h: number, seed: number) {
  const g = new THREE.PlaneGeometry(w, h, 90, 24)
  const p = g.attributes.position
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i)
    const k = 0.5 - p.getY(i) / h
    p.setZ(i, Math.sin(x * 62 + seed + Math.sin(k * 2.2 + seed) * 0.5) * (0.02 + 0.016 * k) + Math.sin(x * 23 + seed * 2) * 0.014)
    p.setX(i, x * (1 + k * 0.05) + Math.sin(k * 3 + seed) * 0.008)
  }
  g.computeVertexNormals()
  return g
}

function foldedPaper() {
  const g = new THREE.PlaneGeometry(0.21, 0.29, 14, 18).rotateX(-Math.PI / 2)
  const p = g.attributes.position
  for (let i = 0; i < p.count; i++) p.setY(i, 0.009 + 0.0035 * Math.sin(p.getZ(i) * 17 + 0.6) * Math.cos(p.getX(i) * 9) + Math.max(0, p.getX(i) - 0.06) * 0.1)
  g.computeVertexNormals()
  return g
}
