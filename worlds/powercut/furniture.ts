// What people put in a living room. Scans where they exist, carpentry where they do not.
import * as THREE from 'three/webgpu'
import { color, mix, mx_noise_float, positionLocal, smoothstep, uniform, uv, vec3 } from 'three/tsl'
import { model } from '@core/assets'
import { random } from '@core/feel'
import { block, canvas, finer, hose, lathe, Pile, rod, unpacked } from './kit.ts'
import { painted, plain, whole } from './materials.ts'
import { DOOR, FAN, FRIDGE, PASS, ROOM as R, SCREEN, TABLE, TUBE } from './plan.ts'

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z)

export interface Made {
  /** Stands still: gets baked. */
  still: THREE.Object3D[]
  /** Seen, but light passes through it in the bake. */
  airy: THREE.Object3D[]
  fan: THREE.Group; blades: THREE.Group
  tube: THREE.Mesh; tubeGlow: { value: number }; tubeEnds: { value: number }; tubeAfter: { value: number }
  lampRed: { value: number }
  fridge: THREE.Object3D; rattle: THREE.Object3D[]
  screen: THREE.Mesh
  hands: { hour: THREE.Object3D; minute: THREE.Object3D; second: THREE.Object3D }
  materials: THREE.Material[]
}

export async function furnish(): Promise<Made> {
  const [teak, door, brass, steelPaint] = await Promise.all([
    painted('dark_wood', '#6b3a20', { depth: 0.9, keep: 0.5, roughness: 0.75 }),
    painted('blue_painted_planks', '#3f6f78', { depth: 0.9, keep: 0.25, roughness: 0.8, scale: 1 }),
    Promise.resolve(plain('#b08d4a', 0.32, { metalness: 1 })),
    painted('beige_wall_001', '#d8d8cf', { depth: 0.5, roughness: 0.5 }),
  ])
  const enamel = plain('#e9e6dc', 0.35, { clearcoat: 0.3 })
  const ivory = plain('#d9cfb4', 0.42)
  const black = plain('#1a1918', 0.5)
  const steel = plain('#c6c8c8', 0.24, { metalness: 1 })
  const maroon = plain('#5d0f1a', 0.34, { clearcoat: 1, clearcoatRoughness: 0.12 })
  const maroonDark = plain('#3a0a11', 0.5)
  const chrome = plain('#d0d0d0', 0.12, { metalness: 1 })
  const lace = plain('#e8e0cc', 0.95)
  const materials: THREE.Material[] = [teak, door, brass, steelPaint, enamel, ivory, black, steel, maroon, maroonDark, chrome, lace]
  const still: THREE.Object3D[] = []
  const airy: THREE.Object3D[] = []

  // --- scans
  // too many small triangles to be worth a shadow by candlelight
  const busy = new Set(['potted_plant_02', 'plastic_broom', 'wicker_basket_01', 'cardboard_box_01', 'alarm_clock_01', 'carved_wooden_elephant', 'brass_pot_01', 'jug_01'])
  const coarse = new Set(['wooden_bookshelf_worn', 'CoffeeTable_01', 'side_table_01', 'Television_01', 'wooden_stool_01', 'metal_stool_02', 'plastic_monobloc_chair_01', 'fancy_picture_frame_01', 'boombox'])
  const get = async (id: string, x: number, y: number, z: number, ry = 0, s = 1, light = false) => {
    const o = await model(id)
    o.position.set(x, y, z); o.rotation.y = ry; o.scale.setScalar(s)
    o.updateWorldMatrix(true, true)
    o.traverse((x: any) => {
      if (!x.isMesh) return
      // one scan ships with its vertices painted black
      for (const m of [x.material].flat()) { m.vertexColors = false; whole(m) }
      x.geometry = coarse.has(id) ? finer(x.geometry, 0.11, x.matrixWorld.getMaxScaleOnAxis()) : unpacked(x.geometry)
    })
    if (busy.has(id)) o.traverse((x: any) => { x.userData.quiet = true })
    ;(light ? airy : still).push(o)
    return o
  }
  const scans = await Promise.all([
    get('sofa_03', 0.1, 0, 2.02, Math.PI),
    get('CoffeeTable_01', TABLE.x, 0, TABLE.z),
    get('Television_01', -1.25, 0.6, -2.06, SCREEN.turn, 1.16),
    get('wooden_bookshelf_worn', -1.99, 0, 0.12, Math.PI / 2, 0.92),
    get('boombox', -1.9, 1.178, 0.36, Math.PI / 2 - 0.1, 0.6),
    get('carved_wooden_elephant', -1.86, 1.178, -0.2, 1.2, 1.5),
    get('brass_pot_01', -1.93, 0.618, 0.42, 0.3, 0.75),
    get('jug_01', -1.9, 1.528, 0.42, 0.9, 0.95),
    get('plastic_monobloc_chair_01', -1.55, 0, 1.5, 2.2),
    get('side_table_01', 2.02, 0, -0.55, -Math.PI / 2, 0.86),
    get('potted_plant_04', 2.0, 0.475, -0.72, 0.4, 0.95),
    get('fancy_picture_frame_01', 2.285, 1.62, -0.5, -Math.PI / 2, 1),
    get('throw_pillows_01', 0.98, 0.42, 1.92, Math.PI - 0.35, 0.8),
    get('standing_picture_frame_01', -0.86, 1.13, -2.1, -Math.PI / 2 + 0.35, 0.72),
    get('round_spectacles', -0.16, TABLE.y + 0.523, 0.42, 0.5, 1),
    get('wooden_stool_01', 1.32, -0.03, -3.42, 0.4, 0.98),
    get('potted_plant_02', 2.02, -0.03, -3.5, 1.1, 1.05, true),
    get('planter_pot_clay', 1.86, -0.03, -3.02, 0.2, 0.9),
    get('plastic_broom', -0.8, -0.03, -2.84, 0.5, 0.95),
    get('wall_clock', 0.1, 1.95, 2.48, Math.PI, 0.95),
    get('metal_stool_02', -1.95, 0, -1.12, 0.3, 0.9),
    get('wicker_basket_01', -1.92, 0.36, 0.36, Math.PI / 2, 1.05),
    get('cardboard_box_01', -1.95, 0.1, -0.16, 0.06, 0.62),
    get('alarm_clock_01', -1.84, 1.178, 0.04, Math.PI / 2 + 0.3, 0.8),
  ])
  // forty years of elbows
  scans[1].traverse((x: any) => { if (x.isMesh) for (const m of [x.material].flat()) m.color.set('#b7a78f') })
  const clock = scans[19]
  const hand = (n: string) => clock.getObjectByName(n) ?? new THREE.Object3D()

  still.push(library(materials))
  // steel tins of rice and dal that never fitted in the kitchen
  const tins = new Pile('tins')
  for (const [x, y, z, r1, h] of [[-1.95, 1.528, -0.3, 0.085, 0.2], [-1.93, 1.528, -0.1, 0.075, 0.165], [-1.95, 1.528, 0.08, 0.066, 0.14], [-1.94, 0.618, -0.24, 0.1, 0.12], [-1.94, 0.744, -0.24, 0.085, 0.09]])
    tins.add(steel, lathe([[0, 0], [r1 - 0.004, 0], [r1, 0.005], [r1, h * 0.8], [r1 + 0.003, h * 0.81], [r1 + 0.003, h * 0.84], [r1, h * 0.85], [r1 - 0.003, h * 0.97], [r1 - 0.012, h], [0, h + 0.002]], 40), x, y, z)
  still.push(tins.done())

  // --- low cabinet under the television
  const cab = new Pile('cabinet')
  const cw = 1.32, ch = 0.52, cd = 0.46, cx = -1.24, cz = -2.23
  cab.add(teak, block(cw, 0.03, cd + 0.03, 0.006, 0.1), cx, 0.585, cz + 0.01)
  cab.add(teak, block(cw - 0.02, ch - 0.1, cd - 0.03, 0.003, 0.12), cx, 0.35, cz - 0.01)
  for (const s of [-1, 1]) {
    cab.add(teak, block(cw / 2 - 0.035, ch - 0.14, 0.02, 0.005, 0.1), cx + s * (cw / 4 - 0.006), 0.35, cz + cd / 2 - 0.012)
    cab.add(teak, block(cw / 2 - 0.16, ch - 0.26, 0.012, 0.005, 0.12), cx + s * (cw / 4 - 0.006), 0.35, cz + cd / 2 + 0.001)
    cab.add(brass, new THREE.SphereGeometry(0.012, 14, 10), cx + s * 0.045, 0.37, cz + cd / 2 + 0.018)
    for (const k of [-1, 1]) cab.add(teak, rod(V(cx + s * (cw / 2 - 0.09), 0.14, cz + k * (cd / 2 - 0.09)), V(cx + s * (cw / 2 - 0.06), 0, cz + k * (cd / 2 - 0.06)), 0.018, 10))
  }
  still.push(cab.done())

  // a crochet cloth under the set and one on the fridge
  still.push(doily(lace, 0.86, 0.5, -1.25, 0.603, -2.1, 0.1), doily(lace, 0.6, 0.62, FRIDGE.x, 1.383, FRIDGE.z + 0.01, 0.13))

  // --- fridge
  const fr = new Pile('fridge')
  const fw = 0.57, fh = 1.24, fd = 0.52
  const fx = FRIDGE.x, fz = FRIDGE.z
  fr.add(maroon, block(fw, fh, fd, 0.03, 0.09), fx, 0.13 + fh / 2, fz - 0.03)
  fr.add(black, block(fw - 0.03, fh - 0.05, 0.02, 0.004, 0.12), fx, 0.13 + fh / 2, fz + fd / 2 - 0.026)
  fr.add(maroon, block(fw + 0.004, fh - 0.09, 0.055, 0.024, 0.06), fx, 0.175 + fh / 2, fz + fd / 2 + 0.012)
  fr.add(maroonDark, block(fw - 0.02, 0.075, 0.02, 0.006, 0.08), fx, 0.172, fz + fd / 2 - 0.01)
  // handle, keyhole, badge
  fr.add(chrome, hose([V(fx - fw / 2 + 0.05, 1.06, fz + fd / 2 + 0.036), V(fx - fw / 2 + 0.05, 1.045, fz + fd / 2 + 0.07), V(fx - fw / 2 + 0.05, 0.9, fz + fd / 2 + 0.078), V(fx - fw / 2 + 0.05, 0.755, fz + fd / 2 + 0.07), V(fx - fw / 2 + 0.05, 0.74, fz + fd / 2 + 0.036)], 0.011, 30, 10))
  fr.add(chrome, block(0.11, 0.022, 0.006, 0.0025), fx - 0.02, 1.3, fz + fd / 2 + 0.042)
  fr.add(chrome, lathe([[0, 0.004], [0.007, 0.003], [0.009, 0], [0.009, -0.004]], 16), fx + fw / 2 - 0.05, 0.9, fz + fd / 2 + 0.04, 0, Math.PI / 2)
  // plastic stand
  fr.add(black, block(fw + 0.03, 0.035, fd + 0.02, 0.01, 0.12), fx, 0.112, fz - 0.02)
  for (const s of [-1, 1]) for (const k of [-1, 1]) fr.add(black, block(0.06, 0.1, 0.06, 0.012, 0.1), fx + s * (fw / 2 - 0.05), 0.05, fz - 0.02 + k * (fd / 2 - 0.06))
  // letters somebody arranged once
  const bright = ['#c9a21c', '#2b6f8f', '#b5432c', '#4a7d3a', '#d9d2c0'].map((c) => plain(c, 0.35))
  materials.push(...bright)
  const mags: [number, number, number, number][] = [[-0.06, 1.12, 0, 0.2], [0.02, 1.135, 1, -0.3], [0.09, 1.11, 2, 0.1], [0.16, 1.128, 3, 0.5], [0.12, 0.96, 4, -0.1]]
  for (const [mx, my, c, a] of mags) fr.add(bright[c], c === 4 ? block(0.1, 0.13, 0.002, 0.0008) : block(0.026, 0.036, 0.008, 0.003), fx + mx, my, fz + fd / 2 + 0.042, 0, 0, a)
  const fridge = fr.done()
  still.push(fridge)

  // what rattles on top of it
  const rattle: THREE.Object3D[] = []
  const tin = new Pile('tin')
  tin.add(steel, lathe([[0, 0], [0.07, 0], [0.072, 0.004], [0.072, 0.135], [0.0745, 0.137], [0.0745, 0.142], [0.072, 0.145], [0.069, 0.16], [0.03, 0.172], [0.012, 0.174], [0.012, 0.186], [0.009, 0.19], [0, 0.19]], 36), fx - 0.14, 1.388, fz - 0.02)
  const bottle = new Pile('bottle')
  const glass = plain('#4d2a12', 0.12, { clearcoat: 1 })
  const cap = plain('#c23b22', 0.4)
  materials.push(glass, cap)
  const bp: [number, number][] = [[0, 0], [0.034, 0.001], [0.037, 0.006], [0.037, 0.15], [0.034, 0.175], [0.016, 0.2], [0.0135, 0.215], [0.0135, 0.235]]
  bottle.add(glass, lathe(bp, 28), fx + 0.02, 1.388, fz + 0.06).add(cap, lathe([[0.0155, 0], [0.0155, 0.02], [0.013, 0.023], [0, 0.023]], 20), fx + 0.02, 1.388 + 0.226, fz + 0.06)
  bottle.add(glass, lathe(bp.map(([a, b]) => [a * 0.8, b * 0.86]), 28), fx + 0.11, 1.388, fz + 0.02).add(bright[0], lathe([[0.0125, 0], [0.0125, 0.018], [0, 0.02]], 20), fx + 0.11, 1.388 + 0.195, fz + 0.02)
  for (const o of [tin.done(), bottle.done()]) { rattle.push(o); still.push(o) }

  // voltage stabiliser on the wall beside it, with its cable
  const stab = new Pile('stabiliser')
  stab.add(steelPaint, block(0.2, 0.15, 0.1, 0.008, 0.07), fx - 0.02, 1.86, R.z0 + 0.055)
  stab.add(black, block(0.075, 0.045, 0.004, 0.001), fx - 0.05, 1.875, R.z0 + 0.107)
  stab.add(black, hose([V(fx + 0.06, 1.79, R.z0 + 0.03), V(fx + 0.09, 1.62, R.z0 + 0.02), V(fx + 0.07, 1.45, R.z0 + 0.015), V(fx + 0.1, 1.2, R.z0 + 0.015)], 0.0045))
  still.push(stab.done())

  // --- switchboard, conduit, socket
  const sb = new Pile('switchboard')
  const sx = -0.1, sy = 1.36, sz = R.z0
  sb.add(ivory, block(0.235, 0.15, 0.036, 0.006, 0.06), sx, sy, sz + 0.018)
  for (let i = 0; i < 4; i++) sb.add(enamel, block(0.024, 0.046, 0.012, 0.004), sx - 0.092 + i * 0.031, sy + 0.032, sz + 0.039, 0, i === 2 ? 0.12 : -0.12)
  sb.add(black, lathe([[0, 0.02], [0.013, 0.02], [0.016, 0.017], [0.018, 0], [0.02, 0]], 22), sx + 0.068, sy + 0.03, sz + 0.036, 0, Math.PI / 2)
  sb.add(black, block(0.052, 0.052, 0.004, 0.001), sx - 0.06, sy - 0.036, sz + 0.036)
  sb.add(enamel, block(0.022, 0.03, 0.012, 0.004), sx, sy - 0.036, sz + 0.038, 0, -0.12)
  const pvc = enamel
  sb.add(pvc, block(0.022, 2.85 - sy - 0.075, 0.012, 0.002, 0.2), sx, (2.85 + sy + 0.075) / 2, sz + 0.006)
  sb.add(pvc, block(1.72, 0.022, 0.012, 0.002, 0.2), sx - 0.85, 2.43, sz + 0.006)
  sb.add(pvc, block(0.022, 0.1, 0.012, 0.002, 0.2), TUBE.a.x + 0.35, 2.39, sz + 0.006)
  sb.add(pvc, block(0.022, 0.012, 1.4, 0.002, 0.2), sx, R.h - 0.006, sz + 0.7)
  sb.add(black, hose([V(sx - 0.06, sy - 0.05, sz + 0.05), V(sx - 0.07, sy - 0.2, sz + 0.06), V(sx - 0.25, 0.75, sz + 0.03), V(-0.62, 0.66, sz + 0.05)], 0.004))
  still.push(sb.done())
  const lampRed = uniform(0)
  const neon = new THREE.MeshBasicNodeMaterial()
  neon.colorNode = mix(color('#3a0d08'), color('#ff3a18').mul(3), lampRed)
  const pip = new THREE.Mesh(new THREE.SphereGeometry(0.0055, 12, 8), neon)
  pip.position.set(sx + 0.03, sy - 0.036, sz + 0.037)
  airy.push(pip)

  // --- tube light
  const tl = new Pile('batten')
  const ty = TUBE.a.y, tz = R.z0
  const mid = (TUBE.a.x + TUBE.b.x) / 2, len = TUBE.b.x - TUBE.a.x
  tl.add(enamel, block(len + 0.07, 0.036, 0.034, 0.006, 0.08), mid, ty + 0.012, tz + 0.017)
  tl.add(enamel, block(0.16, 0.046, 0.044, 0.006, 0.06), mid + 0.22, ty + 0.014, tz + 0.03)
  for (const s of [-1, 1]) {
    tl.add(enamel, block(0.022, 0.056, 0.092, 0.008, 0.03), mid + s * (len / 2 + 0.014), ty + 0.002, tz + 0.05)
    tl.add(steel, lathe([[0, 0], [TUBE.r + 0.0008, 0], [TUBE.r + 0.0008, 0.018], [0, 0.018]], 20), mid + s * (len / 2 - (s > 0 ? 0.016 : 0.002)), ty, TUBE.a.z, 0, 0, -Math.PI / 2)
  }
  tl.add(enamel, lathe([[0, 0.034], [0.009, 0.034], [0.0105, 0.031], [0.0105, 0]], 18), mid - 0.3, ty - 0.004, tz + 0.034, 0, Math.PI / 2)
  still.push(tl.done())
  const tubeGlow = uniform(0), tubeEnds = uniform(0), tubeAfter = uniform(0)
  const tm = new THREE.MeshBasicNodeMaterial()
  const along = uv().y.sub(0.5).abs().mul(2)
  const burnt = smoothstep(1.0, 0.9, along).mul(0.75).add(0.25)
  tm.colorNode = color('#e6f6ff').mul(tubeGlow).mul(burnt).mul(9)
    .add(color('#ff7a2a').mul(tubeEnds).mul(smoothstep(0.88, 1.0, along)).mul(2.4))
    .add(color('#86ffd0').mul(tubeAfter).mul(burnt))
    .add(color('#8a938f').mul(0.0))
  const tube = new THREE.Mesh(new THREE.CylinderGeometry(TUBE.r, TUBE.r, len - 0.03, 20, 24), tm)
  tube.rotation.z = Math.PI / 2
  tube.position.set(mid, ty, TUBE.a.z)

  // --- ceiling fan: brown, three blades, wobbling a little since 1994
  const fan = new THREE.Group()
  const brown = plain('#3b2416', 0.33)
  const bladeMat = plain('#57371f', 0.38, { side: THREE.DoubleSide })
  bladeMat.colorNode = mix(color('#4b2d18'), color('#7a6a58'), smoothstep(0.35, 0.9, mx_noise_float(positionLocal.mul(vec3(3, 1, 22))).mul(0.5).add(uv().y.mul(0.5))).mul(0.5))
  const gold = plain('#a5823d', 0.35, { metalness: 1 })
  materials.push(brown, bladeMat, gold)
  const hung = new Pile('fanrod')
  hung.add(brown, rod(V(0, 0.05, 0), V(0, R.h - FAN.y, 0), 0.011, 12)).add(brown, lathe([[0.012, 0], [0.03, 0.004], [0.052, 0.03], [0.056, 0.05], [0.056, 0.055]], 28), 0, R.h - FAN.y - 0.055, 0)
  hung.add(brown, lathe([[0.012, 0.05], [0.04, 0.045], [0.05, 0.02], [0.05, 0]], 28), 0, 0.05, 0)
  fan.add(hung.done())
  const blades = new THREE.Group()
  const hub = new Pile('fanhub')
  hub.add(brown, lathe([[0, -0.052], [0.04, -0.05], [0.075, -0.04], [0.098, -0.02], [0.104, 0.0], [0.1, 0.022], [0.07, 0.042], [0.03, 0.05], [0, 0.05]], 44))
  hub.add(gold, lathe([[0.099, -0.021], [0.1025, -0.016], [0.106, -0.008], [0.1055, -0.002]], 44))
  hub.add(gold, lathe([[0, -0.056], [0.02, -0.054], [0.026, -0.05]], 24))
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2
    const b = bladeGeometry()
    const arm = block(0.12, 0.004, 0.045, 0.0018, 0.05)
    hub.add(gold, arm, Math.cos(a) * 0.14, -0.004, -Math.sin(a) * 0.14, a)
    hub.add(bladeMat, b, Math.cos(a) * 0.17, 0, -Math.sin(a) * 0.17, a)
  }
  blades.add(hub.done())
  fan.add(blades)
  fan.position.copy(FAN)

  // --- balcony door: frame inside the wall, two leaves folded back outside
  const dr = new Pile('door')
  const dw = DOOR.x1 - DOOR.x0
  const f = 0.06
  dr.add(door, block(f, DOOR.h, 0.1, 0.004, 0.2), DOOR.x0 + f / 2, DOOR.h / 2, R.z0 - 0.12)
  dr.add(door, block(f, DOOR.h, 0.1, 0.004, 0.2), DOOR.x1 - f / 2, DOOR.h / 2, R.z0 - 0.12)
  dr.add(door, block(dw - 2 * f, f, 0.1, 0.004, 0.2), (DOOR.x0 + DOOR.x1) / 2, DOOR.h - f / 2, R.z0 - 0.12)
  for (const s of [-1, 1]) {
    const lw = dw / 2 - f + 0.01
    const hx = s < 0 ? DOOR.x0 + f : DOOR.x1 - f
    const swing = s < 0 ? 1.95 : 2.2
    const leaf = new THREE.Group()
    const lp = new Pile('leaf')
    lp.add(door, block(lw, DOOR.h - f - 0.02, 0.034, 0.004, 0.16), -s * lw / 2, (DOOR.h - f) / 2, 0)
    for (const [y, h] of [[0.52, 0.72], [1.36, 0.72], [1.9, 0.18]]) for (const z of [-0.018, 0.018]) {
      lp.add(door, block(lw - 0.16, h, 0.01, 0.005, 0.2), -s * lw / 2, y, z)
    }
    lp.add(brass, rod(V(-s * (lw - 0.05), 0.95, 0.03), V(-s * (lw - 0.05), 1.09, 0.03), 0.007, 10)).add(brass, rod(V(-s * (lw - 0.03), 1.28, 0.026), V(-s * (lw - 0.18), 1.28, 0.026), 0.005, 8))
    leaf.add(...lp.done().children)
    leaf.name = 'leaf'
    leaf.position.set(hx, 0, R.z0 - 0.17)
    leaf.rotation.y = s * swing
    still.push(leaf)
  }
  still.push(dr.done())
  const sill = new Pile('sill')
  sill.add(plain('#5a5148', 0.55), block(dw, 0.03, DOOR.wall + 0.02, 0.006, 0.12), (DOOR.x0 + DOOR.x1) / 2, 0.006, R.z0 - DOOR.wall / 2)
  // kitchen doorway frame, skirting all round
  const pz = (PASS.z0 + PASS.z1) / 2, pw = PASS.z1 - PASS.z0
  for (const k of [-1, 1]) sill.add(door, block(0.14, PASS.h, 0.05, 0.004, 0.2), R.x1 + 0.055, PASS.h / 2, pz + k * (pw / 2 - 0.02))
  sill.add(door, block(0.14, 0.05, pw, 0.004, 0.2), R.x1 + 0.055, PASS.h - 0.02, pz)
  const skirt = plain('#4a3029', 0.45)
  const sk = (x0: number, z0: number, x1: number, z1: number) => {
    const l = Math.hypot(x1 - x0, z1 - z0)
    sill.add(skirt, block(l, 0.1, 0.012, 0.003, 0.2), (x0 + x1) / 2, 0.05, (z0 + z1) / 2, Math.atan2(-(z1 - z0), x1 - x0))
  }
  sk(R.x0, R.z0 + 0.006, DOOR.x0, R.z0 + 0.006); sk(DOOR.x1, R.z0 + 0.006, R.x1, R.z0 + 0.006)
  sk(R.x0 + 0.006, R.z0, R.x0 + 0.006, R.z1); sk(R.x1 - 0.006, R.z0, R.x1 - 0.006, PASS.z0); sk(R.x1 - 0.006, PASS.z1, R.x1 - 0.006, R.z1); sk(R.x0, R.z1 - 0.006, R.x1, R.z1 - 0.006)
  materials.push(skirt)
  still.push(sill.done())

  // --- rug, newspaper, remote, tumbler, slippers
  const rug = new THREE.Mesh(new THREE.PlaneGeometry(2.3, 1.5, 24, 16), plain('#ffffff', 0.98))
  ;(rug.material as THREE.MeshPhysicalNodeMaterial).map = canvas(1024, 660, drawRug)
  ;(rug.material as any).userData.mean = '#6e3a2c'
  rug.rotation.set(-Math.PI / 2, 0, 0.03)
  rug.position.set(0.12, 0.006, 0.3)
  rug.receiveShadow = true
  rug.name = 'rug'
  materials.push(rug.material as THREE.Material)
  still.push(rug)

  const paper = plain('#ffffff', 0.9)
  paper.map = canvas(512, 360, drawPaper)
  paper.userData.mean = '#a8a294'
  materials.push(paper)
  const news = new Pile('newspaper')
  for (let i = 0; i < 4; i++) news.add(paper, sheet(0.36 - i * 0.004, 0.27, 0.0014 + i * 0.0016), -0.33, TABLE.y + 0.5235 + i * 0.0015, 0.16 - i * 0.002, 0.32 + i * 0.018)
  still.push(news.done())

  const bits = new Pile('bits')
  bits.add(black, block(0.046, 0.017, 0.17, 0.006, 0.04), 0.58, 0.532, 0.4, -0.35)
  for (let i = 0; i < 12; i++) bits.add(bright[4], block(0.007, 0.003, 0.005, 0.001), 0.58 + 0.94 * ((i % 3) - 1) * 0.012 - 0.34 * (Math.floor(i / 3) * 0.018 - 0.02), 0.5415, 0.4 + 0.34 * ((i % 3) - 1) * 0.012 + 0.94 * (Math.floor(i / 3) * 0.018 - 0.02), -0.35)
  bits.add(steel, lathe([[0, 0.003], [0.028, 0.003], [0.03, 0.006], [0.037, 0.112], [0.0385, 0.114], [0.0365, 0.114], [0.029, 0.008], [0, 0.007]], 40), 0.42, 0.523, 0.16)
  const rubber = plain('#1f3f66', 0.7), strap = plain('#c7cbd0', 0.5)
  materials.push(rubber, strap)
  for (const [x, z, a] of [[1.62, -1.45, 0.4], [1.75, -1.36, 0.1]]) slipper(bits, rubber, strap, x, z, a)
  still.push(bits.done())

  // --- the wall behind the sofa and beside the kitchen
  const walls = new Pile('pictures')
  const cal = plain('#ffffff', 0.7)
  cal.map = canvas(384, 640, drawCalendar)
  cal.userData.mean = '#b9a98a'
  materials.push(cal)
  const calG = new THREE.PlaneGeometry(0.3, 0.5, 4, 8)
  const cp = calG.attributes.position
  for (let i = 0; i < cp.count; i++) cp.setZ(i, 0.004 + 0.02 * Math.max(0, -cp.getY(i)) ** 1.5 * (1 + cp.getX(i)))
  calG.computeVertexNormals()
  walls.add(cal, calG, R.x1 - 0.004, 1.62, 0.32, -Math.PI / 2)
  walls.add(steel, new THREE.SphereGeometry(0.004, 8, 6), R.x1 - 0.004, 1.885, 0.32)
  still.push(walls.done())

  // --- a corner of kitchen, enough for a glance
  const kit = new Pile('kitchen')
  const granite = plain('#23211f', 0.2)
  materials.push(granite)
  kit.add(granite, block(2.06, 0.04, 0.6, 0.006, 0.2), 3.46, 0.84, 0.42).add(steelPaint, block(2.04, 0.82, 0.5, 0.004, 0.2), 3.46, 0.41, 0.38)
  kit.add(steel, block(0.62, 0.05, 0.34, 0.012, 0.1), 3.2, 0.89, 0.42)
  for (const k of [-1, 1]) kit.add(black, lathe([[0, 0], [0.09, 0], [0.09, 0.012], [0.05, 0.016], [0, 0.016]], 20), 3.2 + k * 0.16, 0.92, 0.42)
  // the pressure cooker
  kit.add(steel, lathe([[0, 0], [0.105, 0], [0.112, 0.01], [0.112, 0.13], [0.116, 0.132], [0.116, 0.142], [0.09, 0.158], [0.03, 0.17], [0, 0.171]], 32), 3.04, 0.94, 0.42)
  kit.add(black, block(0.2, 0.022, 0.028, 0.008, 0.06), 3.04, 1.075, 0.6, Math.PI / 2).add(black, lathe([[0, 0], [0.011, 0], [0.011, 0.03], [0.006, 0.036], [0, 0.036]], 14), 3.04, 1.11, 0.42)
  for (let i = 0; i < 9; i++) kit.add(steel, lathe([[0, 0], [0.05, 0], [0.056, 0.01], [0.056, 0.1 + (i % 3) * 0.03], [0.06, 0.103 + (i % 3) * 0.03], [0.04, 0.12 + (i % 3) * 0.03], [0, 0.125 + (i % 3) * 0.03]], 18), 2.7 + i * 0.17, 1.52, 0.24)
  kit.add(teak, block(1.7, 0.025, 0.24, 0.004, 0.2), 3.4, 1.505, 0.23)
  still.push(kit.done())

  // --- the screen glows on its own
  const screen = new THREE.Mesh(curvedScreen(SCREEN.w, SCREEN.h), new THREE.MeshBasicNodeMaterial())
  screen.position.copy(SCREEN.c)
  screen.rotation.y = SCREEN.turn
  return {
    still, airy, fan, blades, tube, tubeGlow, tubeEnds, tubeAfter, lampRed, fridge, rattle, screen,
    hands: { hour: hand('wall_clock_hours_hand'), minute: hand('wall_clock_minute_hand'), second: hand('wall_clock_second_hand') }, materials,
  }
}

