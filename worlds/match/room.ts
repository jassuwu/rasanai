// A room somebody meant to come back to. Laid out so that every sweep of a small light finds one thing at a time.
import * as THREE from 'three/webgpu'
import { catalog, maps, model, part, surface } from '@core/assets'
import { random } from '@core/feel'
import { coarse } from '@core/stage'
import { HALF, HEIGHT, plain, setGrime, settle, type AgeOptions } from './age'
import type { Block } from './body'
import { clearly, crystals, dome, fork, gleams, knife, spoon, tumbler } from './gleam'
import { board, boxUV, mesh, V } from './kit'
import { ROOM } from './light'
import { big, MODELS, nearer, TILES } from './list'
import type { Kept, Spent } from './memory'
import { mirror } from './mirror'
import * as P from './props'
import { shell } from './shell'

const r = random('the seventh birthday')
const PI = Math.PI

THREE.DefaultLoadingManager.setURLModifier(nearer)

/** On a phone the room has to fit in much less memory, and nobody can tell. */
async function smaller(t: THREE.Texture | undefined, side: number) {
  const image = t?.image as any
  if (!t?.isTexture || t.userData.small || !image?.width || image.width <= side) return
  t.userData.small = true
  const b = await createImageBitmap(image, { resizeWidth: side, resizeHeight: Math.max(1, Math.round((side * image.height) / image.width)), resizeQuality: 'high', colorSpaceConversion: 'none', premultiplyAlpha: 'none' })
  t.source = new (THREE as any).TextureSource(b)
  t.needsUpdate = true
}
async function shrink(o: THREE.Object3D, side: number) {
  const jobs: Promise<void>[] = []
  o.traverse((c) => {
    const m = c as THREE.Mesh
    if (!m.isMesh) return
    for (const mat of Array.isArray(m.material) ? m.material : [m.material]) for (const v of Object.values(mat)) if ((v as THREE.Texture)?.isTexture) jobs.push(smaller(v as THREE.Texture, side))
  })
  await Promise.all(jobs)
}

/** Many small meshes of one material become one: the room is drawn up to nine times a frame. */
function bake(groups: Map<string, THREE.Object3D[]>, scene: THREE.Scene) {
  const v = V(), n = V(), nm = new THREE.Matrix3()
  for (const [name, list] of groups) {
    const by = new Map<string, { mat: THREE.Material; cast: boolean; items: THREE.Mesh[] }>()
    for (const o of list) {
      o.updateMatrixWorld(true)
      o.traverseVisible((c) => {
        const m = c as THREE.Mesh
        if (!m.isMesh) return
        const mat = plain(m.material)?.material ?? (m.material as THREE.Material)
        const key = mat.uuid + m.castShadow
        const e = by.get(key) ?? { mat, cast: m.castShadow, items: [] }
        e.items.push(m)
        by.set(key, e)
      })
    }
    for (const { mat, cast, items } of by.values()) {
      let count = 0, tris = 0
      for (const m of items) { count += m.geometry.attributes.position.count; tris += m.geometry.index ? m.geometry.index.count : m.geometry.attributes.position.count }
      const pos = new Float32Array(count * 3), nor = new Float32Array(count * 3), uv = new Float32Array(count * 2), index = new Uint32Array(tris)
      const tint = mat.name === 'plain' ? new Float32Array(count * 4) : null
      let o = 0, k = 0
      for (const m of items) {
        const g = m.geometry, p = g.attributes.position, q = g.attributes.normal, t = g.attributes.uv
        nm.getNormalMatrix(m.matrixWorld)
        if (tint) { const c = plain(m.material)!.tint; for (let i = 0; i < p.count; i++) tint.set(c, (o + i) * 4) }
        for (let i = 0; i < p.count; i++) {
          v.fromBufferAttribute(p as any, i).applyMatrix4(m.matrixWorld)
          n.fromBufferAttribute(q as any, i).applyMatrix3(nm).normalize()
          pos.set([v.x, v.y, v.z], (o + i) * 3)
          nor.set([n.x, n.y, n.z], (o + i) * 3)
          if (t) { uv[(o + i) * 2] = t.getX(i); uv[(o + i) * 2 + 1] = t.getY(i) }
        }
        const flip = m.matrixWorld.determinant() < 0
        const total = g.index ? g.index.count : p.count
        for (let i = 0; i < total; i += 3) {
          const a = g.index ? g.index.getX(i) : i, b = g.index ? g.index.getX(i + 1) : i + 1, c = g.index ? g.index.getX(i + 2) : i + 2
          index[k++] = o + a; index[k++] = o + (flip ? c : b); index[k++] = o + (flip ? b : c)
        }
        o += p.count
      }
      const g = new THREE.BufferGeometry()
      g.setAttribute('position', new THREE.BufferAttribute(pos, 3))
      g.setAttribute('normal', new THREE.BufferAttribute(nor, 3))
      g.setAttribute('uv', new THREE.BufferAttribute(uv, 2))
      if (tint) g.setAttribute('tint', new THREE.BufferAttribute(tint, 4))
      g.setIndex(new THREE.BufferAttribute(index, 1))
      const m = mesh(g, mat, cast)
      m.name = `${name}/${mat.name}`
      m.layers.enable(ROOM)
      scene.add(m)
    }
  }
}

