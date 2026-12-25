import * as THREE from 'three/webgpu'
import { bumpMap, color, float, mix, mx_fractal_noise_float, mx_noise_float, positionLocal, positionWorld, smoothstep, uniform, uv, vec2, vec3 } from 'three/tsl'
import { model } from '@core/assets'
import { drift, random, spring } from '@core/feel'
import { matter } from './matter.ts'
import { BACK, BULB, FRONT, LEFT, light, own, RIGHT, tone, TOP } from './place.ts'

const V2 = (x: number, y: number) => new THREE.Vector2(x, y)
const lathe = (pts: [number, number][], n = 64) => new THREE.LatheGeometry(pts.map(([x, y]) => V2(x, y)), n)

function metal(o: { base: string; dark: string; rough: number; dents?: number; soot?: any; seed?: number; metal?: number }) {
  const m = new THREE.MeshStandardNodeMaterial({ metalness: o.metal ?? 1 })
  const p = positionLocal.add(own(o.seed ?? 0)) as any
  const stain = smoothstep(-0.25, 0.5, mx_fractal_noise_float(p.mul(9), 4))
  const fine = mx_noise_float(vec3(p.x.mul(60), p.y.mul(340), p.z.mul(60)))
  let c: any = mix(tone(o.base), tone(o.dark), stain.mul(0.75))
  let r: any = own(o.rough).add(stain.mul(0.22)).add(fine.mul(0.05))
  if (o.soot) { c = mix(c, color('#0b0908'), o.soot); r = mix(r, float(0.78), o.soot); m.metalnessNode = mix(float(o.metal ?? 1), float(0.15), o.soot) }
  m.colorNode = c
  m.roughnessNode = r
  m.normalNode = bumpMap(mx_noise_float(p.mul(17)).mul(own(o.dents ?? 0.0018)).add(fine.mul(0.00003)), float(1))
  return m
}

const cast = <T extends THREE.Object3D>(o: T) => { o.traverse((c) => { if ((c as THREE.Mesh).isMesh) { c.receiveShadow = true; c.castShadow = c.name !== 'small' } }); return o }

/** The brass boiler: two bellies, a collar, a tap worn bright by thumbs, coals under it. */
function boiler() {
  const g = new THREE.Group()
  const brass = metal({ base: '#d6a24c', dark: '#6b4219', rough: 0.2, dents: 0.0032, seed: 2 })
  const pts: [number, number][] = [[0.105, 0], [0.118, 0.004], [0.12, 0.05], [0.112, 0.062], [0.112, 0.075]]
  for (let i = 0; i <= 22; i++) { const k = i / 22; pts.push([0.118 + Math.sin(k * Math.PI) ** 0.7 * 0.036, 0.08 + k * 0.3]) }
  pts.push([0.116, 0.386], [0.124, 0.392], [0.126, 0.4], [0.12, 0.406], [0.1, 0.415])
  for (let i = 1; i <= 8; i++) { const k = i / 8; pts.push([0.1 - k * k * 0.062, 0.415 + Math.sin(k * 1.5) * 0.05]) }
  pts.push([0.04, 0.47], [0.043, 0.476], [0.04, 0.482], [0.036, 0.54], [0.043, 0.548], [0.043, 0.555], [0.034, 0.556], [0.03, 0.5])
  const body = new THREE.Mesh(lathe(pts, 84), brass)
  g.add(body)
  const band = new THREE.TorusGeometry(0.1555, 0.004, 10, 80).rotateX(Math.PI / 2)
  for (const y of [0.17, 0.29]) { const b = new THREE.Mesh(band, brass); b.position.y = y; b.name = 'small'; g.add(b) }
  const rivet = new THREE.InstancedMesh(new THREE.SphereGeometry(0.0042, 10, 8), brass, 40)
  const m = new THREE.Matrix4()
  for (let i = 0; i < 40; i++) { const a = (i / 20) * Math.PI * 2, y = i < 20 ? 0.155 : 0.304; m.makeScale(1, 1, 0.6).setPosition(Math.cos(a) * 0.152, y, Math.sin(a) * 0.152); rivet.setMatrixAt(i, m) }
  g.add(rivet)
  rivet.name = 'small'
  // the tap points at whoever is working
  const tap = new THREE.Group()
  const pipe = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([[0, 0, 0], [0, 0, 0.05], [0, -0.004, 0.075], [0, -0.03, 0.088], [0, -0.05, 0.09]].map((v) => new THREE.Vector3(...v))), 24, 0.0095, 14), brass)
  const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.013, 0.015, 0.042, 20).translate(0, 0.004, 0.048), brass)
  const key = new THREE.Mesh(new THREE.CapsuleGeometry(0.0045, 0.04, 6, 12).rotateZ(Math.PI / 2).translate(0, 0.034, 0.048), brass)
  const flange = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.024, 0.006, 24).rotateX(Math.PI / 2), brass)
  tap.add(pipe, barrel, key, flange)
  tap.position.set(0.108, 0.105, 0.108)
  tap.rotation.y = Math.PI / 4
  g.add(tap)
  for (const s of [-1, 1]) {
    const ear = new THREE.Mesh(new THREE.TorusGeometry(0.032, 0.0055, 10, 28, Math.PI * 1.1), brass)
    ear.position.set(s * 0.15, 0.335, 0); ear.rotation.set(0, Math.PI / 2, s * -0.2)
    g.add(ear)
  }
  return { group: cast(g), tap: new THREE.Vector3(0.108 + 0.064, 0.055, 0.108 + 0.064) }
}

