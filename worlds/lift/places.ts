import * as THREE from 'three/webgpu'
import { cameraPosition, color, dot, equirectUV, float, Fn, fract, mix, mx_fractal_noise_float, mx_noise_float, normalize, positionLocal, positionWorld, reflect, sin, smoothstep, uniform, uv, vec2, vec3 } from 'three/tsl'
import { people, person, type PersonId } from '@core/people'
import { random } from '@core/feel'
import type { Cab } from './cab.ts'
import { CAR, type Place } from './car.ts'
import { eyes } from './eyes.ts'
import { fuse } from './fuse.ts'
import { LAYER, layer, type Mirror } from './mirror.ts'
import { indicator } from './panel.ts'
import { mirrorSteel } from './steel.ts'
import { farther, ground as paved, thing } from './stuff.ts'
import { canvas, wear } from './textures.ts'

type N = any
const { gap: GAP, door: DOOR, landingZ: FACE, landingDoorZ: LEAF } = CAR

/** What a floor sends in through the doors. */
export interface Air {
  sun: { color: string; power: number; from: [number, number, number]; to: [number, number, number]; angle: number; soft: number }
  fill: { color: string; power: number; at: [number, number, number]; far: number }
  /** the glow of the opening, for walls that cannot see it */
  glow: string
  /** how much of the light that comes from everywhere is left, while you stand in it */
  dim?: number
  /** how much lower than usual the view sits */
  tip?: number
  /** how far from the doors you come to stand */
  stand?: number
  /** seconds after you got here at which there is something to hear */
  cues?: readonly number[]
  /** `here` is how long somebody has been standing on this floor, -1 if nobody is */
  tick?(dt: number, t: number, here: number, eye: THREE.Vector3): void
}
export interface Set { root: THREE.Group; air: Air; /** ground that is only there when the camera is out on it, because the car stands in it */ round?: THREE.Object3D }

const flat = (w: number, d: number, m: THREE.Material, x: number, y: number, z: number, up = true) => { const o = new THREE.Mesh(new THREE.PlaneGeometry(w, d), m); o.rotation.x = up ? -Math.PI / 2 : Math.PI / 2; o.position.set(x, y, z); o.receiveShadow = true; return o }
const wall = (w: number, h: number, m: THREE.Material, x: number, y: number, z: number, ry: number) => { const o = new THREE.Mesh(new THREE.PlaneGeometry(w, h), m); o.rotation.y = ry; o.position.set(x, y, z); o.receiveShadow = true; return o }
const block = (w: number, h: number, d: number, m: THREE.Material, x: number, y: number, z: number, cast = true) => { const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); o.position.set(x, y, z); o.castShadow = cast; o.receiveShadow = true; return o }
const put = async (id: string, x: number, y: number, z: number, ry = 0, s = 1) => { const o = await thing(id); o.position.set(x, y, z); o.rotation.y = ry; o.scale.multiplyScalar(s); return o }
const glowing = (hex: string, k: number) => { const m = new THREE.MeshBasicNodeMaterial({ color: hex }); m.color.multiplyScalar(k); return m }
const paint = (hex: string, roughness = 0.8) => new THREE.MeshStandardNodeMaterial({ color: hex, roughness })
/** From 0 to 1 between two moments. */
const during = (t: number, a: number, b: number) => smooth01((t - a) / (b - a))
/** who is best at a party, last first */
const FIRST: PersonId[] = ['ines', 'mei', 'ravi', 'rohan', 'tara', 'kofi', 'dev', 'nila', 'june']
/** Up at `a`, gone again by `b`. */
const bump = (t: number, a: number, b: number) => (t > a && t < b ? Math.sin(((t - a) / (b - a)) * Math.PI) ** 2 : 0)

