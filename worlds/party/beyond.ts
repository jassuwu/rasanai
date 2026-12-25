import * as THREE from 'three/webgpu'
import { model } from '@core/assets'
import { clamp, random } from '@core/feel'
import { merge, mesh, panel, put, slab, lathe, profile } from './geo'
import { V } from './fixtures'
import { cameraPosition, color, dot, float, grain, mapTo, mix, normalWorld, paint, plain, positionWorld, printed, reflect, smoothstep, texture, uv, vec2, vec3, type Coat, type N } from './mats'
import { DOOR, ROOM } from './plan'
import { PRINT } from './print.gen'
import { cup, simple, wineBottle } from './props'

export const OUT = { x0: -2.7, x1: 3.3, z0: -7.6, z1: ROOM.z0 - DOOR.wall, h: 2.66 }
/** The two coloured lamps, the small one on the mirror ball, and the ball. */
export const LAMPS = { a: V(2.62, 2.3, -5.5), b: V(-2.0, 2.4, -6.2), pin: V(3.1, 2.34, -3.2), ball: V(0.95, 2.2, -4.8) }

/** What a string of small bulbs does to the wall it hangs on: one small picture of all their light. `u` runs along the wall. */
function lit(beads: THREE.Vector3[], along: (p: THREE.Vector3) => number, off: (p: THREE.Vector3) => number, from: number, to: number, y0: number, y1: number, dyed: (p: THREE.Vector3) => boolean) {
  const W = 384, H = 72, d = new Uint8Array(W * H * 4), near = beads.map((p) => [along(p), p.y, Math.max(0.045, off(p)), dyed(p) ? 1 : 0]).filter((q) => q[2] < 0.6)
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
    const x = from + ((i + 0.5) / W) * (to - from), y = y0 + ((j + 0.5) / H) * (y1 - y0), s = [0, 0]
    for (const [a, b, h, k] of near) s[k] += h / Math.pow((x - a) ** 2 + (y - b) ** 2 + h * h, 1.5)
    for (const k of [0, 1]) d[(j * W + i) * 4 + k] = Math.min(255, Math.sqrt(s[k] / 500) * 255)
  }
  const t = new THREE.DataTexture(d, W, H); t.minFilter = t.magFilter = THREE.LinearFilter; t.needsUpdate = true
  return t
}

