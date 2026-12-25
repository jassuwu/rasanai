// The counter and what has gathered on it. The glass top is y = 0, the visitor stands at +z.
import * as THREE from 'three/webgpu'
import { cameraPosition, dot, float, fract, mix, mx_noise_float, normalize, normalWorld, positionLocal, positionWorld, pow, reflector, smoothstep, texture, vec2, vec3, vec4 } from 'three/tsl'
import { model, part, surface } from '@core/assets'
import { random } from '@core/feel'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { scrawl } from './seed'
import { baked, both, box, FONT, fuse, kin, lathe, own, plain, print, styled } from './stuff'

export const BACK = -0.37
export const FRONT = 0.235
const DEEP = -0.085

/** Stands on the glass and gives a little when it is pushed. */
export interface Loose { root: THREE.Group; home: THREE.Vector3; radius: number; high: number; kind: 'tape' | 'tea'; off: THREE.Vector2; vel: THREE.Vector2 }

export interface Shop {
  loose: Loose[]
  /** Where the pens stand: rim centre, rim height, inner radius, and which way things lean. */
  mugs: { at: THREE.Vector3; rim: number; radius: number }[]
  tray: THREE.Group
  bell: { root: THREE.Group; button: THREE.Object3D; dome: THREE.Object3D }
  /** Torn sheets go here, under the glass. */
  under: THREE.Group
  glass: THREE.Mesh
  mirror: { reflector: { resolutionScale: number } }
  still: THREE.Group
  /** Put the things that stand on the glass where this shape of window can see them. */
  arrange(tall: boolean): void
}

const std = (o: any) => new THREE.MeshPhysicalNodeMaterial(o)
/** Handled for years. */
const worn = (colour: string, rough: number, o: { metal?: number } = {}) => plain(colour, rough, { ...o, wear: 1 })

