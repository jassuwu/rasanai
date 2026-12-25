import * as THREE from 'three/webgpu'
import { attribute, color, float, fract, mix, mx_noise_float, positionWorld, sin, smoothstep, texture, uniform, uv, vec3 } from 'three/tsl'
import { maps, model, surface } from '@core/assets'
import { damp, drift, random } from '@core/feel'
import type { Stage } from '@core/stage'
import { chillies, jute, masoor, moong, pile, rajma, sackGeometry, toor, type Grocer } from './sacks'

const FLOOR = -0.58
const BACK = -2.5

export async function brass(o: { rough?: number; dark?: number } = {}) {
  const m = new THREE.MeshPhysicalNodeMaterial({ metalness: 1, roughness: o.rough ?? 0.3 })
  const n = mx_noise_float(positionWorld.mul(38)).mul(0.5).add(0.5)
  const fine = mx_noise_float(positionWorld.mul(vec3(260, 40, 260))).mul(0.5).add(0.5)
  m.colorNode = mix(color('#d9a441'), color('#6b4218'), n.pow(2.2).mul(uniform(o.dark ?? 0.7)))
  m.roughnessNode = uniform(o.rough ?? 0.3).add(n.mul(0.22)).add(fine.mul(0.1))
  return m
}

/** A card with a price brushed on it, because no shop is without them. */
function card(price: string, seed: number) {
  const c = document.createElement('canvas')
  c.width = 256; c.height = 176
  const x = c.getContext('2d')!
  const rnd = random('card' + seed)
  x.fillStyle = '#d8c79c'; x.fillRect(0, 0, 256, 176)
  for (let i = 0; i < 500; i++) { x.fillStyle = `rgba(${90 + rnd() * 60},${60 + rnd() * 40},30,${rnd() * 0.06})`; x.fillRect(rnd() * 256, rnd() * 176, 1 + rnd() * 26, 1 + rnd() * 2) }
  x.strokeStyle = seed % 2 ? '#7d1a16' : '#1e2850'
  x.lineWidth = 11; x.lineCap = x.lineJoin = 'round'
  const glyph: Record<string, number[][]> = {
    0: [[.5, 0, .1, .3, .1, .75, .5, 1, .9, .7, .9, .3, .5, 0]], 1: [[.3, .2, .55, 0, .55, 1]], 2: [[.1, .25, .4, 0, .85, .2, .75, .5, .1, 1, .95, .95]],
    3: [[.1, .1, .6, 0, .85, .25, .45, .45, .9, .7, .6, 1, .1, .9]], 4: [[.65, 1, .65, 0, .05, .65, .95, .65]], 5: [[.85, 0, .25, 0, .15, .45, .7, .4, .9, .7, .6, 1, .1, .9]],
    6: [[.75, 0, .2, .4, .1, .75, .45, 1, .85, .8, .7, .5, .2, .6]], 7: [[.05, .05, .95, 0, .4, 1]], 8: [[.5, .45, .15, .2, .5, 0, .85, .2, .5, .45, .1, .75, .5, 1, .9, .75, .5, .45]], 9: [[.8, .45, .35, .55, .15, .25, .5, 0, .85, .2, .75, 1]],
    r: [[.05, .05, .95, .05], [.05, .32, .95, .32], [.1, .05, .6, .1, .6, .5, .1, .58, .75, 1]], '/': [[.8, 0, .2, 1]], '-': [[.1, .55, .9, .5]],
  }
  let at = 22
  for (const ch of 'r' + price + '/-') {
    const w = ch === '/' ? 26 : 40
    for (const line of glyph[ch] ?? []) {
      x.beginPath()
      for (let i = 0; i < line.length; i += 2) x.lineTo(at + line[i] * w + rnd() * 3, 42 + line[i + 1] * 84 + rnd() * 3)
      x.stroke()
    }
    at += w + 9
  }
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4
  const g = new THREE.PlaneGeometry(0.1, 0.068, 6, 4)
  const p = g.attributes.position
  for (let i = 0; i < p.count; i++) p.setZ(i, 0.006 * Math.cos(p.getX(i) * 22 + seed))
  g.computeVertexNormals()
  const mesh = new THREE.Mesh(g, new THREE.MeshStandardNodeMaterial({ map: t, roughness: 0.95, side: THREE.DoubleSide }))
  const stick = new THREE.Mesh(new THREE.CylinderGeometry(0.0022, 0.0022, 0.17, 6), new THREE.MeshStandardNodeMaterial({ color: '#8d6a3c', roughness: 0.9 }))
  stick.position.set(0, -0.06, -0.004)
  const out = new THREE.Group(); out.add(mesh, stick)
  return out
}