interface Put extends AgeOptions { r?: number; s?: number | [number, number, number]; y?: number; from?: number; lean?: [number, number]; solid?: boolean }

export async function dress(scene: THREE.Scene, kept: Kept) {
  // the walls use the same pictures as everything else, so those are cut down before anybody asks for them
  const cut = Promise.all(TILES.map(async (id) => { const t = await maps(id); if (coarse) await Promise.all([t.map, t.normalMap, t.roughnessMap].map((x) => smaller(x, 512))); return t }))
  const [base] = await Promise.all([cut.then((all) => { setGrime(all[TILES.indexOf('concrete_floor_02')].map); return shell() }), ...MODELS.map(async (id) => {
    const o = await model(id)
    if (coarse) await shrink(o, big(id, catalog.models[id].size) ? 512 : 256)
  })])
  scene.add(base.root)

  const solids: THREE.Object3D[] = []
  const clusters = new Map<string, THREE.Object3D[]>()
  const ray = new THREE.Raycaster()
  const DOWN = V(0, -1, 0)
  const bounds = new Map<THREE.Object3D, THREE.Box3>()
  /** The top of whatever is below a point. Only what stands there is looked at. */
  const under = (x: number, z: number, from: number) => {
    ray.set(V(x, from, z), DOWN)
    const near = solids.filter((o) => { const b = bounds.get(o)!; return x >= b.min.x && x <= b.max.x && z >= b.min.z && z <= b.max.z && b.min.y < from })
    return ray.intersectObjects(near, true)[0]?.point.y ?? 0
  }

  function set(cluster: string, o: THREE.Object3D, x: number, z: number, p: Put = {}) {
    if (p.s) typeof p.s === 'number' ? o.scale.setScalar(p.s) : o.scale.set(...p.s)
    o.rotation.set(p.lean?.[0] ?? 0, p.r ?? 0, p.lean?.[1] ?? 0, 'YXZ')
    o.position.set(x, p.y ?? under(x, z, p.from ?? 2.3), z)
    if (p.lean && p.y === undefined) {
      // something that leans or lies still has to touch what it lies on
      const y = o.position.y
      o.position.y = 0
      o.updateMatrixWorld(true)
      o.position.y = y - new THREE.Box3().setFromObject(o, true).min.y
    }
    settle(o, p)
    o.updateMatrixWorld(true)
    if (p.solid !== false) { solids.push(o); bounds.set(o, new THREE.Box3().setFromObject(o)) }
    const list = clusters.get(cluster)
    if (list) list.push(o); else clusters.set(cluster, [o])
    return o
  }
  const put = async (cluster: string, id: string, x: number, z: number, p: Put = {}) => set(cluster, await model(id), x, z, p)
  const piece = async (cluster: string, id: string, name: string, x: number, z: number, p: Put = {}) => set(cluster, await part(id, name), x, z, p)

  const [velvet, wool, linen, jersey, dark, brass] = await Promise.all([
    surface('velour_velvet', { tint: '#4d6a52' }), surface('wool_boucle', { repeat: 1, tint: '#b8a894' }), surface('rough_linen', { tint: '#cfc6b2' }), surface('cotton_jersey', { tint: '#d8d0bf' }),
    surface('dark_wood', { tint: '#a58d78', roughness: 0.8 }), Promise.resolve(new THREE.MeshPhysicalNodeMaterial({ color: '#a37b3a', metalness: 1, roughness: 0.42 })),
  ])

  // ---------------------------------------------------------------- the birthday nobody cleared up
  const tx = -0.4, tz = -0.85
  const carpet = await P.rug(3.0, 2.15)
  set('floor', carpet, tx + 0.1, tz + 0.05, { r: 0.05, y: 0.001, dust: 0.75 })
  await put('table', 'dining_table', tx, tz, { r: 0.06, y: 0, dust: 0.55 })
  const cake = P.cake()
  set('table', cake.root, tx, tz + 0.3, { r: 2.3, dust: 0.6 })
  for (const w of cake.wicks) w.applyMatrix4(cake.root.matrixWorld)
  const seats: [string, number, number, number, Put?][] = [
    ['dining_chair_02', tx - 0.62, tz + 0.93, PI + 0.12], ['painted_wooden_chair_01', tx + 0.62, tz + 1.12, PI - 0.5], ['dining_chair_02', tx + 0.6, tz - 0.9, 0.06],
    ['SchoolChair_01', tx - 0.35, tz - 0.93, -0.18], ['painted_wooden_chair_01', tx - 1.5, tz + 0.12, PI / 2 + 0.15],
  ]
  for (const [id, x, z, a, o] of seats) await put('chairs', id, x, z, { r: a, y: 0, ...o })
  // and one that went over when somebody stood up
  await put('chairs', 'painted_wooden_chair_01', tx + 1.62, tz + 0.35, { r: 0.7, lean: [-PI / 2 - 0.02, 0], from: 0.2 })
  const plate = async (x: number, z: number, big = true) => piece('table', 'tea_set_01', big ? 'tea_set_01_plate_large_circular_03' : 'tea_set_01_saucer_circular_03', x, z, { r: r() * 6, s: big ? 0.9 : 1, dust: 0.7 })
  await plate(tx - 0.6, tz + 0.42); await plate(tx + 0.36, tz + 0.44); await plate(tx + 0.58, tz - 0.38); await plate(tx - 0.33, tz - 0.42)
  set('table', P.slice(), tx + 0.36, tz + 0.44, { r: 0.7, dust: 0.6 })
  await piece('table', 'tea_set_01', 'tea_set_01_cup_small_01', tx + 0.56, tz + 0.27, { r: 0.8, dust: 0.6 })
  await piece('table', 'tea_set_01', 'tea_set_01_cup_small_02', tx - 0.34, tz + 0.5, { r: 2.6, lean: [0, 1.35], dust: 0.6 })
  await piece('table', 'tea_set_01', 'tea_set_01_teapot_01', tx + 0.36, tz - 0.12, { r: 2.4, dust: 0.7 })
  // laid by somebody who counted: three places, three glasses, and the knife left where the slice came out
  const silver: [THREE.Mesh, number, number, number][] = [[fork(), tx - 0.76, tz + 0.52, 0.12], [spoon(), tx - 0.45, tz + 0.53, -0.1], [fork(), tx + 0.2, tz + 0.53, 0.2], [knife(), tx + 0.26, tz + 0.26, 0.9]]
  for (const [o, x, z, a] of silver) gleams(set('table', o, x, z, { r: PI + a, dust: 0.25 }), 0.2, 30)
  // the rest stand in a glass, where they catch whatever comes past
  const stood = [tx - 0.26, tz + 0.36] as const
  for (let i = 0; i < 5; i++) {
    const o = i % 2 ? fork() : spoon(), a = i * 1.257 + 0.4
    o.geometry.rotateX(-PI / 2).rotateY(r() * 1.4 - 0.7)
    o.rotation.set(Math.cos(a) * 0.17, 0, -Math.sin(a) * 0.17)
    o.position.set(stood[0] - Math.sin(a) * 0.008, under(...stood, 1.2) + 0.008, stood[1] - Math.cos(a) * 0.008)
    settle(o, { dust: 0.1 })
    clusters.get('table')!.push(gleams(o, 0.2, 30))
  }
  await put('table', 'jug_01', tx - 0.72, tz - 0.12, { r: 0.6, dust: 0.7 })
  set('table', P.hat(0.17, '#8f3d34', '#cdbf97'), tx - 0.58, tz + 0.16, { dust: 0.5 })
  set('table', P.hat(0.155, '#48685d', '#cbbd98'), tx + 0.76, tz + 0.18, { r: 1, dust: 0.5 })
  set('table', P.hat(0.165, '#b58a3f', '#c9b48a'), tx + 0.02, tz - 0.34, { r: 0.9, lean: [PI / 2 - 0.32, 0], dust: 0.5 })
  set('table', P.present(0.24, 0.13, 0.18, '#5d3036', '#b39a5c'), tx + 0.66, tz - 0.08, { r: 0.4, dust: 0.8 })
  set('table', P.present(0.15, 0.09, 0.15, '#3b5163', '#a65446'), tx + 0.60, tz - 0.02, { r: 0.9, dust: 0.8 })
  // what they were all going to wait for
  set('table', P.card(), tx - 0.3, tz - 0.05, { r: 0.02, dust: 0.15 })
  const balls: [string, number, number, number, number][] = [['#7c2a24', 0.115, 0.9, tx + 0.9, tz + 1.3], ['#b08a35', 0.1, 1.1, tx - 1.45, tz + 1.35], ['#4a6b71', 0.12, 0.75, tx + 0.45, tz + 1.75], ['#7c2a24', 0.09, 1.2, tx - 1.3, tz - 1.35], ['#b08a35', 0.105, 0.9, 1.35, -2.0]]
  for (const [c, s, tired, x, z] of balls) set('balloons', P.balloon(c, s, tired), x, z, { from: 0.3, dust: 0.45 })
  await piece('floor', 'football', 'football_deflated', tx - 0.25, tz + 0.1, { from: 0.3, r: 1 })

  const lampTop = HEIGHT - 0.798
  for (const o of crystals(await put('chandelier', 'Chandelier_01', tx, tz, { y: lampTop, r: 0.3, dust: 0.9, solid: false }))) scene.add(o)
  const c = V(tx, lampTop + 0.3, tz)
  const corner = (x: number, z: number) => V(x * (HALF.x - 0.02), 2.36, z * (HALF.z - 0.02))
  set('chains', P.chain([corner(-1, -1), c, corner(1, -1)], [0.28, 0.34]), 0, 0, { y: 0, solid: false, dust: 0.4 })
  set('chains', P.chain([corner(-1, 0.55), c], [0.3]), 0, 0, { y: 0, solid: false, dust: 0.4 })
  // the fourth let go of the wall and lies over the table and down the side of it
  set('chains', P.chain([c, V(tx + 0.5, 1.4, tz + 0.12), V(tx + 0.95, 0.9, tz + 0.3), V(tx + 1.18, 0.5, tz + 0.42), V(tx + 1.4, 0.03, tz + 0.75), V(tx + 1.85, 0.03, tz + 1.0)], [0.02, 0.03, 0, 0, 0]), 0, 0, { y: 0, solid: false, dust: 0.4 })

  // ---------------------------------------------------------------- the ship, over a cold fireplace
  const mz = -HALF.z + 0.46
  await put('mantel', 'dutch_ship_medium', 0.12, mz + 0.01, { r: 0.05, s: 0.0335, y: 1.26, dust: 0.8 })
  await piece('mantel', 'brass_candleholders', 'brass_candleholder_01', -0.52, mz, { y: 1.26, s: 0.8, r: 0.4 })
  await put('mantel', 'standing_picture_frame_01', 0.74, mz + 0.02, { y: 1.26, r: -PI / 2 + 0.3, s: 0.8 })
  set('mantel', P.banner('happy birthday', V(-0.72, 2.28, -HALF.z + 0.37), V(1.02, 2.2, -HALF.z + 0.37), 0.1, [2, 8], 1.263), 0, 0, { y: 0, solid: false, dust: 0.3 })
  await put('hearth', 'wooden_bucket_01', 0.78, -2.48, { y: 0.045, r: 0.6, s: 0.8 })
  await put('hearth', 'horse_statue_01', -0.5, -2.52, { y: 0.045, r: 0.9 })

  // ---------------------------------------------------------------- the alcove: a chair that faces a closed curtain
  const curtain = P.curtains(1.42, 2.24, velvet, brass)
  set('curtain', curtain, -1.68, -HALF.z, { y: 0.03, dust: 0.5, solid: false })
  await put('rocker', 'Rockingchair_01', -1.55, -2.12, { r: PI + 0.35, y: 0 })
  await put('rocker', 'standing_chalkboard_01', -2.12, -1.66, { r: 0.95, y: 0 })
  const words = P.chalk(0.6, 0.82)

  // ---------------------------------------------------------------- the wall of clocks
  const wx = -HALF.x + 0.012
  await put('console', 'ClassicConsole_01', -2.36, 0.05, { r: PI / 2, y: 0 })
  await put('console', 'mantel_clock_01', -2.42, 0.12, { from: 1.2, r: PI / 2 + 0.1 })
  await put('console', 'alarm_clock_01', -2.3, 0.52, { from: 1.2, r: PI / 2 - 0.4 })
  await put('console', 'alarm_clock_01', -2.44, -0.28, { from: 1.2, r: PI / 2 + 0.5, s: 0.86, lean: [-PI / 2, 0] })
  await put('console', 'pocket_watch', -2.2, 0.24, { from: 1.2, r: 0.8, lean: [-PI / 2 + 0.05, 0] })
  await put('console', 'pocket_watch', -2.24, -0.05, { from: 1.2, r: 2.1, lean: [-PI / 2 + 0.05, 0] })
  await put('console', 'vintage_oil_lamp', -2.44, -0.52, { from: 1.2, s: 0.62 })
  await put('clocks', 'vintage_grandfather_clock_01', -2.46, 1.42, { r: PI / 2 + 0.03, y: 0 })
  const hung: [THREE.Object3D, number, number][] = [
    [P.clock('drop', 0.15, 4, 12, dark, brass, 'ansonia'), 0.02, 1.88], [P.clock('round', 0.165, 9, 47, dark, brass, 'west end'), -0.52, 1.93], [P.clock('square', 0.105, 1, 31, dark, brass, 'smiths'), -0.44, 1.46],
    [P.clock('sun', 0.12, 7, 3, dark, brass, 'sunrise'), 0.55, 1.95], [P.clock('round', 0.095, 11, 22, dark, brass, 'favre'), 0.42, 1.44], [P.clock('round', 0.125, 2, 55, dark, brass, 'west end'), -1.02, 1.58], [P.clock('square', 0.09, 6, 8, dark, brass, 'jaz'), 0.86, 1.5],
    [P.clock('drop', 0.115, 12, 38, dark, brass, 'junghans'), -1.44, 1.98], [P.clock('round', 0.08, 5, 16, dark, brass, 'favre'), -0.92, 1.18],
  ]
  for (const [o, z, y] of hung) { o.position.set(wx, y, z); o.rotation.set(0, PI / 2, r.range(-0.05, 0.05), 'YXZ'); settle(o, { dust: 0.6 }); (clusters.get('clocks') ?? []).push(o) }
  const phone = await model('vintage_telephone_wall_clock')
  phone.position.set(wx + 0.09, 1.02, 0.98); phone.rotation.y = PI / 2; settle(phone); clusters.get('clocks')!.push(phone)

  // ---------------------------------------------------------------- the door that was painted shut, and the bags that were packed
  const shut = await P.paintedShut()
  shut.position.set(HALF.x - 0.006, 0, -1.0)
  shut.rotation.y = -PI / 2
  settle(shut, { dust: 0.4 })
  clusters.set('shut', [shut])
  const marks = P.heights()
  marks.position.set(HALF.x - 0.045, 0.02, -1.0 + 0.475)
  marks.rotation.y = -PI / 2
  scene.add(marks)
  const bags = await model('vintage_suitcase')
  const pair = [new THREE.Group(), new THREE.Group()]
  bags.updateMatrixWorld(true)
  for (const k of [...bags.children]) { const second = k.name.includes('_02_'); k.position.x -= second ? -0.457 : 0.457; pair[second ? 1 : 0].add(k) }
  set('bags', pair[0], 2.36, -1.22, { r: -PI / 2 + 0.16, y: 0 })
  set('bags', pair[1], 2.17, -0.86, { r: -PI / 2 - 0.35, y: 0, s: 0.8 })
  const hatBox = P.hat(0.16, '#48685d', '#cbbd98')
  set('bags', hatBox, 2.36, -1.3, { from: 0.8, dust: 0.5 })

  // ---------------------------------------------------------------- shelves, one small story each
  const sx = 1.86, sz = -HALF.z + 0.3
  await put('shelf', 'wooden_bookshelf_worn', sx, sz, { y: 0, r: 0 })
  // on top: the elephants, biggest to smallest, and the last one has fallen
  for (let i = 0; i < 6; i++) await put('shelf', 'carved_wooden_elephant', sx - 0.5 + i * 0.17 - i * i * 0.007, sz + 0.06, { from: 2.7, s: 1.55 - i * 0.2, r: 0.1 + r.range(-0.1, 0.1), ...(i === 5 ? { lean: [0, 1.5] as [number, number] } : {}) })
  const rows = [1.9, 1.5, 1.15, 0.8, 0.45]
  // the bust wears the seventh hat
  await put('shelf', 'marble_bust_01', sx + 0.4, sz + 0.03, { from: rows[0], s: 0.52, r: -0.3 })
  set('shelf', P.hat(0.1, '#8f3d34', '#cdbf97'), sx + 0.4, sz + 0.02, { from: 1.945, s: 0.72, lean: [-0.1, 0.16], dust: 0.4 })
  await put('shelf', 'ceramic_vase_01', sx - 0.46, sz, { from: rows[0], s: 0.62 })
  await put('shelf', 'Camera_01', sx - 0.12, sz + 0.06, { from: rows[0], r: 0.35 })
  // the encyclopedia with one volume out
  const books = await model('book_encyclopedia_set_01')
  const gone = books.getObjectByName('book_encyclopedia_set_01_book13')
  gone?.removeFromParent()
  set('shelf', books, sx - 0.28, sz, { from: rows[1], r: 0 })
  await put('shelf', 'magnifying_glass_01', sx + 0.32, sz + 0.1, { from: rows[1], lean: [-PI / 2, 0], r: 0.6 })
  await piece('shelf', 'tea_set_01', 'tea_set_01_sugar_cup_01', sx + 0.5, sz, { from: rows[1] })
  for (let i = 0; i < 3; i++) await put('shelf', 'standing_picture_frame_01', sx - 0.42 + i * 0.27, sz + 0.02, { from: rows[2], s: 0.82, r: i === 1 ? PI / 2 : -PI / 2 + r.range(-0.3, 0.3) })
  await put('shelf', 'rubber_duck_toy', sx + 0.42, sz + 0.02, { from: rows[2], s: 0.5, r: -0.4 })
  await put('shelf', 'rubber_duck_toy', sx + 0.52, sz + 0.12, { from: rows[2], s: 0.24, r: -0.7 })
  await put('shelf', 'can_rusted', sx - 0.48, sz + 0.03, { from: rows[3], r: 1 })
  await put('shelf', 'can_rusted', sx - 0.32, sz - 0.03, { from: rows[3], r: 3 })
  await put('shelf', 'brass_goblets', sx + 0.05, sz + 0.02, { from: rows[3], s: 0.8 })
  await put('shelf', 'cassette_player', sx + 0.46, sz, { from: rows[3], r: -0.2 })
  await put('shelf', 'binder_notebook', sx - 0.2, sz + 0.02, { from: rows[4], s: 0.9 })
  await put('shelf', 'potted_plant_04', sx + 0.4, sz, { from: rows[4], dust: 1.4 })

  // ---------------------------------------------------------------- chess, white to move and win
  const cx = 1.38, cz = 0.42
  await put('chess', 'side_table_01', cx, cz, { r: 0.35, y: 0 })
  const chess = await model('chess_set')
  play(chess, 'r1bqkb1r/pppp1ppp/2n2n2/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR')
  set('chess', chess, cx, cz, { r: 0.35 - PI / 2, s: 0.84, dust: 0.75 })
  await put('chess', 'ArmChair_01', cx + 0.82, cz - 0.26, { r: -PI / 2 + 0.32, y: 0 })
  await put('chess', 'wooden_stool_01', cx - 0.62, cz + 0.27, { r: 0.4, y: 0, s: 0.9 })
  await put('chess', 'side_table_tall_01', 2.42, cz + 0.62, { y: 0 })
  await put('chess', 'round_spectacles', 2.4, cz + 0.58, { from: 1, r: -1.9 })
  await piece('chess', 'tea_set_01', 'tea_set_01_cup_small_01', 2.47, cz + 0.72, { from: 1, r: 1.2 })
  await put('chess', 'Ukulele_01', 2.5, cz + 0.98, { r: -PI / 2, lean: [-0.17, 0.06], from: 0.2 })

  // ---------------------------------------------------------------- a bed too small, with a stool at the end of it
  const bx = -1.5, bz = HALF.z - 0.5
  await put('bed', 'old_bed_frame', bx, bz, { r: PI / 2, y: 0, s: [0.86, 0.72, 0.66] })
  const mattress = mesh(boxUV(board(1.18, 0.13, 0.68, 0.045), 0.3), linen)
  set('bed', mattress, bx, bz, { y: 0.395, solid: true, dust: 0.3 })
  const spread = P.blanket(0.7, 0.86, 0.486, 0.24, wool, 1)
  set('bed', spread, bx - 0.12, bz, { r: PI / 2 + PI, y: 0, dust: 0.35, solid: false })
  set('bed', P.pillow(0.34, 0.5, 0.12, jersey), bx + 0.44, bz, { y: 0.515, r: 0.12, lean: [0, 0.14], dust: 0.3, solid: false })
  await put('bed', 'wooden_stool_02', bx - 0.92, bz + 0.04, { r: 1.5, y: 0, s: 1.9 })
  set('bed', P.pillow(0.4, 0.3, 0.13, jersey), bx - 0.92, bz + 0.04, { y: 0.40, r: 0.2, solid: false, dust: 0.3 })
  await piece('bed', 'rubber_boots', 'rubber_boots_l', bx + 0.3, bz - 0.62, { y: 0, r: 2.7, s: 1.12 })
  await piece('bed', 'rubber_boots', 'rubber_boots_r', bx + 0.46, bz - 0.56, { r: 3.4, s: 1.12, lean: [0, 1.45], from: 0.2 })
  const vol = await part('book_encyclopedia_set_01', 'book_encyclopedia_set_01_book13')
  set('bed', vol, bx - 0.05, bz - 0.5, { r: 0.5, lean: [0, PI / 2 - 0.02], from: 0.2 })
  const pins: [('house' | 'ship' | 'us'), number, number, number][] = [['ship', -1.82, 1.42, 0.05], ['us', -1.4, 1.5, -0.06], ['house', -0.98, 1.36, 0.09]]
  for (const [k, x, y, a] of pins) { const d = P.drawing(k); d.position.set(x, y, HALF.z - 0.012); d.rotation.set(0, PI, a, 'YXZ'); settle(d, { dust: 0 }); clusters.get('bed')!.push(d) }

  // ---------------------------------------------------------------- the way in, a desk, a television with nobody in front of it
  const old = P.paintwork('#b3aa8e', 1, { roughness: 0.62, clearcoat: 0 })
  const way = P.door(old, old, brass)
  way.position.set(1.15, 0, HALF.z - 0.006)
  way.rotation.y = PI
  settle(way, { dust: 0.5 })
  clusters.set('way', [way])
  await put('desk', 'SchoolDesk_01', 2.3, 2.02, { r: -PI / 2 + 0.06, y: 0 })
  await put('desk', 'Television_01', 2.36, 2.04, { r: -PI / 2 - 0.14, from: 1.2, s: 0.86 })
  await put('desk', 'wooden_crate_01', 2.3, 2.75, { r: -PI / 2 + 0.2, y: 0 })
  const looking = await model('ornate_mirror_01')
  looking.position.set(HALF.x - 0.02, 1.2, 1.45); looking.rotation.set(0.03, -PI / 2, 0.03, 'YXZ')
  const glass = mirror(looking, (await maps('concrete_floor_02')).map)
  clusters.set('mirror', [looking])
  const painting = await model('fancy_picture_frame_01')
  painting.position.set(HALF.x - 0.02, 1.5, 0.28); painting.rotation.set(0.02, -PI / 2, -0.07, 'YXZ'); painting.scale.setScalar(0.9); settle(painting)
  clusters.get('mirror')!.push(painting)

  // chalk lies on the board's own face, found by looking at it
  {
    const boardAt = V(-2.12, 0.95, -1.66), look = V(Math.sin(0.95), 0, Math.cos(0.95))
    ray.set(boardAt.clone().addScaledVector(look, 1.2), look.clone().negate())
    const hit = ray.intersectObjects(clusters.get('rocker')!, true)[0]
    if (hit) {
      const n = hit.face!.normal.clone().transformDirection(hit.object.matrixWorld)
      words.position.copy(hit.point).addScaledVector(n, 0.004)
      words.lookAt(words.position.clone().add(n))
      scene.add(words)
    }
  }

  // ---------------------------------------------------------------- spiders
  const webs: [number, number, number, number, number][] = [[-HALF.x + 0.02, HEIGHT - 0.12, -HALF.z + 0.03, 0.0, 0.62], [HALF.x - 0.03, HEIGHT - 0.12, -HALF.z + 0.04, -PI / 2, 0.55], [0.98, 1.24, -HALF.z + 0.04, 0, 0.34], [HALF.x - 0.05, 2.0, -0.5, -PI / 2 - 0.2, 0.3]]
  for (const [x, y, z, a, s] of webs) { const w = P.web(s); w.position.set(x, y, z); w.rotation.y = a; scene.add(w) }

  // ---------------------------------------------------------------- glass, which shows nothing but the flame
  for (const [id, spread, strength] of [['tea_set_01', 0.1, 6], ['jug_01', 0.12, 5], ['brass_goblets', 0.16, 24], ['Chandelier_01', 0.2, 12], ['brass_candleholders', 0.16, 20]] as const) for (const list of clusters.values()) for (const o of list) if (o.name.startsWith(id)) gleams(o, spread, strength)
  const cups = ([[...stood, 0.086], [tx - 0.4, tz + 0.27, 0.1], [tx + 0.17, tz + 0.47, 0.1], [tx + 0.7, tz + 0.4, 0.1]] as const).map(([x, z, tall]) => tumbler(tall).translate(x, under(x, z, 1.2) + 0.0005, z))
  const domes = hung.map(([o]) => { o.updateMatrixWorld(true); return dome((o.children[0] as any).geometry.parameters.radius * 0.97, 0.014).translate(0, 0, 0.046).applyMatrix4(o.matrixWorld) })
  scene.add(clearly(...cups, ...domes))

  bake(clusters, scene)

  // ---------------------------------------------------------------- what earlier visits left on the floor
  const litter = (s: Spent) => {
    const o = P.husk(s.front)
    o.position.set(...s.p)
    o.position.y = carpetUnder(s.p[0], s.p[2]) + 0.0012
    o.rotation.y = s.r
    settle(o, { dust: 0 })
    o.layers.enable(ROOM)
    scene.add(o)
    return o
  }
  const onRug = (x: number, z: number) => Math.abs(x - tx - 0.1) < 1.5 && Math.abs(z - tz - 0.05) < 1.07
  const carpetUnder = (x: number, z: number) => (onRug(x, z) ? 0.011 : 0)
  for (const s of kept.spent) litter(s)

  const blocks: Block[] = [
    { x: tx, z: tz, w: 2.1, d: 1.3 }, { x: tx - 0.62, z: tz + 0.98, w: 0.36, d: 0.4 }, { x: tx + 0.62, z: tz + 1.12, w: 0.36, d: 0.36 }, { x: tx - 1.5, z: tz + 0.12, w: 0.3, d: 0.3 },
    { x: tx + 1.62, z: tz + 0.35, w: 0.4, d: 0.4 }, { x: 0.15, z: -HALF.z + 0.3, w: 1.66, d: 0.75 }, { x: -1.55, z: -2.12, w: 0.6, d: 0.7 }, { x: -2.12, z: -1.66, w: 0.7, d: 0.6 },
    { x: -2.4, z: 0.05, w: 0.56, d: 1.5 }, { x: -2.46, z: 1.42, w: 0.42, d: 0.62 }, { x: 2.34, z: -1.05, w: 0.6, d: 0.95 }, { x: sx, z: sz, w: 1.4, d: 0.6 },
    { x: cx, z: cz, w: 0.55, d: 0.5 }, { x: cx + 0.82, z: cz - 0.26, w: 0.75, d: 0.75 }, { x: cx - 0.62, z: cz + 0.27, w: 0.3, d: 0.3 }, { x: 2.46, z: cz + 0.8, w: 0.36, d: 0.7 },
    { x: bx, z: bz, w: 1.4, d: 0.85 }, { x: bx - 0.85, z: bz, w: 0.4, d: 0.5 }, { x: 2.34, z: 2.05, w: 0.6, d: 0.74 }, { x: 2.3, z: 2.75, w: 0.45, d: 0.8 },
  ]
  return {
    blocks, glass, start: { x: 0.55, z: 2.05, yaw: 0.2 }, wicks: cake.wicks,
    /** 0 bare boards, 1 rug. */
    floorAt(x: number, z: number) { return onRug(x, z) ? 1 : 0 },
    litter,
  }
}