export async function shop(scene: THREE.Scene, env: THREE.Texture, renderer: THREE.WebGPURenderer, coarse: boolean): Promise<Shop> {
  const r = random('counter')
  const [wood, darkwood, plaster, floorM] = await Promise.all([
    surface('plywood', { repeat: [1.2, 0.5], tint: '#b98a5c' }),
    surface('dark_wood', { repeat: [1, 0.4] }),
    surface('beige_wall_001', { repeat: [1.6, 1.6], tint: '#a9b7a4' }),
    surface('smooth_concrete_floor', { repeat: 2, tint: '#6a5a4c' }),
  ])

  darkwood.userData.fuse = true
  // green baize, faded where the afternoon gets to it
  const felt = std({ roughness: 1 })
  const fp: any = positionWorld
  const NAP = 0.13
  const naps = baked(renderer, 1024, 1024, (at) => { const p = at.mul(NAP); return vec4(mx_noise_float(p.mul(vec2(900, 1300))).mul(0.5).add(mx_noise_float(p.mul(160)).mul(0.35)).mul(0.5).add(0.5), 0, 0, 1) }, true)
  const nap: any = (texture(naps, fp.xz.div(NAP)) as any).r.mul(2).sub(1)
  const worn2: any = smoothstep(-0.2, 0.8, mx_noise_float(fp.xz.mul(5).add(3)))
  felt.colorNode = mix(vec3(0.021, 0.062, 0.043), vec3(0.052, 0.098, 0.066), worn2).mul(nap.mul(0.55).add(1))

  // ---------- counter body
  const still = new THREE.Group()
  const body = new THREE.Group()
  still.add(body)
  const shelf = box(1.9, 0.012, FRONT - BACK - 0.02, 0.002, felt)
  shelf.position.set(0, DEEP - 0.006, (FRONT + BACK) / 2)
  shelf.castShadow = false
  const back = box(1.9, 0.16, 0.018, 0.002, wood)
  back.position.set(0, -0.09, BACK + 0.004)
  const skirt = box(1.94, 0.95, 0.02, 0.002, darkwood)
  skirt.position.set(0, -0.6, FRONT - 0.03)
  const alu = worn('#b9bcbc', 0.36, { metal: 1 })
  const lip = box(1.94, 0.016, 0.02, 0.003, alu)
  lip.position.set(0, -0.0065, FRONT + 0.006)
  const lip2 = box(1.94, 0.014, 0.016, 0.003, alu)
  lip2.position.set(0, -0.006, BACK - 0.004)
  body.add(shelf, back, skirt, lip, lip2)
  for (const x of [-0.62, 0.58]) {
    const rib = box(0.016, 0.012, FRONT - BACK, 0.002, alu)
    rib.position.set(x, -0.016, (FRONT + BACK) / 2)
    body.add(rib)
  }

  // ---------- the glass
  const mirror: any = reflector({ resolutionScale: 0.75, bounces: false, generateMipmaps: true })
  mirror.target.rotateX(-Math.PI / 2)
  scene.add(mirror.target)
  const gm = std({ transparent: true, depthWrite: false, roughness: 0.18, color: '#000000' })
  gm.blending = THREE.CustomBlending
  gm.blendSrc = THREE.OneFactor
  gm.blendDst = THREE.OneMinusSrcAlphaFactor
  const wp: any = positionWorld
  const view: any = normalize(cameraPosition.sub(positionWorld))
  const fresnel: any = pow(float(1).sub(view.y.clamp(0, 1)), 5).mul(0.92).add(0.045)
  // wiped every morning with a damp cloth, in arcs
  // hairlines run almost along x, so the picture of them is fine one way and coarse the other
  const wide = vec2(1.9, FRONT - BACK), from = vec2(-0.95, BACK)
  const wiped: any = texture(baked(renderer, 1024, coarse ? 2048 : 4096, (at) => {
    const p = at.mul(wide).add(from), arc = p.sub(vec2(-0.7, 1.1)).length()
    const cloth = mx_noise_float(vec2(arc.mul(70), p.x.mul(2))).mul(0.5).add(0.5).mul(mx_noise_float(p.mul(9)).mul(0.5).add(0.6)).clamp(0, 1)
    const hair = smoothstep(0.93, 1, mx_noise_float(vec2(p.x.mul(18).add(p.y.mul(300)), p.y.mul(5))).abs().oneMinus()).mul(smoothstep(0.2, 0.7, mx_noise_float(p.mul(14))))
    return vec4(cloth, hair, mx_noise_float(p.mul(23)).mul(0.5).add(0.5), mx_noise_float(p.mul(23).add(7)).mul(0.5).add(0.5))
  }), wp.xz.sub(from).div(wide))
  const smear: any = wiped.r, lines: any = wiped.g
  const dust: any = smear.mul(0.05).add(lines.mul(0.05)).add(0.012)
  gm.colorNode = vec4(vec3(0.8, 0.78, 0.72).mul(dust), dust.add(0.05))
  gm.roughnessNode = smear.mul(0.25).add(0.12)
  gm.specularIntensityNode = float(0.6)
  gm.envMapIntensity = 0
  mirror.uvNode = mirror.uvNode.add(wiped.ba.mul(2).sub(1).mul(0.0012))
  gm.emissiveNode = mirror.rgb.mul(fresnel).mul(smear.mul(-0.35).add(1))
  const glass = new THREE.Mesh(new THREE.PlaneGeometry(1.9, FRONT - BACK).rotateX(-Math.PI / 2), gm)
  glass.position.set(0, 0, (FRONT + BACK) / 2)
  glass.receiveShadow = true
  glass.renderOrder = 2
  scene.add(glass)
  // the green of a cut edge
  const cut = box(1.9, 0.007, 0.002, 0.0005, plain('#5fae97', 0.15))
  cut.position.set(0, -0.0035, BACK)
  body.add(cut)

  await under(body, r, darkwood)
  const { mugs, cups } = pots(still, env)
  const tray = penTray(still)
  const bell = brassBell(scene)
  await clutter(still, r, darkwood)
  const loose = [tape(scene), tea(scene, env)]
  room(still, { plaster, floorM, darkwood }, r)
  fuse(still)
  scene.add(still)
  const sheets = new THREE.Group()
  sheets.position.y = DEEP + 0.0012
  scene.add(sheets)
  const arrange = (tall: boolean) => {
    mugs[0].at.set(tall ? -0.08 : -0.176, 0, tall ? -0.168 : -0.142)
    mugs[1].at.set(tall ? 0.07 : 0.19, 0, tall ? -0.164 : -0.135)
    mugs.forEach((m, i) => cups[i].position.copy(m.at))
    tray.position.set(tall ? -0.038 : -0.186, 0, tall ? 0.148 : 0.026)
    tray.rotation.y = tall ? -1.5 : 0.11
    bell.root.position.set(tall ? -0.004 : 0.285, 0, tall ? -0.278 : -0.165)
  }
  return { loose, mugs, tray, bell, under: sheets, glass, mirror, still, arrange }
}

// ---------- on the counter

