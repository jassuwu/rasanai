import * as THREE from 'three/webgpu'
import {
  Fn, cameraPosition, color, dot, float, fract, max, mix, mx_fractal_noise_float, mx_noise_float, positionLocal, positionWorld, pow, smoothstep, texture, uniform, uv, vec3,
} from 'three/tsl'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { maps, model, surface } from '@core/assets'
import { random } from '@core/feel'
import { library, type BookSpec } from './books.ts'
import { at, kit, turned, worldUV } from './kit.ts'
import { plain } from './matter.ts'
import { BAY, PANE, SUN, WALL, WINDOW, sun } from './sun.ts'

export const LEFT = -5.4
export const END = -15.2
export const BACK = 2.6
export const TOP = 6.7
export const WINDOW_ROW = 4.95
const BAYS = [0.35, -2.75, -5.85, -8.95, -12.05]
const OAK = 1.8

export const TABLES = [
  { x: -0.6, z0: -0.18, z1: -6.2 },
  { x: 2.55, z0: -1.6, z1: -7.4 },
  { x: -3.55, z0: -1.4, z1: -6.9 },
] as const
export const TABLE_W = 1.36
export const TABLE_Y = 0.765

export interface Case { group: THREE.Group; books: BookSpec[]; width: number; height: number; depth: number }