function scoop(metal: THREE.Material) {
  const g = new THREE.Group()
  const R = 0.042, L = 0.13, p: number[] = [], idx: number[] = []
  const A = 20, N = 12
  for (let j = 0; j <= N; j++) for (let i = 0; i <= A; i++) {
    const t = j / N, open = 1.15 - 0.42 * t * t
    const a = -Math.PI / 2 + (i / A - 0.5) * Math.PI * 2 * 0.5 * open
    const r = R * (0.92 + 0.1 * t)
    p.push(Math.cos(a) * r, Math.sin(a) * r, -t * L)
  }
  for (let j = 0; j < N; j++) for (let i = 0; i < A; i++) { const a = j * (A + 1) + i; idx.push(a, a + 1, a + A + 1, a + 1, a + A + 2, a + A + 1) }
  const bowl = new THREE.BufferGeometry(); bowl.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); bowl.setIndex(idx); bowl.computeVertexNormals()
  const m = metal.clone(); m.side = THREE.DoubleSide
  const back = new THREE.Mesh(new THREE.CircleGeometry(R * 0.93, 24, Math.PI * 0.94, Math.PI * 1.12), m)
  const grip = new THREE.Mesh(new THREE.LatheGeometry([[0, 0], [0.011, 0], [0.0125, 0.004], [0.008, 0.012], [0.0085, 0.05], [0.0105, 0.075], [0.009, 0.092], [0.004, 0.097], [0, 0.098]].map(([x, y]) => new THREE.Vector2(x, y)), 18).rotateX(Math.PI / 2), metal)
  grip.position.set(0, -0.012, 0)
  g.add(new THREE.Mesh(bowl, m), back, grip)
  g.traverse((o) => { o.castShadow = o.receiveShadow = true })
  return g
}

/** The taraju: a beam on a chain, two pans, never quite level. */
function balance(metal: THREE.Material, iron: THREE.Material) {
  const root = new THREE.Group(), beam = new THREE.Group()
  root.add(beam)
  const HALF = 0.235, DROP = 0.46
  const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.0075, 0.0075, HALF * 2, 12).rotateZ(Math.PI / 2), iron)
  const hub = new THREE.Mesh(new THREE.TorusGeometry(0.022, 0.006, 10, 24), iron)
  const needle = new THREE.Mesh(new THREE.ConeGeometry(0.005, 0.11, 8), iron); needle.position.y = 0.06
  beam.add(bar, hub, needle)
  const chain = new THREE.Mesh(new THREE.CylinderGeometry(0.004, 0.004, 1.4, 6), iron); chain.position.y = 0.72
  root.add(chain)
  const profile = [[0, 0], [0.05, 0.002], [0.09, 0.012], [0.118, 0.032], [0.129, 0.05], [0.134, 0.051], [0.131, 0.046], [0.12, 0.028], [0.09, 0.008], [0.05, -0.002], [0, -0.003]].map(([x, y]) => new THREE.Vector2(x, y))
  const pans: THREE.Group[] = []
  const metal2 = metal.clone(); metal2.side = THREE.DoubleSide
  for (const s of [-1, 1]) {
    const pan = new THREE.Group()
    const bowl = new THREE.Mesh(new THREE.LatheGeometry(profile, 48), metal2)
    bowl.position.y = -DROP
    pan.add(bowl)
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI * 2 + 0.5
      const from = new THREE.Vector3(0, 0, 0), to = new THREE.Vector3(Math.cos(a) * 0.13, -DROP + 0.05, Math.sin(a) * 0.13)
      const cord = new THREE.Mesh(new THREE.CylinderGeometry(0.0018, 0.0018, from.distanceTo(to), 5), iron)
      cord.position.copy(from).lerp(to, 0.5); cord.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), to.clone().sub(from).normalize())
      pan.add(cord)
    }
    pan.position.x = s * HALF
    beam.add(pan); pans.push(pan)
  }
  return { root, beam, pans }
}