/** Two shelves of schoolbooks, novels from railway stations and one good dictionary. */
function library(materials: THREE.Material[]) {
  const r = random(64)
  const cloth = plain('#ffffff', 0.72)
  const rows = 16
  cloth.map = canvas(512, 512, (x, w, h) => {
    const inks = ['#e9dcb8', '#1b1a18', '#d9b23f', '#f1ece0']
    const covers = ['#7c2a22', '#1f3b57', '#3f5a34', '#b98a3a', '#5a4632', '#8d8a80', '#24302c', '#a34a2c', '#c9bfa4', '#36264a', '#74563c', '#2d5f63', '#c4572f', '#4a4a4c', '#d5c9a8', '#6d1f2f']
    const names = ['PHYSICS  XII', 'Concise Oxford', 'MALGUDI', 'Organic Chemistry', 'Ponniyin Selvan', 'R. S. AGGARWAL', 'Atlas', 'The Guide', 'Trigonometry', 'WREN & MARTIN', 'Railway Tales', 'BIOLOGY', 'Gitanjali', 'Letters', 'Home Science', 'Year Book']
    for (let i = 0; i < rows; i++) {
      const y = (i * h) / rows, rh = h / rows
      x.fillStyle = covers[i]; x.fillRect(0, y, w, rh)
      x.fillStyle = inks[i % 4]; x.fillRect(26, y + 2, 5, rh - 4); x.fillRect(w - 34, y + 2, 5, rh - 4)
      x.font = `700 ${19 + (i % 3) * 2}px Georgia, serif`; x.textBaseline = 'middle'; x.textAlign = 'center'; x.fillText(names[i], w * 0.52, y + rh * 0.54, w * 0.7)
      for (let k = 0; k < 60; k++) { x.fillStyle = `rgba(255,240,215,${r() * 0.12})`; x.fillRect(r() * w, y + r() * rh, 1 + r() * 14, 1) }
    }
  })
  cloth.userData.mean = '#6a5a48'
  const page = plain('#c9b98f', 0.95)
  materials.push(cloth, page)
  const p = new Pile('books')
  const put = (x: number, y: number, z: number, t: number, h: number, d: number, i: number, lean: number, flat = false) => {
    const g = block(d, h, t, 0.0022, 0.12)
    // every face reads the spine's strip of the sheet, along the height of the book
    const q = g.attributes.position, uv = g.attributes.uv
    for (let k = 0; k < q.count; k++) uv.setXY(k, q.getY(k) / h + 0.5, 1 - (i + 0.5 - (q.getZ(k) / t) * 0.9) / rows)
    const leaves = block(d - 0.006, h - 0.007, t - 0.0045, 0.0006, 0.12)
    leaves.translate(-0.0036, 0.0035, 0)
    // spines look into the room, +x
    for (const [m, o] of [[cloth, g], [page, leaves]] as const) { if (flat) o.rotateX(Math.PI / 2); p.add(m, o, x, y, z, flat ? lean : 0, flat ? 0 : lean) }
  }
  for (const [y, z0, z1, x] of [[0.884, -0.44, 0.16, -1.9], [0.884, 0.36, 0.68, -1.92], [0.36, -0.44, 0.06, -1.9]]) {
    let z = z0
    while (z < z1) {
      const t = r.range(0.012, 0.044), h = r.range(0.165, 0.225), last = z + t > z1 - 0.05
      put(x - r() * 0.02, y + h / 2 + (last ? -0.004 : 0), z + t / 2 + (last ? 0.02 : 0), t, h, r.range(0.12, 0.16), r.int(0, rows - 1), last ? -0.2 : r.range(-0.012, 0.012))
      z += t + 0.0012
    }
  }
  let y = 0.884
  for (let i = 0; i < 4; i++) { const t = r.range(0.02, 0.036); put(-1.9, y + t / 2, 0.27, t, 0.2 - i * 0.012, 0.145, r.int(0, rows - 1), r.range(-0.15, 0.15), true); y += t }
  return p.done()
}