/** Everything on the other side of the doors that is the same on every floor: the leaves, the frame, the button. */
export function landing(m: Mirror, car: Cab, plaster: THREE.Material) {
  const root = new THREE.Group()
  const doorWear = wear('landing', GAP * 2, DOOR, true)
  const leaves: { root: THREE.Group; side: number }[] = []
  for (const s of [-1, 1]) {
    const leaf = new THREE.Group()
    const tilt = uniform(new THREE.Vector2(s * -0.002, s * 0.0012))
    const g = new THREE.PlaneGeometry(GAP - 0.003, DOOR - 0.01)
    const a = g.attributes.uv as THREE.BufferAttribute
    for (let i = 0; i < a.count; i++) a.setX(i, (s > 0 ? 0.5 : 0) + (1 - a.getX(i)) * 0.5)
    const face = new THREE.Mesh(g, mirrorSteel(m, { grain: car.grain, wear: doorWear, size: [GAP * 2, DOOR], seed: 21 + s, tilt }))
    face.rotation.y = Math.PI
    face.position.set((s * (GAP - 0.003)) / 2 + s * 0.003, DOOR / 2, -0.015)
    const core = block(GAP - 0.006, DOOR - 0.01, 0.026, car.dark, (s * GAP) / 2 + s * 0.002, DOOR / 2, 0)
    const edge = block(0.006, DOOR - 0.01, 0.034, car.rubber, s * 0.0036, DOOR / 2, 0, false)
    leaf.add(face, core, edge)
    leaf.position.z = LEAF
    root.add(leaf)
    leaves.push({ root: leaf, side: s })
  }
  // steel architrave, folded back to the doors
  const w = 0.09
  for (const s of [-1, 1]) root.add(block(w, DOOR + w, 0.03, car.metal, s * (GAP + w / 2), (DOOR + w) / 2, FACE - 0.012), block(0.006, DOOR, 0.13, car.metal, s * (GAP + 0.003), DOOR / 2, FACE + 0.055))
  root.add(block(GAP * 2, w, 0.03, car.metal, 0, DOOR + w / 2, FACE - 0.012), block(GAP * 2, 0.006, 0.13, car.metal, 0, DOOR + 0.003, FACE + 0.055))
  for (let i = 0; i < 4; i++) root.add(block(GAP * 2 + 0.06, 0.012, 0.02, car.metal, 0, -0.004, -0.15 - i * 0.036, false))
  root.add(flat(GAP * 2 + 0.1, 0.2, car.dark, 0, -0.007, -0.22))

  // the wall itself, with a hole in it
  const face = new THREE.Group()
  const shape = new THREE.Shape().moveTo(-4, 0).lineTo(4, 0).lineTo(4, 2.7).lineTo(-4, 2.7).closePath()
  shape.holes.push(new THREE.Path().moveTo(-GAP, 0).lineTo(-GAP, DOOR).lineTo(GAP, DOOR).lineTo(GAP, 0).closePath())
  const g = new THREE.ShapeGeometry(shape)
  const board = new THREE.Mesh(g, plaster)
  board.rotation.y = Math.PI
  board.position.z = FACE
  board.castShadow = board.receiveShadow = true
  ;(plaster as any).side = THREE.DoubleSide
  const building = new THREE.Group(), alone = new THREE.Group()
  building.add(board)
  for (const s of [-1, 1]) building.add(block(3.3, 0.1, 0.014, paint('#3a3733', 0.5), s * (GAP + w + 1.65), 0.05, FACE - 0.007, false))
  {
    // the same doors with no building round them: a concrete shaft, and whatever it is standing on
    const x = 1.16, h = 2.72, d = 2.2
    const shell = new THREE.Shape().moveTo(-x, -0.3).lineTo(x, -0.3).lineTo(x, h).lineTo(-x, h).closePath()
    shell.holes.push(new THREE.Path().moveTo(-GAP, -0.02).lineTo(-GAP, DOOR).lineTo(GAP, DOOR).lineTo(GAP, -0.02).closePath())
    const bare = new THREE.MeshStandardNodeMaterial({ roughness: 0.92 })
    const p: N = positionLocal
    const stain: N = mx_noise_float(vec3(p.x.mul(7), p.y.mul(0.7), 3)).mul(0.5).add(mx_noise_float(p.mul(5)).mul(0.5))
    bare.colorNode = (color('#a59d8e') as N).mul(stain.mul(0.3).add(1)).mul(mix(float(0.72), float(1), smoothstep(-0.05, 0.5, p.y)))
    const front = new THREE.Mesh(new THREE.ShapeGeometry(shell), bare)
    front.rotation.y = Math.PI
    front.position.z = FACE
    front.castShadow = front.receiveShadow = true
    alone.add(front)
    for (const s of [-1, 1]) alone.add(block(0.05, h + 0.3, d, bare, s * (x - 0.026), (h - 0.3) / 2, FACE + d / 2 + 0.001))
    alone.add(block(x * 2, 0.06, d, bare, 0, h - 0.031, FACE + d / 2 + 0.001))
    alone.visible = false
  }
  face.add(building, alone)
  // the button you pressed, and the numbers coming down to you
  const plate = block(0.085, 0.16, 0.006, car.metal, -(GAP + 0.3), 1.22, FACE - 0.003, false)
  const halo = new THREE.Mesh(new THREE.RingGeometry(0.0165, 0.021, 40), glowing('#ffb45c', 5))
  halo.rotation.y = Math.PI
  halo.position.set(-(GAP + 0.3), 1.22, FACE - 0.0075)
  const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, 0.006, 32), car.metal)
  cap.rotation.x = Math.PI / 2
  cap.position.set(-(GAP + 0.3), 1.22, FACE - 0.007)
  const num = indicator()
  num.glass.rotation.y = Math.PI
  num.glass.position.set(0, DOOR + w + 0.1, FACE - 0.014)
  const hood = block(0.26, 0.13, 0.012, car.dark, 0, DOOR + w + 0.1, FACE - 0.006, false)
  const names = new Map<string, THREE.Texture>()
  const sign = new THREE.Mesh(new THREE.PlaneGeometry(0.24, 0.24), new THREE.MeshStandardNodeMaterial({ roughness: 0.5, transparent: true }))
  sign.rotation.y = Math.PI
  sign.position.set(GAP + 0.5, 1.62, FACE - 0.004)
  face.add(plate, halo, cap, num.glass, hood, sign)
  root.add(face)
  layer(root, LAYER.direct)
  fuse(building)
  fuse(alone)
  fuse(root, [...leaves.map((l) => l.root), building, alone, num.glass, halo, sign])
  return {
    root, leaves, num, halo, face,
    /** No building: just the doors. */
    set lone(v: boolean) { alone.visible = v; building.visible = sign.visible = !v },
    name(label: string) {
      let t = names.get(label)
      if (!t) names.set(label, (t = canvas(256, 256, (c) => { c.clearRect(0, 0, 256, 256); c.fillStyle = '#2c2925'; c.font = '700 220px "Helvetica Neue", Helvetica, Arial, sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(label, 128, 140) }, { srgb: true })))
      const mat = sign.material as THREE.MeshStandardNodeMaterial
      if (mat.map !== t) { if (!mat.map) mat.needsUpdate = true; mat.map = t }
    },
  }
}
export type Landing = ReturnType<typeof landing>

/** Ceiling tiles with a few lit ones, the ceiling of every working day. */
function tiles(w: number, d: number, z: number, lit: [number, number][], hex: string, power: number, rows?: N) {
  const g = new THREE.Group()
  const mat = new THREE.MeshStandardNodeMaterial({ roughness: 0.95 })
  const p: N = positionWorld
  const c: N = fract(vec2(p.x, p.z).div(0.6)).sub(0.5).abs()
  const speck: N = mx_noise_float(vec3(p.x.mul(90), p.z.mul(90), 2))
  mat.colorNode = (color('#b8b4a8') as N).mul(speck.mul(0.12).add(1)).mul(mix(float(0.62), float(1), smoothstep(0.497, 0.482, c.x.max(c.y))))
  g.add(flat(w, d, mat, 0, 2.62, z, false))
  const lamp = glowing(hex, power)
  if (rows) lamp.colorNode = (color(hex) as N).mul(power).mul(p.z.greaterThan(-3.3).select(rows.x, p.z.greaterThan(-5.7).select(rows.y, rows.z)).mul(0.97).add(0.03))
  for (const [x, zz] of lit) g.add(flat(0.56, 0.56, lamp, x * 0.6 + 0.3, 2.612, -zz * 0.6 - 0.3, false))
  return g
}

const BUILD: Record<Place, (avoid: () => readonly string[]) => Promise<Set>> = {
  // ---------- a carpeted landing, half past five ----------
  async corridor() {
    const root = new THREE.Group()
    const [carpet, plaster, wood, plant, sofa, clock, sign] = await Promise.all([
      paved('dirty_carpet', { repeat: [5, 5], tint: '#7c8798', normal: 1.1 }), paved('painted_plaster_wall', { repeat: [2.4, 1.3], tint: '#cdc3ae' }), paved('plywood', { repeat: [0.5, 1], tint: '#8a5a38', roughness: 0.6 }),
      put('potted_plant_02', -1.55, 0, -3.6, 0.4, 1.3), put('sofa_02', 1.15, 0, -3.72, 0, 0.86), put('wall_clock', 0.35, 1.95, -4.16, 0), put('WetFloorSign_01', -0.95, 0, -2.5, 0.5),
    ])
    root.add(flat(4.8, 4, carpet, 0, 0, FACE - 2), wall(4.8, 2.7, plaster, 0, 1.35, -4.2, 0), wall(4, 2.7, plaster, -2.4, 1.35, FACE - 2, Math.PI / 2), wall(4, 2.7, plaster, 2.4, 1.35, FACE - 2, -Math.PI / 2))
    root.add(tiles(4.8, 4, FACE - 2, [[-2, 2], [1, 2], [-2, 5], [1, 5]], '#fff1da', 5))
    for (const [x, z, w, r] of [[0, -4.19, 4.8, 0], [-2.39, -2.3, 4, Math.PI / 2], [2.39, -2.3, 4, Math.PI / 2]] as const) { const s = block(w, 0.1, 0.016, paint('#46423c', 0.5), x, 0.05, z, false); s.rotation.y = r; root.add(s) }
    // an office door with a strip of wired glass, and somebody still in there: they cross it, and the light goes out
    const on = uniform(1), them = uniform(2), glass = new THREE.MeshBasicNodeMaterial()
    {
      const q: N = uv(), wires: N = smoothstep(0.42, 0.5, fract(q.mul(vec2(6, 28)).add(q.yx.mul(vec2(14, 3)))).sub(0.5).abs().x)
      const body: N = smoothstep(0.62, 0.34, q.x.sub(them).abs().add(smoothstep(0.62, 0.95, q.y).mul(0.3)))
      glass.colorNode = (color('#ffdba0') as N).mul(q.y.mul(0.5).add(0.7)).mul(body.mul(0.86).oneMinus()).mul(wires.mul(0.35).oneMinus()).mul(on.mul(1.9).add(0.012))
    }
    root.add(block(0.92, 2.06, 0.045, wood, -0.62, 1.03, -4.18), wall(0.2, 0.94, glass, -0.4, 1.36, -4.155, 0), block(1.02, 2.12, 0.03, paint('#3b3631', 0.5), -0.62, 1.06, -4.195), block(0.13, 0.018, 0.05, paint('#b9b2a2', 0.3), -0.98, 1.0, -4.135))
    clock.rotation.x = 0
    root.add(plant, sofa, clock, sign)
    return { root, air: { sun: { color: '#fff0d8', power: 26, from: [0.5, 2.56, -1.7], to: [-0.1, 0, -0.3], angle: 1.2, soft: 1 }, fill: { color: '#ffe9cc', power: 2.2, at: [-0.5, 1.9, -2.6], far: 5 }, glow: '#4a4338', cues: [1.8, 4.9], tick(_, __, here) { them.value = 1.6 - 2.2 * during(here, 1.8, 3.5); on.value = here > 4.9 ? 0 : 1 } } }
  },
  // ---------- desks, and the light nobody turns off ----------
  async office() {
    const root = new THREE.Group()
    const [carpet, plaster, desk, chair, laptop, plant, cart, sky] = await Promise.all([
      paved('dirty_carpet', { repeat: [9, 9], tint: '#6d7f8c', normal: 1 }), paved('painted_plaster_wall', { repeat: [4, 1.4], tint: '#c4c8c3' }), paved('plywood', { repeat: [1, 0.5], tint: '#c7a67c', roughness: 0.6 }),
      thing('SchoolChair_01'), thing('classic_laptop'), put('potted_plant_02', 1.62, 0, -2.3, 1, 1.5), put('CoffeeCart_01', -1.75, 0, -2.6, 1.57, 0.8), farther('evening'),
    ])
    root.add(flat(11, 9, carpet, 0, 0, FACE - 4.5), wall(9, 2.7, plaster, -4.4, 1.35, FACE - 4.5, Math.PI / 2), wall(9, 2.7, plaster, 4.4, 1.35, FACE - 4.5, -Math.PI / 2))
    // the lights here only stay on for people who move
    const rows = uniform(new THREE.Vector3(1, 1, 1))
    root.add(tiles(11, 9, FACE - 4.5, [[-4, 3], [1, 3], [-4, 7], [1, 7], [-4, 11], [1, 11]], '#eaf4ff', 4.4, rows))
    const frame = paint('#2e3033', 0.45), leg = paint('#5b5e61', 0.4), felt = paint('#54606b', 0.95), screen = glowing('#a9c8ff', 1.7)
    for (let row = 0; row < 3; row++) for (const x of [-1.7, 0.1, 1.9]) {
      const z = -3.5 - row * 1.75
      const g = new THREE.Group()
      g.add(block(1.5, 0.03, 0.72, desk, 0, 0.735, 0), block(0.04, 0.72, 0.6, leg, -0.7, 0.36, 0), block(0.04, 0.72, 0.6, leg, 0.7, 0.36, 0), block(1.5, 0.42, 0.03, felt, 0, 1.0, 0.36))
      const c = chair.clone(); c.position.set(0.1, 0, -0.62); c.rotation.y = 0.4 * row - 0.3; g.add(c)
      if ((row + Math.round(x)) % 2 === 0) { const l = laptop.clone(); l.scale.multiplyScalar(0.62); l.position.set(-0.1, 0.752, 0.02); l.rotation.y = Math.PI; g.add(l) }
      else { g.add(block(0.52, 0.32, 0.02, frame, 0.1, 1.05, 0.12), wall(0.5, 0.3, screen, 0.1, 1.05, 0.108, Math.PI), block(0.05, 0.16, 0.05, frame, 0.1, 0.83, 0.12)) }
      g.position.set(x + (row % 2) * 0.12, 0, z)
      root.add(g)
    }
    // evening beyond the glass
    const far = new THREE.MeshBasicNodeMaterial()
    far.colorNode = sky().mul(0.8)
    root.add(wall(9, 2.7, far, 0, 1.35, -9.2, 0))
    for (let i = -4; i <= 4; i++) root.add(block(0.06, 2.7, 0.08, frame, i * 1.1, 1.35, -9.15, false))
    root.add(block(9, 0.7, 0.12, plaster, 0, 0.35, -9.12, false), plant, cart)
    const air: Air = {
      sun: { color: '#e6f0ff', power: 24, from: [0.35, 2.56, -2.1], to: [0.1, 0, 0.2], angle: 1.2, soft: 1 }, fill: { color: '#dfeaff', power: 3.4, at: [0.2, 2.1, -3.4], far: 7 }, glow: '#3c434d', cues: [2.4, 3.3, 4.2, 7.4],
      tick(_, __, here) {
        const back = here > 7.4 && !(here > 7.5 && here < 7.72), r = rows.value
        r.set(back || here < 4.2 ? 1 : 0, back || here < 3.3 ? 1 : 0, back || here < 2.4 ? 1 : 0)
        const k = r.x * 0.5 + r.y * 0.3 + r.z * 0.2
        air.sun.power = 1 + 23 * r.x; air.fill.power = 0.35 + 3.05 * k; air.dim = 0.16 + 0.84 * k
      },
    }
    return { root, air }
  },
  async lobby() {
    const root = new THREE.Group()
    const [stone, marble, plant, plant2, lamp, street, ottoman] = await Promise.all([
      paved('terrazzo_tiles', { repeat: [5, 5], roughness: 0.6 }), paved('marble_01', { repeat: [2.4, 1.2], tint: '#c9b79c', roughness: 0.6 }), put('potted_plant_02', -1.75, 0, -4.4, 0, 2), put('potted_plant_01', 1.9, 0, -4.6, 1, 1.9), put('modern_ceiling_lamp_01', 0.9, 1.75, -3.2, 0, 1), farther('street'), put('Ottoman_01', 1.35, 0, -2.9, 0.3, 0.9),
    ])
    root.add(flat(9, 8, stone, 0, 0, FACE - 4), wall(8, 3.2, marble, -3.4, 1.6, FACE - 4, Math.PI / 2), wall(8, 3.2, marble, 3.4, 1.6, FACE - 4, -Math.PI / 2), flat(9, 8, paint('#a79c88', 0.9), 0, 2.95, FACE - 4, false))
    const far = new THREE.MeshBasicNodeMaterial()
    // once in a while somebody drives by, and for a moment they can see you too
    const drive = uniform(-9)
    {
      const p: N = positionWorld, lamp = (off: number): N => { const d: N = vec2(p.x.sub(drive).sub(off).mul(0.8), p.y.sub(0.82)).length(); return smoothstep(0.1, 0.03, d).mul(26).add(d.mul(d).mul(-5).exp().mul(1.5)) }
      far.colorNode = street().mul(1.1).add((color('#fff0d6') as N).mul(lamp(0).add(lamp(1.15).mul(0.9))))
    }
    root.add(wall(7, 2.95, far, 0, 1.47, -6.6, 0))
    const frame = paint('#3b2f22', 0.35)
    for (const x of [-3.2, -1.05, 0, 1.05, 3.2]) root.add(block(0.07, 2.95, 0.09, frame, x, 1.47, -6.5, false))
    root.add(block(7, 0.09, 0.09, frame, 0, 2.2, -6.5, false), block(0.03, 0.7, 0.05, paint('#c49a4a', 0.25), -0.12, 1.15, -6.42), block(0.03, 0.7, 0.05, paint('#c49a4a', 0.25), 0.12, 1.15, -6.42))
    // a desk with a lamp left on and no one behind it
    root.add(block(0.75, 1.08, 1.7, marble, -2.5, 0.54, -3.2), block(0.85, 0.05, 1.8, frame, -2.5, 1.1, -3.2), plant, plant2, lamp, ottoman)
    root.add(new THREE.Mesh(new THREE.SphereGeometry(0.1, 24, 16), glowing('#ffc67a', 5)).translateX(0.9).translateY(1.86).translateZ(-3.2))
    const air: Air = {
      sun: { color: '#ffd9a0', power: 30, from: [0.7, 2.7, -2.6], to: [-0.1, 0, 0.1], angle: 1.1, soft: 1 }, fill: { color: '#ffcf96', power: 3, at: [0.9, 1.9, -3.1], far: 7 }, glow: '#4d3a22', cues: [1.6],
      tick(_, __, here) {
        const k = here > 1.6 && here < 5 ? (here - 1.6) / 3.4 : 0, near = bump(here, 1.8, 4.7)
        drive.value = k ? -7.5 + 14 * k : -9
        // the one lamp of the place goes with it
        air.fill.at[0] = 0.9 * (1 - near) + near * Math.max(-3, Math.min(3, drive.value + 0.6)); air.fill.at[1] = 1.9 - near * 0.9; air.fill.at[2] = -3.1 - near * 2.4
        air.fill.power = 3 + 17 * near; air.fill.color = near > 0.5 ? '#ffe6c0' : '#ffcf96'
      },
    }
    return { root, air }
  },
  async carpark() {
    const root = new THREE.Group()
    const [ground, conc, car1, car2, barrier, trash] = await Promise.all([
      paved('concrete_floor_worn_001', { repeat: [6, 6], roughness: 0.75 }), paved('concrete_floor_02', { repeat: [1, 2.4], tint: '#b7b3a8' }), put('covered_car', -2.0, 0, -5.6, 0.06), put('covered_car', 2.3, 0, -9.6, 3.2), put('concrete_road_barrier', 2.4, 0, -3.4, 1.35), put('metal_trash_can', -2.6, 0, -2.0, 0.6, 0.9),
    ])
    root.add(flat(22, 24, ground, 0, 0, FACE - 12), flat(22, 24, conc, 0, 2.7, FACE - 12, false), wall(22, 2.7, conc, 0, 1.35, -23, 0))
    const yellow = paint('#b58a1c', 0.7), black = paint('#191817', 0.8), line = paint('#b9b4a6', 0.8)
    for (const [x, z] of [[-3.7, -4], [3.7, -4], [-3.7, -10], [3.7, -10], [-3.7, -16], [3.7, -16]]) {
      root.add(block(0.5, 2.7, 0.5, conc, x, 1.35, z))
      for (let i = 0; i < 5; i++) root.add(block(0.51, 0.18, 0.51, i % 2 ? black : yellow, x, 0.09 + i * 0.18, z, false))
    }
    for (let i = 0; i < 5; i++) root.add(flat(0.1, 5, line, -3.4 + i * 2.75 - (i > 2 ? 0 : 0), 0.004, -6 - (i % 2) * 5))
    const tube = glowing('#dcf2d2', 9)
    const lamps: THREE.Mesh[] = []
    for (let i = 0; i < 5; i++) { const o = block(0.05, 0.05, 1.4, tube, 0.6, 2.58, -2.4 - i * 4.2, false); lamps.push(o); root.add(o, block(0.16, 0.04, 1.5, line, 0.6, 2.63, -2.4 - i * 4.2, false)) }
    // the dead one is not quite dead
    const third = uniform(0), last = new THREE.MeshBasicNodeMaterial()
    last.colorNode = (color('#dcf2d2') as N).mul(third.mul(9).add(0.02))
    lamps[2].material = last
    root.add(car1, car2, barrier, trash)
    const air: Air = {
      sun: { color: '#dff2d0', power: 17, from: [0.6, 2.5, -2.4], to: [0, 0, 0.1], angle: 1.25, soft: 1 }, fill: { color: '#c4d8b0', power: 2.2, at: [0.5, 2.2, -5.5], far: 9 }, glow: '#1f261a', cues: [2.2, 2.75, 3.5, 7.2],
      tick(_, t, here) {
        const k = (here > 2.2 && here < 2.28) || (here > 2.75 && here < 2.9) ? 0.5 : here > 3.5 && here < 7.2 ? during(here, 3.5, 3.8) * (0.94 + 0.06 * Math.sin(t * 9)) : 0
        third.value = k
        air.fill.at[2] = -5.5 - 4.2 * k; air.fill.power = 2.2 + 9 * k; air.fill.far = 9 + 5 * k
      },
    }
    return { root, air }
  },
  // ---------- three is being done up ----------
  async works() {
    const root = new THREE.Group()
    const [conc, ladder, bag, lamp, bucket, broom, crate] = await Promise.all([
      paved('concrete_floor_02', { repeat: [3, 3], tint: '#a49c90' }), put('wooden_ladder', -0.95, 0, -3.1, 0.5), put('cement_bag', 1.2, 0, -2.6, 0.5), put('caged_hanging_light', 0.35, 1.9, -3.3, 0.7, 0.8), put('wooden_bucket_01', 0.62, 0, -2.2, 0.2, 0.9), put('plastic_broom', 1.75, 0, -3.4, 0.2), put('plastic_crate_01', -1.45, 0, -2.2, 0.5),
    ])
    root.add(flat(9, 9, conc, 0, 0, FACE - 4.5), flat(9, 9, conc, 0, 2.9, FACE - 4.5, false), wall(9, 2.9, conc, -3.2, 1.45, FACE - 4.5, Math.PI / 2), wall(9, 2.9, conc, 3.2, 1.45, FACE - 4.5, -Math.PI / 2), wall(9, 2.9, conc, 0, 1.45, -6.6, 0))
    const b2 = bag.clone(); b2.position.set(1.28, 0.17, -2.66); b2.rotation.y = 0.2
    // polythene, breathing
    const air = uniform(0)
    const film = new THREE.MeshStandardNodeMaterial({ color: '#c9d0d2', roughness: 0.25, transparent: true, side: THREE.DoubleSide, depthWrite: false })
    film.opacityNode = mx_noise_float(vec3(uv().x.mul(30), uv().y.mul(2), 1)).mul(0.14).add(0.3)
    // a draught comes up the shaft: the sheet fills, and what hangs behind it starts to swing
    const gust = uniform(0), hung = uniform(new THREE.Vector3(0.2, 1.95, -4.3))
    const free: N = smoothstep(1.42, -1.2, positionLocal.y)
    film.positionNode = (positionLocal as N).add(vec3(0, 0, (mx_noise_float(vec3(positionLocal.x.mul(5), positionLocal.y.mul(1.1), air.mul(0.35))) as N).mul(gust.mul(0.16).add(0.1)).add(gust.mul(free).mul(mx_noise_float(vec3(positionLocal.x.mul(0.9), air.mul(0.8), 7)).mul(0.5).add(0.62)))))
    // lit from behind by the bulb somebody left on
    const from: N = positionWorld.sub(hung).length()
    film.emissiveNode = (color('#ff9c48') as N).mul(from.mul(from).mul(-0.9).exp().mul(0.75).add(0.05))
    const sheet = new THREE.Mesh(new THREE.PlaneGeometry(3.4, 2.85, 90, 40), film)
    sheet.position.set(0.4, 1.45, -4.3)
    root.add(ladder, bag, b2, lamp, bucket, broom, crate, sheet)
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.045, 20, 14), glowing('#ffc983', 26))
    bulb.position.set(0.2, 1.95, -4.9)
    bulb.userData.apart = true
    root.add(bulb)
    const flex = new THREE.Mesh(new THREE.CylinderGeometry(0.004, 0.004, 0.92, 6).translate(0, 0.46, 0), paint('#0c0a0a'))
    // it moves, so it stays out of the one big mesh
    flex.userData.apart = true
    root.add(flex)
    let blown = 0
    const lit: Air = {
      sun: { color: '#ffb868', power: 34, from: [0.3, 1.95, -3.6], to: [0, 0.7, 0.4], angle: 1.0, soft: 0.6 }, fill: { color: '#ffb876', power: 4.5, at: [0.2, 1.8, -4.8], far: 6 }, glow: '#3a2412', cues: [1.7],
      tick(dt, _, here) {
        const wind = here > 1.7 ? during(here, 1.7, 2.9) * Math.exp(-Math.max(0, here - 3) * 0.55) : 0
        blown += dt * (1 + wind * 4)
        air.value = blown; gust.value = wind
        // a pendulum a metre long, two seconds there and back
        const s = here - 2.1, swing = s > 0 ? 0.52 * Math.sin(s * 3.2) * Math.exp(-s * 0.16) * during(s, 0, 1.2) : 0
        const x = 0.2 + Math.sin(swing) * 0.95, y = 2.9 - Math.cos(swing) * 0.95
        bulb.position.set(x, y, -4.9); flex.position.copy(bulb.position); flex.rotation.z = -swing
        hung.value.set(x, y, -4.3)
        lit.sun.from[0] = x + 0.1; lit.sun.from[1] = y; lit.fill.at[0] = x; lit.fill.at[1] = y - 0.15
      },
    }
    return { root, air: lit }
  },
  // ---------- six ----------
  async party(avoid) {
    const root = new THREE.Group()
    const [floor, table, wine, cake, box, brick] = await Promise.all([
      paved('herringbone_parquet', { repeat: [4, 4], tint: '#8a6a58' }), put('round_wooden_table_01', -1.35, 0, -2.75, 0, 0.9), put('wine_bottles_01', -1.35, 0.905, -2.75, 0.3, 0.9), put('strawberry_chocolate_cake', -1.1, 0.905, -2.55, 0, 0.8), put('boombox', 1.75, 0.0, -2.4, -0.6), paved('painted_plaster_wall', { repeat: [3, 1.4], tint: '#6d4a63' }),
    ])
    root.add(flat(9, 9, floor, 0, 0, FACE - 4.5), wall(9, 2.9, brick, -3, 1.45, FACE - 4.5, Math.PI / 2), wall(9, 2.9, brick, 3, 1.45, FACE - 4.5, -Math.PI / 2), wall(9, 2.9, brick, 0, 1.45, -6.4, 0), flat(9, 9, paint('#1c1520', 0.9), 0, 2.9, FACE - 4.5, false))
    root.add(table, wine, cake, box)
    const rnd = random('six')
    // bulbs on a wire, sagging between nails
    const mt = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), one = new THREE.Vector3(1, 1, 1)
    const black = paint('#0c0a0a'), bulbs = new THREE.InstancedMesh(BULB, new THREE.MeshBasicNodeMaterial(), 100)
    for (let k = 0; k < 4; k++) {
      const z = -1.7 - k * 1.3, pts: THREE.Vector3[] = []
      for (let i = 0; i <= 24; i++) { const x = -3 + i * 0.25, u = ((i % 8) / 8) * 2 - 1; pts.push(new THREE.Vector3(x, 2.72 - 0.24 * (1 - u * u), z + Math.sin(i) * 0.02)) }
      root.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 90, 0.004, 5), black))
      for (let i = 0; i <= 24; i++) { bulbs.setMatrixAt(k * 25 + i, mt.makeTranslation(pts[i].x, pts[i].y - 0.03, pts[i].z)); bulbs.setColorAt(k * 25 + i, new THREE.Color(rnd.pick(['#ffb04a', '#ffb04a', '#ff5a3c', '#ff7ab0', '#7ac0ff'])).multiplyScalar(9)) }
    }
    const balloons = new THREE.InstancedMesh(BALLOON, new THREE.MeshPhysicalNodeMaterial({ roughness: 0.22, clearcoat: 0.5 }), 13)
    for (let i = 0; i < 13; i++) {
      balloons.setColorAt(i, new THREE.Color(rnd.pick(['#a3130f', '#c98a1a', '#1f4c8a', '#b8b0a0', '#7a2a5a'])))
      const k = rnd.range(0.85, 1.1), at = i < 9 ? [rnd.range(-2.6, 2.6), 2.72 - rnd() * 0.06, rnd.range(-5.8, -1.2)] : [rnd.range(-1.7, 1.7), 0.14, rnd.range(-3.2, -1.3)]
      balloons.setMatrixAt(i, mt.compose(new THREE.Vector3(at[0], at[1], at[2]), q.identity(), new THREE.Vector3(k, 1.2 * k, k)))
    }
    balloons.castShadow = balloons.receiveShadow = true
    root.add(bulbs, balloons)
    const bits = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.014, 0.022), new THREE.MeshStandardNodeMaterial({ roughness: 0.4, side: THREE.DoubleSide }), 420)
    for (let i = 0; i < 420; i++) { mt.compose(new THREE.Vector3(rnd.normal() * 1.3, 0.004 + rnd() * 0.004, -0.6 - Math.abs(rnd.normal()) * 1.8), q.setFromEuler(e.set(-Math.PI / 2 + rnd.range(-0.3, 0.3), 0, rnd() * 6)), one); bits.setMatrixAt(i, mt); bits.setColorAt(i, new THREE.Color(rnd.pick(['#d8b04a', '#b8302a', '#d0d0c8', '#3a6ab0', '#c86a9a']))) }
    bits.receiveShadow = true
    root.add(bits)
    const taken = avoid(), ids = (Object.keys(people) as PersonId[]).filter((id) => people[id].age > 17 && !taken.includes(id)).sort((a, b) => (FIRST.indexOf(b) - FIRST.indexOf(a)))
    const spots = [[0.62, -3.15, -0.9, 'dance'], [-0.42, -3.45, 0.8, 'danceC'], [1.5, -3.6, -1.5, 'laugh'], [0.1, -5, 0.3, 'danceB']] as const
    const guests = await Promise.all(spots.map(async ([x, z, r, clip], i) => {
      const p = eyes(await person(ids[i], { light: true, seed: 70 + i }))
      p.root.position.set(x, 0, z)
      p.root.rotation.y = r
      p.play(clip)
      p.face({ smile: 0.8 })
      root.add(p.root)
      return p
    }))
    // one of them knows you from somewhere. It turns out that they do not
    const her = guests[0], other = guests[1], turned = spots[0][2]
    let waved = false, smile = 0.8, brow = 0
    return {
      root,
      air: {
        sun: { color: '#ff5a8a', power: 38, from: [1.5, 2.5, -2.4], to: [-0.2, 0.3, 0.3], angle: 1.0, soft: 0.7 }, fill: { color: '#ff9a50', power: 3.6, at: [-0.8, 2.1, -3], far: 7 }, glow: '#7a2348', tip: 0.05, cues: [2.1],
        tick(dt, _, here, eye) {
          if (!root.visible) return
          const seen = here > 1.3 && here < 7.4, r = her.root
          if (here < 1) waved = false
          if (here > 2.1 && !waved) { waved = true; her.play('wave', { loop: false, fade: 0.3 }) }
          const to = seen ? Math.atan2(eye.x - r.position.x, eye.z - r.position.z) * 0.92 : turned
          r.rotation.y += Math.max(-2.2 * dt, Math.min(2.2 * dt, (to - r.rotation.y) * Math.min(1, dt * 2.6)))
          her.lookAt(here > 1.1 && here < 7 ? eye : null)
          // and then you can see her work it out
          const k = Math.min(1, dt * 3)
          smile += ((here > 5.4 && here < 9 ? 0.2 : here > 1.6 && here < 5.4 ? 0.95 : 0.8) - smile) * k
          brow += ((here > 1.5 && here < 4.6 ? 0.5 : 0) - brow) * k * 1.6
          her.face({ smile, browUp: brow, jawOpen: here > 1.8 && here < 4.4 ? 0.14 : 0, upperLipUp: here > 1.8 && here < 4.4 ? 0.28 : 0 })
          other.lookAt(here > 3.6 && here < 5.2 ? eye : null)
          for (const g of guests) g.update(dt)
        },
      },
    }
  },
  // ---------- the button with nothing on it ----------
  async beach() {
    const root = new THREE.Group()
    const [sky, chair] = await Promise.all([farther('dusk'), put('plastic_monobloc_chair_01', -0.95, -0.03, -4.4, 2.75)])
    // `reach` is how much further up the sand one wave comes than all the others
    const t = uniform(0), reach = uniform(0)
    const dome = new THREE.MeshBasicNodeMaterial({ side: THREE.BackSide })
    // only the upper half was kept, and the horizon carries on below it
    const above = (d: N): N => { const at: N = equirectUV(d); return sky(vec2(at.x.add(SUN_AT), at.y.mul(2).sub(1).max(0.004))) }
    dome.colorNode = above(normalize(positionLocal))
    const vault = new THREE.Mesh(new THREE.SphereGeometry(60, 48, 24), dome)
    root.add(vault)
    const sand = new THREE.MeshStandardNodeMaterial({ roughness: 0.95 })
    {
      const p: N = positionWorld
      const rip: N = mx_fractal_noise_float(vec3(p.x.mul(0.9), p.z.mul(2.6), 0), 3)
      const fine: N = mx_noise_float(vec3(p.x.mul(160), p.z.mul(160), 1))
      const edge: N = p.z.add(sin(p.x.mul(0.35)).mul(0.5)).add(sin(t.mul(0.5)).mul(0.5))
      const wet: N = smoothstep(-7.2, -9.4, edge)
      // the long wave: a sheet of water no thicker than a coin, with lace along the front of it
      const lace: N = mx_noise_float(vec3(p.x.mul(2.1), p.z.mul(3.4), t.mul(0.35))).mul(0.5).add(mx_noise_float(vec3(p.x.mul(0.8), 3, 1)).mul(0.55))
      const front: N = edge.add(9.1).sub(reach.mul(4.9)).add(lace.mul(0.55))
      const film: N = smoothstep(0.05, -0.12, front).mul(smoothstep(0.02, 0.1, reach))
      const foam: N = film.mul(smoothstep(-0.42, -0.02, front).add(smoothstep(0.2, 0.42, mx_noise_float(vec3(p.x.mul(5), p.z.mul(4).add(t.mul(0.4)), t.mul(0.3)))).mul(smoothstep(-3.2, -0.3, front)).mul(0.55))).clamp(0, 1)
      const dry: N = (color('#c9a878') as N).mul(rip.mul(0.22).add(1)).mul(fine.mul(0.16).add(1))
      sand.colorNode = mix(mix(mix(dry, color('#7d6245'), wet), color('#4b4a4c'), film.mul(0.75)), vec3(0.92), foam)
      // under an open sky every grain is lit from everywhere, which no lamp of ours does
      const v: N = normalize(p.sub(cameraPosition)), still: N = normalize(vec3(rip.mul(0.03), 1, lace.mul(0.05))), up: N = reflect(v, still)
      const sheen: N = above(normalize(vec3(up.x, up.y.abs().add(0.02), up.z))).min(vec3(10)).mul(float(1).sub(dot(v.negate(), still).max(0)).pow(3).mul(0.9).add(0.06))
      sand.emissiveNode = mix((sand.colorNode as N).mul(color('#6f789c')).mul(1.15), sheen.add(foam.mul(0.3)), film.mul(foam.mul(0.75).oneMinus()).mul(0.92))
      sand.roughnessNode = mix(mix(float(0.96), float(0.28), wet), mix(float(0.07), float(0.8), foam), film)
    }
    const ground = new THREE.PlaneGeometry(60, 30, 160, 120).rotateX(-Math.PI / 2)
    const a = ground.attributes.position as THREE.BufferAttribute
    const rnd = random('sand')
    const dents = Array.from({ length: 60 }, () => [rnd.range(-5, 5), rnd.range(-9, -0.6), rnd.range(0.08, 0.16)])
    for (let i = 0; i < a.count; i++) {
      const x = a.getX(i), z = a.getZ(i) - 15.3
      let y = Math.sin(x * 0.7 + z * 0.4) * 0.035 + Math.sin(x * 2.1 - z * 1.7) * 0.012 - Math.max(0, -z - 6) * 0.05
      for (const [dx, dz, r] of dents) { const d = Math.hypot(x - dx, z - dz) / (r * 2); if (d < 1.6) y += d < 1 ? -0.03 * (1 - d * d) : 0.01 * (1.6 - d) }
      // it has blown up to the sill
      a.setY(i, y * smooth01(-z - 0.3) - 0.004)
    }
    ground.computeVertexNormals()
    // and on past the lift, for anyone who gets out and looks back
    const past = new THREE.PlaneGeometry(60, 34, 120, 70).rotateX(-Math.PI / 2)
    const b = past.attributes.position as THREE.BufferAttribute
    for (let i = 0; i < b.count; i++) {
      const x = b.getX(i), z = b.getZ(i) + 16.7
      const far = smooth01((Math.hypot(x, z - 1) - 1.6) / 4)
      b.setY(i, (Math.sin(x * 0.7 + z * 0.4) * 0.035 + Math.sin(x * 2.1 - z * 1.7) * 0.012) * smooth01((Math.abs(x) - 1) * 2 + Math.max(0, z - 2)) + far * (Math.sin(x * 0.23 + 1.4) * 0.5 + Math.sin(z * 0.31 + x * 0.11) * 0.45 + Math.max(0, z - 5) * 0.14) - 0.004)
    }
    past.computeVertexNormals()
    const round = new THREE.Mesh(past, sand)
    round.position.z = 16.7
    round.receiveShadow = true
    root.add(round)
    const beach = new THREE.Mesh(ground, sand)
    beach.position.z = -15.3
    beach.receiveShadow = true
    root.add(beach)
    const sea = new THREE.MeshBasicNodeMaterial({ transparent: true })
    {
      const p: N = positionWorld
      const v: N = normalize(p.sub(cameraPosition))
      const wx: N = mx_noise_float(vec3(p.x.mul(0.8), p.z.mul(1.9).add(t.mul(0.7)), t.mul(0.35)))
      const wz: N = mx_noise_float(vec3(p.x.mul(1.3).add(9), p.z.mul(2.6).add(t.mul(0.9)), t.mul(0.4)))
      const n: N = normalize(vec3(wx.mul(0.13), 1, wz.mul(0.24)))
      const r: N = reflect(v, n)
      const f: N = float(1).sub(dot(v.negate(), n).max(0)).pow(4).mul(0.85).add(0.05)
      const s: N = above(normalize(vec3(r.x, r.y.abs().add(0.02), r.z))).min(vec3(14)).mul(1.2)
      const deep: N = mix(color('#2b4a55'), color('#0c2136'), smoothstep(-9, -24, p.z))
      const edge: N = p.z.add(sin(p.x.mul(0.35)).mul(0.5)).add(sin(t.mul(0.5)).mul(0.5))
      const lace: N = mx_fractal_noise_float(vec3(p.x.mul(1.6), p.z.mul(3.2).add(t.mul(0.5)), t.mul(0.2)), 3)
      const foam: N = smoothstep(-9.6, -8.9, edge.add(lace.mul(0.7))).add(smoothstep(0.55, 0.8, sin(p.z.mul(1.5).add(t.mul(0.8)).add(sin(p.x.mul(0.3)))).add(lace.mul(0.5))).mul(smoothstep(-15, -10.5, p.z)).mul(0.8)).clamp(0, 1)
      sea.colorNode = mix(mix(deep, s, f), color('#c9b7b4'), foam.mul(0.85))
      sea.opacityNode = smoothstep(-8.4, -9.2, edge.add(lace.mul(0.4)))
    }
    const water = flat(140, 60, sea, 0, -0.13, -38)
    root.add(water, chair)
    return {
      root, round,
      air: {
        sun: { color: '#ffa25a', power: 190, from: [1.35, 1.75, -5.4], to: [-0.12, 0.85, 0.4], angle: 0.5, soft: 0.25 }, fill: { color: '#93a6d8', power: 4.2, at: [0, 2.1, -2.2], far: 8 }, glow: '#d98a52', stand: -1.7, tip: 0.115, cues: [1.4],
        tick(_, now, here) { t.value = now; reach.value = here > 0 ? during(here, 2, 5.2) * (1 - during(here, 5.8, 10.5)) : 0 },
      },
    }
  },
}
/** turns the sky until its sun is a little to the right of the doors */
const SUN_AT = 0.317
const smooth01 = (x: number) => { const k = Math.max(0, Math.min(1, x)); return k * k * (3 - 2 * k) }
const BULB = new THREE.SphereGeometry(0.018, 10, 8), BALLOON = new THREE.SphereGeometry(0.14, 28, 20)

/** Floors are made once, when somebody might be about to see them. */
export function places(parent: THREE.Object3D, prepare: (o: THREE.Object3D) => Promise<unknown>, avoid: () => readonly string[]) {
  const made = new Map<Place, Set>()
  const making = new Map<Place, Promise<Set>>()
  return {
    get: (p: Place) => made.get(p) ?? null,
    all: () => made.values(),
    make(p: Place) {
      let q = making.get(p)
      if (!q) making.set(p, (q = BUILD[p](avoid).then(async (s) => { fuse(s.root, s.round ? [s.round] : []); await prepare(s.root); s.root.visible = false; parent.add(s.root); made.set(p, s); return s })))
      return q
    },
  }
}
export type Places = ReturnType<typeof places>