/** Foil packets in long strips, hung in the doorway of every such shop. */
function sachets(count: number, seed: string, w: number, h: number, inks: string[]) {
  const rnd = random(seed)
  const g = new THREE.PlaneGeometry(w, h, 3, 3)
  const p = g.attributes.position
  for (let i = 0; i < p.count; i++) p.setZ(i, 0.006 * (1 - (p.getX(i) / w * 2) ** 2) * (1 - (p.getY(i) / h * 2) ** 2))
  g.computeVertexNormals()
  const m = new THREE.MeshPhysicalNodeMaterial({ roughness: 0.32, metalness: 0.25, side: THREE.DoubleSide })
  const band = smoothstep(0.42, 0.45, uv().y).mul(smoothstep(0.75, 0.72, uv().y))
  m.colorNode = mix(attribute('ink', 'vec3') as any, vec3(0.9, 0.85, 0.7), band.mul(0.75))
  m.emissiveNode = (attribute('ink', 'vec3') as any).mul(0.35)
  const mesh = new THREE.InstancedMesh(g, m, count)
  const ink = new Float32Array(count * 3), c = new THREE.Color(inks[0])
  for (let i = 0; i < count; i++) { c.toArray(ink, i * 3); mesh.setMatrixAt(i, new THREE.Matrix4().compose(new THREE.Vector3(0, -i * (h + 0.003), 0), new THREE.Quaternion().setFromEuler(new THREE.Euler((rnd() - 0.5) * 0.3, (rnd() - 0.5) * 0.7, (rnd() - 0.5) * 0.06)), new THREE.Vector3(1, 1, 1))) }
  g.setAttribute('ink', new THREE.InstancedBufferAttribute(ink, 3))
  return mesh
}

function jars(at: THREE.Vector3[], lids: string[], fills: string[]) {
  const n = at.length, rnd = random('jars')
  const body = new THREE.LatheGeometry([[0, 0], [0.056, 0], [0.062, 0.006], [0.062, 0.135], [0.056, 0.15], [0.044, 0.158], [0.044, 0.165]].map(([x, y]) => new THREE.Vector2(x, y)), 22)
  const lid = new THREE.LatheGeometry([[0, 0.19], [0.046, 0.19], [0.05, 0.186], [0.05, 0.163], [0.045, 0.163]].map(([x, y]) => new THREE.Vector2(x, y)), 22)
  const glass = new THREE.MeshPhysicalNodeMaterial({ roughness: 0.16, clearcoat: 1, clearcoatRoughness: 0.06 })
  const level = attribute('level', 'float') as any
  const lumps = mx_noise_float(positionWorld.mul(75)).mul(0.5).add(0.5)
  const full = smoothstep(level.add(0.01), level.sub(0.01), uv().y)
  glass.colorNode = mix(vec3(0.11, 0.12, 0.11), (attribute('ink', 'vec3') as any).mul(lumps.mul(0.9).add(0.35)), full)
  const cap = new THREE.MeshPhysicalNodeMaterial({ roughness: 0.45 })
  cap.colorNode = attribute('ink', 'vec3') as any
  const out = new THREE.Group()
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), c = new THREE.Color()
  const a = new THREE.InstancedMesh(body, glass, n), b = new THREE.InstancedMesh(lid, cap, n)
  const inkA = new Float32Array(n * 3), inkB = new Float32Array(n * 3), lv = new Float32Array(n)
  for (let i = 0; i < n; i++) {
    const s = 0.9 + rnd() * 0.25
    m.compose(at[i], q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), rnd() * 6), new THREE.Vector3(s, s * (0.9 + rnd() * 0.25), s))
    a.setMatrixAt(i, m); b.setMatrixAt(i, m)
    c.set(rnd.pick(fills)).toArray(inkA, i * 3); c.set(rnd.pick(lids)).toArray(inkB, i * 3)
    lv[i] = 0.35 + rnd() * 0.45
  }
  body.setAttribute('ink', new THREE.InstancedBufferAttribute(inkA, 3)); body.setAttribute('level', new THREE.InstancedBufferAttribute(lv, 1)); lid.setAttribute('ink', new THREE.InstancedBufferAttribute(inkB, 3))
  out.add(a, b)
  return out
}