export async function room(scene: THREE.Scene) {
  const rnd = random(12)
  const lib = library()
  const [oakM, floorM, wallM, chairSrc, frame] = await Promise.all([
    maps('oak_veneer_01'), surface('herringbone_parquet', { repeat: 1, roughness: 0.62 }), surface('painted_plaster_wall', { tint: '#cfc4a4', normal: 0.8 }), model('painted_wooden_chair_01'), model('fancy_picture_frame_01'),
  ])

  const oak = (tint: string, rough: number, worn = 0) => {
    const m = new THREE.MeshStandardNodeMaterial()
    const tone = uniform(new THREE.Color(tint)), polish = uniform(rough), use = uniform(worn)
    const grain = texture(oakM.map, uv())
    const fine = texture(oakM.roughnessMap, uv()).g
    const dirt = mx_noise_float(positionWorld.mul(1.7)).mul(0.5).add(0.5)
    const hands = mx_fractal_noise_float(positionWorld.mul(vec3(5.1, 5.1, 2.3)), 3).mul(0.5).add(0.5)
    m.colorNode = pow(grain.rgb, vec3(1.35)).mul(tone).mul(dirt.mul(0.35).add(0.8)).mul(mix(float(1), hands.mul(0.5).add(0.72), use))
    m.roughnessNode = fine.mul(polish).mul(mix(float(1), smoothstep(0.3, 0.7, hands).mul(0.75).add(0.62), use)).clamp(0.12, 1)
    m.normalMap = oakM.normalMap
    m.normalScale.set(0.7, 0.7)
    return m
  }
  const dark = oak('#7d5a3c', 0.62)
  const tableM = oak('#a3957d', 0.5, 1)
  const chairM = oak('#7a5638', 0.55)
  const brass = new THREE.MeshStandardNodeMaterial({ color: '#b98a45', metalness: 1, roughness: 0.3 })
  brass.roughnessNode = mx_fractal_noise_float(positionWorld.mul(40), 2).mul(0.16).add(0.34)
  brass.colorNode = color('#b4853f').mul(mx_noise_float(positionWorld.mul(23)).mul(0.2).add(0.9))

  // --- shell
  {
    const f = new THREE.Mesh(worldUV(new THREE.PlaneGeometry(WALL - LEFT, BACK - END).rotateX(-Math.PI / 2).translate((WALL + LEFT) / 2, 0, (BACK + END) / 2), 3.4), floorM)
    const wear = mx_fractal_noise_float(positionWorld.mul(vec3(0.8, 1, 0.5)), 3).mul(0.5).add(0.5)
    const base = floorM.roughnessMap!
    // any smoother and the daylight panel shows in it with a torn edge
    floorM.roughnessNode = texture(base, uv()).g.mul(mix(float(0.3), float(0.5), wear)).add(0.38)
    floorM.colorNode = texture(floorM.map!, uv()).rgb.mul(vec3(0.78, 0.6, 0.45)).mul(wear.mul(0.3).add(0.72))
    f.receiveShadow = true
    scene.add(f)

    // the wall with the windows in it
    const shape = new THREE.Shape([new THREE.Vector2(-BACK, 0), new THREE.Vector2(-END, 0), new THREE.Vector2(-END, TOP), new THREE.Vector2(-BACK, TOP)])
    for (const z of BAYS) shape.holes.push(arch(-z, WINDOW.half + 0.07, WINDOW.sill - 0.07, WINDOW.spring, new THREE.Path()))
    const wall = new THREE.ExtrudeGeometry(shape, { depth: 0.42, bevelEnabled: true, bevelSize: 0.015, bevelThickness: 0.015, bevelSegments: 2, curveSegments: 28 })
    wall.rotateY(Math.PI / 2).translate(WALL, 0, 0)
    const plain = (w: number, x: number, z: number, ry: number) => new THREE.PlaneGeometry(w, TOP).rotateY(ry).translate(x, TOP / 2, z).toNonIndexed()
    const strip = (g: THREE.BufferGeometry) => { for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(k)) g.deleteAttribute(k); return g }
    const walls = new THREE.Mesh(worldUV(mergeGeometries([
      strip(wall.index ? wall.toNonIndexed() : wall), plain(WALL - LEFT, (WALL + LEFT) / 2, END, 0), plain(BACK - END, LEFT, (BACK + END) / 2, Math.PI / 2), plain(WALL - LEFT, (WALL + LEFT) / 2, BACK, Math.PI),
      new THREE.PlaneGeometry(WALL - LEFT, BACK - END).rotateX(Math.PI / 2).translate((WALL + LEFT) / 2, TOP, (BACK + END) / 2).toNonIndexed(),
    ])!, 2), wallM)
    // a hundred years of radiators and candle smoke, heavier near the ceiling
    const soot = mx_fractal_noise_float(positionWorld.mul(vec3(0.5, 0.35, 0.5)), 3).mul(0.5).add(0.5)
    wallM.colorNode = texture(wallM.map!, uv()).rgb.mul(color('#d8caa2')).mul(mix(float(1), float(0.62), smoothstep(0.25, 0.85, soot.mul(positionWorld.y.div(TOP).add(0.35)))))
    walls.receiveShadow = true
    scene.add(walls)
  }

  // --- woodwork that never moves
  const w = kit(3, OAK)
  const mid = (WALL + LEFT) / 2, wide = WALL - LEFT, long = BACK - END, zmid = (BACK + END) / 2
  for (const z of [1.9, -1.2, -4.3, -7.4, -10.5, -13.6]) {
    w.board(wide, 0.36, 0.3, mid, TOP - 0.18, z, { bevel: 0.03 })
    for (const x of [LEFT + 0.16, WALL - 0.16]) {
      w.board(0.3, 0.5, 0.24, x, TOP - 0.6, z, { bevel: 0.04 })
      w.board(0.16, 0.24, 0.18, x + (x < 0 ? -0.04 : 0.04), TOP - 0.95, z, { bevel: 0.04 })
    }
  }
  for (const x of [LEFT + 0.1, -3.6, -1.9, -0.2, 1.5, 3.2, WALL - 0.1]) w.board(0.15, 0.2, long, x, TOP - 0.1, zmid, { bevel: 0.02 })
  for (const x of [LEFT + 0.05, WALL - 0.05]) { w.board(0.12, 0.13, long, x, TOP - 0.42, zmid, { bevel: 0.03 }); w.board(0.07, 0.08, long, x, TOP - 0.52, zmid, { bevel: 0.02 }) }
  w.board(wide, 0.16, 0.12, mid, TOP - 0.42, END + 0.06, { bevel: 0.03 })

  // window joinery: frame, mullion, transom, thin bars, deep sill
  for (const z of BAYS) {
    const H = WINDOW.spring - WINDOW.sill
    w.board(0.09, 0.05, WINDOW.half * 2 + 0.36, WALL - 0.02, WINDOW.sill - 0.09, z, { bevel: 0.012 })
    w.board(0.4, 0.04, WINDOW.half * 2 + 0.1, WALL + 0.2, WINDOW.sill - 0.05, z)
    w.board(0.07, H + 0.8, 0.07, PANE, WINDOW.sill + (H + 0.8) / 2, z, { bevel: 0.012 })
    w.board(0.08, 0.09, WINDOW.half * 2, PANE, WINDOW.spring, z, { bevel: 0.014 })
    for (const s of [-1, 1]) {
      w.board(0.07, H, 0.06, PANE, WINDOW.sill + H / 2, z + s * (WINDOW.half + 0.02), { bevel: 0.01 })
      w.board(0.035, H, 0.026, PANE, WINDOW.sill + H / 2, z + s * 0.43, { bevel: 0.006 })
    }
    w.board(0.07, 0.07, WINDOW.half * 2, PANE, WINDOW.sill + 0.02, z, { bevel: 0.01 })
    for (let y = WINDOW.sill + 0.55; y < WINDOW.spring - 0.2; y += 0.55) w.board(0.035, 0.026, WINDOW.half * 2, PANE, y, z, { bevel: 0.006 })
    const ring = new THREE.TorusGeometry(WINDOW.half + 0.02, 0.036, 8, 36, Math.PI).rotateY(Math.PI / 2)
    w.add(ring, at(PANE, WINDOW.spring, z))
    w.add(new THREE.TorusGeometry(0.42, 0.016, 6, 28, Math.PI).rotateY(Math.PI / 2), at(PANE, WINDOW.spring, z))
    for (const a of [0.25, 0.75]) w.board(0.03, 0.46, 0.026, PANE, WINDOW.spring + Math.sin(a * Math.PI) * 0.63, z + Math.cos(a * Math.PI) * 0.63, { turn: new THREE.Euler(Math.PI / 2 - a * Math.PI, 0, 0), bevel: 0.006 })
  }

  // --- cases
  const books: BookSpec[] = []
  /** Front faces +z, left end at x=0, floor at y=0. */
  function bookcase(into: ReturnType<typeof kit>, list: BookSpec[], where: THREE.Matrix4, width: number, height: number, o: { depth?: number; bays?: number; rows?: number; crown?: boolean; full?: number } = {}) {
    const depth = o.depth ?? 0.3
    const bays = o.bays ?? Math.max(1, Math.round(width / 0.98))
    const bw = width / bays
    const plinth = 0.12, crown = o.crown === false ? 0.03 : 0.2
    const rows = o.rows ?? Math.round((height - plinth - crown) / 0.315)
    const rh = (height - plinth - crown) / rows
    into.push(where)
    into.board(width, plinth, depth - 0.03, width / 2, plinth / 2, -depth / 2 - 0.01)
    into.board(width, height - plinth, 0.014, width / 2, plinth + (height - plinth) / 2, -depth + 0.007, { tone: 0.6 })
    for (let i = 0; i <= bays; i++) into.board(0.036, height - plinth, depth, Math.min(width - 0.018, Math.max(0.018, i * bw)), plinth + (height - plinth) / 2, -depth / 2, { bevel: 0.005 })
    for (let r = 0; r <= rows; r++) for (let b = 0; b < bays; b++) into.board(bw - 0.036, 0.024, depth - 0.02, (b + 0.5) * bw, plinth + r * rh + (r === rows ? -0.012 : 0.012), -depth / 2 - 0.008, { bevel: 0.004 })
    if (o.crown !== false) {
      into.board(width + 0.02, crown * 0.5, depth + 0.02, width / 2, height - crown * 0.68, -depth / 2 + 0.01, { bevel: 0.006 })
      into.board(width + 0.07, 0.035, depth + 0.07, width / 2, height - crown * 0.36, -depth / 2 + 0.035, { bevel: 0.012 })
      into.board(width + 0.13, 0.045, depth + 0.12, width / 2, height - 0.0225, -depth / 2 + 0.06, { bevel: 0.016 })
    } else into.board(width + 0.03, 0.03, depth + 0.02, width / 2, height, -depth / 2 + 0.005, { bevel: 0.006 })
    into.pop()
    for (let r = 0; r < rows; r++) for (let b = 0; b < bays; b++)
      lib.shelf(list, where.clone().multiply(at(b * bw + 0.02, plinth + r * rh + 0.0245, -0.035)), bw - 0.04, rh - 0.03, o.full ?? (r === rows - 1 ? 0.84 : 0.95))
  }
  // under the windows, along the far wall either side of the door, and all of the left wall
  bookcase(w, books, at(WALL - 0.34, 0, END + 0.3, -Math.PI / 2), -END - 0.3 + 1.5, 2.45, { depth: 0.32 })
  bookcase(w, books, at(LEFT + 0.34, 0, 1.6, Math.PI / 2), 1.6 - END - 0.3, 4.2, { depth: 0.32 })
  bookcase(w, books, at(LEFT + 0.3, 0, END + 0.34), 3.6, 3.9, { depth: 0.32 })
  bookcase(w, books, at(1.3, 0, END + 0.34), 3.4, 3.9, { depth: 0.32 })
  // freestanding stacks on the left, end on
  for (const z of [-11.2]) bookcase(w, books, at(LEFT + 0.55, 0, z), 1.5, 2.25, { depth: 0.36 })
  bookcase(w, books, at(2.6, 0, -10.2, 0), 1.95, 1.35, { depth: 0.34, crown: false })

  // the one that will think about it
  const loose = new THREE.Group()
  const looseBooks: BookSpec[] = []
  const lk = kit(9, OAK)
  bookcase(lk, looseBooks, at(-0.75, 0, 0), 1.5, 2.35, { depth: 0.36, bays: 2, full: 0.97 })
  const looseCase = lk.mesh(oak('#74502f', 0.62))
  loose.add(looseCase)
  loose.position.set(-2.55, 0, -9.3)
  loose.rotation.y = Math.PI / 2 - 0.12
  scene.add(loose)

  // ladder on its rail
  {
    const rail = new THREE.CylinderGeometry(0.014, 0.014, 14, 10).rotateX(Math.PI / 2)
    const r = new THREE.Mesh(rail, brass); r.position.set(LEFT + 0.42, 3.62, -6); r.receiveShadow = true; scene.add(r)
    const tilt = 0.2
    w.push(new THREE.Matrix4().compose(new THREE.Vector3(LEFT + 1.12, 0.02, -8.3), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0, tilt)), new THREE.Vector3(1, 1, 1)))
    for (const s of [-1, 1]) w.board(0.07, 3.75, 0.03, 0, 1.87, s * 0.21, { bevel: 0.007, tone: 1.2 })
    for (let i = 0; i < 11; i++) w.board(0.09, 0.024, 0.4, 0, 0.3 + i * 0.32, 0, { bevel: 0.005, tone: 1.25, turn: new THREE.Euler(0, 0, -tilt) })
    w.pop()
  }

  // door in the end wall
  {
    const dx = 0.12
    for (const s of [-1, 1]) {
      w.board(0.78, 2.5, 0.06, dx + s * 0.4, 1.25, END + 0.06, { bevel: 0.006 })
      for (const [y, h] of [[0.52, 0.62], [1.3, 0.6], [2.02, 0.56]]) { w.board(0.54, h, 0.03, dx + s * 0.4, y, END + 0.095, { bevel: 0.014, tone: 1.12 }) }
      w.board(0.16, 2.78, 0.14, dx + s * 0.9, 1.39, END + 0.07, { bevel: 0.02 })
      const knob = new THREE.Mesh(turned([[0, 0.07], [0.02, 0.066], [0.03, 0.045], [0.022, 0.022], [0.011, 0.014], [0.026, 0]]).rotateX(Math.PI / 2), brass)
      knob.position.set(dx + s * 0.075, 1.08, END + 0.1); knob.receiveShadow = true; scene.add(knob)
    }
    w.board(2.1, 0.22, 0.16, dx, 2.86, END + 0.08, { bevel: 0.03 }); w.board(2.3, 0.06, 0.24, dx, 3.0, END + 0.1, { bevel: 0.02 })
  }

  // --- tables
  const t = kit(21, OAK)
  const legs = turned([[0.052, 0.0], [0.055, 0.05], [0.036, 0.085], [0.03, 0.12], [0.044, 0.2], [0.05, 0.3], [0.041, 0.42], [0.032, 0.5], [0.05, 0.53], [0.036, 0.56], [0.055, 0.585]], 24, 4)
  for (const T of TABLES) {
    const len = T.z0 - T.z1, cz = (T.z0 + T.z1) / 2
    const boards = 6, bw = TABLE_W / boards
    for (let i = 0; i < boards; i++) t.board(bw, 0.042, len - 0.24, T.x - TABLE_W / 2 + (i + 0.5) * bw, TABLE_Y - 0.021, cz, { bevel: 0 })
    for (const z of [T.z0 - 0.06, T.z1 + 0.06]) t.board(TABLE_W + 0.004, 0.043, 0.118, T.x, TABLE_Y - 0.0212, z, { bevel: 0.007 })
    for (const s of [-1, 1]) t.board(0.028, 0.11, len - 0.3, T.x + s * (TABLE_W / 2 - 0.1), TABLE_Y - 0.1, cz)
    for (const z of [T.z0 - 0.15, T.z1 + 0.15]) t.board(TABLE_W - 0.2, 0.11, 0.028, T.x, TABLE_Y - 0.1, z)
    const n = 4
    for (let i = 0; i < n; i++) for (const s of [-1, 1]) {
      const z = T.z0 - 0.18 - (i / (n - 1)) * (len - 0.36), x = T.x + s * (TABLE_W / 2 - 0.12)
      t.add(legs, at(x, 0, z))
      t.board(0.1, 0.14, 0.1, x, 0.652, z, { bevel: 0.008 })
    }
    for (const s of [-1, 1]) t.board(0.05, 0.05, len - 0.36, T.x + s * (TABLE_W / 2 - 0.12), 0.15, cz, { bevel: 0.01 })
  }
  // the librarian's desk, on a low step so that nobody forgets
  {
    const x = 0.1, z = -12.4
    w.board(3.1, 0.16, 1.7, x, 0.08, z - 0.25, { bevel: 0.012 })
    w.board(2.3, 0.05, 0.74, x, 1.12, z, { bevel: 0.012, tone: 1.15 })
    w.board(2.16, 0.94, 0.05, x, 0.63, z + 0.3, { bevel: 0.006 })
    for (const s of [-1, 0, 1]) w.board(0.6, 0.66, 0.03, x + s * 0.7, 0.62, z + 0.335, { bevel: 0.016, tone: 1.1 })
    for (const s of [-1, 1]) w.board(0.05, 0.94, 0.62, x + s * 1.08, 0.63, z, { bevel: 0.006 })
    w.board(2.36, 0.16, 0.06, x, 1.22, z + 0.33, { bevel: 0.016, tone: 1.1 })
  }
  const wood = w.mesh(dark), tables = t.mesh(tableM)
  // The window mask already stands for the walls, so joinery in the map would shadow everything twice.
  wood.castShadow = false
  scene.add(wood, tables)

  // --- daylight outside
  outside(scene)
  const blind = blinds(scene, BAYS.filter((z) => z !== WINDOW.z))

  // --- chairs
  const chairGeo: THREE.BufferGeometry[] = []
  chairSrc.updateMatrixWorld(true)
  chairSrc.traverse((o) => {
    const m = o as THREE.Mesh
    if (!m.isMesh) return
    const g = m.geometry.clone().applyMatrix4(m.matrixWorld)
    for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(k)) g.deleteAttribute(k)
    chairGeo.push(plainArrays(g))
  })
  const chairG = mergeGeometries(chairGeo)!
  const seats: { x: number; z: number; ry: number; taken?: boolean }[] = []
  for (const T of TABLES) for (const s of [-1, 1]) for (let z = T.z0 - 0.9; z > T.z1 + 0.4; z -= 1.02) seats.push({ x: T.x + s * (TABLE_W / 2 + 0.2), z, ry: s < 0 ? Math.PI / 2 : -Math.PI / 2 })
  const row = kit(5, OAK)
  for (const c of seats) row.add(chairG, at(c.x + (c.ry > 0 ? -1 : 1) * rnd.range(-0.02, 0.16), 0, c.z, c.ry + rnd.range(-0.09, 0.09)), rnd.range(0.9, 1.1))
  scene.add(row.mesh(chairM))

  // --- pictures in the gaps above the cases
  let picture: THREE.Material | undefined
  for (const [x, y, s, r] of [[-3.7, 4.95, 2.1, 0.012], [3.1, 4.95, 1.9, -0.02]] as const) {
    const f = frame.clone(); f.scale.setScalar(s); f.position.set(x, y - 0.23 * s, END + 0.05); f.rotation.z = r; f.traverse((o) => { const m = o as THREE.Mesh; if (!m.isMesh) return; m.geometry = plainArrays(m.geometry); m.castShadow = false; m.receiveShadow = true; const was = m.material as THREE.MeshStandardMaterial; m.material = /canvas/.test(was.name) ? (picture ??= plain({ map: was.map!, rough: 0.45 })) : brass }); scene.add(f)
  }

  const wallBooks = lib.mesh(books)
  scene.add(wallBooks)
  return { lib, brass, dark, tableM, seats, books, wallBooks, wood, tables, loose, looseCase, looseBooks, oak, blind }
}

