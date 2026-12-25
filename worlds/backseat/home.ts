import * as THREE from 'three/webgpu'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { uniform } from 'three/tsl'
import { model } from '@core/assets'
import { random } from '@core/feel'
import { cloth } from './cloth.ts'
import { both, colours } from './cloths.ts'
import { bulbs, PLAN, type Bulb } from './plan.ts'
import { snapshot } from './snapshot.ts'
import { dress, plain, put as made, shining, type Dressed, type Stuff } from './stuff.ts'

export { bulbs, PLAN, roomLight, type Bulb } from './plan.ts'

/** Spread over the whole picture. */
const whole = (u: THREE.BufferAttribute | THREE.InterleavedBufferAttribute) => {
  let a = 1e9, b = -1e9, c = 1e9, d = -1e9
  for (let i = 0; i < u.count; i++) { a = Math.min(a, u.getX(i)); b = Math.max(b, u.getX(i)); c = Math.min(c, u.getY(i)); d = Math.max(d, u.getY(i)) }
  for (let i = 0; i < u.count; i++) u.setXY(i, (u.getX(i) - a) / (b - a), (u.getY(i) - c) / (d - c))
}
const smoothTo = (v: number) => Math.min(1, v * 4)

export async function home(scene: THREE.Scene, blanketMeshes: THREE.Mesh[], coat: Dressed) {
  const g = new THREE.Group()
  g.visible = false
  scene.add(g)
  const r = random('home')
  const P = PLAN
  const [plaster, terrazzo, wood, cement, slabs, linen] = await Promise.all([both('plaster'), colours('terrazzo'), both('wood'), both('cement'), both('slabs'), both('linen')])
  // The same material for all of it. Paint is in the corners of the geometry; these are the things paint is on.
  const thing = (s: Stuff): Dressed => dress({ spec: 0.4, lit: 2.2, ...s })
  const wall = (color: string, gain: number, bias: number, spots: number, age: number, bump = 0.6, bumps = 2): Dressed => thing({ color, map: plaster.map, tile: 2, gain, bias, spots, age, normal: plaster.normalMap, bumps, bump, rough: 0.86, grain: 0.3, foot: color === '#ffffff' ? P.floor : undefined })
  const sheets = (color: string, gain: number, bias: number): Dressed => thing({ color, map: linen.map, tile: 0.27, gain, bias, rough: 0.95, normal: linen.normalMap, bump: 0.6, spec: 0.2 })
  const mat = {
    hall: wall('#ffffff', 0.75, 0.55, 1.7, 0.12, 0.55),
    stairs: wall('#d9d0b4', 0.75, 0.55, 1.7, 0.12),
    room: wall('#a9bccb', 0.75, 0.55, 1.3, 0.12),
    outside: wall('#cdbb92', 0.8, 0.5, 0.9, 0.25, 1, 1.4),
    white: thing({ color: '#dcd8cc', spots: 1.1, age: 0.08, rough: 0.9 }),
    floor: thing({ color: '#f9eee3', map: terrazzo, tile: 1.6, colour: 1, rough: 0.3, grain: 0.3, spec: 0.6 }),
    tread: thing({ color: '#f7a898', map: cement.map, tile: 1.4, colour: 1, rough: 0.48, grain: 0.4, normal: cement.normalMap, bump: 0.6, spec: 0.6 }),
    yard: thing({ color: '#ffffff', map: slabs.map, tile: 1.8, colour: 1, rough: 0.86, normal: slabs.normalMap }),
    wood: thing({ color: '#ffe9ce', map: wood.map, tile: 0.8, colour: 0.28, gain: 1, bias: 0.012, rough: 0.5, grain: 0.6, normal: wood.normalMap, bumps: 1.3, bump: 0.8, spec: 0.6 }),
    paint: thing({ color: '#ffffff', spots: 6, age: 0.12, rough: 0.5, spec: 0.5 }),
    iron: thing({ color: '#ffffff', rough: 0.55, spec: 0.6 }),
    sheet: sheets('#c9d2df', 0.5, 0.7),
    curtain: sheets('#7d5a6e', 0.7, 0.6),
  }
  // Not all at once: somebody is looking at the title, or out of a car window.
  let since = performance.now()
  const breathe = async () => { if (performance.now() - since > 5) { await new Promise((f) => setTimeout(f, 12)); since = performance.now() } }

  type Batch = keyof typeof mat
  const geos = new Map<Batch, THREE.BufferGeometry[]>()
  const push = (m: Batch, geo: THREE.BufferGeometry, c = '#ffffff') => {
    const G = geo
    if (!G.index) G.setIndex(Array.from({ length: G.attributes.position.count }, (_, i) => i))
    const n = G.attributes.position.count, col = new THREE.Color(c), a = new Float32Array(n * 3)
    for (let i = 0; i < n; i++) { a[i * 3] = col.r; a[i * 3 + 1] = col.g; a[i * 3 + 2] = col.b }
    G.setAttribute('color', new THREE.BufferAttribute(a, 3))
    for (const k of Object.keys(G.attributes)) if (!['position', 'normal', 'uv', 'color'].includes(k)) G.deleteAttribute(k)
    if (!geos.has(m)) geos.set(m, [])
    geos.get(m)!.push(G)
  }
  /** From corner to corner, uv in metres, edges taken off by a few millimetres. */
  const block = (m: Batch, x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, o: { c?: string; b?: number; rot?: (g: THREE.BufferGeometry) => void } = {}) => {
    const w = Math.abs(x1 - x0), h = Math.abs(y1 - y0), d = Math.abs(z1 - z0), b = Math.min(o.b ?? 0.006, w / 2.1, h / 2.1, d / 2.1)
    const s = new THREE.Shape(); s.moveTo(-w / 2 + b, -h / 2 + b); s.lineTo(w / 2 - b, -h / 2 + b); s.lineTo(w / 2 - b, h / 2 - b); s.lineTo(-w / 2 + b, h / 2 - b); s.closePath()
    const geo = new THREE.ExtrudeGeometry(s, { depth: d - b * 2, bevelEnabled: b > 0, bevelSize: b, bevelThickness: b, bevelSegments: 2, curveSegments: 2 })
    geo.translate((x0 + x1) / 2, (y0 + y1) / 2, Math.min(z0, z1) + b)
    const p = geo.attributes.position, n = geo.attributes.normal, u = geo.attributes.uv
    for (let i = 0; i < p.count; i++) { const ax = Math.abs(n.getX(i)), ay = Math.abs(n.getY(i)), az = Math.abs(n.getZ(i)); if (ax >= ay && ax >= az) u.setXY(i, p.getZ(i), p.getY(i)); else if (ay >= az) u.setXY(i, p.getX(i), p.getZ(i)); else u.setXY(i, p.getX(i), p.getY(i)) }
    o.rot?.(geo)
    push(m, geo, o.c)
  }
  /** Oil paint to the height of a hand, distemper above, and a thin line between them that somebody ruled carefully. */
  const painted = (x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, o: { b?: number } = {}) => {
    const a = P.floor + 1.12, b = a + 0.02
    if (y0 < a) block('hall', x0, x1, y0, a, z0, z1, { ...o, c: '#6f9b8d' })
    if (y0 < b) block('hall', x0, x1, a, b, z0, z1, { b: 0, c: '#5b2f24' })
    block('hall', x0, x1, Math.max(b, y0), y1, z0, z1, { ...o, c: '#d9d0b4' })
  }
  const pipe = (m: Batch, pts: number[][], rad: number, c = '#ffffff', sides = 8) => push(m, new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map((q) => new THREE.Vector3(...(q as [number, number, number]))), false, 'catmullrom', 0.1), (pts.length - 1) * 6, rad, sides), c)

  const F = P.floor, U = P.upper, L = P.landing
  // --- pavement, wall, gate, yard
  block('yard', P.kerb, P.wall - 0.2, -0.6, P.yard, -9, 9, { b: 0.02 })
  block('yard', P.wall - 0.2, P.porch + 0.02, -0.6, P.yard - 0.004, -9, 9)
  for (const s of [-1, 1]) {
    block('outside', P.wall - 0.2, P.wall, P.yard - 0.1, 1.25, s * 0.9, s * 9); block('outside', P.wall - 0.24, P.wall + 0.04, 1.25, 1.31, s * 0.9, s * 9, { b: 0.012 })
    block('outside', P.wall - 0.28, P.wall + 0.08, P.yard - 0.1, 1.5, s * 0.72, s * 1.1, { b: 0.012 }); block('outside', P.wall - 0.33, P.wall + 0.13, 1.5, 1.57, s * 0.67, s * 1.15, { b: 0.014 })
    // Gate leaves, pushed back against the wall
    for (let q = 0; q <= 7; q++) pipe('iron', [[P.wall - 0.3 - q * 0.095, P.yard + 0.08, s * 0.76], [P.wall - 0.3 - q * 0.095, 1.05 + 0.1 * Math.sin((q / 7) * Math.PI), s * 0.76]], 0.008, '#3d5a52', 6)
    for (const y of [P.yard + 0.12, 0.5, 1.0]) pipe('iron', [[P.wall - 0.28, y, s * 0.76], [P.wall - 0.98, y, s * 0.76]], 0.012, '#3d5a52', 6)
  }
  // --- porch: two steps, slab, posts
  block('tread', P.porch, P.front + 0.02, -0.5, F, -1.7, 1.7, { b: 0.012 }); block('tread', P.porch + 0.3, P.porch - 0.02, -0.5, F - 0.2, -1.5, 1.5, { b: 0.012 })
  block('white', P.porch + 0.35, P.front, 2.72, 2.88, -2.0, 2.0, { b: 0.012 })
  for (const s of [-1, 1]) { block('outside', P.porch - 0.02, P.porch - 0.2, F, 2.72, s * 1.5, s * 1.68, { b: 0.015 }) }
  await breathe()
  // --- the front, with a hole for the door, and up to the roof
  const H = 6.2
  block('outside', P.front, P.front - 0.2, -0.5, H, 0.5, 6); block('outside', P.front, P.front - 0.2, -0.5, H, -6, -0.5); block('outside', P.front, P.front - 0.2, F + 2.12, H, -0.5, 0.5)
  block('white', P.front + 0.5, P.front - 0.2, H - 0.1, H + 0.06, -6, 6); block('outside', P.front + 0.05, P.front - 0.1, H, H + 0.8, -6, 6)
  for (const s of [-1, 1]) block('wood', P.front + 0.02, P.front - 0.22, F, F + 2.12, s * 0.44, s * 0.51)
  block('wood', P.front + 0.02, P.front - 0.22, F + 2.06, F + 2.14, -0.51, 0.51); block('tread', P.front + 0.03, P.front - 0.23, F - 0.01, F + 0.025, -0.5, 0.5)
  // Windows either side, barred, somebody's lamp behind one
  const curtained = (() => {
    const c = document.createElement('canvas'); c.width = c.height = 256
    const x = c.getContext('2d')!, q = x.createRadialGradient(170, 150, 8, 150, 140, 190)
    q.addColorStop(0, '#ffd9a0'); q.addColorStop(0.35, '#e09a55'); q.addColorStop(1, '#6b3a1c'); x.fillStyle = q; x.fillRect(0, 0, 256, 256)
    for (let i = 0; i < 40; i++) { x.fillStyle = i % 2 ? 'rgba(40,14,4,.22)' : 'rgba(255,220,160,.1)'; x.fillRect(i * 6.4 + r.range(-2, 2), 0, r.range(2, 6), 256) }
    x.fillStyle = 'rgba(30,12,6,.6)'; x.beginPath(); x.ellipse(70, 262, 44, 60, 0, 0, 7); x.fill(); x.fillRect(66, 150, 5, 60)
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t
  })()
  const lit = new THREE.Vector3(0.8, 0.8, 0.8), dim = new THREE.Vector3(0.012, 0.014, 0.02)
  for (const [z, y, on] of [[2.6, 1.5, true], [-2.6, 1.5, false], [1.6, 4.5, false], [-1.6, 4.5, false]] as const) {
    const pane = shining(new THREE.PlaneGeometry(1.2, 1.2), cloth.shine, () => (on ? lit : dim), on ? curtained : undefined); pane.position.set(P.front + 0.004, y, z); pane.rotation.y = Math.PI / 2; g.add(pane)
    for (let q = 0; q <= 8; q++) pipe('iron', [[P.front + 0.05, y - 0.6, z - 0.6 + q * 0.15], [P.front + 0.05, y + 0.6, z - 0.6 + q * 0.15]], 0.006, '#2d2a28', 5)
    for (const s of [-1, 1]) { block('wood', P.front + 0.05, P.front - 0.02, y - 0.65, y + 0.65, z + s * 0.6, z + s * 0.67); block('wood', P.front + 0.05, P.front - 0.02, y + s * 0.6, y + s * 0.67, z - 0.67, z + 0.67) }
    block('white', P.front + 0.55, P.front, y + 0.74, y + 0.81, z - 0.85, z + 0.85)
  }
  await breathe()
  // --- hall
  const T = 0.12, HX = P.front - 0.2
  block('floor', P.front - 0.02, P.stairs - 0.05, F - 0.1, F, -1.0, 1.0, { b: 0 })
  for (const s of [-1, 1]) {
    painted(HX, P.stairs, F, F + 2.75, s * 0.95, s * (0.95 + T), { b: 0 })
    painted(HX + 0.02, HX - 0.004, F, F + 2.75, s * 0.5, s * 0.95, { b: 0 }) // inside of the front wall
    block('tread', HX, P.stairs, F, F + 0.1, s * 0.93, s * 0.96)
    // the wall narrows to the stairs
    painted(P.stairs + 0.001, P.stairs - T, F, F + 2.75, s * 0.56, s * 1.0, { b: 0.008 })
    block('stairs', P.stairs - T + 0.01, L - 0.02, F - 0.2, U + 2.65, s * 0.56, s * (0.56 + T), { b: 0 })
  }
  painted(HX + 0.02, HX - 0.004, F + 2.12, F + 2.75, -0.5, 0.5, { b: 0 })
  block('white', P.front, P.stairs - 0.6, F + 2.75, F + 2.87, -1.1, 1.1, { b: 0 })
  block('stairs', P.stairs - 0.6, P.stairs - 0.72, F + 2.75, U + 2.65, -0.7, 0.7, { b: 0.008 })
  block('white', P.stairs - 0.6, P.room, U + 2.6, U + 2.7, -1.5, 1.5, { b: 0 })
  await breathe()
  // --- stairs, red cement, edges rounded by feet
  for (let i = 0; i < P.steps; i++) block('tread', P.stairs - i * P.run + 0.025, P.stairs - (i + 1) * P.run - 0.02, F + i * P.rise - 0.2, F + (i + 1) * P.rise, -0.56, 0.56, { b: 0.013 })
  pipe('wood', [[P.stairs + 0.1, F + 0.92, -0.49], [P.stairs - 0.1, F + 1.0, -0.49], [L + 0.1, U + 0.86, -0.49], [L - 0.15, U + 0.9, -0.49]], 0.024)
  for (let i = 0; i <= 5; i++) { const k = i / 5, x = P.stairs - 0.15 + (L - P.stairs + 0.25) * k, y = F + 1.02 + (U - F - 0.17) * k; pipe('iron', [[x, y - 0.03, -0.49], [x, y - 0.07, -0.51], [x, y - 0.07, -0.56]], 0.007, '#2a2624', 6) }
  // --- landing
  block('tread', L, P.room - 0.1, U - 0.2, U, -1.3, 1.3, { b: 0.012 })
  for (const s of [-1, 1]) { block('stairs', L + 0.01, L - T, U, U + 2.65, s * 0.56, s * 1.3, { b: 0.008 }); block('stairs', L - 0.02, P.room, U, U + 2.65, s * 1.25, s * 1.37, { b: 0 }); block('stairs', P.room, P.room - T, U, U + 2.65, s * 0.45, s * 1.37, { b: 0 }) }
  block('stairs', P.room, P.room - T, U + 2.08, U + 2.65, -0.46, 0.46, { b: 0 })
  for (const s of [-1, 1]) block('wood', P.room + 0.015, P.room - T - 0.015, U, U + 2.08, s * 0.4, s * 0.47)
  block('wood', P.room + 0.015, P.room - T - 0.015, U + 2.02, U + 2.1, -0.47, 0.47)
  await breathe()
  // --- your room
  const RX = P.room - T, Z0 = -2.6, Z1 = 1.95
  block('tread', RX + 0.1, P.back, U - 0.2, U - 0.002, Z0, Z1, { b: 0 })
  for (const s of [[0.45, Z1], [Z0, -0.45]]) block('room', P.room - 0.03, RX - 0.004, U, U + 2.7, s[0], s[1], { b: 0 })
  block('room', P.room - 0.03, RX - 0.004, U + 2.08, U + 2.7, -0.46, 0.46, { b: 0 })
  block('room', P.room - 0.03, P.back, U, U + 2.7, Z1, Z1 + T, { b: 0 }); block('room', P.back, P.back - T, U, U + 2.78, Z0 - T, Z1 + T, { b: 0 })
  // window wall
  block('room', P.room - 0.03, -16.7, U, U + 2.78, Z0 - T, Z0, { b: 0 }); block('room', -18.0, P.back - T, U, U + 2.78, Z0 - T, Z0, { b: 0 }); block('room', -16.7, -18.0, U, U + 0.95, Z0 - T, Z0, { b: 0 }); block('room', -16.7, -18.0, U + 2.15, U + 2.78, Z0 - T, Z0, { b: 0 })
  for (let q = 0; q <= 8; q++) pipe('iron', [[-16.75 - q * 0.15, U + 0.95, Z0 - 0.05], [-16.75 - q * 0.15, U + 2.15, Z0 - 0.05]], 0.0065, '#1d1b1a', 6)
  for (const y of [0.95, 1.55, 2.15]) block('wood', -16.68, -18.02, U + y - 0.025, U + y + 0.025, Z0 - 0.08, Z0 + 0.012)
  block('white', P.room + 0.04, P.back, U + 2.65, U + 2.78, Z0 - T, Z1 + T, { b: 0 })
  block('outside', P.room + 0.5, P.back - 0.5, U + 2.6, U + 3.0, Z0 - T - 0.02, Z0 - 0.5, { b: 0 })
  block('stairs', P.room, P.room + 0.14, U + 2.42, U + 2.6, -1.25, 1.25, { b: 0.01 })
  await breathe()
  // Curtains with real folds, not quite closed
  for (const [x0, x1] of [[-16.55, -17.12], [-17.62, -18.2]]) {
    const c = new THREE.PlaneGeometry(1, 1, 90, 24), p = c.attributes.position, u = c.attributes.uv
    for (let i = 0; i < p.count; i++) {
      const a = u.getX(i), b = u.getY(i), wave = Math.sin(a * 50 + Math.sin(b * 3) * 0.8) * 0.022 * (0.5 + 0.7 * (1 - b)) + Math.sin(a * 17 + 1) * 0.012
      p.setXYZ(i, x0 + (x1 - x0) * a, U + 0.72 + 1.58 * b, Z0 + 0.075 + wave)
      u.setXY(i, a * 1.1, b * 1.6)
    }
    c.computeVertexNormals(); push('curtain', c)
  }
  pipe('iron', [[-16.45, U + 2.33, Z0 + 0.07], [-18.3, U + 2.33, Z0 + 0.07]], 0.009, '#6a5a3c')
  await breathe()
  // Bed: the shape of the back seat, more or less
  const B = P.bed
  const mattress = (x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, rad: number, m: Batch) => {
    const w = x1 - x0, h = y1 - y0, d = z1 - z0, c = new THREE.BoxGeometry(w, h, d, 40, 8, 30), p = c.attributes.position
    const v = new THREE.Vector3(), q = new THREE.Vector3()
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i)
      q.set(THREE.MathUtils.clamp(v.x, -w / 2 + rad, w / 2 - rad), THREE.MathUtils.clamp(v.y, -h / 2 + rad, h / 2 - rad), THREE.MathUtils.clamp(v.z, -d / 2 + rad, d / 2 - rad))
      v.sub(q); if (v.lengthSq() > 0) v.setLength(rad); v.add(q)
      v.y += 0.006 * Math.sin(v.x * 9 + v.z * 5) * (v.y > 0 ? 1 : 0)
      p.setXYZ(i, v.x + (x0 + x1) / 2, v.y + (y0 + y1) / 2, v.z + (z0 + z1) / 2)
    }
    c.computeVertexNormals()
    const u = c.attributes.uv; for (let i = 0; i < u.count; i++) u.setXY(i, p.getX(i), p.getZ(i) + p.getY(i))
    push(m, c)
  }
  mattress(B.x - 0.78, B.x + 1.2, B.y + 0.13, B.y + 0.335, B.z + 0.4, B.z + 1.38, 0.07, 'sheet')
  mattress(B.x - 0.72, B.x - 0.30, B.y + 0.33, B.y + 0.47, B.z + 0.46, B.z + 1.12, 0.065, 'sheet')
  block('wood', B.x - 0.84, B.x - 0.79, U, B.y + 0.85, B.z + 0.36, B.z + 1.42, { b: 0.014 }); block('wood', B.x + 1.21, B.x + 1.26, U, B.y + 0.55, B.z + 0.36, B.z + 1.42, { b: 0.014 }); block('wood', B.x - 0.8, B.x + 1.22, B.y + 0.02, B.y + 0.13, B.z + 0.36, B.z + 0.41, { b: 0.01 })
  const covers: THREE.Mesh[] = []
  /** 0 folded down at your knees, 1 up to your chin. */
  const cover = (k: number) => { for (const c of covers) c.position.set(B.x + 0.36 * (1 - k) + 0.05 * k, B.y - 0.05 * (1 - k) + 0.055 * k + 0.05 * Math.sin(Math.PI * k), B.z) }
  for (const m of blanketMeshes) {
    const w = m.userData.worn as Dressed, own = { ...w, d: w.d.clone().setZ(2.2 / Math.PI) }
    const c = made(new THREE.Mesh(plain(m.geometry)), cloth.house, own); c.position.copy(B); c.castShadow = c.receiveShadow = true; g.add(c); covers.push(c)
    await breathe()
  }
  for (const [k, list] of geos) {
    const m = made(new THREE.Mesh(mergeGeometries(list)), cloth.house, mat[k])
    m.castShadow = m.receiveShadow = true
    g.add(m)
    await breathe()
  }

  // Doors swing, so they are their own things.
  const brass = thing({ color: '#b08d4a', rough: 0.3, spec: 1 }), enamel = thing({ color: '#c8c2ae', rough: 0.4, spec: 0.5 }), flex = thing({ color: '#1d1b1a', rough: 0.6 })
  const door = (hingeX: number, hingeZ: number, y: number, h: number, w: number) => {
    const pivot = new THREE.Group(); pivot.position.set(hingeX, y, hingeZ)
    const part = (x0: number, x1: number, y0: number, y1: number, z0: number, z1: number) => { const c = new THREE.BoxGeometry(x1 - x0, y1 - y0, z1 - z0); c.translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2); const p = c.attributes.position, u = c.attributes.uv; for (let i = 0; i < p.count; i++) u.setXY(i, p.getZ(i) + x0, p.getY(i)); const G = c.toNonIndexed(); return G }
    const list = [part(-0.018, 0.018, 0.01, h, 0, w)]
    for (const [a, b] of [[0.14, 0.86], [1.0, h - 0.14]]) for (const [c, d] of [[0.1, w / 2 - 0.04], [w / 2 + 0.04, w - 0.1]]) for (const s of [-1, 1]) { list.push(part(s > 0 ? 0.018 : -0.026, s > 0 ? 0.026 : -0.018, a, b, c, c + 0.03), part(s > 0 ? 0.018 : -0.026, s > 0 ? 0.026 : -0.018, a, b, d - 0.03, d), part(s > 0 ? 0.018 : -0.026, s > 0 ? 0.026 : -0.018, a, a + 0.03, c, d), part(s > 0 ? 0.018 : -0.026, s > 0 ? 0.026 : -0.018, b - 0.03, b, c, d)) }
    const m = made(new THREE.Mesh(plain(mergeGeometries(list))), cloth.house, mat.wood); m.castShadow = m.receiveShadow = true
    const knob = made(new THREE.Mesh(plain(new THREE.SphereGeometry(0.024, 20, 14))), cloth.house, brass); knob.position.set(0.05, 1.02, w - 0.07); const k2 = made(knob.clone(), cloth.house, brass); k2.position.x = -0.05
    pivot.add(m, knob, k2)
    g.add(pivot)
    return pivot
  }
  const frontDoor = door(P.front - 0.14, -0.44, F + 0.02, 2.03, 0.88)
  const roomDoor = door(P.room - 0.1, -0.4, U + 0.005, 2.01, 0.8)

  await breathe()
  // Bulbs you can see
  const glow = (b: Bulb, rad: number, shade: boolean, k: number) => {
    const v = new THREE.Vector3(), s = shining(new THREE.SphereGeometry(rad, 24, 16), cloth.shine, () => { const c = b.color.value; return v.set(c.r, c.g, c.b).multiplyScalar(k) }); s.position.copy(b.at.value); s.scale.y = 1.2; g.add(s)
    pipeLoose([[s.position.x, s.position.y + rad, s.position.z], [s.position.x, s.position.y + 0.22, s.position.z]], 0.012)
    if (shade) { const c = made(new THREE.Mesh(plain(new THREE.CylinderGeometry(0.05, 0.2, 0.12, 40, 1, true))), cloth.house, enamel); c.position.copy(s.position).y += 0.07; g.add(c) }
  }
  const pipeLoose = (pts: number[][], rad: number) => { g.add(made(new THREE.Mesh(plain(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map((q) => new THREE.Vector3(...(q as [number, number, number])))), 6, rad, 8))), cloth.house, flex)) }
  glow(bulbs.porch, 0.038, false, 6); glow(bulbs.hall, 0.04, true, 5.5); glow(bulbs.stairs, 0.045, false, 6)

  // Stars from a packet, stuck up by somebody standing on the bed. They give back what they were given.
  const stars = uniform(0)
  {
    const s = new THREE.Shape(); for (let i = 0; i < 10; i++) { const a = (i / 10) * 6.283 + 0.3, q = i % 2 ? 0.42 : 1; if (i) s.lineTo(Math.cos(a) * q, Math.sin(a) * q); else s.moveTo(Math.cos(a) * q, Math.sin(a) * q) } s.closePath()
    const one = new THREE.ShapeGeometry(s)
    const v = new THREE.Vector3()
    const list: THREE.BufferGeometry[] = []
    for (let i = 0; i < 46; i++) { const c = one.clone(), k = r.range(0.012, 0.034); c.scale(k, k, 1); c.rotateZ(r() * 6); c.rotateX(Math.PI / 2); c.translate(B.x + 1.35 + r.normal() * 0.85, U + 2.645, B.z + 0.35 + r.normal() * 0.75); list.push(c) }
    g.add(shining(mergeGeometries(list), cloth.shine, () => v.set(0.35, 1, 0.42).multiplyScalar(0.12 * (stars as any).value)))
  }

  await breathe()
  // What you drew. The one in the middle is the car, with everybody in it.
  {
    const c = document.createElement('canvas'); c.width = 1536; c.height = 512
    const x = c.getContext('2d')!
    const wax = (pts: number[][], col: string, w = 9) => { for (let q = 0; q < 3; q++) { x.strokeStyle = col; x.globalAlpha = 0.55; x.lineWidth = w * r.range(0.6, 1); x.lineCap = x.lineJoin = 'round'; x.beginPath(); pts.forEach(([a, b], i) => (i ? x.lineTo(a + r.range(-3, 3), b + r.range(-3, 3)) : x.moveTo(a, b))); x.stroke() } x.globalAlpha = 1 }
    const ring = (a: number, b: number, R: number, col: string, w = 9) => wax(Array.from({ length: 19 }, (_, i) => [a + Math.cos(i / 2.9) * R, b + Math.sin(i / 2.9) * R]), col, w)
    const scrub = (x0: number, y0: number, w: number, h: number, col: string, step = 13) => wax(Array.from({ length: Math.floor(w / step) }, (_, i) => [x0 + i * step, i % 2 ? y0 : y0 + h]), col, 11)
    for (let i = 0; i < 3; i++) { x.fillStyle = ['#efe9da', '#f2ecd9', '#e6e8ea'][i]; x.fillRect(i * 512, 0, 512, 512) }
    scrub(20, 400, 470, 80, '#4f8f4a'); wax([[130, 400], [130, 230], [260, 120], [390, 230], [390, 400]], '#a5402c'); wax([[225, 400], [225, 300], [295, 300], [295, 400]], '#5b3a20'); ring(430, 80, 38, '#e8b020'); for (let q = 0; q < 8; q++) wax([[430 + Math.cos(q * 0.8) * 52, 80 + Math.sin(q * 0.8) * 52], [430 + Math.cos(q * 0.8) * 78, 80 + Math.sin(q * 0.8) * 78]], '#e8b020', 7)
    scrub(530, 20, 480, 150, '#243a78', 15); wax([[570, 370], [570, 300], [660, 290], [710, 215], [880, 215], [930, 295], [985, 305], [985, 370], [570, 370]], '#c02c24', 13); ring(660, 380, 34, '#222'); ring(900, 380, 34, '#222')
    for (const [a, b] of [[735, 262], [790, 266], [845, 262], [893, 282]]) { ring(a, b, 17, '#5b3a20', 6); wax([[a - 8, b + 4], [a, b + 9], [a + 8, b + 4]], '#5b3a20', 4) }
    ring(960, 70, 30, '#e9d98a', 12); wax([[540, 420], [1000, 424]], '#555', 12)
    ring(1230, 260, 110, '#e07a28', 12); wax([[1335, 260], [1440, 180], [1430, 340], [1335, 262]], '#e07a28', 12); ring(1180, 230, 12, '#222'); for (let q = 0; q < 5; q++) wax(Array.from({ length: 9 }, (_, i) => [1060 + i * 55, 60 + q * 100 + (i % 2) * 14]), '#4a86b8', 7)
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8
    const paper = thing({ color: '#e7e7e7', map: t, colour: 1, rough: 0.9 })
    ;[[-0.86, 1.32, 0.05], [0.98, 1.36, -0.04], [1.34, 1.08, 0.07]].forEach(([z, y, tilt], i) => {
      const p = new THREE.PlaneGeometry(0.31, 0.31, 6, 6), u = p.attributes.uv, a = p.attributes.position
      for (let q = 0; q < u.count; q++) { a.setZ(q, 0.004 + 0.016 * Math.max(0, -a.getY(q) - 0.02) * (1 + Math.abs(a.getX(q)) * 4)); u.setX(q, (u.getX(q) + [0, 1, 2][i]) / 3) }
      p.computeVertexNormals()
      const m = made(new THREE.Mesh(plain(p)), cloth.house, paper); m.rotation.set(0, -Math.PI / 2, 0); m.rotateZ(tilt); m.position.set(RX - 0.006, U + y, z); m.castShadow = false; m.receiveShadow = true; g.add(m)
    })
  }

  await breathe()
  // His coat, off at last, on the hook at the top of the stairs. You can see it from the bed when the door is open.
  const hung = new THREE.Group()
  {
    const c = new THREE.CylinderGeometry(1, 1, 1, 72, 40, true), p = c.attributes.position, u = c.attributes.uv
    for (let i = 0; i < p.count; i++) {
      const a = u.getX(i) * Math.PI * 2, v = 1 - u.getY(i)
      const drop = Math.min(1, v / 0.13), w = 0.035 + 0.17 * Math.sqrt(drop) + 0.055 * v, thick = 0.02 + 0.045 * drop + 0.03 * v
      const fold = 1 + (0.05 + 0.16 * v) * Math.sin(a * 5 + Math.sin(v * 3) * 0.9) * smoothTo(v) + 0.04 * Math.sin(a * 11 - v * 4) * v
      p.setXYZ(i, Math.max(0.004, thick * (1 + Math.cos(a)) * fold * 0.9), -v * 1.06 - 0.05 * (1 - drop) * Math.abs(Math.sin(a)) + 0.012 * Math.sin(a * 3) * v, Math.sin(a) * w * (0.92 + 0.08 * fold))
      u.setXY(i, u.getX(i) * 1.0, v * 1.06)
    }
    c.computeVertexNormals()
    const parts = [c]
    for (const s of [-1, 1]) {
      const t = new THREE.TubeGeometry(new THREE.CatmullRomCurve3([[0.05, -0.1, s * 0.12], [0.075, -0.2, s * 0.2], [0.085, -0.42, s * 0.225], [0.1, -0.66, s * 0.205]].map((q) => new THREE.Vector3(...(q as [number, number, number])))), 24, 0.056, 14)
      const q = t.attributes.uv; for (let i = 0; i < q.count; i++) q.setXY(i, q.getY(i) * 0.35, q.getX(i) * 0.6)
      parts.push(t as any)
    }
    for (const part of parts) { const m = made(new THREE.Mesh(plain(part)), cloth.house, { ...coat, d: coat.d.clone().setZ(2.2 / Math.PI) }); m.castShadow = m.receiveShadow = true; hung.add(m) }
    const hook = made(new THREE.Mesh(plain(new THREE.TorusGeometry(0.022, 0.005, 8, 20, 4))), cloth.house, brass); hook.position.set(0.02, 0.012, 0); hung.add(hook)
    hung.rotation.y = Math.PI
    hung.position.set(L - T - 0.004, U + 1.74, -0.79)
    hung.visible = false
    g.add(hung)
  }

  // What she carries in: a cloth bag for each hand, fuller at the bottom, hanging from two straps.
  const bags = ['#7a3b34', '#4c5a48'].map((tint, n) => {
    const c = new THREE.SphereGeometry(1, 40, 28), p = c.attributes.position, u = c.attributes.uv
    const sq = (v: number, k: number) => Math.sign(v) * Math.pow(Math.abs(v), k)
    for (let i = 0; i < p.count; i++) {
      const x = sq(p.getX(i), 0.55), y = sq(p.getY(i), 0.6), z = sq(p.getZ(i), 0.6), low = 0.5 - 0.5 * y
      const crease = 0.012 * Math.sin(x * 9 + y * 4 + n * 2) * (0.4 + low) + 0.007 * Math.sin(z * 14 - y * 11 + n)
      p.setXYZ(i, x * (0.17 + 0.04 * low + crease), -0.33 + y * 0.15 - 0.012 * Math.abs(x), z * (0.075 + 0.045 * low + crease))
      u.setXY(i, p.getX(i) + p.getZ(i), p.getY(i))
    }
    c.computeVertexNormals()
    const canvas = thing({ color: tint, map: linen.map, tile: 0.3, gain: 0.8, bias: 0.5, rough: 0.95, normal: linen.normalMap, bump: 0.8, spec: 0.2 })
    const bag = new THREE.Group(), body = made(new THREE.Mesh(plain(c)), cloth.house, canvas)
    body.castShadow = body.receiveShadow = true; bag.add(body)
    for (const s of [-1, 1]) {
      const strap = made(new THREE.Mesh(plain(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([[-0.1, -0.24, s * 0.07], [-0.07, -0.1, s * 0.045], [-0.02, -0.005, s * 0.008], [0.02, -0.005, s * 0.008], [0.07, -0.1, s * 0.045], [0.1, -0.24, s * 0.07]].map((q) => new THREE.Vector3(...(q as [number, number, number])))), 30, 0.0075, 8))), cloth.house, canvas)
      strap.castShadow = true; bag.add(strap)
    }
    bag.visible = false; g.add(bag)
    return bag
  })

  await breathe()
  // Things people own
  const worn = new Map<string, Dressed>(), shapes = new Map<THREE.BufferGeometry, THREE.BufferGeometry>()
  const put = async (id: string, x: number, y: number, z: number, ry: number, s = 1, shadows = true) => {
    try {
      const o = await model(id, { shadows })
      o.position.set(x, y, z); o.rotation.y = ry; o.scale.setScalar(s)
      o.traverse((c: any) => {
        if (!c.isMesh) return
        const m = c.material, cut = m.alphaTest > 0
        if (m.transparent && !cut) { c.visible = false; return } // glass over a photograph: nobody sees it from here
        // The frames came with the shop's own card in them.
        const card = m.name.includes('artwork'), key = card ? m.uuid + x : m.uuid
        if (!worn.has(key)) worn.set(key, dress({ color: '#' + m.color.getHexString(), map: card ? snapshot(x < -10 ? 'beach' : 'hill') : m.map ?? undefined, colour: 1, normal: m.normalMap ?? undefined, bump: m.normalMap ? 1 : 0, rough: m.roughnessMap ? 0.62 : m.roughness, spec: 0.4, lit: 2.2 }))
        if (!shapes.has(c.geometry)) { m.map?.updateMatrix(); const s = plain(c.geometry, m.map?.matrix); if (card) whole(s.attributes.uv); shapes.set(c.geometry, s) }
        c.geometry = shapes.get(c.geometry)!
        made(c, cloth.house, worn.get(key)!)
      })
      g.add(o)
      return o
    } catch (e) { console.warn('[backseat] no ' + id); return null }
  }
  const things = (async () => {
    const [, , , , , , , , , fan] = await Promise.all([
      put('potted_plant_02', P.front + 0.55, F, 1.15, 0.6, 0.85), put('potted_plant_02', P.wall - 0.75, P.yard, -1.5, 2.1, 0.9), put('rubber_boots', P.front + 0.35, F, -1.05, 1.4, 0.7),
      put('fancy_picture_frame_01', -7.6, F + 1.55, -0.935, 0), put('hanging_picture_frame_01', -9.0, F + 1.4, -0.94, 0, 0.7), put('wall_clock', -8.35, F + 1.95, -0.925, 0),
      put('painted_wooden_bench', -8.6, F, 0.68, Math.PI), put('hanging_picture_frame_01', -11.7, F + 2.5, 0.548, Math.PI, 0.55), put('fancy_picture_frame_01', -13.0, F + 3.35, 0.548, Math.PI, 0.7),
      put('ceiling_fan', -17.5, U + 2.65 - 0.5, -0.3, 0), put('SchoolDesk_01', -16.1, U, -2.15, 0.1), put('football', -16.0, U, -1.35, 0.4), put('rubber_duck_toy', -16.35, U + 0.76, -2.2, 0.6, 0.5),
    ])
    // A thing that takes no shadow counts as another material, and would compile while they drive.
    g.traverse((o) => { const m = o as THREE.Mesh; if (m.material === cloth.house) m.receiveShadow = true })
    return { fan }
  })()
  return { group: g, frontDoor, roomDoor, stars, things, bags, hung, cover }
}
export type Home = Awaited<ReturnType<typeof home>>