/** Aluminium once. Now every fire it has ever sat on. */
function kettle() {
  const g = new THREE.Group()
  const soot = smoothstep(0.145, 0.03, positionLocal.y.add(mx_fractal_noise_float(positionLocal.mul(22), 3).mul(0.035))).mul(0.97).add(0.03)
  const black = metal({ base: '#8f8a82', dark: '#2c2723', rough: 0.36, dents: 0.004, soot, seed: 5 })
  const pts: [number, number][] = [[0, 0], [0.092, 0], [0.104, 0.006]]
  for (let i = 1; i <= 16; i++) { const k = i / 16; pts.push([0.104 + Math.sin(k * 2.2) * 0.018 - k * k * 0.05, 0.006 + k * 0.128]) }
  pts.push([0.062, 0.14], [0.066, 0.146], [0.062, 0.152], [0.05, 0.158], [0.022, 0.168], [0.008, 0.171], [0.007, 0.178], [0.013, 0.186], [0.012, 0.194], [0, 0.197])
  g.add(new THREE.Mesh(lathe(pts, 72), black))
  const curve = new THREE.CatmullRomCurve3([[-0.1, 0.045, 0], [-0.135, 0.06, 0], [-0.156, 0.1, 0], [-0.185, 0.148, 0]].map((v) => new THREE.Vector3(...v)))
  const spout = new THREE.TubeGeometry(curve, 26, 0.02, 18)
  const pos = spout.attributes.position as THREE.BufferAttribute, c = new THREE.Vector3(), v = new THREE.Vector3()
  for (let i = 0; i < pos.count; i++) { const k = Math.floor(i / 19) / 26; curve.getPointAt(Math.min(1, k), c); v.fromBufferAttribute(pos, i).sub(c).multiplyScalar(1.25 - k * 0.75).add(c); pos.setXYZ(i, v.x, v.y, v.z) }
  spout.computeVertexNormals()
  g.add(new THREE.Mesh(spout, black))
  const bail = new THREE.CatmullRomCurve3([[-0.066, 0.135, 0], [-0.082, 0.2, 0], [-0.045, 0.262, 0], [0.045, 0.262, 0], [0.082, 0.2, 0], [0.066, 0.135, 0]].map((q) => new THREE.Vector3(...q)))
  g.add(new THREE.Mesh(new THREE.TubeGeometry(bail, 48, 0.0032, 10), black))
  const rag = new THREE.MeshStandardNodeMaterial({ roughness: 0.95, color: '#6b3a32' })
  rag.normalNode = bumpMap((mx_noise_float(positionLocal.mul(vec3(300, 90, 300))) as any).mul(0.002), float(1))
  g.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([[-0.045, 0.262, 0], [0, 0.272, 0], [0.045, 0.262, 0]].map((q) => new THREE.Vector3(...q))), 14, 0.0095, 12), rag))
  return cast(g)
}

