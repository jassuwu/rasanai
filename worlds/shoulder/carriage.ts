import * as THREE from 'three/webgpu'
import {
  Fn, abs, attribute, clamp as tclamp, dot, float, floor, fract, length, max, min, mix, mx_noise_float, normalMap, normalView, normalWorld, positionLocal,
  positionWorld, screenUV, sin, smoothstep, step, texture, uniform, uv, vec2, vec3, vec4, positionViewDirection, cameraPosition, cameraProjectionMatrix, cameraViewMatrix, exp, reflect,
  materialSheen, interleavedGradientNoise, screenCoordinate,
} from 'three/tsl'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { model } from '@core/assets'
import { cloth } from './unpack.ts'
import { clamp, damp, random, smooth, spring } from '@core/feel'
import type { Stage } from '@core/stage'
import { family, its } from './family.ts'
import { hard } from './hard.ts'
import { CEIL, EYES, FAR, GLASS, NEAR, SEAT, WINDOW } from './dims.ts'
import type { Rail } from './rail.ts'

export interface Carriage {
  /** Light from the street this frame: its lamp, what it gives everywhere, and the band that is sliding through. */
  street(lamp: THREE.Vector3, spill: THREE.Color, sweep: THREE.Color, centre: number, behind: boolean): void
  /** How bright the city stands in the wet floor. */
  uStreet: { value: number }
  /** The two of you, as balls that stand in the way of light from behind: x, y, z, radius. */
  heads: THREE.Vector4[]
  root: THREE.Group
  /** The pane across from you. Its picture is set by the mirror module. */
  key: THREE.SpotLight
  spark: THREE.PointLight
  update(dt: number, t: number): void
}

const X0 = -8.6, X1 = 4.6
const M = new THREE.Matrix4()
const place = (g: THREE.BufferGeometry, x: number, y: number, z: number, rx = 0, ry = 0, rz = 0) =>
  g.applyMatrix4(M.makeRotationFromEuler(new THREE.Euler(rx, ry, rz)).setPosition(x, y, z))
/** Every rounded box is this one with its corners pulled apart. The carriage has hundreds, and measuring each anew took longer than all the rest of it. */
const cube = new RoundedBoxGeometry(2, 2, 2, 3, 0.5).attributes
const box = (w: number, h: number, d: number, round = 0.01) => {
  const r = Math.min(round, w / 2.01, h / 2.01, d / 2.01), half = [w / 2 - r, h / 2 - r, d / 2 - r], P = cube.position.array, N = cube.normal.array, out = new Float32Array(P.length), g = new THREE.BufferGeometry()
  for (let i = 0; i < out.length; i++) out[i] = (P[i] - N[i] * 0.5) * 2 * half[i % 3] + N[i] * r
  g.setAttribute('position', new THREE.BufferAttribute(out, 3)); g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(N), 3)); g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(out.length / 3 * 2), 2))
  return g
}
const plain = (g: THREE.BufferGeometry) => { const n = g.index ? g.toNonIndexed() : g; for (const k of Object.keys(n.attributes)) if (!['position', 'normal', 'uv'].includes(k)) n.deleteAttribute(k); return n }
const weld = (list: THREE.BufferGeometry[]) => mergeGeometries(list.map(plain))!
const pipe = (pts: [number, number, number][], r: number, seg = 40, round = 14) => new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p)), false, 'centripetal'), seg, r, round)
const slot = (w: number, h: number, r: number, C: typeof THREE.Shape | typeof THREE.Path = THREE.Shape) => {
  const s: any = new C()
  const a = w / 2, b = h / 2
  s.moveTo(-a + r, -b); s.lineTo(a - r, -b); s.absarc(a - r, -b + r, r, -Math.PI / 2, 0, false); s.lineTo(a, b - r); s.absarc(a - r, b - r, r, 0, Math.PI / 2, false)
  s.lineTo(-a + r, b); s.absarc(-a + r, b - r, r, Math.PI / 2, Math.PI, false); s.lineTo(-a, -b + r); s.absarc(-a + r, -b + r, r, Math.PI, Math.PI * 1.5, false)
  return s
}
const shifted = (s: any, x: number, y: number) => { const p = new THREE.Path(); p.setFromPoints(s.getPoints(8).map((q: THREE.Vector2) => new THREE.Vector2(q.x + x, q.y + y))); return p }