/** Somebody's front room with the sofa pushed back and the big light off. */
export async function beyond(u: { a: any; b: any; level: any }) {
  const root = new THREE.Group()
  const { x0, x1, z0, z1, h } = OUT
  const wallM = paint({ color: '#6d4c3d', rough: 0.8, bump: 0.08, dirt: 0.5 })
  const add = (g: THREE.BufferGeometry, m: THREE.Material | Coat, x: number, y: number, z: number, ry = 0) => { const q = mesh(g, m, { cast: false }); q.position.set(x, y, z); q.rotation.y = ry; root.add(q); return q }
  add(panel(x0, x1, 0, h), wallM, 0, 0, z0)
  add(panel(-z1, -z0, 0, h), wallM, x0, 0, 0, Math.PI / 2)
  add(panel(z0, z1, 0, h), wallM, x1, 0, 0, -Math.PI / 2)
  // the wall you came through, from the other side
  const j = 0.012
  for (const [a, b, c, d] of [[-x1, -(DOOR.x1 + j), 0, h], [-(DOOR.x0 - j), -x0, 0, h], [-(DOOR.x1 + j), -(DOOR.x0 - j), DOOR.h + j, h]]) add(panel(a, b, c, d), wallM, 0, 0, z1, Math.PI)
  const arch = paint({ color: '#a8977a', rough: 0.4, dirt: 0.6 })
  root.add(mesh(merge(put(slab(0.075, DOOR.h + 0.08, 0.02, 0.005), DOOR.x0 - 0.045, (DOOR.h + 0.08) / 2, z1 - 0.008), put(slab(0.075, DOOR.h + 0.08, 0.02, 0.005), DOOR.x1 + 0.045, (DOOR.h + 0.08) / 2, z1 - 0.008), put(slab(DOOR.x1 - DOOR.x0 + 0.165, 0.075, 0.02, 0.005), (DOOR.x0 + DOOR.x1) / 2, DOOR.h + 0.045, z1 - 0.008)), arch))
  const boards = new THREE.MeshStandardNodeMaterial({ name: 'boards' })
  const p: N = uv(), plank: N = p.x.mul(9).floor(), gx: N = grain(vec2(p.x.mul(1.2), p.y.mul(0.16).add(plank.mul(0.37))), 0.5)
  boards.colorNode = color('#5b3820').mul(mix(0.55, 1.2, gx.g)).mul(mix(0.35, 1, smoothstep(0, 0.03, p.x.mul(9).fract())))
  boards.roughnessNode = float(0.32).add(gx.r.mul(0.25))
  const floor = add(panel(x0, x1, -z1, -z0), boards, 0, 0, 0); floor.rotation.set(-Math.PI / 2, 0, 0)
  const lid = add(panel(x0, x1, z0, z1), paint({ color: '#4a3c33', rough: 0.9 }), 0, h, 0); lid.rotation.set(Math.PI / 2, 0, 0)

  // --- fairy lights, looped by someone tall
  const pts = [V(x0 + 0.1, 2.3, z0 + 0.1), V(-1.2, 2.05, z0 + 0.06), V(0.3, 2.36, z0 + 0.06), V(1.7, 2.02, z0 + 0.06), V(x1 - 0.08, 2.34, z0 + 0.12), V(x1 - 0.06, 2.06, -5.6), V(x1 - 0.06, 2.34, -4), V(x1 - 0.06, 2.1, -2.6)]
  const loose = new THREE.CatmullRomCurve3(pts, false, 'centripetal').getSpacedPoints(90)
  for (const p of loose) p.set(clamp(p.x, x0 + 0.04, x1 - 0.04), p.y, Math.max(p.z, z0 + 0.04))
  const curve = new THREE.CatmullRomCurve3(loose)
  root.add(mesh(new THREE.TubeGeometry(curve, 160, 0.003, 5), plain('#17130f', 0.8), { cast: false }))
  const n = 74, bulbM = new THREE.MeshBasicNodeMaterial({ name: 'fairy lights' }), tint: N = positionWorld.x.mul(7.3).add(positionWorld.z.mul(3.1)).fract()
  bulbM.colorNode = mix(vec3(1, 0.52, 0.17), mix(u.a, u.b, tint), smoothstep(0.72, 0.8, tint)).mul(13)
  const beads = new THREE.InstancedMesh(new THREE.SphereGeometry(0.013, 10, 8), bulbM, n), mm = new THREE.Matrix4(), pp = V(0, 0, 0)
  const hung: THREE.Vector3[] = []
  for (let i = 0; i < n; i++) { curve.getPointAt((i + 0.5) / n, pp); mm.makeTranslation(pp.x, pp.y - 0.022, pp.z); beads.setMatrixAt(i, mm); hung.push(V(pp.x, pp.y - 0.022, pp.z)) }
  beads.castShadow = false; root.add(beads)
  const dyed = (p: THREE.Vector3) => { const k = p.x * 7.3 + p.z * 3.1; return k - Math.floor(k) > 0.76 }
  const shine = (map: THREE.Texture, w: number) => {
    const m = new THREE.MeshBasicNodeMaterial({ name: 'fairy glow', transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }), c: N = texture(map, uv())
    m.fog = false; m.colorNode = vec3(1, 0.42, 0.13).mul(c.r.mul(c.r)).add(mix(u.a, u.b, 0.7).mul(c.g.mul(c.g))).mul(1.5)
    const q = new THREE.Mesh(new THREE.PlaneGeometry(w, 0.96), m); q.position.y = 2.18; q.renderOrder = 1; root.add(q); return q
  }
  shine(lit(hung, (p) => p.x, (p) => p.z - z0, x0, x1, 1.7, 2.66, dyed), x1 - x0).position.set((x0 + x1) / 2, 2.18, z0 + 0.005)
  const flank = shine(lit(hung, (p) => p.z, (p) => x1 - p.x, z0, z1, 1.7, 2.66, dyed), z1 - z0); flank.position.set(x1 - 0.005, 2.18, (z0 + z1) / 2); flank.rotation.y = -Math.PI / 2

  // --- furniture that has been pushed to the edges
  const [sofa, side, box, table, chair] = (await Promise.all(['sofa_03', 'side_table_01', 'plastic_crate_01', 'round_wooden_table_01', 'dining_chair_02'].map((m) => model(m)))).map((m) => simple(m, 0.6))
  sofa.position.set(-1.75, 0, -5.2); sofa.rotation.y = Math.PI / 2 - 0.06; root.add(sofa)
  side.position.set(-2.2, 0, -7.05); root.add(side)
  table.position.set(2.5, 0, -2.7); table.scale.setScalar(0.72); root.add(table)
  chair.position.set(3.0, 0, -4.1); chair.rotation.y = -1.9; root.add(chair)
  for (const [x, z, r] of [[2.4, -2.62, 0.4], [2.56, -2.78, 2], [2.49, -2.55, 4]]) { const q = wineBottle(); q.position.set(x, 0.724, z); q.rotation.y = r; root.add(q) }
  // a lamp with a thin orange shade, on the side table
  const shade = new THREE.MeshBasicNodeMaterial({ name: 'lampshade', side: THREE.DoubleSide })
  shade.colorNode = vec3(1, 0.36, 0.1).mul(smoothstep(0.24, 0.02, uv().y.sub(0.35).abs()).mul(1.6).add(0.55)).mul(u.level)
  const lampG = new THREE.Group(); lampG.position.set(-2.2, 0.552, -7.05)
  lampG.add(mesh(lathe([[0.1, 0.24], [0.17, 0.46]], 40), shade, { cast: false }), mesh(lathe(profile([[0, 0], [0.07, 0, 0.004], [0.065, 0.015, 0.008], [0.02, 0.05, 0.03], [0.045, 0.12, 0.05], [0.012, 0.2, 0.02], [0.01, 0.3]]), 30), plain('#3d2a1c', 0.3)))
  root.add(lampG)

  // --- the speakers, on crates, too big for the room
  const cone = plain('#141211', 0.75), wood = plain('#1c1816', 0.55), rim = plain('#4d4844', 0.35, { metal: 0.7 })
  const speakers = new THREE.Group(), cones: THREE.Mesh[] = []
  for (const [x, z, ry] of [[-0.35, z0 + 0.42, 0.24], [2.1, z0 + 0.42, -0.3]] as const) {
    const s = new THREE.Group(); s.position.set(x, 0, z); s.rotation.y = ry
    const cr = box.clone(true); cr.rotation.y = Math.PI / 2; cr.scale.set(1.1, 1.1, 1.1); s.add(cr)
    s.add(mesh(put(slab(0.42, 0.72, 0.36, 0.008), 0, 0.29 + 0.36, 0), wood))
    for (const [y, r] of [[0.5, 0.155], [0.83, 0.075]] as const) {
      s.add(mesh(put(new THREE.TorusGeometry(r, 0.011, 10, 40), 0, y, 0.183), rim))
      const c = mesh(put(lathe([[0, 0.012], [r * 0.3, 0.004], [r * 0.32, -0.012], [r * 0.9, 0.012], [r, 0.004]], 40), 0, 0, 0, Math.PI / 2), cone); c.position.set(0, y, 0.18); s.add(c); cones.push(c)
    }
    speakers.add(s)
  }
  root.add(speakers)
  // the table the music comes from: a laptop with its lid up, one small light on it
  const desk = new THREE.Group(); desk.position.set(0.88, 0, z0 + 0.5)
  desk.add(mesh(merge(put(slab(1.15, 0.03, 0.5, 0.006), 0, 0.92, 0), ...[-0.53, 0.53].map((x) => put(slab(0.04, 0.92, 0.44, 0.005), x, 0.46, 0)), put(slab(1.05, 0.4, 0.02, 0.004), 0, 0.7, 0.2)), plain('#2c1f17', 0.6)))
  const glow = new THREE.MeshBasicNodeMaterial({ name: 'laptop' }); glow.colorNode = mix(vec3(0.35, 0.5, 0.75), vec3(0.7, 0.75, 0.8), uv().y).mul(1.1)
  const laptop = mesh(put(new THREE.PlaneGeometry(0.3, 0.19), 0, 0.1, 0, -0.25), glow, { cast: false }); laptop.position.set(0.1, 0.935, -0.03); laptop.rotation.y = Math.PI; desk.add(laptop)
  desk.add(mesh(put(slab(0.32, 0.21, 0.008, 0.003), 0.1, 1.035, 0.004, 0.25), plain('#8b8782', 0.35, { metal: 0.8 })))
  root.add(desk)
  // posters
  const poster = (name: keyof typeof PRINT, x: number, y: number, w: number) => { const [, , cw, ch] = PRINT[name], q = mesh(mapTo(new THREE.PlaneGeometry(w, (w * ch) / cw), name), printed(0.7), { cast: false }); q.position.set(x, y, z0 + 0.012); q.rotation.z = 0.012; root.add(q) }
  poster('poster', 0.72, 1.6, 0.62); poster('landing', 1.62, 1.72, 0.56); poster('late', -0.62, 1.66, 0.34); poster('tour', -1.12, 1.5, 0.36); poster('plug', 2.5, 1.6, 0.4)
  // what everybody brought, on every flat place
  const set = (o: THREE.Object3D, x: number, y: number, z: number, r: number) => { o.position.set(x, y, z); o.rotation.y = r; root.add(o) }
  for (const [x, z, r] of [[0.42, 0.36, 0.3], [0.5, 0.52, 2.2], [1.16, 0.4, 4], [1.31, 0.55, 1], [1.24, 0.34, 5]]) set(wineBottle(), x, 0.935, z0 + z, r)
  for (const [c, x, y, z] of [['#b23327', 0.62, 0.935, 0.62], ['#e3ded0', 1.4, 0.935, 0.36], ['#b23327', 2.02, 1.012, 0.4], ['#b23327', 2.16, 1.012, 0.48]] as const) set(cup(c), x, y, z0 + z, 0)
  set(wineBottle(), -0.32, 1.012, z0 + 0.4, 1)

  // the lamps, each on its bracket, looking the way it shines
  const can = plain('#0d0c0c', 0.45, { metal: 0.5 }), lens = (c: N) => { const m = new THREE.MeshBasicNodeMaterial({ name: 'lens' }); m.colorNode = mix(c, vec3(1), 0.35).mul(u.level).mul(smoothstep(0.5, 0.1, uv().sub(0.5).length()).mul(15).add(1)); return m }
  for (const [at, to, r, c] of [[LAMPS.a, V(0, 0.6, -2.4), 0.075, u.a], [LAMPS.b, V(0.5, 0.7, -3.4), 0.075, u.b], [LAMPS.pin, LAMPS.ball, 0.035, vec3(1, 0.7, 0.42)]] as [THREE.Vector3, THREE.Vector3, number, N][]) {
    const g = new THREE.Group(); g.position.copy(at); g.lookAt(to)
    g.add(mesh(put(new THREE.CylinderGeometry(r * 1.12, r * 0.9, r * 3, 28, 1, true), 0, 0, -r * 1.35, Math.PI / 2), can, { cast: false }), mesh(put(new THREE.CircleGeometry(r * 0.9, 24), 0, 0, -r * 2.8, 0, Math.PI), can, { cast: false }), mesh(new THREE.CircleGeometry(r, 28), lens(c), { cast: false }))
    root.add(g, mesh(put(new THREE.CylinderGeometry(0.008, 0.008, h - at.y - r, 8), at.x, (h + at.y + r) / 2, at.z), can, { cast: false }))
  }
  // a mirror ball from a shop that sells everything, a little too small
  const flat = new THREE.SphereGeometry(0.15, 34, 20).toNonIndexed(); flat.computeVertexNormals()
  // nobody glued them on straight, which is why it glitters
  const N = flat.attributes.normal, tip = random('ball')
  for (let i = 0; i < N.count; i += 6) { const x = (tip() - 0.5) * 0.3, y = (tip() - 0.5) * 0.3, z = (tip() - 0.5) * 0.3; for (let k = i; k < Math.min(N.count, i + 6); k++) N.setXYZ(k, N.getX(k) + x, N.getY(k) + y, N.getZ(k) + z) }
  const ballM = new THREE.MeshBasicNodeMaterial({ name: 'mirror ball' }), seen: N = reflect(positionWorld.sub(cameraPosition).normalize(), normalWorld.normalize())
  const from = (p: THREE.Vector3, sharp: number): N => { const d = p.clone().sub(LAMPS.ball).normalize(); return dot(seen, vec3(d.x, d.y, d.z)).max(0).pow(sharp) }
  ballM.colorNode = vec3(0.012, 0.01, 0.014).add(mix(u.b, u.a, seen.x.mul(0.5).add(0.5)).mul(0.07)).add(u.a.mul(from(LAMPS.a, 22)).mul(5)).add(u.b.mul(from(LAMPS.b, 22)).mul(5)).add(vec3(1, 0.72, 0.45).mul(from(LAMPS.pin, 9)).mul(3.4)).add(vec3(1, 0.66, 0.4).mul(from(V(0.5, 1.4, -1.4), 60)).mul(4)).mul(u.level)
  const ball = mesh(flat, ballM, { cast: false }); ball.position.copy(LAMPS.ball); root.add(ball, mesh(put(new THREE.CylinderGeometry(0.004, 0.004, h - LAMPS.ball.y - 0.14, 6), LAMPS.ball.x, (h + LAMPS.ball.y + 0.14) / 2, LAMPS.ball.z), can, { cast: false }))
  return { root, cones, ball, boards }
}