/** A cambered, twisted tin blade with a rounded tip. Starts at x 0, runs along +X. */
function bladeGeometry() {
  const g = new THREE.PlaneGeometry(0.44, 0.135, 18, 6)
  g.rotateX(-Math.PI / 2)
  g.translate(0.22, 0, 0)
  const p = g.attributes.position
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), k = x / 0.44
    let z = p.getZ(i)
    const round = Math.sqrt(Math.max(0, 1 - Math.max(0, (k - 0.93) / 0.07) ** 2))
    z *= (0.8 + 0.2 * Math.min(1, k * 2.5)) * (0.35 + 0.65 * round)
    const twist = 0.2 - 0.07 * k
    p.setXYZ(i, x, z * -twist - (z * z) * 1.6 + 0.004, z)
  }
  g.computeVertexNormals()
  return g
}

function curvedScreen(w: number, h: number) {
  const g = new THREE.PlaneGeometry(w, h, 16, 12)
  const p = g.attributes.position
  for (let i = 0; i < p.count; i++) p.setZ(i, 0.018 * (1 - (p.getX(i) / (w / 2)) ** 2 * 0.6 - (p.getY(i) / (h / 2)) ** 2 * 0.4))
  g.computeVertexNormals()
  return g
}

function doily(mat: THREE.Material, w: number, d: number, x: number, y: number, z: number, hang: number) {
  const g = new THREE.PlaneGeometry(w, d + hang, 30, 24)
  g.rotateX(-Math.PI / 2)
  const p = g.attributes.position
  for (let i = 0; i < p.count; i++) {
    let zz = p.getZ(i) + hang / 2
    const xx = p.getX(i)
    let yy = 0.0015
    const over = zz - d / 2
    if (over > 0) {
      const scallop = 0.012 * Math.abs(Math.sin((xx / w) * Math.PI * 9))
      yy -= over + (over > hang * 0.8 ? scallop - 0.012 : 0)
      zz = d / 2 + 0.006 + Math.sin(xx * 34) * 0.004 * (over / hang) + over * 0.08
    }
    p.setXYZ(i, xx, yy, zz)
  }
  g.computeVertexNormals()
  const m = new THREE.Mesh(g, mat)
  m.position.set(x, y, z)
  m.name = 'doily'
  m.castShadow = m.receiveShadow = true
  return m
}