export async function carriage(st: Stage, rail: Rail, panes: { pane: THREE.Material; behind: THREE.Material }, street: THREE.Texture): Promise<Carriage> {
  const root = new THREE.Group()
  const { scene } = st
  scene.add(root)
  const r = random('car 4')
  const left = model('yellow_onion').catch(() => null)
  const [vinyl, plush] = await Promise.all([cloth('terrazzo_tiles'), cloth('dirty_carpet', true)])

  // ---------- materials: everything here has been wiped ten thousand times by tired people
  const wp: any = positionWorld, uPower = uniform(1), uStreet = uniform(13)
  const noise = (p: any, s: number) => mx_noise_float(p.mul(s))
  /** Cream melamine: faint orange peel, fingers near every edge people hold, a brown tide line near the floor. */
  const melamine = new THREE.MeshPhysicalNodeMaterial({ name: 'melamine', roughness: 0.42, clearcoat: 0.25, clearcoatRoughness: 0.3 })
  {
    const hands = smoothstep(0.35, 0.95, noise(wp.mul(vec3(1, 1.6, 1)), 2.3).mul(0.5).add(0.5)).mul(smoothstep(1.7, 0.8, wp.y))
    const tide = smoothstep(0.34, 0.02, wp.y.add(noise(wp, 9).mul(0.05)))
    const scratch = smoothstep(0.62, 0.7, noise(wp.mul(vec3(1, 14, 1)), 7)).mul(0.25)
    const base = mix(vec3(0.62, 0.53, 0.385), vec3(0.5, 0.41, 0.28), hands.mul(0.55))
    melamine.colorNode = mix(base, vec3(0.13, 0.1, 0.075), tide.mul(0.8)).mul(noise(wp, 40).mul(0.03).add(1)).mul(scratch.mul(0.4).oneMinus())
    melamine.roughnessNode = float(0.36).add(hands.mul(0.24)).add(scratch).add(noise(wp, 60).mul(0.06))
    melamine.normalNode = normalView.add(vec3(noise(wp, 150), noise(wp.add(9), 150), 0).mul(0.012)).normalize()
  }
  const ceiling = hard('ceiling', { color: [0.57, 0.537, 0.446], rough: 0.62, blotch: [1.7, 0.07] })
  /** Lino that everybody has walked rain over: speckled, scuffed, and wet enough to have the lights in it. */
  const floor_ = new THREE.MeshPhysicalNodeMaterial({ name: 'floor_' })
  {
    const at = vec2(wp.x, wp.z).mul(1.15)
    const tile = texture(vinyl, at).rgb
    // The polish has gone where feet go: a grey road down the middle, and two worn moons before every seat.
    const road = smoothstep(0.42, 0.05, abs(wp.z.add(0.92).add(noise(wp, 2).mul(0.07)))).mul(0.85)
    const dirt = noise(wp, 5).mul(0.5).add(0.5).mul(noise(wp, 27).mul(0.3).add(0.8))
    // Brooms never reach the last hand's breadth before the heater.
    const kerb = smoothstep(0.13, 0.0, wp.z.sub(FAR + 0.37).add(noise(wp, 7).mul(0.035)).add(noise(wp, 31).mul(0.012))), grit = smoothstep(0.35, 0.6, noise(wp, 210)).mul(kerb.mul(0.8).add(0.12))
    // Water: a film in the road with dry islands in it, and what runs off the umbrella.
    const drip = vec2(wp.x.add(0.84), wp.z.add(1.43)).mul(vec2(1, 1.25)).length().add(noise(wp, 9).mul(0.05))
    const film = smoothstep(-0.12, 0.3, noise(wp.mul(vec3(1, 1, 1.5)), 2.6).add(noise(wp, 8).mul(0.35)).add(smoothstep(0.62, 0.15, abs(wp.z.add(0.86))).mul(0.42)).add(0.05))
    const wet = max(film.mul(0.85), smoothstep(0.24, 0.2, drip)).mul(kerb.mul(0.7).oneMinus()).toVar()
    let c: any = mix(tile.mul(vec3(0.105, 0.17, 0.2)), vec3(0.062, 0.068, 0.07), road.mul(0.6)).mul(dirt.mul(0.45).add(0.72))
    c = mix(c, vec3(0.03, 0.026, 0.021), kerb.mul(0.75)).add(vec3(0.05, 0.043, 0.034).mul(grit)).mul(wet.mul(0.25).oneMinus())
    // Somebody's ticket, stuck to the wet.
    const tx = wp.x.add(0.6), tz = wp.z.add(1.0), co = Math.cos(0.62), si = Math.sin(0.62)
    const u = tx.mul(co).add(tz.mul(si)).div(0.031), v = tz.mul(co).sub(tx.mul(si)).div(0.05)
    const card = (k: number, soft: number) => smoothstep(1 + k, 1 + k - soft, abs(u).max(abs(v).sub(smoothstep(0.7, 1, abs(u)).mul(0.03))))
    const paper = card(0, 0.05), ink = step(0.42, fract(v.mul(4.5))).mul(step(abs(u.sub(0.12)), noise(vec3(floor(v.mul(4.5)), 3, 1), 1.7).mul(0.3).add(0.55))).mul(step(v, 0.3))
    let k: any = mix(vec3(0.56, 0.5, 0.36), vec3(0.62, 0.2, 0.045), step(0.52, v))
    k = mix(k, vec3(0.09, 0.08, 0.07), ink.mul(0.7)).mul(noise(wp, 60).mul(0.12).add(0.94))
    c = mix(c.mul(card(0.16, 0.3).mul(0.45).oneMinus()), k, paper)
    floor_.colorNode = c
    const water = wet.mul(paper.oneMinus()).toVar()
    floor_.roughnessNode = mix(mix(float(0.34), float(0.66), road.mul(0.8)).add(dirt.mul(0.16)), float(0.16), water)
    // What stands in the water: the tubes overhead and the windows across, smeared downwards the way wet floors do it.
    floor_.emissiveNode = Fn(() => {
      const view: any = wp.sub(cameraPosition).normalize(), n = vec3(noise(wp, 17).mul(0.01).add(noise(wp, 6).mul(0.022)), 1, noise(wp.add(5), 13).mul(0.02)).normalize()
      const r: any = reflect(view, n), glance = float(1).sub(dot(view, n).abs()).clamp().pow(4).mul(0.9).add(0.055)
      // Lamps stand in a wet floor as long streaks towards you, broken up by the ripples.
      const up = wp.add(r.mul(float(CEIL).div(r.y.max(0.05)))), along = fract(up.x.sub(X0 + 0.8).div(1.34).add(0.5)).sub(0.5).abs().mul(1.34).sub(0.42).max(0), far = up.z.add(1.32)
      const tube = exp(along.mul(along).div(0.02).add(far.mul(far).div(0.02)).negate()).mul(2.4).add(exp(along.mul(along).div(0.05).add(far.mul(far).div(1.5)).negate()).mul(0.42))
      const h = wp.add(r.mul(float(FAR).sub(wp.z).div(r.z.min(-0.05)))), clip: any = cameraProjectionMatrix.mul(cameraViewMatrix).mul(vec4(h.x, mix(h.y, float(1.38), 0.72), h.z, 1))
      const uv0 = vec2(clip.x.div(clip.w).mul(0.5).add(0.5), clip.y.div(clip.w).mul(-0.5).add(0.5))
      // Lino is not glass: every lamp comes apart into a long soft smear, and the grain hides the few looks it takes.
      const j = interleavedGradientNoise(screenCoordinate.xy).mul(0.7)
      let city: any = vec3(0)
      for (let i = 0; i < 9; i++) { const o = float(i - 4.5).add(j).mul(0.024), w = [0.04, 0.08, 0.12, 0.16, 0.2, 0.16, 0.12, 0.08, 0.04][i]; city = city.add(texture(street, uv0.add(vec2((((i * 0.618) % 1) - 0.5) * 0.014, o)).clamp(0.01, 0.99)).rgb.mul(w)) }
      const ax = h.x.sub(WINDOW.x0).div(WINDOW.step).add(0.5).fract().sub(0.5).mul(WINDOW.step).abs(), open = smoothstep(0.07, -0.07, ax.sub(WINDOW.w / 2)).mul(exp(h.y.sub(1.3).div(0.85).pow(2).negate()))
      return city.mul(open).mul(uStreet).add(vec3(1, 0.8, 0.55).mul(tube).mul(uPower)).mul(glance).mul(water)
    })()
  }
  /** Moquette: the pattern every transport authority on earth arrives at. Deep green, a mustard lozenge, a stray red. */
  const moquette = new THREE.MeshPhysicalNodeMaterial({ name: 'moquette', roughness: 0.94, sheen: 0.7, sheenRoughness: 0.5, sheenColor: new THREE.Color('#5d7f78') })
  {
    const flat = mix(vec2(wp.x, wp.z), vec2(wp.x, wp.y), step(0.6, abs(normalWorld.z)))
    // Woven on the bias: broad pale bands one way, thin dark ones the other, and a thread of colour where they meet.
    const tri = (x: any, w: number, soft: number) => smoothstep(w + soft, w - soft, abs(fract(x).sub(0.5)))
    const u = flat.x.add(flat.y.mul(0.72)).div(0.088).toVar(), w = flat.x.sub(flat.y.mul(0.72)).div(0.088).toVar()
    const loop = noise(vec3(flat.mul(900), 0), 1).mul(0.5).add(0.5)
    const broad = tri(u, 0.17, 0.02), slim = tri(w.mul(2), 0.13, 0.03), hair = tri(u.add(0.5), 0.025, 0.012)
    const id = fract(sin(dot(vec2(floor(u), floor(w.mul(2))), vec2(12.99, 78.23))).mul(43758.5))
    let k: any = mix(vec3(0.016, 0.05, 0.052), vec3(0.03, 0.088, 0.084), broad)
    k = mix(k, vec3(0.012, 0.026, 0.04), slim.mul(0.8))
    k = mix(k, vec3(0.13, 0.092, 0.04), hair.mul(0.6))
    k = mix(k, mix(vec3(0.24, 0.15, 0.045), vec3(0.2, 0.045, 0.03), step(0.62, id)), broad.mul(slim).mul(0.62))
    const wear = smoothstep(0.25, 0.8, noise(wp.mul(vec3(1, 1, 1.4)), 3.1).mul(0.5).add(0.5))
    k = mix(k, vec3(0.115, 0.115, 0.1), wear.mul(0.42)).mul(loop.mul(0.55).add(0.68)).mul(1.15)
    // Where the back meets the seat it is always dark, and full of crumbs.
    const tuck = smoothstep(0.012, 0.05, wp.y.sub(SEAT + 0.018).abs()).max(step(0.14, wp.z.sub(FAR + 0.02).min(float(NEAR - 0.02).sub(wp.z)))).mul(0.85).add(0.15)
    moquette.colorNode = (k as any).mul(tuck)
    moquette.sheenNode = materialSheen.mul(tuck)
    moquette.normalNode = normalMap(vec4(texture(plush, flat.mul(3.2)).xy, 1, 1), vec2(0.9))
  }
  const chrome = hard('chrome', { color: '#c9c2b4', metal: 1, rough: 0.28, grain: [24, 24, 24, 0.08], streak: [60, 12, 60, 0.2] })
  const alu = hard('alu', { color: '#a8a296', metal: 0.92, rough: 0.4, grain: [9, 360, 360, 0.11] })
  const rubber = hard('rubber', { color: '#0c0b0b', rough: 0.66, grain: [30, 30, 30, 0.12] })
  const dark = hard('dark', { color: '#1a1815', rough: 0.8 })
  const skirt = hard('skirt', { color: '#8a9a98', metal: 0.1, rough: 0.46, grain: [12, 12, 12, 0.16], blotch: [3, 0.16], sole: { color: [0.022, 0.02, 0.017], y: 0.055 } })

  const add = (g: THREE.BufferGeometry | THREE.BufferGeometry[], m: THREE.Material, o: { layer?: number; cast?: boolean } = {}) => {
    const mesh = new THREE.Mesh(Array.isArray(g) ? weld(g) : g, m)
    mesh.receiveShadow = true
    mesh.castShadow = o.cast ?? true
    if (o.layer !== undefined) mesh.layers.set(o.layer)
    root.add(mesh)
    return mesh
  }

  // ---------- shell
  const L = X1 - X0, mid = (X0 + X1) / 2
  const fl = new THREE.PlaneGeometry(L, 2.6); place(fl, mid, 0, -0.85, -Math.PI / 2)
  add(fl, floor_, { cast: false })
  // Ceiling: flat in the middle, coved to the walls.
  const cove: [number, number][] = [[NEAR + 0.01, 1.86], [NEAR - 0.02, 2.0], [NEAR - 0.1, 2.12], [NEAR - 0.26, 2.2], [NEAR - 0.46, CEIL], [-0.84, CEIL + 0.012], [FAR + 0.46, CEIL], [FAR + 0.26, 2.2], [FAR + 0.1, 2.12], [FAR + 0.02, 2.0], [FAR - 0.01, 1.86]]
  const shell = new THREE.PlaneGeometry(L, 1, 1, 60)
  {
    const curve = new THREE.CatmullRomCurve3(cove.map(([z, y]) => new THREE.Vector3(0, y, z)))
    const p = shell.attributes.position
    const v = new THREE.Vector3()
    for (let i = 0; i < p.count; i++) { curve.getPoint(0.5 - p.getY(i), v); p.setXYZ(i, p.getX(i) + mid, v.y, v.z) }
    // seen from below
    const ix = shell.index!
    for (let i = 0; i < ix.count; i += 3) { const a = ix.getX(i); ix.setX(i, ix.getX(i + 1)); ix.setX(i + 1, a) }
    shell.computeVertexNormals()
  }
  add(shell, ceiling, { cast: false })

  // Walls with real holes, so the glass sits behind a lip.
  const windows: number[] = []
  for (let i = -6; i <= 2; i++) windows.push(WINDOW.x0 + i * WINDOW.step)
  const isDoor = (i: number) => i === 2 || i === -3 || i === -4
  const wall = (z: number, face: 1 | -1, layer: number) => {
    const s: THREE.Shape = new THREE.Shape([new THREE.Vector2(X0, 0), new THREE.Vector2(X1, 0), new THREE.Vector2(X1, 1.9), new THREE.Vector2(X0, 1.9)])
    for (const x of windows) s.holes.push(shifted(slot(WINDOW.w, WINDOW.h, WINDOW.r), x, WINDOW.y) as any)
    const g = new THREE.ExtrudeGeometry(s, { depth: 0.035, bevelEnabled: false, curveSegments: 10 })
    place(g, 0, 0, face > 0 ? z - 0.035 : z)
    add(g, melamine, { layer })
    const frames: THREE.BufferGeometry[] = [], seals: THREE.BufferGeometry[] = [], vents: THREE.BufferGeometry[] = []
    for (const x of windows) {
      const ring = slot(WINDOW.w + 0.05, WINDOW.h + 0.05, WINDOW.r + 0.02) as THREE.Shape
      ring.holes.push(shifted(slot(WINDOW.w - 0.012, WINDOW.h - 0.012, WINDOW.r - 0.005), 0, 0))
      const f = new THREE.ExtrudeGeometry(ring, { depth: 0.008, bevelEnabled: true, bevelSize: 0.004, bevelThickness: 0.004, bevelSegments: 3, curveSegments: 12 })
      frames.push(place(f, x, WINDOW.y, face > 0 ? z : z - 0.012))
      const gasket = slot(WINDOW.w - 0.01, WINDOW.h - 0.01, WINDOW.r) as THREE.Shape
      gasket.holes.push(shifted(slot(WINDOW.w - 0.05, WINDOW.h - 0.05, WINDOW.r - 0.018), 0, 0))
      // Stands a little proud of the frame: the frame's own lit inner lip is thinner than a pixel and breaks into dashes.
      const q = new THREE.ExtrudeGeometry(gasket, { depth: 0.036, bevelEnabled: true, bevelSize: 0.004, bevelThickness: 0.005, bevelSegments: 3, curveSegments: 12 })
      seals.push(place(q, x, WINDOW.y, face > 0 ? z - 0.026 : z - 0.012))
      // the little top light that has not opened since 1994
      vents.push(place(box(WINDOW.w - 0.05, 0.022, 0.02, 0.006), x, WINDOW.y + 0.235, z + face * -0.012))
      vents.push(place(box(0.05, 0.016, 0.026, 0.006), x + 0.3, WINDOW.y + 0.262, z))
      vents.push(place(box(0.05, 0.016, 0.026, 0.006), x - 0.3, WINDOW.y + 0.262, z))
    }
    add(frames, alu, { layer }); add(seals, rubber, { layer }); add(vents, alu, { layer })
    // screws, wall ribs between the windows, the heater grille under the bench
    const bits: THREE.BufferGeometry[] = []
    for (const x of windows) {
      const at = x + WINDOW.step / 2
      bits.push(place(box(0.03, 0.96, 0.012, 0.005), at, 1.38, z + face * 0.004))
      for (const y of [0.94, 1.2, 1.55, 1.82]) bits.push(place(new THREE.CylinderGeometry(0.006, 0.007, 0.004, 14), at, y, z + face * 0.012, Math.PI / 2))
    }
    add(bits, alu, { layer })
    const glass = weld(windows.map((x) => place(new THREE.ShapeGeometry(slot(WINDOW.w - 0.03, WINDOW.h - 0.03, WINDOW.r - 0.01), 10), x, WINDOW.y, z - face * 0.022, 0, face > 0 ? 0 : Math.PI)))
    return add(glass, face > 0 ? panes.pane : panes.behind, { layer, cast: false })
  }
  wall(FAR, 1, EYES)

  // Behind you: in the reflection, and at the edge of your eye when you turn round. Its glass shows the other side of the city, borrowed.
  wall(NEAR, -1, 0)

  // ---------- above the windows: poster rail, luggage rack, straps
  const fascia: THREE.BufferGeometry[] = [], rack: THREE.BufferGeometry[] = [], rackNear: THREE.BufferGeometry[] = []
  void fascia
  const rackAt = (z: number, out: number, list: THREE.BufferGeometry[]) => {
    for (const [dz, dy] of [[0.05, 0], [0.13, 0.004], [0.21, 0.012], [0.3, 0.028]] as const) list.push(pipe([[X0, 1.875 + dy, z + dz * out], [mid, 1.875 + dy, z + dz * out], [X1, 1.875 + dy, z + dz * out]], dz > 0.25 ? 0.013 : 0.007, 4, 12))
    for (let x = X0 + 0.5; x < X1; x += 0.81) {
      list.push(pipe([[x, 1.862, z + 0.0 * out], [x, 1.864, z + 0.15 * out], [x, 1.888, z + 0.31 * out]], 0.006, 12, 8))
      list.push(place(box(0.03, 0.075, 0.012, 0.005), x, 1.85, z + 0.006 * out))
    }
  }
  rackAt(FAR, 1, rack); rackAt(NEAR, -1, rackNear)
  add(rack, chrome, { layer: EYES }); add(rackNear, chrome)

  // ---------- benches
  const bench = (zWall: number, out: 1 | -1, from: number, to: number, layer?: number) => {
    const len = to - from, x = (from + to) / 2
    // One long cushion that has given way a little at every place.
    const top = new RoundedBoxGeometry(len, 0.13, 0.5, 8, 0.045)
    const soft = subdivide(len, 0.13, 0.5, 0.05)
    const p = soft.attributes.position
    for (let i = 0; i < p.count; i++) {
      const u = (p.getX(i) + len / 2) / 0.47, dip = Math.cos((u - Math.floor(u) - 0.5) * Math.PI * 2) * 0.5 + 0.5
      if (p.getY(i) > 0) p.setY(i, p.getY(i) - dip * 0.013 - (p.getZ(i) * out < 0 ? 0.012 : 0))
    }
    soft.computeVertexNormals()
    top.dispose()
    add(place(soft, x, SEAT - 0.055, zWall + out * 0.27), moquette, { layer })
    const back = subdivide(len, 0.46, 0.09, 0.035)
    const q = back.attributes.position
    for (let i = 0; i < q.count; i++) {
      const u = (q.getX(i) + len / 2) / 0.47, dip = Math.cos((u - Math.floor(u) - 0.5) * Math.PI * 2) * 0.5 + 0.5
      if (q.getZ(i) * out > 0) q.setZ(i, q.getZ(i) - out * dip * 0.01)
    }
    back.computeVertexNormals()
    add(place(back, x, SEAT + 0.24, zWall + out * 0.055, -0.1 * out), moquette, { layer })
    add([place(box(len, 0.03, 0.44, 0.01), x, SEAT - 0.135, zWall + out * 0.24), place(box(len + 0.02, 0.022, 0.03, 0.008), x, SEAT + 0.475, zWall + out * 0.026)], alu, { layer })
    const front = box(len, 0.3, 0.02, 0.006)
    add(place(front, x, 0.17, zWall + out * 0.36), skirt, { layer })
    const slats: THREE.BufferGeometry[] = []
    for (let s = from + 0.3; s < to - 0.2; s += 0.022) if (((s - from) % 1.4) < 1.0) slats.push(place(box(0.008, 0.13, 0.006, 0.002), s, 0.19, zWall + out * 0.372))
    add(slats, dark, { layer, cast: false })
    // end screens: a sheet of laminate with a chrome hoop you hold
    for (const [e, on] of [[from, from > X0 + 0.2], [to, to < X1 - 0.2]] as const) {
      if (!on) continue
      add(place(box(0.022, 0.62, 0.5, 0.01), e, SEAT + 0.26, zWall + out * 0.27), melamine, { layer })
      add([
        pipe([[e, CEIL, zWall + out * 0.56], [e, 1.6, zWall + out * 0.56], [e, 0.9, zWall + out * 0.56], [e, 0.42, zWall + out * 0.545], [e, 0.33, zWall + out * 0.5], [e, 0.3, zWall + out * 0.36]], 0.0165, 60, 18),
        pipe([[e, 1.08, zWall + out * 0.56], [e, 1.1, zWall + out * 0.45], [e, 1.04, zWall + out * 0.16], [e, 0.98, zWall + out * 0.02]], 0.0125, 30, 14),
        place(new THREE.CylinderGeometry(0.034, 0.036, 0.014, 26), e, CEIL - 0.006, zWall + out * 0.56),
        place(new THREE.CylinderGeometry(0.021, 0.021, 0.036, 22), e, 1.08, zWall + out * 0.56),
      ], chrome, { layer })
    }
  }
  bench(FAR, 1, -2.28, 2.36, EYES)
  bench(FAR, 1, X0, -4.2, EYES)
  bench(NEAR, -1, -2.1, 2.36)
  bench(NEAR, -1, X0, -4.2)

  // Doors, both sides, at the gaps.
  for (const x of [3.4, -3.24]) for (const [z, face, layer] of [[FAR, 1, EYES], [NEAR, -1, GLASS]] as const) {
    add([place(box(0.02, 1.86, 0.02, 0.006), x, 0.93, z + face * 0.004), place(box(0.02, 1.86, 0.016, 0.005), x - 0.012, 0.93, z + face * 0.006)], rubber, { layer })
    add([place(box(0.05, 1.9, 0.03, 0.01), x - 0.7, 0.95, z + face * 0.012), place(box(0.05, 1.9, 0.03, 0.01), x + 0.7, 0.95, z + face * 0.012), place(box(1.44, 0.05, 0.03, 0.01), x, 1.88, z + face * 0.012)], alu, { layer })
    for (const s of [-1, 1]) add(pipe([[x + s * 0.09, 1.28, z], [x + s * 0.09, 1.27, z + face * 0.05], [x + s * 0.09, 1.0, z + face * 0.052], [x + s * 0.09, 0.8, z + face * 0.05], [x + s * 0.09, 0.79, z]], 0.011, 40, 14), chrome, { layer })
  }
  // The end of the car.
  add(place(box(0.05, 2.3, 2.5, 0.01), X0, 1.12, -0.85), melamine)
  add([place(box(0.04, 1.9, 0.76, 0.02), X0 + 0.03, 0.97, -0.85)], alu)
  add(place(box(0.05, 2.3, 2.5, 0.01), X1, 1.12, -0.85), melamine)

  // ---------- light: two lines of tubes behind ribbed diffusers. Late at night only some are lit.
  const glow = (k: number, c = '#ffdcae') => {
    const u = { value: k }, paint = new THREE.Color(c), m = new THREE.MeshBasicNodeMaterial()
    family('glow', m, Object.defineProperty({ paint }, 'k', { get: () => u.value }), () => ({ colorNode: its('paint', paint).mul(its('k', k)).mul(smoothstep(0.0, 0.05, abs(uv().x.sub(0.5)).sub(0.5).negate()).mul(0.4).add(0.6)) }))
    return { m, u }
  }
  const tubes: { u: any; base: number; x: number; z: number }[] = []
  const housings: THREE.BufferGeometry[] = []
  for (const z of [-0.36, -1.32]) for (let x = X0 + 0.8; x < X1 - 0.4; x += 1.34) {
    const on = z < -1 ? !(x > -4.6 && x < -3.1) : Math.abs(x) < 2.4 && Math.round((x - X0) / 1.34) % 2 === 0
    const g = glow(on ? 5.2 : 0.09)
    const d = new THREE.Mesh(place(new THREE.CapsuleGeometry(0.034, 1.06, 6, 14), 0, 0, 0, 0, 0, Math.PI / 2), g.m)
    d.scale.y = 0.62
    d.position.set(x, CEIL - 0.022, z)
    root.add(d)
    tubes.push({ u: g.u, base: on ? 5.2 : 0.09, x, z })
    housings.push(place(box(1.24, 0.026, 0.13, 0.01), x, CEIL - 0.004, z))
  }
  add(housings, alu, { cast: false })

  const warm = '#ffd3a0'
  const key = new THREE.SpotLight(warm, 26, 7, 1.12, 0.9, 2)
  key.position.set(0.72, CEIL - 0.06, -1.02)
  key.target.position.set(0.12, 0.6, -0.2)
  key.castShadow = true
  key.shadow.camera.layers.mask = 0b1111   // or it borrows them from whichever camera draws first, and the window draws every other frame
  key.shadow.mapSize.set(2048, 2048)
  key.shadow.camera.near = 0.3
  key.shadow.camera.far = 4
  key.shadow.bias = -0.0006
  key.shadow.normalBias = 0.006
  key.shadow.radius = 7
  key.shadow.autoUpdate = false
  key.shadow.needsUpdate = true
  scene.add(key, key.target)
  const far = [new THREE.PointLight(warm, 5.5, 6, 2), new THREE.PointLight(warm, 6, 7, 2), new THREE.PointLight(warm, 4, 6, 2)]
  far[0].position.set(-1.7, CEIL - 0.12, -1.25); far[1].position.set(-6.2, CEIL - 0.12, -1.2); far[2].position.set(2.6, CEIL - 0.12, -1.2)
  // Opposite whoever sits beside you, for the points of light in their eyes. Only lit when you look at each other.
  const spark = new THREE.PointLight('#ffe6c8', 0, 3.2, 2)
  spark.position.set(-0.2, 1.48, 0.06)
  scene.add(...far, spark)
  // What the night lends: whatever lamp is passing, cut to the shape of the windows, so its patches wander through the car.
  const outside = new Passing('#ffffff', 1, 0, 0), lent = uniform(new THREE.Color(0, 0, 0)), from = uniform(new THREE.Vector3(-0.6, 2.5, -3.7))
  const swept = uniform(new THREE.Color(0, 0, 0)), centre = uniform(0), pane = uniform(FAR), back = uniform(0)
  const heads = [0, 1, 2, 3].map(() => new THREE.Vector4(0, -9, 0, 0.1)), balls = heads.map((b) => uniform(b) as any)
  ;(Passing as any).registerNode(THREE.PointLightNode)
  outside.position.copy(from.value)
  ;(outside as any).colorNode = Fn(() => {
    const p: any = positionWorld, l: any = from, into = p.z.sub(pane).abs(), at = l.add(p.sub(l).mul((pane as any).sub(l.z).abs().div(p.z.sub(l.z).abs().max(0.05)))), soft = into.mul(0.035).add(0.012)
    const x = at.x.sub(WINDOW.x0).div(WINDOW.step).add(0.5).fract().sub(0.5).mul(WINDOW.step).abs(), y = at.y.sub(WINDOW.y).abs()
    const inside = smoothstep(soft, soft.negate(), x.sub(WINDOW.w / 2)).mul(smoothstep(soft, soft.negate(), y.sub(WINDOW.h / 2)))
    const wide = into.mul(0.09).add(0.12), off = at.x.sub(centre).abs()
    const band = smoothstep(wide.add(0.4), float(0.4).sub(wide), off)
    // From behind, the two of you are in the way, and the seat across gets your shadows. Close to the pane it would drown a head in orange.
    const d: any = l.sub(p).normalize()
    let clear: any = float(1)
    for (const b of balls) { const o = b.xyz.sub(p), s = dot(o, d), miss = o.sub(d.mul(s)).length(); clear = clear.mul(smoothstep(b.w.mul(0.72), b.w.mul(1.3), miss).max(step(s, 0.35))) }
    // It has no shadows of its own, so the places no lamp could reach are named here: the crease of the seat, under it, its metal edge.
    const deepIn = step(p.z, FAR + 0.2), crease = smoothstep(0.075, 0.03, p.y.sub(SEAT + 0.015).abs()).mul(deepIn), under = smoothstep(0.36, 0.33, p.y).mul(step(p.z, FAR + 0.52)).mul(0.8), strip = smoothstep(0.03, 0.015, p.y.sub(SEAT + 0.475).abs()).mul(deepIn).mul(0.75)
    return (lent as any).add((swept as any).mul(band).mul(crease.oneMinus()).mul(under.oneMinus()).mul(strip.oneMinus())).mul(inside).mul(mix(float(1), clear.mul(smoothstep(-1, -0.5, p.z).mul(-0.74).add(1)), back))
  })()
  scene.add(outside)
  const lamplight = new THREE.Color(warm), night = new THREE.Color('#7f9fe0')

  // ---------- straps: real pendulums, because they are how you see the next lurch coming
  const railGeo = weld([pipe([[X0, 1.93, -0.36 - 0.1], [mid, 1.93, -0.46], [X1, 1.93, -0.46]], 0.0135, 4, 16), pipe([[X0, 1.93, -1.28], [mid, 1.93, -1.28], [X1, 1.93, -1.28]], 0.0135, 4, 16)])
  add(railGeo, chrome)
  const hangers: THREE.BufferGeometry[] = []
  for (let x = X0 + 0.4; x < X1; x += 1.62) for (const z of [-0.46, -1.28]) hangers.push(pipe([[x, 1.93, z], [x, 2.1, z], [x, CEIL, z]], 0.009, 6, 10))
  add(hangers, chrome)
  const loopShape = weld([
    place(new RoundedBoxGeometry(0.022, 0.16, 0.0035, 2, 0.0015), 0, -0.085, 0),
    place(new THREE.TorusGeometry(0.017, 0.0035, 8, 22), 0, 0, 0),
  ])
  // A triangle, as on every commuter line: the grip is the straight bottom edge.
  const corner = [[0, -0.163], [0.05, -0.248], [-0.05, -0.248]], edge: THREE.Vector3[] = []
  for (let i = 0; i < 3; i++) {
    const [ax, ay] = corner[(i + 2) % 3], [bx, by] = corner[i], [cx, cy] = corner[(i + 1) % 3]
    for (const k of [0.2, 0.09]) edge.push(new THREE.Vector3(bx + (ax - bx) * k, by + (ay - by) * k, 0))
    for (const k of [0.09, 0.2, 0.5]) edge.push(new THREE.Vector3(bx + (cx - bx) * k, by + (cy - by) * k, 0))
  }
  const ringGeo = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(edge, true, 'centripetal'), 90, 0.0078, 14, true)
  const leather = hard('strap', { color: '#33221a', rough: 0.5, grain: [90, 90, 90, 0.2] })
  const horn = hard('horn', { color: '#e4d5b4', rough: 0.24, blotch: [60, 0.08] })
  const spots: { x: number; z: number; a: ReturnType<typeof spring>; b: ReturnType<typeof spring>; s: number }[] = []
  for (let x = X0 + 0.9; x < X1; x += 0.405) for (const z of [-0.46, -1.28]) spots.push({ x: x + r() * 0.015, z, a: spring(0, 0.93 + r() * 0.09, 0.93), b: spring(0, 0.93 + r() * 0.09, 0.93), s: r() })
  const straps = new THREE.InstancedMesh(loopShape, leather, spots.length)
  const rings = new THREE.InstancedMesh(ringGeo, horn, spots.length)
  straps.castShadow = rings.castShadow = straps.receiveShadow = rings.receiveShadow = true
  straps.frustumCulled = rings.frustumCulled = false
  root.add(straps, rings)

  // ---------- evidence of people
  const onion = await left
  let roll: { o: THREE.Object3D; x: number; v: number; z: number; r: number } | null = null
  if (onion) {
    const b = new THREE.Box3().setFromObject(onion), s = b.getSize(new THREE.Vector3())
    const g = new THREE.Group()
    onion.position.y = -s.y * 0.5
    g.add(onion)
    const rad = Math.max(s.x, s.z) / 2
    g.position.set(-0.55, rad, -1.02)
    root.add(g)
    roll = { o: g, x: -0.55, v: 0, z: -1.02, r: rad }
  }
  const umbrella = makeUmbrella(dark, horn)
  umbrella.position.set(-0.86, 0.89, FAR + 0.52)
  umbrella.traverse((o) => o.layers.set(EYES))
  root.add(umbrella)
  const lean = spring(0, 0.62, 0.86), nod = spring(0, 0.7, 0.86)
  // It hooks over a little rail at the front of the opposite seat back... a hand hoop at the aisle.
  add(pipe([[-0.98, 0.9, FAR + 0.03], [-0.98, 0.905, FAR + 0.4], [-0.96, 0.905, FAR + 0.52], [-0.86, 0.905, FAR + 0.535], [-0.76, 0.905, FAR + 0.52], [-0.74, 0.905, FAR + 0.4], [-0.74, 0.9, FAR + 0.03]], 0.0095, 50, 14), chrome, { layer: EYES })

  const e = new THREE.Euler(), q = new THREE.Quaternion(), v = new THREE.Vector3(), one = new THREE.Vector3(1, 1, 1), m4 = new THREE.Matrix4()
  let flick = 1, turn = false
  return {
    root, key, spark, uStreet,
    update(dt, t) {
      for (let i = 0; i < spots.length; i++) {
        const s = spots[i]
        // sideways the pull is real, across the car the strap is stiffer
        s.a.target = -rail.pull * 0.1; s.b.target = rail.curve * 0.075
        s.a.velocity += rail.shiver * (s.s - 0.5) * 6 * dt
        s.a.step(dt); s.b.step(dt)
        e.set(s.b.value, 0.1 * (s.s - 0.5), s.a.value)
        q.setFromEuler(e)
        m4.compose(v.set(s.x, 1.918 + rail.shiver * 0.3, s.z), q, one)
        straps.setMatrixAt(i, m4)
        rings.setMatrixAt(i, m4)
      }
      straps.instanceMatrix.needsUpdate = rings.instanceMatrix.needsUpdate = true
      if (roll) {
        // The onion obeys only the train. It is a warning, if you learn to read it.
        roll.v += (rail.pull * 0.75 - Math.sign(roll.v) * Math.min(Math.abs(roll.v) * 4, 0.055)) * dt
        roll.v = damp(roll.v, 0, 0.12, dt)
        const dx = roll.v * dt
        roll.x += dx
        if (roll.x < -1.9 || roll.x > 1.15) { roll.v *= -0.25; roll.x = Math.max(-1.9, Math.min(1.15, roll.x)) }
        roll.o.position.set(roll.x, roll.r * 0.98, roll.z + Math.sin(roll.x * 2.2) * 0.05)
        roll.o.rotateOnWorldAxis(v.set(0, 0, 1), -dx / roll.r)
      }
      lean.target = -rail.pull * 0.1; nod.target = rail.curve * 0.08
      umbrella.rotation.set(nod.step(dt) + 0.03, 0.4, lean.step(dt) + 0.02)
      // One tube near the door is on its way out. It dims, it never flashes.
      flick = damp(flick, Math.sin(t * 0.9) + Math.sin(t * 2.3) * 0.6 > 1.35 ? 0.62 : 1, 6, dt)
      // Without current they all go at once. With it they come back one after another, from the far end to you.
      // Nothing in here moves fast enough to need its shadow sixty times a second. The window takes the other turn.
      turn = !turn
      if (turn) key.shadow.needsUpdate = true
      const lit = (x: number) => smooth(rail.power, clamp((x + 7) / 10) * 0.72, clamp((x + 7) / 10) * 0.72 + 0.28)
      for (const tb of tubes) tb.u.value = tb.base * lit(tb.x) * (tb.x > -3 && tb.x < -1.6 && tb.z < -1 ? flick : 1)
      far[0].intensity = 5.5 * (0.6 + 0.4 * flick) * lit(-1.7); far[1].intensity = 6 * lit(-6.2); far[2].intensity = 4 * lit(2.6)
      key.intensity = 26 * lit(0.72)
      uPower.value = lit(-0.5)
      // In the dark that is left over, the sky comes in: barely enough to see that nobody has gone.
      const gone = 1 - rail.power
      far[0].intensity += gone * 2.6; far[0].color.copy(lamplight).lerp(night, gone)
      outside.position.copy(from.value)
    },
    heads,
    street(lamp, spill, sweep, at, behind) {
      from.value.copy(lamp); lent.value.copy(spill).multiplyScalar(2.8); swept.value.copy(sweep); centre.value = at
      pane.value = behind ? NEAR : FAR; back.value = behind ? 1 : 0
    },
  }
}
void [tclamp, length, min, screenUV, vec4, attribute, Fn, positionViewDirection]