function pots(scene: THREE.Group, env: THREE.Texture): { mugs: Shop['mugs']; cups: THREE.Object3D[] } {
  // a steel tumbler, dented, and a mug that lost its handle's twin years ago
  const steel = std({ metalness: 1, color: '#dfe2e2' })
  steel.envMap = env
  steel.envMapIntensity = 0.42
  const p: any = positionLocal
  const ringS: any = fract(p.y.mul(900)).sub(0.5).abs()
  steel.roughnessNode = float(0.2).add(ringS.mul(0.09)).add(mx_noise_float(p.mul(90)).mul(0.07)).clamp(0.08, 1)
  const t = lathe([[0, 0.0015], [0.028, 0.0015], [0.0315, 0.004], [0.0335, 0.02], [0.0345, 0.03], [0.0362, 0.075], [0.0385, 0.0945], [0.0395, 0.0965], [0.0397, 0.0978], [0.039, 0.0985], [0.0378, 0.0972], [0.0372, 0.094], [0.035, 0.075], [0.033, 0.02], [0.03, 0.005], [0, 0.004]], steel)
  t.scale.set(1.02, 1, 0.985)
  const tumbler = new THREE.Group()
  tumbler.add(t, slip())

  const glaze = styled('glaze')
  const m = lathe([[0, 0.003], [0.027, 0.003], [0.0285, 0], [0.031, 0], [0.034, 0.003], [0.0385, 0.013], [0.0405, 0.03], [0.0405, 0.085], [0.0412, 0.0915], [0.0408, 0.0935], [0.0395, 0.0942], [0.038, 0.093], [0.0372, 0.088], [0.0368, 0.03], [0.034, 0.012], [0, 0.009]], glaze)
  const handle = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([[0.0385, 0.075, 0], [0.052, 0.079, 0], [0.0655, 0.066, 0], [0.0665, 0.044, 0], [0.056, 0.027, 0], [0.0385, 0.022, 0]].map((v) => new THREE.Vector3(...v as [number, number, number]))), 40, 0.0052, 14), glaze)
  handle.scale.z = 1.35
  handle.castShadow = handle.receiveShadow = true
  const mug = new THREE.Group()
  mug.add(own(m), own(handle))
  mug.rotation.y = -0.75
  const right = new THREE.Group()
  right.add(mug, label(0.041, 0.024, -0.42))
  scene.add(tumbler, right)
  return { cups: [tumbler, right], mugs: [{ at: new THREE.Vector3(), rim: 0.098, radius: 0.036 }, { at: new THREE.Vector3(), rim: 0.094, radius: 0.037 }] }
}

/** What the pens cost, in the shopkeeper's hand. */
const sum = (rupees: string, what: string, taped: boolean) => print(384, 288, (c, w, h) => {
  c.fillStyle = '#efe7d2'; c.fillRect(0, 0, w, h)
  c.strokeStyle = 'rgba(70,110,170,0.28)'; c.lineWidth = 2
  for (let y = 40; y < h; y += 46) { c.beginPath(); c.moveTo(0, y); c.lineTo(w, y); c.stroke() }
  c.strokeStyle = '#1c2f8e'; c.lineWidth = 12
  scrawl(c, rupees, rupees.length > 2 ? 84 : 122, 172, 74, -0.03)
  c.lineWidth = 6.5
  scrawl(c, what, what.length > 8 ? 58 : 96, 246, 28, -0.03)
  if (!taped) return
  c.fillStyle = 'rgba(206,176,112,0.75)'; c.fillRect(0, 0, 52, h); c.fillRect(w - 52, 0, 52, h)
  c.fillStyle = 'rgba(255,255,255,0.16)'; c.fillRect(6, 0, 8, h); c.fillRect(w - 20, 0, 6, h)
})

/** Taped round the mug. `turn` is which way it faces, radians from the visitor. */
function label(radius: number, low: number, turn: number) {
  const g = new THREE.Group(), W = 0.036, H = 0.027
  const m = new THREE.Mesh(new THREE.CylinderGeometry(radius + 0.0004, radius + 0.0004, H, 20, 1, true, turn - W / radius / 2, W / radius), plain('#ffffff', 0.85, { print: sum('₹20', 'bright ones', true) }))
  m.position.y = low + H / 2
  m.rotation.z = -0.03
  m.receiveShadow = true
  g.add(m)
  fuse(g)
  return g
}

/** Tucked under the foot of the tumbler, its free end curling up. */
function slip() {
  const g = new THREE.Group(), L = 0.034
  const geo = new THREE.PlaneGeometry(0.044, L, 2, 12).rotateX(-Math.PI / 2), p = geo.attributes.position
  for (let i = 0; i < p.count; i++) p.setY(i, 0.0005 + 0.0062 * Math.pow(Math.max(0, p.getZ(i) / L + 0.5), 2.4) + 0.0012 * Math.max(0, p.getX(i) / 0.022) ** 2)
  geo.computeVertexNormals()
  const m = new THREE.Mesh(geo, plain('#ffffff', 0.9, { print: sum('₹5', 'any pen', false) }))
  m.position.set(0.012, 0, 0.045)
  m.rotation.y = -0.1
  m.castShadow = m.receiveShadow = true
  g.add(m)
  fuse(g)
  return g
}

function penTray(scene: THREE.Group) {
  // pressed tin, the lid of something
  const g = new THREE.Group()
  const w = 0.062, d = 0.176, h = 0.011
  const shape = new THREE.Shape()
  const round = (s: THREE.Shape | THREE.Path, a: number, b: number, k: number) => {
    s.moveTo(-a + k, -b); s.lineTo(a - k, -b); s.quadraticCurveTo(a, -b, a, -b + k); s.lineTo(a, b - k); s.quadraticCurveTo(a, b, a - k, b)
    s.lineTo(-a + k, b); s.quadraticCurveTo(-a, b, -a, b - k); s.lineTo(-a, -b + k); s.quadraticCurveTo(-a, -b, -a + k, -b)
  }
  round(shape, w / 2, d / 2, 0.012)
  const hole = new THREE.Path()
  round(hole, w / 2 - 0.0016, d / 2 - 0.0016, 0.0108)
  shape.holes.push(hole)
  const tin = styled('tin')
  const wall = new THREE.Mesh(new THREE.ExtrudeGeometry(shape, { depth: h, bevelEnabled: true, bevelSize: 0.0007, bevelThickness: 0.0007, bevelSegments: 3, curveSegments: 10 }).rotateX(-Math.PI / 2), tin)
  const s2 = new THREE.Shape()
  round(s2, w / 2 - 0.001, d / 2 - 0.001, 0.011)
  const base = new THREE.Mesh(new THREE.ShapeGeometry(s2, 10).rotateX(-Math.PI / 2), tin)
  base.position.y = 0.0014
  for (const m of [wall, base]) { m.castShadow = m.receiveShadow = true; g.add(own(m)) }
  scene.add(g)
  return g
}