function stove(flame: any) {
  const g = new THREE.Group()
  const iron = metal({ base: '#3a3532', dark: '#17120f', rough: 0.55, dents: 0.003, seed: 9 })
  g.add(new THREE.Mesh(lathe([[0, 0], [0.15, 0], [0.156, 0.006], [0.156, 0.03], [0.146, 0.038], [0.06, 0.036], [0.052, 0.05], [0.042, 0.055], [0, 0.055]], 48), iron))
  for (let i = 0; i < 5; i++) { const a = (i / 5) * 6.283; const arm = new THREE.Mesh(new THREE.BoxGeometry(0.085, 0.034, 0.007), iron); arm.position.set(Math.cos(a) * 0.1, 0.056, Math.sin(a) * 0.1); arm.rotation.y = -a; g.add(arm) }
  const f = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide })
  const u = (uv() as any)
  const jets = mx_noise_float(vec2(u.x.mul(90), flame.mul(3))).mul(0.3).add(0.75)
  f.colorNode = mix(vec3(0.16, 0.42, 2.2), vec3(1.5, 0.5, 0.14), smoothstep(0.55, 1, u.y).mul(0.6)).mul(smoothstep(1, 0.25, u.y)).mul(jets).mul((u.x.mul(24).fract().sub(0.5).abs().mul(-2).add(1)).pow(1.4)).mul(1.4)
  const flames = new THREE.Mesh(new THREE.CylinderGeometry(0.076, 0.047, 0.026, 72, 1, true).translate(0, 0.066, 0), f)
  flames.name = 'small'
  g.add(flames)
  cast(g)
  return g
}

function jar(fill: string, lid: string, seed: number, n = 5) {
  const rnd = random(seed)
  const g = new THREE.Group()
  const glass = new THREE.MeshStandardNodeMaterial({ color: '#dfe8e4', roughness: 0.06, transparent: true, opacity: 0.16, depthWrite: false })
  const pts: [number, number][] = [[0, 0], [0.07, 0], [0.078, 0.006], [0.08, 0.02], [0.08, 0.15], [0.074, 0.168], [0.06, 0.176], [0.058, 0.19]]
  const shell = new THREE.Mesh(lathe(pts, 40), glass)
  const top = new THREE.MeshStandardNodeMaterial({ color: lid, roughness: 0.42 })
  const cap = new THREE.Mesh(lathe([[0.066, 0.183], [0.068, 0.186], [0.068, 0.206], [0.062, 0.212], [0.02, 0.214], [0.012, 0.222], [0, 0.224]], 36), top)
  const baked = new THREE.MeshStandardNodeMaterial({ roughness: 0.85 })
  baked.colorNode = mix(tone(fill), color('#5a2f12'), smoothstep(-0.2, 0.5, mx_fractal_noise_float(positionWorld.mul(70), 3)).mul(0.7))
  const disc = new THREE.CylinderGeometry(0.026, 0.026, 0.009, 20)
  const pile = new THREE.InstancedMesh(disc, baked, 14 * n)
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler()
  for (let i = 0; i < pile.count; i++) {
    const col = i % n, row = Math.floor(i / n)
    const a = (col / n) * 6.283 + 0.4
    e.set(rnd.range(-0.16, 0.16), 0, rnd.range(-0.16, 0.16))
    m.compose(new THREE.Vector3(Math.cos(a) * 0.042 + rnd.range(-0.004, 0.004), 0.01 + row * 0.0105, Math.sin(a) * 0.042 + rnd.range(-0.004, 0.004)), q.setFromEuler(e), new THREE.Vector3(1, 1, 1))
    pile.setMatrixAt(i, m)
  }
  g.add(pile, cap, shell)
  pile.castShadow = cap.castShadow = true
  return g
}