/** The far side of the street, in full noon. Unlit on purpose: nothing in here ever changes its light. */
async function street(scene: THREE.Scene) {
  const g = new THREE.Group()
  const bright = uniform(5.2)
  const [plaster, wood, shutter, road] = await Promise.all([maps('yellow_plaster', { repeat: [3, 2] }), maps('blue_painted_planks', { repeat: [1, 1.6] }), maps('painted_metal_shutter', { repeat: [2, 2] }), maps('clay_floor_001', { repeat: [5, 3] })])
  const flat = (w: number, h: number, map: THREE.Texture, tint: string, x: number, y: number, z: number, k = 1) => {
    const m = new THREE.MeshBasicNodeMaterial()
    m.colorNode = texture(map, uv()).rgb.mul(uniform(new THREE.Color(tint)) as any).mul(bright).mul(uniform(k))
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), m)
    mesh.position.set(x, y, z)
    g.add(mesh)
    return mesh
  }
  const Z = BACK - 4.6
  flat(9, 4, plaster.map, '#ffe9c8', 0, FLOOR + 2, Z)
  flat(1.05, 2.1, wood.map, '#cfe6ff', -0.75, FLOOR + 1.05, Z + 0.03, 0.75)
  flat(1.9, 2.3, shutter.map, '#9fc7b6', 1.7, FLOOR + 1.15, Z + 0.03, 0.7)
  flat(9, 5, road.map, '#ffe3bb', 0, FLOOR - 0.02, BACK - 2.3, 1.25).rotation.x = -Math.PI / 2
  // awning, its shade on the wall and on the road, a drain along the foot of the wall, a pipe
  const dark = (w: number, h: number, x: number, y: number, z: number, c: string) => { const m = new THREE.MeshBasicNodeMaterial(); m.colorNode = (uniform(new THREE.Color(c)) as any).mul(bright); const b = new THREE.Mesh(new THREE.PlaneGeometry(w, h), m); b.position.set(x, y, z); g.add(b); return b }
  dark(2.5, 0.42, 1.7, FLOOR + 2.55, Z + 0.35, '#b4532a')
  dark(2.4, 0.3, 1.7, FLOOR + 2.2, Z + 0.05, '#4c4a3c')
  dark(0.07, 4, 0.35, FLOOR + 2, Z + 0.06, '#8a7a5c')
  dark(2.7, 0.75, 1.75, FLOOR - 0.01, Z + 0.55, '#6f6350').rotation.x = -Math.PI / 2
  dark(9, 0.2, 0, FLOOR + 0.1, Z + 0.1, '#a59272'); dark(9, 0.09, 0, FLOOR + 0.03, Z + 0.16, '#3d372c')
  dark(9, 0.8, 0, FLOOR - 0.012, BACK - 0.35, '#5d5648').rotation.x = -Math.PI / 2
  // somebody's bicycle, left against the wall
  const parked = cyclist(false, 2.2)
  parked.position.set(1.02, FLOOR, Z + 0.35); parked.rotation.set(-0.1, 0.12, 0); parked.visible = true
  g.add(parked)
  scene.add(g)
  return { group: g, bright }
}