function brassBell(scene: THREE.Scene): Shop['bell'] {
  const root = new THREE.Group()
  const brass = styled('brass')
  const iron = worn('#1e1d1c', 0.5)
  const base = lathe([[0, 0], [0.033, 0], [0.035, 0.0015], [0.0345, 0.004], [0.03, 0.0065], [0, 0.0065]], iron)
  const dome = lathe([[0.0305, 0.0085], [0.0312, 0.0095], [0.0308, 0.0125], [0.0295, 0.0175], [0.0262, 0.024], [0.0205, 0.0296], [0.013, 0.0332], [0.0052, 0.0347], [0, 0.0349]], brass, 80)
  dome.geometry = both(dome.geometry) as THREE.LatheGeometry
  own(dome)
  const button = new THREE.Group()
  button.add(own(lathe([[0, 0.046], [0.0026, 0.0457], [0.0044, 0.0445], [0.0048, 0.043], [0.0042, 0.0416], [0.0022, 0.041], [0.0021, 0.0345], [0, 0.0345]], brass, 32)))
  root.add(dome, button, base)
  fuse(root)
  scene.add(root)
  return { root, button, dome }
}

async function clutter(scene: THREE.Group, r: ReturnType<typeof random>, like: THREE.MeshPhysicalNodeMaterial) {
  // notebooks, spines out, as they came from the distributor
  const covers = ['#7c1f22', '#1f3f6e', '#2d5a3c', '#b8862b', '#53355c', '#2f6470', '#8b4a25']
  const stack = (x: number, z: number, n: number, yaw: number, w = 0.165, d = 0.21) => {
    let y = 0
    for (let i = 0; i < n; i++) {
      const h = r.range(0.006, 0.012)
      const g = new THREE.Group()
      const c = r.pick(covers)
      const cover = notebookCover(c, i === n - 1)
      const pages = box(w - 0.004, h - 0.0012, d - 0.004, 0.0004, pageEdge())
      const top = box(w, 0.0007, d, 0.0003, cover), bot = box(w, 0.0007, d, 0.0003, cover)
      top.position.y = h - 0.0004; bot.position.y = 0.0004; pages.position.y = h / 2
      const spine = box(0.0018, h, d, 0.0007, worn('#17171a', 0.7))
      spine.position.set(-w / 2, h / 2, 0)
      g.add(pages, top, bot, spine)
      g.position.set(x + r.normal() * 0.0028, y, z + r.normal() * 0.003)
      g.rotation.y = yaw + r.normal() * 0.025
      scene.add(g)
      y += h + 0.0003
    }
    return y
  }
  const top = stack(-0.375, -0.23, 9, 0.16)
  stack(0.40, -0.24, 6, -0.22)
  // someone's glasses, left on top
  const specs = await model('round_spectacles').catch(() => null)
  if (specs) { specs.position.set(-0.36, top, -0.2); specs.rotation.y = 0.7; scene.add(kin(specs, like)) }
}

const stand = (root: THREE.Group, x: number, z: number, radius: number, high: number, kind: Loose['kind']): Loose => {
  root.position.set(x, 0, z)
  return { root, home: root.position.clone(), radius, high, kind, off: new THREE.Vector2(), vel: new THREE.Vector2() }
}

/** A roll of tape, half used. */
function tape(scene: THREE.Scene) {
  const g = new THREE.Group()
  g.add(lathe([[0.0195, 0], [0.027, 0], [0.0274, 0.0006], [0.0274, 0.0174], [0.027, 0.018], [0.0195, 0.018], [0.0195, 0]], plain('#b98a3e', 0.22, { coat: 0.5 }), 56))
  g.add(lathe([[0.0178, -0.0002], [0.0195, -0.0002], [0.0195, 0.0182], [0.0178, 0.0182], [0.0178, -0.0002]], plain('#c8b48c', 0.95), 56))
  fuse(g)
  scene.add(g)
  return stand(g, 0.268, 0.022, 0.0274, 0.018, 'tape')
}