/** Moves the pieces of a full set to where a game has got to. White starts on -z. */
function play(set: THREE.Object3D, fen: string) {
  const names: Record<string, string> = { r: 'rook', n: 'knight', b: 'bishop', q: 'queen', k: 'king', p: 'pawn' }
  const pool = new Map<string, THREE.Object3D[]>()
  for (const o of [...set.children]) {
    const m = /piece_(\w+?)_(white|black)/.exec(o.name)
    if (!m) continue
    const key = m[1] + m[2]
    pool.set(key, [...(pool.get(key) ?? []), o])
  }
  const used = new Set<THREE.Object3D>()
  fen.split('/').forEach((row, i) => {
    let file = 0
    for (const ch of row) {
      if (/\d/.test(ch)) { file += Number(ch); continue }
      const white = ch === ch.toUpperCase()
      const o = pool.get(names[ch.toLowerCase()] + (white ? 'white' : 'black'))?.find((x) => !used.has(x))
      if (o) { used.add(o); o.position.x = 0.203 - file * 0.058 + r.range(-0.004, 0.004); o.position.z = 0.203 - i * 0.058 + r.range(-0.004, 0.004); o.rotation.y += r.range(-0.3, 0.3) }
      file++
    }
  })
  for (const list of pool.values()) for (const o of list) if (!used.has(o)) o.removeFromParent()
}