/** Shop sachets in long strips, the wallpaper of every stall. */
function sachets() {
  const rnd = random('sachets')
  const g = new THREE.Group()
  const geo = new THREE.PlaneGeometry(0.052, 0.07, 3, 4)
  const p = geo.attributes.position as THREE.BufferAttribute
  for (let i = 0; i < p.count; i++) p.setZ(i, Math.cos(p.getX(i) * 46) * 0.004 + Math.cos(p.getY(i) * 40) * 0.003)
  geo.computeVertexNormals()
  const inks = ['#c8202c', '#e8a51c', '#1d6b3f', '#1c3f8f', '#d2571a', '#7a1f63', '#1f6f78']
  const swing: { o: THREE.Group; s: number; a: number }[] = []
  let k = 0
  for (const x of [-1.36, -1.25, -1.14, -1.03, 0.68, 0.8, 0.92, 1.05, 1.19, 1.3]) {
    const ink = inks[k++ % inks.length]
    const m = new THREE.MeshStandardNodeMaterial({ metalness: 0.35, roughness: 0.32, side: THREE.DoubleSide })
    const v = (uv() as any)
    const badge = smoothstep(0.2, 0.17, v.sub(vec2(0.5, 0.56)).length())
    const seal = smoothstep(0.08, 0.05, v.y).add(smoothstep(0.92, 0.95, v.y))
    m.colorNode = mix(mix(tone(ink), color('#f2ead6'), badge.mul(0.85)), color('#b9b4aa'), seal.mul(0.6))
    m.normalNode = bumpMap((mx_noise_float(vec3(v.mul(9), own(k))) as any).mul(0.004), float(1))
    const n = rnd.int(6, 10)
    const strip = new THREE.InstancedMesh(geo, m, n)
    const M = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler()
    for (let i = 0; i < n; i++) { e.set(rnd.range(-0.12, 0.12), rnd.range(-0.35, 0.35), rnd.range(-0.03, 0.03)); M.compose(new THREE.Vector3(rnd.range(-0.002, 0.002), -0.035 - i * 0.068, rnd.range(-0.004, 0.004)), q.setFromEuler(e), new THREE.Vector3(1, 1, 1)); strip.setMatrixAt(i, M) }
    // these two hung in front of a face: some of them are sold
    if (x === 0.68 || x === 0.8) strip.count = n - 4
    const o = new THREE.Group()
    o.position.set(x, 2.1, -0.52 + rnd.range(-0.02, 0.02))
    o.add(strip)
    swing.push({ o, s: rnd() * 90, a: rnd.range(0.02, 0.05) })
    g.add(o)
  }
  return { group: g, step(t: number) { for (const s of swing) { s.o.rotation.z = drift(t * 0.35, s.s) * s.a; s.o.rotation.x = drift(t * 0.28, s.s + 7) * s.a * 1.4 } } }
}

