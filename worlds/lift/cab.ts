import * as THREE from 'three/webgpu'
import { color, float, Fn, fract, mix, mx_noise_float, positionLocal, positionWorld, smoothstep, texture, uniform, uv, vec2, vec3 } from 'three/tsl'
import type { Stage } from '@core/stage'
import { fuse } from './fuse.ts'
import { CAR, STOREY } from './car.ts'
import { LAYER, layer, type Mirror } from './mirror.ts'
import { certificate, indicator, notice, panel, SCREEN } from './panel.ts'
import { room as photograph } from './room.ts'
import { boxSteel, mirrorSteel } from './steel.ts'
import { grain as makeGrain, wear } from './textures.ts'
import { ground as paved } from './stuff.ts'

type N = any
const { w: W, d: D, h: H, gap: GAP, door: DOOR } = CAR

const plane = (w: number, h: number, m: THREE.Material, x: number, y: number, z: number, ry = 0, rx = 0) => {
  const o = new THREE.Mesh(new THREE.PlaneGeometry(w, h), m)
  o.position.set(x, y, z)
  o.rotation.set(rx, ry, 0)
  o.receiveShadow = true
  return o
}
const box = (w: number, h: number, d: number, m: THREE.Material, x: number, y: number, z: number) => {
  const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m)
  o.position.set(x, y, z)
  o.receiveShadow = true
  return o
}
/** Points a plane's uv at its own part of a shared wear map. */
const part = (o: THREE.Mesh, u0: number, u1: number, v0 = 0, v1 = 1) => {
  const a = o.geometry.attributes.uv as THREE.BufferAttribute
  for (let i = 0; i < a.count; i++) a.setXY(i, u0 + a.getX(i) * (u1 - u0), v0 + a.getY(i) * (v1 - v0))
  return o
}