function plainArrays(g: THREE.BufferGeometry) {
  for (const [name, a] of Object.entries(g.attributes) as [string, THREE.BufferAttribute][]) {
    const out = new Float32Array(a.count * a.itemSize)
    for (let i = 0; i < a.count; i++) for (let k = 0; k < a.itemSize; k++) out[i * a.itemSize + k] = a.getComponent(i, k)
    g.setAttribute(name, new THREE.BufferAttribute(out, a.itemSize))
  }
  const { position, normal, uv } = g.attributes
  g.attributes = { position, normal, uv }
  return g
}

function arch<T extends THREE.Path>(x: number, half: number, sill: number, spring: number, p: T): T {
  p.moveTo(x - half, sill); p.lineTo(x + half, sill); p.lineTo(x + half, spring)
  p.absarc(x, spring, half, 0, Math.PI, false)
  p.lineTo(x - half, sill)
  return p
}

/** A pale winter sky, too bright to look at, with a bare plane tree in the way of it. */
function outside(scene: THREE.Scene) {
  const c = document.createElement('canvas')
  c.width = c.height = 512
  const x = c.getContext('2d')!
  const rnd = random(8)
  x.fillStyle = '#fff'; x.fillRect(0, 0, 512, 512)
  x.filter = 'blur(2.2px)'
  x.lineCap = 'round'
  const limb = (px: number, py: number, a: number, l: number, w: number) => {
    if (w < 0.7) return
    const nx = px + Math.cos(a) * l, ny = py + Math.sin(a) * l
    x.strokeStyle = `rgba(60,48,40,${Math.min(0.85, 0.3 + w * 0.08)})`; x.lineWidth = w
    x.beginPath(); x.moveTo(px, py); x.quadraticCurveTo((px + nx) / 2 + rnd.range(-8, 8), (py + ny) / 2 + rnd.range(-8, 8), nx, ny); x.stroke()
    limb(nx, ny, a + rnd.range(-0.5, 0.35), l * rnd.range(0.72, 0.9), w * 0.72)
    if (rnd.chance(0.8)) limb(nx, ny, a + rnd.range(0.2, 0.9) * (rnd.chance(0.5) ? 1 : -1), l * rnd.range(0.55, 0.8), w * 0.5)
  }
  limb(90, 540, -1.35, 110, 17); limb(470, 540, -1.8, 90, 11)
  const map = new THREE.CanvasTexture(c)
  const m = new THREE.MeshBasicNodeMaterial()
  m.colorNode = Fn(() => {
    const v = positionWorld.sub(cameraPosition).normalize()
    const s = dot(v, vec3(SUN.x, SUN.y, SUN.z))
    const h = uv().y
    const sky = mix(vec3(1.0, 0.84, 0.62), vec3(0.82, 0.9, 1.0), smoothstep(0.1, 0.9, h))
    const tree = texture(map, uv()).r
    const halo = pow(max(s, 0), 60).mul(5).add(pow(max(s, 0), 900).mul(26)).add(smoothstep(0.99994, 0.99998, s).mul(900))
    return sky.mul(5.2).mul(tree).add(vec3(1, 0.86, 0.6).mul(halo).mul(tree.mul(0.7).add(0.3))).mul(sun.power.div(26))
  })()
  const sky = new THREE.Mesh(new THREE.PlaneGeometry(7, 6.4).rotateY(-Math.PI / 2), m)
  sky.position.set(PANE + 1.6, 4.4, WINDOW.z - 1.2)
  // the same tree again, for whoever sees past the next blind
  const more = new THREE.Mesh(sky.geometry, m)
  more.position.copy(sky.position); more.position.x += 0.05; more.position.z -= BAY
  scene.add(sky, more)
  // the glass keeps a century of dust in its corners
  const glass = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false })
  glass.colorNode = vec3(0.9, 0.85, 0.7).mul(1.4).mul(sun.power.div(26))
  glass.opacityNode = mx_fractal_noise_float(positionWorld.mul(vec3(1, 2.2, 3.1)), 4).mul(0.5).add(0.5).pow(2).mul(0.16)
  const g = new THREE.Mesh(new THREE.ShapeGeometry(arch(0, WINDOW.half, WINDOW.sill, WINDOW.spring, new THREE.Shape()), 24).rotateY(-Math.PI / 2), glass)
  g.position.set(PANE + 0.01, 0, WINDOW.z)
  const g2 = new THREE.Mesh(g.geometry, glass); g2.position.copy(g.position); g2.position.z -= BAY
  scene.add(g, g2)
}