/** Somebody's tea, in the glass it came in from next door. */
function tea(scene: THREE.Scene, env: THREE.Texture) {
  const g = new THREE.Group(), LEVEL = 0.052
  const wide = (y: number) => 0.0205 + 0.0068 * Math.pow(y / 0.07, 0.8)
  const flute = (m: THREE.Mesh) => {
    const p = m.geometry.attributes.position
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), z = p.getZ(i), y = p.getY(i), k = 1 - 0.03 * (0.5 + 0.5 * Math.cos(Math.atan2(z, x) * 12)) * smoothe(0.046, 0.04, y) * smoothe(0.004, 0.009, y) * (Math.hypot(x, z) > 0.012 ? 1 : 0)
      p.setX(i, x * k); p.setZ(i, z * k)
    }
    m.geometry.computeVertexNormals()
    return m
  }
  const p: any = positionLocal, r: any = p.xz.length()
  const milk = std({ roughness: 0.2 })
  milk.envMap = env; milk.envMapIntensity = 0.35
  // milk tea: paler where the light gets in at the side, froth left where the pouring stopped
  const top: any = smoothstep(LEVEL - 0.0014, LEVEL - 0.0006, p.y)
  const froth: any = smoothstep(0.55, 0.8, mx_noise_float(p.mul(620)).mul(0.5).add(0.5).add(smoothstep(0.0205, 0.0245, r).mul(0.42)).sub(smoothstep(0.02, 0.008, r).mul(0.4)))
  milk.colorNode = mix(mix(vec3(0.15, 0.07, 0.03), vec3(0.26, 0.135, 0.064), smoothstep(0.006, 0.05, p.y)), mix(vec3(0.25, 0.128, 0.058), vec3(0.56, 0.42, 0.28), froth), top)
  milk.roughnessNode = mix(float(0.3), mix(float(0.14), float(0.6), froth), top)
  const inside = (y: number) => wide(y) - 0.0016
  const drink = flute(lathe([[0, 0.006], [inside(0.006) - 0.002, 0.006], [inside(0.008), 0.0085], ...[0.015, 0.022, 0.03, 0.038, 0.042, 0.046, LEVEL - 0.0008].map((y): [number, number] => [inside(y), y]), [inside(LEVEL) - 0.0006, LEVEL], [0.012, LEVEL - 0.0004], [0, LEVEL - 0.0004]], milk, 96))
  // the glass round it is mostly what it reflects
  const clear = std({ transparent: true, depthWrite: false, roughness: 0.05, color: '#c9dcd6' })
  clear.envMap = env; clear.envMapIntensity = 1.5
  const edge: any = float(1).sub(dot(normalize(cameraPosition.sub(positionWorld)), normalWorld).abs())
  clear.opacityNode = float(0.07).add(edge.mul(edge).mul(0.42)).add(smoothstep(0.0062, 0.003, p.y).mul(0.3)).add(smoothstep(0.0692, 0.0703, p.y).mul(0.45))
  const wall = flute(lathe([[0, 0.0002], [wide(0) - 0.002, 0.0002], [wide(0), 0.002], ...[0.01, 0.02, 0.03, 0.038, 0.042, 0.046, LEVEL, 0.06, 0.069].map((y): [number, number] => [wide(y), y]), [wide(0.07) - 0.0003, 0.0706], [wide(0.07) - 0.0011, 0.0709], [wide(0.07) - 0.0016, 0.0702], [wide(0.06) - 0.0016, 0.06], [wide(LEVEL) - 0.0016, LEVEL]], clear, 96))
  wall.castShadow = false
  wall.renderOrder = 3
  g.add(drink, wall)
  scene.add(g)
  return stand(g, 0.232, -0.046, 0.028, 0.071, 'tea')
}
const smoothe = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t) }

export const pageEdge = () => styled('edge')

function notebookCover(colour: string, label: boolean) {
  if (!label) return plain(colour, 0.55, { coat: 0.25, wear: 0.5 })
  return plain('#ffffff', 0.55, { coat: 0.25, wear: 0.5, print: print(512, 640, (g, w, h) => {
    g.fillStyle = colour; g.fillRect(0, 0, w, h)
    g.globalAlpha = 0.12; g.fillStyle = '#fff'
    for (let i = 0; i < 40; i++) g.fillRect(0, i * 16, w, 1)
    g.globalAlpha = 1
    g.fillStyle = '#e8dfc6'; g.fillRect(w * 0.2, h * 0.3, w * 0.6, h * 0.24)
    g.strokeStyle = '#23232a'; g.lineWidth = 2; g.strokeRect(w * 0.215, h * 0.312, w * 0.57, h * 0.216)
    g.fillStyle = '#23232a'; g.font = `600 30px ${FONT}`; g.textAlign = 'center'; g.fillText('exercise book', w / 2, h * 0.385)
    g.lineWidth = 1.5
    for (const [t, y] of [['name', 0.43], ['subject', 0.475]] as const) { g.font = `400 17px ${FONT}`; g.textAlign = 'left'; g.fillText(t, w * 0.24, h * y); g.beginPath(); g.moveTo(w * 0.38, h * y + 2); g.lineTo(w * 0.76, h * y + 2); g.stroke() }
  }) })
}

// ---------- under the glass