function sheet(w: number, d: number, lift: number) {
  const g = new THREE.PlaneGeometry(w, d, 14, 6)
  g.rotateX(-Math.PI / 2)
  const p = g.attributes.position
  for (let i = 0; i < p.count; i++) {
    const k = p.getX(i) / w + 0.5
    p.setY(i, lift * 0.4 + 0.012 * Math.max(0, k - 0.72) ** 1.5 * 4 + Math.sin(k * 9 + p.getZ(i) * 14) * 0.0009)
  }
  g.computeVertexNormals()
  return g
}

function slipper(pile: Pile, sole: THREE.Material, strap: THREE.Material, x: number, z: number, a: number) {
  const s = new THREE.Shape()
  s.moveTo(-0.03, 0.12); s.bezierCurveTo(-0.055, 0.05, -0.03, -0.02, -0.037, -0.08); s.bezierCurveTo(-0.04, -0.14, 0.035, -0.14, 0.035, -0.08)
  s.bezierCurveTo(0.03, -0.01, 0.06, 0.05, 0.045, 0.11); s.bezierCurveTo(0.03, 0.15, -0.015, 0.15, -0.03, 0.12)
  const g = new THREE.ExtrudeGeometry(s, { depth: 0.014, bevelSize: 0.002, bevelThickness: 0.002, bevelSegments: 2, curveSegments: 10 })
  g.rotateX(-Math.PI / 2)
  pile.add(sole, g, x, 0.003, z, a)
  const toe = [0.004, 0.018, -0.085] as const
  for (const k of [-1, 1]) {
    const h = hose([V(...toe), V(k * 0.022, 0.045, -0.05), V(k * 0.036, 0.04, -0.005), V(k * 0.036, 0.016, 0.03)], 0.0045, 14, 6)
    pile.add(strap, h, x, 0.003, z, a)
  }
}