/** Someone on a bicycle, going past the door. Seen only as a blur. */
function cyclist(ridden = true, lit = 1) {
  const g = new THREE.Group()
  const m = new THREE.MeshBasicNodeMaterial({ color: new THREE.Color('#1d1a1a').multiplyScalar(lit) }), cloth = new THREE.MeshBasicNodeMaterial({ color: '#7e8fa8' })
  const wheel = (x: number) => { const w = new THREE.Mesh(new THREE.TorusGeometry(0.33, 0.022, 8, 32), m); w.position.set(x, 0.34, 0); g.add(w) }
  wheel(-0.53); wheel(0.53)
  const rod = (ax: number, ay: number, bx: number, by: number, r = 0.02, mat: THREE.Material = m) => {
    const a = new THREE.Vector3(ax, ay, 0), b = new THREE.Vector3(bx, by, 0)
    const c = new THREE.Mesh(new THREE.CapsuleGeometry(r, a.distanceTo(b), 4, 10), mat)
    c.position.copy(a).lerp(b, 0.5); c.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.sub(a).normalize()); g.add(c)
  }
  rod(-0.53, 0.34, -0.15, 0.85); rod(-0.15, 0.85, 0.4, 0.9); rod(0.4, 0.95, 0.53, 0.34); rod(-0.15, 0.4, 0.4, 0.88); rod(-0.15, 0.4, -0.53, 0.34)
  rod(0.36, 0.9, 0.44, 1.02); rod(-0.24, 0.92, -0.06, 0.92, 0.035)
  if (!ridden) return g
  rod(-0.16, 0.98, 0.06, 1.42, 0.14, cloth); rod(0.04, 1.4, 0.38, 1.02, 0.045, m); rod(-0.12, 0.95, 0.12, 0.7, 0.075, m); rod(0.12, 0.7, -0.05, 0.3, 0.055, m)
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.105, 14, 10), m); head.position.set(0.16, 1.66, 0); g.add(head)
  g.position.set(0, FLOOR, BACK - 1.5)
  g.visible = false
  return g
}