async function under(body: THREE.Group, r: ReturnType<typeof random>, like: THREE.MeshPhysicalNodeMaterial) {
  const y = DEEP
  // erasers in their sleeves, in rows that were straight once
  const sleeve = (t: string, a: string, b: string) => {
    return plain('#ffffff', 0.5, { coat: 0.2, print: print(256, 128, (g, w, h) => {
      g.fillStyle = a; g.fillRect(0, 0, w, h); g.fillStyle = b; g.fillRect(0, h * 0.66, w, h * 0.34)
      g.fillStyle = '#fff'; g.font = `700 44px ${FONT}`; g.textAlign = 'center'; g.fillText(t, w / 2, h * 0.5)
      g.font = `500 20px ${FONT}`; g.fillText('dust free', w / 2, h * 0.88)
    }) })
  }
  const rubberW = worn('#dedbd2', 0.8), rubberP = worn('#d98e95', 0.82)
  const kinds = [[sleeve('soft', '#1c3f8f', '#0f2558'), rubberW], [sleeve('artist', '#1d6b47', '#0f3d29'), rubberW], [sleeve('b 60', '#a82527', '#5f1113'), rubberP]] as const
  for (let c = 0; c < 3; c++) for (let i = 0; i < 7; i++) {
    if (r.chance(0.12)) continue
    const g = new THREE.Group()
    const e = box(0.042, 0.011, 0.018, 0.0022, kinds[c][1])
    const s = box(0.0275, 0.0116, 0.0186, 0.0006, kinds[c][0])
    s.position.x = -0.005
    g.add(e, s)
    g.position.set(0.295 + c * 0.052 + r.normal() * 0.0012, y + 0.006 + (r.chance(0.18) ? 0.0118 : 0), -0.12 + i * 0.0225 + r.normal() * 0.0012)
    g.rotation.y = r.normal() * 0.05
    body.add(g)
  }
  // boxes of new pens, lids off
  const card = (c: string) => worn(c, 0.8)
  const rows = [['#22409a', '#e9e6dc', 0.055], ['#121316', '#c4c9cd', 0.165]] as const
  for (const [cap, barrel, x] of rows) {
    const g = new THREE.Group()
    const w = 0.092, d = 0.158
    const c = card(cap === '#22409a' ? '#c9ba96' : '#8f8064')
    const base = box(w, 0.0015, d, 0.0005, c)
    g.add(base)
    for (const [bw, bd, px, pz] of [[w, 0.0013, 0, d / 2], [w, 0.0013, 0, -d / 2], [0.0013, d, w / 2, 0], [0.0013, d, -w / 2, 0]] as const) { const k = box(bw, 0.013, bd, 0.0004, c); k.position.set(px, 0.0065, pz); g.add(k) }
    const bm = plain(barrel, 0.35, { coat: 0.4 }), cm = plain(cap, 0.3, { coat: 0.6 })
    const bar = new THREE.CylinderGeometry(0.0039, 0.0039, 0.1, 14).rotateX(Math.PI / 2), capG = new THREE.CapsuleGeometry(0.0046, 0.04, 3, 14).rotateX(Math.PI / 2)
    const n = 9
    for (let l = 0; l < 2; l++) for (let i = 0; i < n; i++) {
      if (l && r.chance(0.35)) continue
      const px = -w / 2 + 0.0058 + i * 0.0101 + (l ? 0.004 : 0), py = 0.0055 + l * 0.0078, turn = r.normal() * 0.006
      for (const [geo, m, z] of [[bar, bm, 0.022], [capG, cm, -0.047]] as const) {
        const one = new THREE.Mesh(geo, m)
        one.position.set(px, py, z); one.rotation.y = turn
        one.castShadow = one.receiveShadow = true
        g.add(one)
      }
    }
    g.position.set(x, y, -0.262)
    g.rotation.y = r.normal() * 0.03
    body.add(g)
  }
  // ink bottles
  const bottle = styled('bottle')
  const paperLabel = plain('#ffffff', 0.8, { print: print(256, 150, (c, w, h) => { c.fillStyle = '#e6dcc0'; c.fillRect(0, 0, w, h); c.fillStyle = '#1b2f66'; c.fillRect(0, 0, w, 22); c.fillRect(0, h - 14, w, 14); c.font = `700 40px ${FONT}`; c.textAlign = 'center'; c.fillText('royal blue', w / 2, 78); c.font = `400 24px ${FONT}`; c.fillText('fountain pen ink', w / 2, 112) }) })
  for (const [x, z, a] of [[-0.02, -0.29, 0.2], [-0.075, -0.3, -0.3], [-0.13, -0.285, 0.1]] as const) {
    const g = new THREE.Group()
    const b = own(box(0.042, 0.034, 0.042, 0.006, bottle)); b.position.y = 0.017
    const cap = lathe([[0, 0.033], [0.0125, 0.033], [0.0125, 0.036], [0.0138, 0.037], [0.0138, 0.0488], [0.0125, 0.05], [0, 0.05]], plain('#0d0d10', 0.35), 36)
    const lab = box(0.034, 0.02, 0.0004, 0.0001, paperLabel)
    lab.position.set(0, 0.015, 0.0212)
    g.add(b, cap, lab)
    g.position.set(x, y, z); g.rotation.y = a
    body.add(g)
  }
  // sharpeners in a dish
  const dish = lathe([[0, 0], [0.036, 0], [0.0438, 0.0125], [0.0435, 0.0135], [0.042, 0.013], [0.034, 0.0016], [0, 0.0016]], plain('#cfd6d4', 0.15, { coat: 0.6 }))
  dish.position.set(0.245, y, 0.115)
  body.add(dish)
  const cols = ['#b32024', '#1f4fa0', '#d59a1c', '#2b7a4b', '#c9c9c4']
  for (let i = 0; i < 11; i++) {
    const s = box(0.0135, 0.0095, 0.0225, 0.0012, plain(r.pick(cols), 0.35, { coat: 0.3 }))
    const blade = box(0.0065, 0.0005, 0.021, 0.0002, plain('#c9ccd0', 0.25, { metal: 1 }))
    blade.position.set(0.001, 0.0051, 0); blade.rotation.z = 0.12
    s.add(blade)
    const a = r() * 6.28, k = Math.sqrt(r()) * 0.021
    s.position.set(0.245 + Math.cos(a) * k, y + 0.0075 + (i > 6 ? 0.008 : 0), 0.115 + Math.sin(a) * k)
    s.rotation.set(r.normal() * 0.25, r() * 6, r.normal() * 0.25)
    body.add(s)
  }
  // the eraser from the kit, out of its row
  const kit = await part('stationery_supplies', 'stationery_supplies_eraser').catch(() => null)
  if (kit) { kit.position.set(0.18, y, -0.02); kit.rotation.y = 0.8; body.add(kin(kit, like)) }
}