function drawRug(x: CanvasRenderingContext2D, w: number, h: number) {
  x.fillStyle = '#6d2a22'; x.fillRect(0, 0, w, h)
  const bands = ['#1f2d3f', '#b88a3c', '#6d2a22', '#d3c3a0', '#1f2d3f', '#7d3426']
  for (const side of [0, 1]) bands.forEach((c, i) => { x.fillStyle = c; const bw = [26, 10, 30, 8, 40, 14][i]; const o = [20, 46, 56, 86, 94, 134][i]; x.fillRect(side ? w - o - bw : o, 0, bw, h) })
  x.fillStyle = '#d3c3a0'
  for (let j = 0; j < 9; j++) for (const cx of [w * 0.32, w * 0.5, w * 0.68]) { const cy = ((j + 0.5) * h) / 9; x.save(); x.translate(cx, cy); x.rotate(Math.PI / 4); x.fillStyle = j % 2 ? '#b88a3c' : '#1f2d3f'; x.fillRect(-15, -15, 30, 30); x.fillStyle = '#6d2a22'; x.fillRect(-7, -7, 14, 14); x.restore() }
  for (let y = 0; y < h; y += 2) { x.fillStyle = `rgba(0,0,0,${0.05 + 0.12 * Math.abs(Math.sin(y * 12.9898) % 1)})`; x.fillRect(0, y, w, 1) }
  for (let i = 0; i < 900; i++) { x.fillStyle = `rgba(230,215,190,${Math.random() * 0.08})`; x.fillRect(Math.random() * w, Math.random() * h, 1 + Math.random() * 40, 1) }
}