/** Its own class, so that the loop that handles the plain lamps leaves it alone: this one has a shape. */
class Passing extends THREE.PointLight {}

/** A box with enough vertices to sag. */
function subdivide(w: number, h: number, d: number, r: number) {
  const g = new THREE.BoxGeometry(w, h, d, Math.round(w / 0.03), Math.max(4, Math.round(h / 0.02)), Math.max(4, Math.round(d / 0.025)))
  const p = g.attributes.position, v = new THREE.Vector3(), c = new THREE.Vector3()
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i)
    c.set(Math.max(-w / 2 + r, Math.min(w / 2 - r, v.x)), Math.max(-h / 2 + r, Math.min(h / 2 - r, v.y)), Math.max(-d / 2 + r, Math.min(d / 2 - r, v.z)))
    v.sub(c)
    if (v.lengthSq() > 1e-9) v.setLength(Math.min(r, v.length() * 1.0)).add(c); else v.copy(c)
    p.setXYZ(i, v.x, v.y, v.z)
  }
  g.computeVertexNormals()
  return g
}

/** Folded, hung by its handle, someone else's. Pivot at the hook. */
function makeUmbrella(cloth: THREE.Material, handle: THREE.Material) {
  const g = new THREE.Group()
  const fold = new THREE.CylinderGeometry(0.012, 0.028, 0.46, 48, 24)
  const p = fold.attributes.position
  for (let i = 0; i < p.count; i++) {
    const y = p.getY(i), a = Math.atan2(p.getZ(i), p.getX(i)) + y * 5
    const k = 1 + 0.22 * Math.abs(Math.sin(a * 4)) * (0.4 + 0.6 * Math.min(1, (0.23 - y) * 3))
    const shut = 0.2 + 0.8 * smooth(y, -0.23, -0.205)   // gathered under the handle, not sawn off
    const pinch = shut - 0.3 * Math.exp(-((y - 0.02) ** 2) / 0.0006)
    p.setXYZ(i, p.getX(i) * k * pinch, y, p.getZ(i) * k * pinch)
  }
  fold.computeVertexNormals()
  const c = hard('umbrella', { color: '#1d2836', rough: 0.52, blotch: [40, 0.2] })
  const body = new THREE.Mesh(fold, c); body.position.set(-0.03, -0.41, 0); body.rotation.z = Math.PI
  const j = new THREE.Mesh(pipe([[0.03, -0.05, 0], [0.027, -0.015, 0], [0.0, 0.012, 0], [-0.027, -0.015, 0], [-0.03, -0.06, 0], [-0.03, -0.14, 0], [-0.03, -0.19, 0]], 0.0085, 60, 16), handle)
  const tip = new THREE.Mesh(new THREE.CylinderGeometry(0.004, 0.003, 0.06, 12), cloth); tip.position.set(-0.03, -0.67, 0)
  g.add(body, j, tip)
  g.traverse((o) => { o.castShadow = o.receiveShadow = true })
  return g
}