export async function cab(st: Stage, m: Mirror) {
  const root = new THREE.Group()
  const grain = makeGrain()
  const [wood, carpet, room] = await Promise.all([
    paved('plywood', { repeat: [0.55, 1.1], tint: '#b98a5a', roughness: 0.55, normal: 0.35 }),
    paved('dirty_carpet', { repeat: [3.4, 3], tint: '#8f98a8', normal: 1.2 }),
    photograph(),
  ])
  // the light that has bounced off everything in here
  st.scene.environment = new THREE.PMREMGenerator(st.renderer as any).fromCubemap(room).texture
  const metal = new THREE.MeshStandardNodeMaterial({ color: '#8f8b82', metalness: 1, roughness: 0.42 })
  const dark = new THREE.MeshStandardNodeMaterial({ color: '#0b0a0a', roughness: 0.8 })
  const rubber = new THREE.MeshStandardNodeMaterial({ color: '#141313', roughness: 0.62 })

  // ---------- the front: two returns, a header, two doors, all one mirror ----------
  const front = new THREE.Group()
  const side = W / 2 - GAP
  const frontWear = wear('front', W, H, false)
  const wall = mirrorSteel(m, { grain, wear: frontWear, size: [W, H], seed: 5 })
  const header = H - DOOR
  front.add(
    part(plane(side, H, wall, -GAP - side / 2, H / 2, 0), 0, side / W),
    part(plane(side, H, wall, GAP + side / 2, H / 2, 0), 1 - side / W, 1),
    part(plane(GAP * 2, header, wall, 0, DOOR + header / 2, 0), side / W, 1 - side / W, DOOR / H, 1),
    // the folded edges round the doorway
    plane(0.1, DOOR, metal, -GAP, DOOR / 2, -0.05, Math.PI / 2),
    plane(0.1, DOOR, metal, GAP, DOOR / 2, -0.05, -Math.PI / 2),
    plane(GAP * 2, 0.1, metal, 0, DOOR, -0.05, 0, Math.PI / 2),
    box(0.004, H, 0.004, metal, -GAP, H / 2, -0.001),
    box(0.004, H, 0.004, metal, GAP, H / 2, -0.001),
  )
  const doorWear = wear('doors', GAP * 2, DOOR, true)
  const leaves: { root: THREE.Group; tilt: any; side: number }[] = []
  for (const s of [-1, 1]) {
    const leaf = new THREE.Group()
    const tilt = uniform(new THREE.Vector2(s * 0.0024 + 0.0006, s * 0.0011))
    const face = part(plane(GAP - 0.003, DOOR - 0.012, mirrorSteel(m, { grain, wear: doorWear, size: [GAP * 2, DOOR], seed: 11 + s, tilt }), (s * (GAP - 0.003)) / 2 + s * 0.003, DOOR / 2, 0), s < 0 ? 0 : 0.5, s < 0 ? 0.5 : 1)
    const edge = box(0.006, DOOR - 0.012, 0.03, rubber, s * 0.0042, DOOR / 2, -0.0156)
    const core = box(GAP - 0.01, DOOR - 0.012, 0.028, dark, (s * GAP) / 2, DOOR / 2, -0.016)
    core.castShadow = true
    leaf.add(face, edge, core)
    leaf.position.z = CAR.doorZ
    front.add(leaf)
    leaves.push({ root: leaf, tilt, side: s })
  }
  // the crack between the doors, and the building going past behind it
  const climb = uniform(0)
  const passing = new THREE.MeshBasicNodeMaterial()
  passing.colorNode = Fn(() => {
    const y: N = positionWorld.y.add(climb)
    const k: N = y.div(STOREY)
    const above: N = fract(k).mul(STOREY)
    const lit: N = smoothstep(0, 0.02, above).mul(smoothstep(DOOR + 0.01, DOOR - 0.02, above))
    const each: N = fract(k.floor().mul(0.618).add(0.31))
    const tone: N = mix(color('#ffd9a0') as N, color('#bfe0ff') as N, smoothstep(0.35, 0.65, each))
    return tone.mul(lit.mul(0.42)).add(vec3(0.003))
  })()
  const crack = plane(0.0024, DOOR - 0.02, passing, 0, DOOR / 2, CAR.doorZ - 0.034)
  front.add(crack)

  // threshold: grooved aluminium, and the gap you were told as a child not to drop things in
  const sill = new THREE.MeshStandardNodeMaterial({ color: '#8f8a80', metalness: 1, roughness: 0.42 })
  for (let i = 0; i < 5; i++) front.add(box(GAP * 2 + 0.1, 0.012, 0.013, sill, 0, -0.004, -0.008 - i * 0.021))
  front.add(plane(GAP * 2 + 0.1, 0.1, dark, 0, -0.008, -0.05, 0, -Math.PI / 2))

  const cop = panel(m, grain, metal)
  front.add(cop.root)
  const num = indicator()
  num.glass.position.set(0, SCREEN.y, 0.004)
  const bezel = new THREE.Mesh(new THREE.ExtrudeGeometry(frame(SCREEN.w + 0.024, SCREEN.h + 0.024, SCREEN.w, SCREEN.h), { depth: 0.004, bevelThickness: 0.002, bevelSize: 0.002, bevelSegments: 2 }), new THREE.MeshStandardNodeMaterial({ color: '#2b2927', roughness: 0.7 }))
  bezel.position.set(0, SCREEN.y, 0.001)
  front.add(num.glass, bezel)

  // the certificate behind its scratched perspex, never quite level
  const cert = certificate()
  const paper = new THREE.MeshPhysicalNodeMaterial({ map: cert.map, roughness: 0.55, clearcoat: 0.8, clearcoatRoughness: 0.12 })
  const papers = new THREE.Group()
  const cw = 0.184, ch = 0.259
  papers.add(plane(cw, ch, paper, 0, 0, 0.005))
  const rim = new THREE.Mesh(new THREE.ExtrudeGeometry(frame(cw + 0.022, ch + 0.022, cw - 0.004, ch - 0.004), { depth: 0.006, bevelThickness: 0.002, bevelSize: 0.002, bevelSegments: 2 }), metal)
  rim.position.z = 0.001
  papers.add(rim)
  papers.position.set(-0.8, 1.6, 0)
  papers.rotation.z = -0.012
  front.add(papers)
  const flyer = new THREE.Group()
  const sheet = new THREE.PlaneGeometry(0.148, 0.185, 12, 12)
  {
    const p = sheet.attributes.position as THREE.BufferAttribute
    for (let i = 0; i < p.count; i++) { const x = p.getX(i) / 0.074, y = p.getY(i) / 0.0925; p.setZ(i, 0.0014 + 0.013 * Math.max(0, x * 0.6 - y * 0.8 - 0.35) ** 1.6 + 0.002 * Math.max(0, -y) * (1 - x * x)) }
    sheet.computeVertexNormals()
  }
  const page = new THREE.Mesh(sheet, new THREE.MeshStandardNodeMaterial({ map: notice(), roughness: 0.85, side: THREE.DoubleSide }))
  page.castShadow = page.receiveShadow = true
  flyer.add(page)
  const tape = new THREE.MeshStandardNodeMaterial({ color: '#d8c98f', roughness: 0.3, transparent: true, opacity: 0.55 })
  for (const [x, y, r] of [[-0.066, 0.088, 0.7], [0.06, 0.09, -0.6], [-0.07, -0.084, -0.8]]) { const t = plane(0.045, 0.017, tape, x, y, 0.0026); t.rotation.z = r; flyer.add(t) }
  flyer.position.set(-0.79, 1.29, 0)
  flyer.rotation.z = 0.05
  front.add(flyer)
  layer(front, LAYER.direct)
  fuse(front, [...leaves.map((l) => l.root), cop.root, num.glass, crack])
  root.add(front)

  // ---------- the rest of the box ----------
  const rest = new THREE.Group()
  root.add(rest)
  const floor = plane(W, D, carpet, 0, 0, D / 2, 0, -Math.PI / 2)
  {
    // trodden flat where everyone comes in, darker where nobody can clean
    const p: N = positionWorld
    const path: N = smoothstep(0.75, 0.1, vec2(p.x, p.z.sub(0.35).mul(0.62)).length()).mul(mx_noise_float(vec3(p.x.mul(6), p.z.mul(6), 1)).mul(0.25).add(0.8))
    const edge: N = smoothstep(0, 0.09, p.z).mul(smoothstep(0, 0.12, float(D).sub(p.z))).mul(smoothstep(0, 0.12, float(W / 2).sub(p.x.abs())))
    const base: N = texture(carpet.map!, uv().mul(vec2(3.4, 3)))
    carpet.colorNode = base.rgb.mul(color('#8a97ad')).mul(mix(float(0.78), float(1.25), path)).mul(edge.mul(0.6).add(0.4))
  }
  rest.add(floor)

  // back wall: three veneered panels with shadow gaps
  const pw = W / 3
  for (let i = 0; i < 3; i++) {
    const p = new THREE.Mesh(new THREE.BoxGeometry(pw - 0.008, H - 0.2, 0.012), wood)
    p.position.set(-W / 2 + pw * (i + 0.5), 0.14 + (H - 0.2) / 2, D - 0.004)
    p.receiveShadow = true
    part(p, i * 0.33, i * 0.33 + 0.31)
    rest.add(p)
  }
  rest.add(plane(W, H, dark, 0, H / 2, D, Math.PI))
  // side walls live on a photograph of the car, so they cannot be lit or shadowed: they only reflect
  const sideWear = wear('side', D, H, false)
  const sideSteel = boxSteel(room, { grain, wear: sideWear, size: [D, H] })
  const pd = D / 3
  for (const s of [-1, 1]) {
    for (let i = 0; i < 3; i++) {
      const z = pd * (i + 0.5)
      const p = part(plane(pd - 0.006, H - 0.2, sideSteel, (s * W) / 2, 0.14 + (H - 0.2) / 2, z, (-s * Math.PI) / 2), i / 3, (i + 1) / 3, 0.06, 0.97)
      rest.add(p)
    }
    rest.add(plane(D, H, dark, s * (W / 2 + 0.004), H / 2, D / 2, (-s * Math.PI) / 2))
    rest.add(box(0.014, 0.135, D, metal, s * (W / 2 - 0.004), 0.0675, D / 2))
  }
  rest.add(box(W, 0.135, 0.014, metal, 0, 0.0675, D - 0.008))

  // handrail: one bent tube, polished by hands along the top
  const rx = W / 2 - 0.06, rz = D - 0.06, ry = 0.93, r = 0.07
  const path = new THREE.CurvePath<THREE.Vector3>()
  const V = (x: number, z: number) => new THREE.Vector3(x, ry, z)
  path.add(new THREE.LineCurve3(V(-rx, 0.24), V(-rx, rz - r)))
  path.add(new THREE.QuadraticBezierCurve3(V(-rx, rz - r), V(-rx, rz), V(-rx + r, rz)))
  path.add(new THREE.LineCurve3(V(-rx + r, rz), V(rx - r, rz)))
  path.add(new THREE.QuadraticBezierCurve3(V(rx - r, rz), V(rx, rz), V(rx, rz - r)))
  path.add(new THREE.LineCurve3(V(rx, rz - r), V(rx, 0.24)))
  const railMat = new THREE.MeshStandardNodeMaterial({ metalness: 1, color: '#b4afa5' })
  railMat.roughnessNode = mix(float(0.22), float(0.5), smoothstep(0.35, 0.7, texture(sideWear, vec2(positionWorld.x.add(positionWorld.z).mul(0.5), 0.52)).g.mul(2).add(mx_noise_float(positionWorld.mul(vec3(40, 90, 40))).mul(0.2)).add(0.25)))
  const rail = new THREE.Mesh(new THREE.TubeGeometry(path, 160, 0.019, 14, false), railMat)
  rail.castShadow = rail.receiveShadow = true
  rest.add(rail)
  const cap = new THREE.SphereGeometry(0.019, 14, 10)
  for (const s of [-1, 1]) { const c = new THREE.Mesh(cap, railMat); c.position.set(s * rx, ry, 0.24); rest.add(c) }
  const stub = new THREE.CylinderGeometry(0.009, 0.009, 0.06, 12)
  const rose = new THREE.CylinderGeometry(0.026, 0.026, 0.006, 24)
  const bracket = (x: number, z: number, along: 'x' | 'z') => {
    const a = new THREE.Mesh(stub, metal), b = new THREE.Mesh(rose, metal)
    const s = along === 'x' ? Math.sign(x) : 1
    if (along === 'x') { a.rotation.z = b.rotation.z = Math.PI / 2; a.position.set(x + s * 0.03, ry - 0.004, z); b.position.set((s * W) / 2 - s * 0.004, ry - 0.004, z) }
    else { a.rotation.x = b.rotation.x = Math.PI / 2; a.position.set(x, ry - 0.004, z + 0.03); b.position.set(x, ry - 0.004, D - 0.013) }
    rest.add(a, b)
  }
  for (const s of [-1, 1]) for (const z of [0.36, 1.3]) bracket(s * rx, z, 'x')
  for (const x of [-0.55, 0.55]) bracket(x, rz, 'z')

  // ---------- ceiling and lamps ----------
  const lamps = [uniform(1), uniform(1)]
  const lid = new THREE.MeshStandardNodeMaterial({ color: '#8e8b84', roughness: 0.55, metalness: 0.2 })
  const lx = 0.6, lw = 0.17, ll = 1.24
  const ceiling = new THREE.Mesh(new THREE.ShapeGeometry(holes(W, D, [[-lx, 0, lw, ll], [lx, 0, lw, ll]])), lid)
  ceiling.rotation.x = Math.PI / 2
  ceiling.position.set(0, H, D / 2)
  ceiling.receiveShadow = true
  rest.add(ceiling)
  for (const s of [-1, 1]) {
    const L = lamps[s < 0 ? 0 : 1]
    const mat = new THREE.MeshBasicNodeMaterial()
    mat.colorNode = Fn(() => {
      const p: N = positionLocal
      const tube = (x: number): N => smoothstep(0.034, 0.004, p.x.sub(x).abs()).pow(1.6)
      const ends: N = smoothstep(ll / 2, ll / 2 - 0.13, p.y.abs())
      const prism: N = fract(p.x.mul(150)).sub(0.5).abs().mul(fract(p.y.mul(150)).sub(0.5).abs()).mul(1.4).add(0.72)
      const flies: N = smoothstep(0.42, 0.62, mx_noise_float(vec3(p.xy.mul(vec2(95, 95)), s))).mul(smoothstep(-0.2, 0.75, mx_noise_float(vec3(p.y.mul(3), 4, s))))
      const warm: N = s < 0 ? color('#fff0d8') : color('#e6f6de')
      const glow: N = tube(-0.04).add(tube(0.04)).mul(1.5).add(0.5).mul(ends.mul(0.85).add(0.15)).mul(prism)
      return warm.mul(glow).mul(L).mul(5.4).mul(flies.mul(0.75).oneMinus()).add(vec3(0.02))
    })()
    const face = plane(lw, ll, mat, s * lx, H + 0.012, D / 2, 0, Math.PI / 2)
    rest.add(face)
    const trim = new THREE.Mesh(new THREE.ExtrudeGeometry(frame(lw + 0.03, ll + 0.03, lw - 0.002, ll - 0.002), { depth: 0.006, bevelThickness: 0.002, bevelSize: 0.002, bevelSegments: 2 }), metal)
    trim.rotation.x = Math.PI / 2
    trim.position.set(s * lx, H + 0.003, D / 2)
    rest.add(trim)
  }
  // a hatch, a vent, and a camera that may or may not be connected
  const hatch = new THREE.Mesh(new THREE.ExtrudeGeometry(frame(0.52, 0.52, 0.5, 0.5), { depth: 0.002, bevelThickness: 0.001, bevelSize: 0.001 }), metal)
  hatch.rotation.x = Math.PI / 2
  hatch.position.set(0.02, H, D / 2 + 0.2)
  rest.add(hatch)
  for (let i = 0; i < 9; i++) rest.add(box(0.22, 0.004, 0.006, dark, 0, H - 0.001, 0.16 + i * 0.016))
  const dome = new THREE.Mesh(new THREE.SphereGeometry(0.042, 32, 16, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), new THREE.MeshStandardNodeMaterial({ color: '#050506', roughness: 0.08 }))
  dome.position.set(-0.3, H, 0.13)
  const dring = new THREE.Mesh(new THREE.TorusGeometry(0.046, 0.006, 10, 40), lid)
  dring.rotation.x = Math.PI / 2
  dring.position.copy(dome.position)
  rest.add(dome, dring)
  // what people leave behind
  const receipt = new THREE.Mesh(new THREE.PlaneGeometry(0.056, 0.13, 6, 10), new THREE.MeshStandardNodeMaterial({ color: '#d9d6cc', roughness: 0.9, side: THREE.DoubleSide }))
  {
    const p = receipt.geometry.attributes.position as THREE.BufferAttribute
    for (let i = 0; i < p.count; i++) p.setZ(i, 0.003 + 0.016 * Math.abs(Math.sin(p.getY(i) * 31 + 0.6)) * (0.6 + p.getX(i) * 6))
    receipt.geometry.computeVertexNormals()
  }
  receipt.rotation.set(-Math.PI / 2, 0, 0.7)
  receipt.position.set(0.86, 0.001, 1.52)
  receipt.castShadow = receipt.receiveShadow = true
  rest.add(receipt)
  fuse(rest)

  return {
    root, front, rest, leaves, cop, num, cert, papers, flyer, lamps, climb, crack, grain, metal, dark, rubber, room,
  }
}
export type Cab = Awaited<ReturnType<typeof cab>>

function frame(w: number, h: number, iw: number, ih: number) {
  const s = new THREE.Shape().moveTo(-w / 2, -h / 2).lineTo(w / 2, -h / 2).lineTo(w / 2, h / 2).lineTo(-w / 2, h / 2).closePath()
  s.holes.push(new THREE.Path().moveTo(-iw / 2, -ih / 2).lineTo(-iw / 2, ih / 2).lineTo(iw / 2, ih / 2).lineTo(iw / 2, -ih / 2).closePath())
  return s
}
function holes(w: number, h: number, list: number[][]) {
  const s = new THREE.Shape().moveTo(-w / 2, -h / 2).lineTo(w / 2, -h / 2).lineTo(w / 2, h / 2).lineTo(-w / 2, h / 2).closePath()
  for (const [x, y, iw, ih] of list) s.holes.push(new THREE.Path().moveTo(x - iw / 2, y - ih / 2).lineTo(x - iw / 2, y + ih / 2).lineTo(x + iw / 2, y + ih / 2).lineTo(x + iw / 2, y - ih / 2).closePath())
  return s
}