function drawPaper(x: CanvasRenderingContext2D, w: number, h: number) {
  x.fillStyle = '#d8d1bf'; x.fillRect(0, 0, w, h)
  x.fillStyle = '#1c1a17'
  x.font = '700 44px Georgia, serif'; x.textAlign = 'center'; x.fillText('The Evening Post', w / 2, 46)
  x.fillRect(16, 58, w - 32, 2)
  x.font = '700 26px Georgia, serif'; x.textAlign = 'left'; x.fillText('Mercury at 41, no rain this week', 18, 90)
  x.fillStyle = '#7d776b'; x.fillRect(18, 104, 200, 128)
  x.fillStyle = '#4b473f'; x.beginPath(); x.moveTo(18, 232); x.lineTo(90, 150); x.lineTo(150, 200); x.lineTo(218, 160); x.lineTo(218, 232); x.fill()
  x.fillStyle = 'rgba(28,26,23,.72)'
  for (const [cx, cy, n] of [[232, 108, 15], [326, 108, 28], [420, 108, 28], [18, 244, 13], [125, 244, 13], [232, 244, 13]]) for (let i = 0; i < n; i++) if (cy + i * 8 < h - 8) x.fillRect(cx, cy + i * 8, 84 - (i % 5 === 4 ? 30 : Math.random() * 6), 3)
  x.fillStyle = 'rgba(0,0,0,.12)'; x.fillRect(w / 2 - 1, 0, 2, h)
}