export async function stall() {
  const root = new THREE.Group()
  const flame = uniform(0)
  const [post, plank, tin, bulbGlass, basket, crate, oldpot, cloth, cans] = await Promise.all([
    matter('old_wood_floor', { repeat: [0.2, 1.2] }), matter('blue_painted_planks', { repeat: [1.2, 1] }), matter('corrugated_iron_02', { repeat: [3, 1.2] }),
    model('lightbulb_01'), model('wicker_basket_01').catch(() => new THREE.Group()), model('plastic_crate_02'), model('brass_pot_01'), matter('gingham_check', { repeat: 0.6 }), model('can_rusted'),
  ])

  const b = boiler()
  const LIFT = 0.125
  b.group.position.set(-0.66, TOP + LIFT, -0.2)
  b.group.rotation.y = -0.12
  root.add(b.group)
  const iron = metal({ base: '#443c36', dark: '#1a1411', rough: 0.6, dents: 0.004, seed: 11 })
  const box = new THREE.Group()
  box.add(new THREE.Mesh(lathe([[0.1, 0], [0.128, 0.002], [0.13, 0.012], [0.121, 0.02], [0.121, 0.104], [0.132, 0.112], [0.134, 0.124], [0.1, 0.126]], 56), iron))
  const mouth = new THREE.Mesh(new THREE.BoxGeometry(0.088, 0.042, 0.02), iron)
  mouth.position.set(0, 0.05, 0.116)
  const ember = new THREE.MeshBasicNodeMaterial()
  const coal = mx_fractal_noise_float(positionLocal.mul(62).add(vec3(0, flame.mul(0.12), 0)), 3).mul(0.5).add(0.5)
  ember.colorNode = mix(vec3(0.05, 0.006, 0.002), vec3(3.4, 0.62, 0.09), smoothstep(0.42, 0.85, coal)).mul(mx_noise_float(vec3(flame.mul(1.7), 3, 1)).mul(0.25).add(0.9))
  const coals = new THREE.Mesh(new THREE.PlaneGeometry(0.07, 0.03), ember)
  coals.position.set(0, 0.05, 0.1267)
  box.add(mouth, coals)
  cast(box)
  coals.castShadow = false
  box.position.set(-0.66, TOP, -0.2)
  box.rotation.y = 0.35
  root.add(box)
  const tap = b.tap.clone().applyAxisAngle(new THREE.Vector3(0, 1, 0), -0.12).add(b.group.position)

  const burner = stove(flame)
  burner.position.set(0.66, TOP, -0.2)
  const k = kettle()
  k.position.set(0.66, TOP + 0.074, -0.2)
  k.rotation.y = -0.5
  root.add(burner, k)

  const j1 = jar('#c98a45', '#a8231c', 4), j2 = jar('#b5702c', '#1c4f8a', 8), j3 = jar('#d8b27a', '#a8231c', 12)
  j1.position.set(-1.0, TOP, -0.24); j2.position.set(-1.19, TOP, -0.17); j3.position.set(1.03, TOP, -0.25)
  j1.rotation.y = 1; j3.rotation.y = 2.2
  oldpot.position.set(1.27, TOP, -0.14); oldpot.scale.setScalar(0.8)
  crate.position.set(-1.5, TOP, -0.2); crate.rotation.y = 0.2
  basket.position.set(1.55, TOP, -0.2); basket.scale.setScalar(0.7)
  cans.position.set(0.4, TOP, -0.36); cans.scale.set(0.72, 0.8, 0.72); cans.rotation.y = 0.8
  root.add(j1, j2, j3, oldpot, crate, basket, cans)
  // spoons live in the tin
  const steel = metal({ base: '#c9c5bd', dark: '#8b857b', rough: 0.22, seed: 7 })
  for (let i = 0; i < 4; i++) {
    const s = new THREE.Group()
    const stem = new THREE.Mesh(new THREE.CapsuleGeometry(0.0022, 0.13, 4, 8).translate(0, 0.075, 0), steel)
    const bowl = new THREE.Mesh(new THREE.SphereGeometry(0.0125, 14, 10).scale(1, 1.35, 0.35).translate(0, 0.156, 0), steel)
    s.add(stem, bowl)
    s.position.set(0.4 + Math.cos(i * 1.7) * 0.018, TOP + 0.03, -0.36 + Math.sin(i * 1.7) * 0.018)
    s.rotation.set(Math.sin(i * 1.7) * 0.22, i, -Math.cos(i * 1.7) * 0.22)
    root.add(cast(s))
  }

  // --- a wet rag folded over the front corner
  cloth.color.set('#c9b6a4')
  cloth.roughness = 1
  const rag = new THREE.PlaneGeometry(0.2, 0.26, 40, 52)
  const rp = rag.attributes.position as THREE.BufferAttribute
  for (let i = 0; i < rp.count; i++) {
    const x = rp.getX(i), y = rp.getY(i)
    const fold = Math.sin(x * 46 + y * 11) * 0.004 + Math.sin(y * 31 - x * 17) * 0.004 + Math.sin(x * 90) * 0.0014
    rp.setXYZ(i, x * (1 - 0.18 * Math.abs(y) * 4) + Math.sin(y * 14) * 0.012, 0.009 + Math.max(0, fold) * 1.7, -y)
  }
  rag.computeVertexNormals()
  const ragMesh = new THREE.Mesh(rag, cloth)
  ;(cloth as any).side = THREE.DoubleSide
  ragMesh.position.set(0.46, TOP, 0.05); ragMesh.rotation.y = 0.7
  ragMesh.castShadow = ragMesh.receiveShadow = true
  root.add(ragMesh)

  // --- posts, beam, tin
  const poleGeo = new THREE.CylinderGeometry(0.035, 0.042, 2.5, 14, 8)
  for (const [x, z] of [[-1.38, -0.55], [1.38, -0.55]]) { const o = new THREE.Mesh(poleGeo, post); o.position.set(x, 1.22, z); o.rotation.z = x * 0.012; o.castShadow = o.receiveShadow = true; root.add(o) }
  const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.03, 3.4, 12, 6).rotateZ(Math.PI / 2), post)
  beam.position.set(0, 2.14, -0.53); beam.rotation.z = 0.008
  root.add(beam)
  ;(tin as any).side = THREE.DoubleSide
  tin.color.set('#8d8f90')
  const sheet = new THREE.PlaneGeometry(4.2, 2.3, 260, 1).rotateX(Math.PI / 2)
  const sp = sheet.attributes.position as THREE.BufferAttribute
  for (let i = 0; i < sp.count; i++) sp.setY(i, Math.sin(sp.getX(i) * 83) * 0.009 + Math.sin(sp.getX(i) * 1.9) * 0.012)
  sheet.computeVertexNormals()
  const roof = new THREE.Mesh(sheet, tin)
  roof.position.set(0, 2.33, 0.1); roof.rotation.x = 0.13
  roof.receiveShadow = true
  root.add(roof)

  // --- side walls keep the wide picture honest
  for (const s of [-1, 1]) {
    const w = new THREE.Mesh(new THREE.BoxGeometry(0.03, 2.4, 1.6), plank)
    w.position.set(s * 1.9, 1.2, 0.2); w.receiveShadow = true
    root.add(w)
  }
  const strips = sachets()
  root.add(strips.group)

  // --- the bulb, on its own wire
  const lamp = new THREE.Group()
  const hangY = 2.24
  lamp.position.set(BULB.x, hangY, BULB.z)
  const drop = hangY - BULB.y
  const wire = new THREE.Mesh(new THREE.CylinderGeometry(0.0022, 0.0022, drop - 0.08, 8).translate(0, -(drop - 0.08) / 2, 0), new THREE.MeshStandardNodeMaterial({ color: '#151312', roughness: 0.6 }))
  const holder = new THREE.Mesh(lathe([[0, 0], [0.012, 0], [0.018, -0.008], [0.019, -0.04], [0.016, -0.046], [0, -0.046]], 24).translate(0, -drop + 0.084, 0), new THREE.MeshStandardNodeMaterial({ color: '#1c1a19', roughness: 0.38 }))
  const hot = new THREE.MeshBasicNodeMaterial()
  const glow = uniform(1)
  hot.colorNode = vec3(1, 0.5, 0.16).mul(glow.mul(26))
  const filament = new THREE.Mesh(new THREE.SphereGeometry(0.0135, 20, 14), hot)
  filament.position.y = -drop
  const pear = new THREE.MeshBasicNodeMaterial()
  pear.colorNode = vec3(1, 0.52, 0.2).mul(glow.mul(9))
  const env = new THREE.Mesh(lathe([[0, -0.031], [0.012, -0.029], [0.023, -0.02], [0.029, -0.006], [0.0295, 0.004], [0.026, 0.017], [0.018, 0.031], [0.0135, 0.041], [0.0135, 0.05]], 36).translate(0, -drop, 0), pear)
  void bulbGlass
  lamp.add(wire, holder, env)
  root.add(lamp)

  const swing = spring(0, 0.72, 0.93)
  const swing2 = spring(0, 0.72, 0.93)
  return {
    root, tap, boilerTop: new THREE.Vector3(-0.66, TOP + 0.685, -0.2), spout: new THREE.Vector3(0.66, TOP, -0.2).add(new THREE.Vector3(-0.185, 0.225, 0).applyAxisAngle(new THREE.Vector3(0, 1, 0), -0.5)),
    glow, filament,
    nudge(a: number) { swing.kick(a); swing2.kick(a * 0.4) },
    step(dt: number, t: number, lampLight: THREE.SpotLight) {
      flame.value = t
      strips.step(t)
      swing.target = drift(t * 0.21, 51) * 0.02
      swing2.target = drift(t * 0.17, 52) * 0.02
      swing.step(dt); swing2.step(dt)
      lamp.rotation.set(swing2.value, 0, swing.value)
      const at = light.bulbAt.value as THREE.Vector3
      at.set(0, -drop, 0).applyEuler(lamp.rotation).add(lamp.position)
      lampLight.position.copy(at)
    },
  }
}
export type Stall = Awaited<ReturnType<typeof stall>>
void BACK; void FRONT; void LEFT; void RIGHT