/** Holland blinds with the sun behind them: the bars outside print on the cloth. */
function blinds(scene: THREE.Scene, bays: number[]) {
  const m = new THREE.MeshBasicNodeMaterial()
  const p = positionLocal
  const y = p.y.sub(WINDOW.sill), z = p.z
  const soft = (d: any, w: number, s: number) => float(1).sub(smoothstep(w, w + s, d.abs()))
  const uprights = max(soft(z.add(0.05), 0.02, 0.07), soft(z.abs().sub(0.43).add(0.02), 0.004, 0.05))
  const rails = max(soft(fract(y.div(0.55).add(0.45)).sub(0.5).mul(0.55), 0.004, 0.045), soft(p.y.sub(WINDOW.spring).add(0.05), 0.03, 0.06))
  const bars = max(uprights, rails)
  const weave = mx_noise_float(positionWorld.mul(vec3(1, 260, 90))).mul(0.05).add(1)
  const folds = mx_noise_float(vec3(z.mul(7), y.mul(0.35), positionWorld.z)).mul(0.13).add(1)
  const stain = mx_fractal_noise_float(positionWorld.mul(1.4), 3).mul(0.16).add(0.95)
  const lift = smoothstep(-0.2, 2.6, y).mul(0.6).add(0.55)
  m.colorNode = vec3(1.0, 0.66, 0.3).mul(0.86).mul(lift).mul(float(1).sub(bars.mul(0.42))).mul(weave).mul(folds).mul(stain).mul(sun.power.div(26))
  const g = new THREE.ShapeGeometry(arch(0, WINDOW.half + 0.03, WINDOW.sill, WINDOW.spring, new THREE.Shape()), 24).rotateY(-Math.PI / 2)
  let loose!: THREE.Mesh
  for (const b of bays) { const s = new THREE.Mesh(g, m); s.position.set(PANE - 0.09, 0, b); scene.add(s); if (Math.abs(b - WINDOW.z + BAY) < 0.01) loose = s }
  const top = WINDOW.spring + WINDOW.half
  /** 0 drawn, 1 gone up into its roller */
  return (k: number) => { loose.scale.y = 1 - k * 0.97; loose.position.y = top * k * 0.97 }
}