function drawCalendar(x: CanvasRenderingContext2D, w: number, h: number) {
  x.fillStyle = '#e7dcc2'; x.fillRect(0, 0, w, h)
  const g = x.createLinearGradient(0, 0, 0, 270); g.addColorStop(0, '#d98a3a'); g.addColorStop(0.55, '#e9c27a'); g.addColorStop(1, '#4b6f73')
  x.fillStyle = g; x.fillRect(14, 14, w - 28, 262)
  x.fillStyle = '#f6e3a8'; x.beginPath(); x.arc(w * 0.62, 150, 28, 0, 7); x.fill()
  x.fillStyle = '#2d4a4d'; x.fillRect(14, 196, w - 28, 80)
  x.fillStyle = '#1d2b2c'; x.beginPath(); x.moveTo(70, 210); x.quadraticCurveTo(150, 246, 240, 206); x.lineTo(214, 230); x.quadraticCurveTo(150, 244, 92, 230); x.fill(); x.fillRect(150, 110, 3, 110); x.beginPath(); x.moveTo(153, 112); x.lineTo(212, 200); x.lineTo(153, 204); x.fill()
  x.fillStyle = '#7c1f1a'; x.fillRect(14, 282, w - 28, 44)
  x.fillStyle = '#f3e6c6'; x.font = '700 25px Georgia, serif'; x.textAlign = 'center'; x.fillText('Lakshmi General Stores', w / 2, 312)
  x.fillStyle = '#7c1f1a'; x.font = '700 38px Georgia, serif'; x.fillText('APRIL', w / 2, 368)
  x.font = '700 21px Helvetica, Arial'
  'SMTWTFS'.split('').forEach((c, i) => { x.fillStyle = i ? '#27231d' : '#b3261c'; x.fillText(c, 40 + i * 51, 400) })
  for (let d = 1; d <= 30; d++) { const c = (d + 2) % 7, r = Math.floor((d + 2) / 7); x.fillStyle = c ? '#27231d' : '#b3261c'; x.fillText(String(d), 40 + c * 51, 434 + r * 38) }
  x.strokeStyle = '#1c3f8f'; x.lineWidth = 3; x.beginPath(); x.ellipse(40 + 4 * 51, 465, 20, 17, 0.2, 0, 7); x.stroke()
}