// ---------- behind the counter

function room(scene: THREE.Group, m: Record<'plaster' | 'floorM' | 'darkwood', THREE.Material>, r: ReturnType<typeof random>) {
  const wall = new THREE.Mesh(new THREE.PlaneGeometry(5, 3.4), m.plaster)
  wall.position.set(0, 0.7, -1.32)
  wall.receiveShadow = true
  const floorMesh = new THREE.Mesh(new THREE.PlaneGeometry(5, 3).rotateX(-Math.PI / 2), m.floorM)
  floorMesh.position.set(0, -1.02, -0.6)
  // nothing falls on it, but with this it is the same shader as the other photographed surfaces
  floorMesh.receiveShadow = true
  scene.add(wall, floorMesh)

  // shelves of stock: one instanced block, many jackets
  const z = -1.17
  const planks = [-0.52, -0.17, 0.2, 0.56]
  for (const y of planks) { const p = box(2.6, 0.02, 0.28, 0.002, m.darkwood); p.position.set(0, y, z); scene.add(p) }
  for (const x of [-1.3, -0.43, 0.46, 1.3]) { const p = box(0.022, 1.5, 0.28, 0.002, m.darkwood); p.position.set(x, 0, z); scene.add(p) }
  const jackets = ['#6d1c1f', '#1d3a68', '#2a5338', '#a97a28', '#4b3054', '#2b5a66', '#84451f', '#c9bfa6', '#8b8f8c', '#23262e', '#b9b2a0']
  const block = new RoundedBoxGeometry(1, 1, 1, 1, 0.04)
  const o = new THREE.Object3D()
  const place = (c: THREE.Color) => {
    const b = new THREE.Mesh(block, plain(c, 0.62, { coat: 0.15 }))
    b.position.copy(o.position); b.rotation.copy(o.rotation); b.scale.copy(o.scale)
    b.receiveShadow = true
    scene.add(b)
  }
  for (const y of planks) {
    let x = -1.27
    while (x < 1.24) {
      if (Math.min(Math.abs(x + 0.43), Math.abs(x - 0.46)) < 0.03) { x += 0.05; continue }
      if (r.chance(0.5)) {
        // standing files and long books
        const n = r.int(3, 9), h = r.range(0.17, 0.25), c = r.pick(jackets), lean = r.chance(0.3) ? r.range(0.05, 0.16) : 0
        for (let i = 0; i < n && x < 1.24; i++) {
          const w = r.range(0.012, 0.03)
          o.position.set(x + w / 2, y + 0.01 + h / 2, z + 0.02 + r.normal() * 0.006); o.rotation.set(0, 0, lean); o.scale.set(w * 0.94, h * r.range(0.96, 1), 0.2)
          place(new THREE.Color(r.chance(0.7) ? c : r.pick(jackets)).multiplyScalar(r.range(0.7, 1.1)))
          x += w
        }
        x += r.range(0.004, 0.05)
      } else {
        const n = r.int(4, 12), w = r.range(0.15, 0.2)
        let yy = y + 0.01
        for (let i = 0; i < n; i++) {
          const h = r.range(0.008, 0.024)
          if (yy + h > y + 0.3) break
          o.position.set(x + w / 2 + r.normal() * 0.003, yy + h / 2, z + 0.02 + r.normal() * 0.005); o.rotation.set(0, r.normal() * 0.03, 0); o.scale.set(w, h * 0.93, 0.21)
          place(new THREE.Color(r.chance(0.35) ? '#c9bfa6' : r.pick(jackets)).multiplyScalar(r.range(0.7, 1.1)))
          yy += h
        }
        x += w + r.range(0.01, 0.05)
      }
    }
  }
  scene.add(calendar())

  // the tube, on its batten, a little crooked
  const g = new THREE.Group()
  const batten = box(1.24, 0.034, 0.045, 0.004, worn('#d9d8cf', 0.5))
  const tubeM = new THREE.MeshBasicNodeMaterial()
  const x: any = positionLocal.y
  const ends = smoothstep(0.6, 0.53, x.abs())
  tubeM.colorNode = mix(vec3(0.5, 0.36, 0.25), vec3(0.8, 1.0, 0.94), ends).mul(9)
  const tube = new THREE.Mesh(new THREE.CapsuleGeometry(0.013, 1.16, 6, 18), tubeM)
  tube.rotation.z = Math.PI / 2
  tube.position.set(0, -0.034, 0.012)
  const caps = [-0.605, 0.605].map((cx) => { const k = box(0.022, 0.05, 0.034, 0.004, worn('#c9c6ba', 0.5)); k.position.set(cx, -0.026, 0.01); return k })
  g.add(batten, tube, ...caps)
  g.position.set(0.02, 0.93, -1.0)
  g.rotation.z = 0.012
  scene.add(g)
}