export async function shop(st: Stage) {
  const { scene } = st
  const rnd = random('kirana')
  const [floorM, wallM, wallTop, plank, iron, hessian, hessian2, hessian3, br, brOld] = await Promise.all([
    surface('concrete_floor_worn_001', { repeat: [2.2, 3.4], tint: '#8a7660' }), surface('painted_plaster_wall', { repeat: [3, 1], tint: '#5f9d94' }), surface('grey_plaster', { repeat: [3, 1], tint: '#cbb893' }),
    surface('old_wood_floor', { repeat: [1.6, 0.2], tint: '#7a5638' }), surface('rust_coarse_01', { repeat: 1, tint: '#6a5548' }),
    jute('#c4b08c', '#274a7a'), jute('#b7a17a', '#2f6a48'), jute('#cbb995'), brass(), brass({ rough: 0.42, dark: 0.95 }),
  ])

  // --- the room
  const add = (g: THREE.BufferGeometry, m: THREE.Material, x: number, y: number, z: number, ry = 0) => { const b = new THREE.Mesh(g, m); b.position.set(x, y, z); b.rotation.y = ry; b.receiveShadow = true; scene.add(b); return b }
  add(new THREE.PlaneGeometry(3.4, 5), floorM, 0, FLOOR, -0.4).rotation.x = -Math.PI / 2
  const wall = (len: number, x: number, z: number, ry: number) => {
    add(new THREE.PlaneGeometry(len, 1.25), wallM, x, FLOOR + 0.625, z, ry)
    add(new THREE.PlaneGeometry(len, 1.9), wallTop, x, FLOOR + 2.2, z, ry)
    add(new THREE.PlaneGeometry(len, 0.035), new THREE.MeshStandardNodeMaterial({ color: '#5a2b20', roughness: 0.7 }), x + Math.sin(ry) * 0.004, FLOOR + 1.255, z + Math.cos(ry) * 0.004, ry)
  }
  wall(5.2, -1.35, -0.4, Math.PI / 2)
  wall(5.2, 1.45, -0.4, -Math.PI / 2)
  wall(2.9, 0, 2.0, Math.PI)
  // the front, with the doorway standing open from -0.55 to 0.95
  wall(0.8, -0.95, BACK, 0); wall(0.5, 1.2, BACK, 0)
  add(new THREE.PlaneGeometry(2.9, 0.9), wallTop, 0.05, FLOOR + 2.75, BACK)
  add(new THREE.PlaneGeometry(3.4, 5), wallTop, 0, FLOOR + 3.1, -0.4).rotation.x = Math.PI / 2
  for (const [x, w, h, y] of [[-0.57, 0.09, 2.32, 1.16], [0.97, 0.09, 2.32, 1.16]] as const) { const b = add(new THREE.BoxGeometry(w, h, 0.17), plank, x, FLOOR + y, BACK + 0.02); b.castShadow = false }
  add(new THREE.BoxGeometry(1.64, 0.1, 0.17), plank, 0.2, FLOOR + 2.34, BACK + 0.02)
  add(new THREE.BoxGeometry(1.5, 0.07, 0.3), floorM, 0.2, FLOOR + 0.03, BACK + 0.02)
  // a leaf of the door folded back into the room
  const leaf = await surface('green_rough_planks', { repeat: [0.7, 1.6], tint: '#9fb49a' })
  add(new THREE.BoxGeometry(0.7, 2.2, 0.045), leaf, -0.86, FLOOR + 1.12, BACK + 0.28, 0.72)

  // --- sacks, shoulder to shoulder
  type Sack = { x: number; z: number; y: number; k: number; seed: number; cloth: THREE.Material; of: () => Grocer; price: string; turn: number }
  const sacks: Sack[] = [
    { x: -0.545, z: -0.3, y: 0.0, k: 1.0, seed: 3, cloth: hessian2, of: toor, price: '168', turn: 0.6 },
    { x: -0.04, z: -0.575, y: -0.03, k: 1.02, seed: 5, cloth: hessian3, of: masoor, price: '96', turn: 2.2 },
    { x: 0.52, z: -0.36, y: 0.02, k: 1.03, seed: 7, cloth: hessian, of: chillies, price: '280', turn: 4 },
    { x: -0.6, z: 0.26, y: -0.07, k: 0.96, seed: 9, cloth: hessian, of: rajma, price: '145', turn: 1.1 },
    { x: 0.47, z: -0.96, y: -0.05, k: 0.98, seed: 11, cloth: hessian2, of: moong, price: '120', turn: 3 },
  ]
  for (const s of sacks) {
    const g = new THREE.Group()
    const skin = new THREE.Mesh(sackGeometry({ tall: s.y - FLOOR, seed: s.seed, scale: s.k }), s.cloth)
    skin.receiveShadow = true
    g.add(skin, pile(s.of(), s.k, 'pile' + s.seed))
    const c = card(s.price, s.seed)
    c.position.set(-Math.cos(s.seed) * 0.05, 0.115, -0.09); c.rotation.set(-0.2, (0 - s.x) * 0.5 + (rnd() - 0.5) * 0.3, (rnd() - 0.5) * 0.16)
    g.add(c)
    g.position.set(s.x, s.y, s.z)
    skin.rotation.y = s.turn
    scene.add(g)
  }
  const mine = new THREE.Mesh(sackGeometry({ tall: -FLOOR, seed: 1, exact: true }), hessian3)
  mine.castShadow = mine.receiveShadow = true
  scene.add(mine)

  const spoon = scoop(br)
  spoon.position.set(-0.52, 0.085, -0.24); spoon.rotation.set(0.62, 0.75, 0.35)
  scene.add(spoon)

  // --- the scale, against the light
  const weigh = balance(br, iron)
  weigh.root.position.set(-0.3, 0.86, -1.28); weigh.root.rotation.y = 0.28
  scene.add(weigh.root)

  // --- shelves
  const spots: THREE.Vector3[] = []
  for (let r = 0; r < 4; r++) {
    const y = -0.05 + r * 0.42
    const s = add(new THREE.BoxGeometry(0.3, 0.028, 2.5), plank, -1.2, y, -1.0); s.rotation.z = (rnd() - 0.5) * 0.012
    for (let z = -2.1; z < 0.15; z += 0.135) if (rnd() < 0.62) spots.push(new THREE.Vector3(-1.2 + (rnd() - 0.5) * 0.08, y + 0.014, z + (rnd() - 0.5) * 0.02))
  }
  for (const z of [-2.2, -0.95, 0.24]) add(new THREE.BoxGeometry(0.05, 2.3, 0.05), plank, -1.08, FLOOR + 1.15, z)
  scene.add(jars(spots, ['#a3231c', '#a3231c', '#c9a13a', '#2d5a86', '#d8d2c0'], ['#8a5a24', '#b98a3e', '#6d2c18', '#c7b48a', '#3f4a22', '#a8451f']))

  const place = async (id: string, x: number, y: number, z: number, ry: number, k = 1) => {
    const m = await model(id, { shadows: false })
    m.position.set(x, y, z); m.rotation.y = ry; m.scale.setScalar(k)
    m.traverse((o) => { const mesh = o as THREE.Mesh; if (mesh.isMesh) mesh.receiveShadow = true })
    scene.add(m)
    return m
  }
  const things = await Promise.all([
    place('painted_wooden_table', 1.02, FLOOR, -1.62, Math.PI / 2, 0.82),
    place('brass_pot_01', 1.05, FLOOR + 0.62, -1.95, 0.3, 0.9), place('can_rusted', 0.93, FLOOR + 0.62, -1.62, 1, 1),
    place('wooden_crate_01', 1.05, FLOOR, -0.75, 0.2, 0.7), place('cardboard_box_01', 1.08, FLOOR + 0.34, -0.7, 0.5, 0.75),
    place('wicker_basket_01', 1.0, FLOOR, 0.0, 1.2, 1), place('wall_clock', 1.41, 1.15, -1.25, -Math.PI / 2, 0.9),
    place('ceiling_fan', 0.05, 1.35, -1.0, 0, 0.85), place('metal_jerrycan', -0.95, FLOOR, -1.6, 0.6, 0.9),
    place('vintage_oil_lamp', 1.1, FLOOR + 0.62, -1.35, 0, 0.8), place('wooden_broom', -1.22, FLOOR, 0.75, 1.4, 1),
  ].map((x) => x.catch((e) => { console.warn(String(e)); return new THREE.Group() })))
  const fan = things[7]

  // --- foil strips in the door
  const inks = ['#7d1f63', '#b32318', '#1c6b3a', '#c98d12', '#1c3f86', '#b32318', '#7d1f63']
  const strips: { mesh: THREE.Object3D; seed: number }[] = []
  for (let i = 0; i < 7; i++) {
    const s = sachets(11 + Math.floor(rnd() * 6), 'strip' + i, 0.062, 0.082, [inks[i]])
    const x = i < 4 ? 0.62 + i * 0.085 : -0.47 + (i - 4) * 0.08
    s.position.set(x, FLOOR + 2.26, BACK + 0.12 + rnd() * 0.05)
    scene.add(s); strips.push({ mesh: s, seed: i })
  }

  const out = await street(scene)
  const rider = cyclist()
  scene.add(rider)
  let blades: THREE.Object3D | null = null
  fan.traverse((o) => { if (/blade|fan|rotor/i.test(o.name) && !(o === fan) && !blades) blades = o })
  let swing = 0, swingV = 0
  void fract; void sin
  return {
    weigh, rider, street: out, mine, spoon, brass: br, brassOld: brOld,
    /** Air moved by a hand or a passer-by. */
    stir(k: number) { swingV += k },
    passing: { at: -9, from: 1 },
    update(dt: number, t: number) {
      ;(blades ?? fan).rotation.y -= dt * 5.2
      swingV += (-swing * 9 - swingV * 0.35) * dt + drift(t * 0.4, 12) * 0.02 * dt
      swing += swingV * dt
      weigh.beam.rotation.z = 0.035 + swing * 0.5
      for (const [i, pan] of weigh.pans.entries()) { pan.rotation.z = -weigh.beam.rotation.z + swing * 0.7; pan.rotation.x = drift(t * 0.33, i + 3) * 0.02 }
      for (const s of strips) { s.mesh.rotation.z = drift(t * 0.45, s.seed + 20) * 0.03; s.mesh.rotation.x = drift(t * 0.6, s.seed + 40) * 0.035; s.mesh.rotation.y = drift(t * 0.3, s.seed + 60) * 0.5 }
      const since = t - this.passing.at
      rider.visible = since >= 0 && since < 3.4
      if (rider.visible) { rider.position.x = (since * 1.55 - 2.6) * this.passing.from; rider.rotation.y = this.passing.from > 0 ? 0 : Math.PI; rider.position.y = FLOOR + Math.abs(Math.sin(since * 5)) * 0.012 }
      void damp
    },
  }
}
export type Shop = Awaited<ReturnType<typeof shop>>