/** This month, with a red window on today and six summers of flies. */
function calendar() {
  const now = new Date()
  const r = random('flies')
  const page = plain('#ffffff', 0.75, { print: print(768, 1152, (g, w, h) => {
    g.fillStyle = '#e9dfc4'; g.fillRect(0, 0, w, h)
    const sky = g.createLinearGradient(0, 0, 0, h * 0.5)
    sky.addColorStop(0, '#5f8f9c'); sky.addColorStop(0.55, '#d9b98a'); sky.addColorStop(1, '#3f6a5a')
    g.fillStyle = sky; g.fillRect(26, 26, w - 52, h * 0.46)
    g.fillStyle = 'rgba(38,70,62,0.8)'
    g.beginPath(); g.moveTo(26, h * 0.4)
    for (let x = 26; x <= w - 26; x += 20) g.lineTo(x, h * 0.36 - Math.abs(Math.sin(x * 0.011)) * 110 - Math.sin(x * 0.05) * 9)
    g.lineTo(w - 26, h * 0.486); g.lineTo(26, h * 0.486); g.fill()
    g.fillStyle = '#f3e3b0'; g.beginPath(); g.arc(w * 0.66, h * 0.17, 42, 0, 7); g.fill()
    g.fillStyle = '#8d1c1e'; g.font = `700 60px ${FONT}`; g.textAlign = 'left'
    g.fillText(now.toLocaleDateString('en-GB', { month: 'long' }).toLowerCase(), 40, h * 0.565)
    g.textAlign = 'right'; g.fillText(String(now.getFullYear()), w - 40, h * 0.565)
    const first = new Date(now.getFullYear(), now.getMonth(), 1).getDay(), days = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate()
    const cw = (w - 60) / 7, rh = (h * 0.37) / 6
    g.textAlign = 'center'
    for (let d = 1; d <= days; d++) {
      const i = first + d - 1, x = 30 + (i % 7) * cw + cw / 2, y = h * 0.645 + Math.floor(i / 7) * rh
      g.fillStyle = i % 7 === 0 ? '#a5191c' : '#25221e'; g.font = `600 46px ${FONT}`; g.fillText(String(d), x, y)
      if (d === now.getDate()) { g.strokeStyle = '#c4161a'; g.lineWidth = 9; g.strokeRect(x - cw * 0.43, y - 50, cw * 0.86, 68) }
    }
    for (let i = 0; i < 420; i++) { g.fillStyle = `rgba(35,22,10,${r.range(0.3, 0.85)})`; g.beginPath(); g.ellipse(r() * w, Math.pow(r(), 1.5) * h, r.range(1, 3), r.range(1, 2.4), r() * 3, 0, 7); g.fill() }
    const st = g.createRadialGradient(w * 0.2, h * 0.95, 20, w * 0.2, h * 0.95, 260)
    st.addColorStop(0, 'rgba(120,80,30,0.25)'); st.addColorStop(1, 'rgba(120,80,30,0)'); g.fillStyle = st; g.fillRect(0, 0, w, h)
  }) })
  const geo = new THREE.PlaneGeometry(0.29, 0.435, 8, 16)
  const p = geo.attributes.position
  for (let i = 0; i < p.count; i++) { const y = p.getY(i); p.setZ(i, 0.018 * Math.pow(Math.max(0, -y / 0.2), 2) + p.getX(i) ** 2 * 0.25) }
  geo.computeVertexNormals()
  const leaf = new THREE.Mesh(geo, page)
  leaf.castShadow = leaf.receiveShadow = true
  const g = new THREE.Group()
  const rod = box(0.3, 0.012, 0.007, 0.002, worn('#6d1c1f', 0.4))
  rod.position.y = 0.218
  g.add(leaf, rod)
  g.position.set(0.425, -0.02, -1.012)
  g.scale.setScalar(0.64)
  g.rotation.z = -0.022
  return g
}
