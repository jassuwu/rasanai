import * as THREE from 'three/webgpu'
import { cameraPosition, densityFogFactor, fog, Fn, mix, normalize, positionWorld, vec3 } from 'three/tsl'
import { head } from '@core/camera'
import { clamp, damp, lerp, random, smooth } from '@core/feel'
import { pointer } from '@core/pointer'
import { reducedMotion, stage } from '@core/stage'
import { title } from '@core/title'
import { drops } from './drops.ts'
import { glass, type FullGlass } from './glass.ts'
import { holder, type Holder } from './hands.ts'
import { INNER } from './glass.ts'
import { company } from './men.ts'
import { play } from './play.ts'
import { sleeve } from './sleeve.ts'
import { sound } from './sound.ts'
import { takers } from './takers.ts'
import { jet } from './jet.ts'
import { BULB, GOLD, light, LOW, SHADE, SUN, TOP } from './place.ts'
import { pouring } from './pour.ts'
import { probe } from './probe.ts'
import { stall } from './stall.ts'
import { steam } from './steam.ts'
import { street } from './street.ts'
import { stands } from './sun.ts'
import { streamMaterial } from './tea.ts'
import { tumbler } from './tumbler.ts'
import { zinc } from './zinc.ts'

const st = await stage({ slug: 'chai', fov: 44, near: 0.05, dof: true, gi: false, look: { exposure: 1.15, focus: 0.82, focusRange: 0.42, bokeh: 0.8, bloom: 0.25, contrast: 1.2, grain: 0.022 } })
const p = pointer(st)
const h = head(st, p, { eye: new THREE.Vector3(0.02, 1.46, 0.8), target: new THREE.Vector3(0, 1.12, 0), yaw: 0.05, pitch: 0.03, lean: 0.02 })
const { scene } = st

// hands take the longest to fetch, so they start first
const outer = { bottom: INNER.bottom + 0.003, top: INNER.top + 0.0025, height: 0.072 }
const loading = Promise.all([holder({ side: 'right', glass: outer }), holder({ side: 'left', glass: outer }), takers(scene, () => crew)])

const loose = drops({ wet: (x, z, v, s) => counter.add(x, z, v, s), floor: (x, _z, r) => { if (r > 0.0011) ears.drip(0.05 + r * 14, x) } })
const [counter, place, road] = await Promise.all([
  zinc({ drip: (x, z, v) => loose.add(x, TOP - 0.012, z, 0, -0.05, 0.03, Math.cbrt((3 * v) / (4 * Math.PI))) }), stall(), street(),
])
scene.add(counter.group, place.root, road.root, loose.mesh)

const power = 3.8
light.power.value = power
const lamp = new THREE.SpotLight('#ffbb80', power, 7, 1.42, 0.35, 2)
lamp.position.copy(BULB)
lamp.target.position.set(0.02, 0.9, -0.1)
lamp.castShadow = true
lamp.shadow.mapSize.set(2048, 2048)
lamp.shadow.bias = -0.0004
lamp.shadow.normalBias = 0.012
lamp.shadow.radius = 5
lamp.shadow.camera.near = 0.05
lamp.shadow.camera.layers.enable(LOW); lamp.shadow.camera.layers.enable(SHADE)
// left to itself it is drawn for every camera that looks, and the counter's mirror is one more
lamp.shadow.autoUpdate = false
lamp.shadow.needsUpdate = true
st.camera.layers.enable(LOW)
for (const o of road.low) o.traverse((c) => c.layers.set(LOW))
counter.mirror.reflector.getVirtualCamera(st.camera).layers.set(0)
const up = new THREE.PointLight('#ffbb80', power * 0.5, 4, 2)
up.position.copy(BULB)
const sky = new THREE.HemisphereLight('#3d5c93', '#5e412a', 0.35)
// what the lit counter throws back up: without it a raised arm is a hole in the picture
const bounce = new THREE.PointLight('#f0a468', power * 0.08, 2.4, 1.6)
bounce.position.set(0.05, 0.84, 0.72)
scene.add(lamp, lamp.target, up, bounce, sky)
{
  // the cold air is full of light on the side the sun is on
  const toward = normalize((positionWorld as any).sub(cameraPosition)).dot(vec3(SUN.x, SUN.y, SUN.z)).max(0) as any
  scene.fogNode = fog(mix(vec3(0.05, 0.08, 0.145), vec3(0.1, 0.135, 0.215), light.morning as any).add(GOLD.mul(light.sun as any).mul(toward.pow(3).mul(0.27))), densityFogFactor(mix(0.05, 0.062, light.morning as any)))
}

// steel across a counter mostly shows you yourself: somebody dark, close, between it and the light
const self = new THREE.Group()
{
  const cloth = new THREE.MeshStandardNodeMaterial({ color: '#2a1f22', roughness: 1 }), skin = new THREE.MeshStandardNodeMaterial({ color: '#5b3622', roughness: 0.6 })
  const chest = new THREE.Mesh(new THREE.CapsuleGeometry(0.2, 0.5, 6, 20).scale(1.15, 1, 0.6).translate(0, 1.08, 0.62), cloth), face = new THREE.Mesh(new THREE.SphereGeometry(0.1, 20, 16).scale(0.8, 1.15, 0.9).translate(0, 1.56, 0.62), skin)
  self.add(chest, face)
  self.visible = false
  scene.add(self)
}
const mirror = probe(st.renderer, scene, new THREE.Vector3(0.0, 1.12, -0.04))
scene.environment = mirror.texture
scene.environmentIntensity = 1

const cups: [ReturnType<typeof tumbler>, ReturnType<typeof tumbler>] = [tumbler(1), tumbler(-1)]
for (const c of cups) scene.add(c.root, c.surface)
const rope = jet(streamMaterial())
scene.add(rope.mesh)

const rnd = random('row')
const homes = Array.from({ length: 6 }, (_, i) => new THREE.Vector3(-0.25 + i * 0.0985 + rnd.range(-0.004, 0.004), TOP, -0.27 + i * 0.024 + rnd.range(-0.005, 0.005)))
const glasses: FullGlass[] = homes.map((at, i) => {
  const g = glass(mirror, i + 1)
  g.root.position.copy(at)
  g.root.rotation.y = rnd() * 6
  scene.add(g.root, g.surface)
  return g
})

const hands = pouring({ cups, jet: rope, drops: loose, glasses, tap: place.tap, spill: (x, z, v, s) => counter.add(x, z, v, s), ground: () => TOP })
cups[0].volume = 350e-6

const [right, left, crowd] = await loading
const held: [Holder, Holder] = [right, left]
const arms = held.map((g) => {
  const s = sleeve({ wool: '#4a3b46', rib: '#8c7a86', from: 0.4, cuff: 0.049, elbow: 0.063 })
  scene.add(g.hand.root, s.mesh)
  return s
})

const mist = steam(20)
scene.add(mist.mesh)
const b = place.boilerTop
mist.column({ x: b.x, y: b.y, z: b.z, height: 0.95, width: 0.22, density: 0.75, speed: 0.34 })
mist.column({ x: b.x + 0.02, y: b.y, z: b.z - 0.03, height: 1.3, width: 0.4, density: 0.6, speed: 0.24 })
mist.column({ x: place.spout.x, y: place.spout.y, z: place.spout.z, height: 0.4, width: 0.075, density: 0.6, speed: 0.55 })
const cupSteam = cups.map(() => mist.column({ x: 0, y: 0, z: 0, height: 0.3, width: 0.09, density: 0.4, speed: 0.4 }))
const rowSteam = glasses.map(() => mist.column({ x: 0, y: 0, z: 0, height: 0.2, width: 0.06, density: 0, speed: 0.4 }))
const crew = company(road.people, mist, new THREE.Vector3(1.1, 1.5, -6))

const ears = sound({ boiler: place.boilerTop, kettle: new THREE.Vector3(0.66, TOP, -0.2), bus: new THREE.Vector3(1.6, 0.8, -6), lane: new THREE.Vector3(-7, 0.8, -6.5), dog: new THREE.Vector3(9, 0.5, -5) })
const t = title(st, { name: 'pulling chai', line: 'lift to pour higher', enter: 'take the glasses' })

/** Hidden frames in which every hand is drawn once, so that nothing compiles at the first touch. */
let warm = 5
const gathered = [0, 0, 0]
let gather = 0, drawn = 0
/** Who comes a step closer first while the tea gets better: the left, the right, the middle. */
const FIRST = [0.3, 0.85, 0.6]
const men = road.people.map((m) => m.p.root.position.clone())
const turned = road.people.map((m) => m.p.root.rotation.y)
const nearer = [new THREE.Vector3(-0.54, 0, -0.98), new THREE.Vector3(0.14, 0, -1.06), new THREE.Vector3(0.72, 0, -0.98)], facing = [0.42, 0.06, -0.42]

let seen = 0
function morning(k: number, hush = 0) {
  light.morning.value = k
  lamp.intensity = power * lerp(1, 0.55, k)
  up.intensity = lamp.intensity * 0.5
  light.power.value = lamp.intensity
  sky.intensity = lerp(0.35, 0.42, k)
  sky.color.setRGB(lerp(0.05, 0.4, k), lerp(0.11, 0.5, k), lerp(0.29, 0.72, k))
  light.sun.value = 2.3 * smooth(k, 0.12, 0.7)
  light.reach.value = lerp(-13.4, -1.5, smooth(k, 0.12, 0.85))
  st.look({ warmth: lerp(-0.12, 0.05, k), contrast: lerp(1.2, 1.28, k), exposure: lerp(1.2, 1.12, k) * (1 - 0.24 * hush), vignette: lerp(0.28, 0.5, hush), saturation: lerp(1.08, 1.24, k) })
  scene.environmentIntensity = 1 + (k - seen) * 0.8
  if (Math.abs(k - seen) > 0.09 && !mirror.busy) { const at = k; mirror.renew(() => { seen = at }) }
}

// the stall keeps its own clock, so a test can let minutes pass in a moment
const waiting: ((dt: number, t: number) => void)[] = []
const clock = { time: 0, tick(f: (dt: number, t: number) => void) { waiting.push(f); return () => { const i = waiting.indexOf(f); if (i >= 0) waiting.splice(i, 1) } } }
const pace = { hurry: 0 }

const game = play({ st, clock, p, h, t, hands, cups, held, glasses, homes, rope, sound: ears, steam: mist, tap: place.tap, takers: () => crowd, morning, nudge: place.nudge, biscuits: road.cur.hear, gather: (k) => { gather = k }, lean: (k) => { drawn = k }, toast: () => crew.toast(), glad: () => crew.glad(), calm: reducedMotion })
const shoulder = [new THREE.Vector3(), new THREE.Vector3()]
function live(dt: number, time: number) {
  clock.time += dt
  for (let i = waiting.length - 1; i >= 0; i--) waiting[i]?.(dt, clock.time)
  place.step(dt, time, lamp)
  up.position.copy(lamp.position)
  // a raised arm is lit by the wet counter, the brass and the street behind you: the light goes up with it
  const raised = hands.stretch * hands.stretch * (3 - 2 * hands.stretch)
  bounce.position.set((hands.lead ? 1 : -1) * 0.24 * raised, lerp(0.84, 1.3, raised), lerp(0.72, 0.54, raised))
  bounce.intensity = lamp.intensity * (0.07 + 0.5 * raised)
  road.people.forEach((m, i) => { const k = gathered[i] = damp(gathered[i], Math.max(gather, drawn > FIRST[i] ? 0.4 : 0), 0.9, dt); m.p.root.position.lerpVectors(men[i], nearer[i], k); m.p.root.rotation.y = lerp(turned[i], facing[i], k) })
  crew.step(dt, time, hands.stretch, game.beat)
  if (light.sun.value > 0) {
    crew.men.forEach((m, i) => stands(i, m.p.root.position.x, m.p.root.position.z, 0.27, m.p.height))
    stands(6, -0.9, -2.92, 0.15, 0.62)
    stands(7, road.milk.x, -4.75, 0.3, road.milk.root.visible ? 1.5 : 0)
  }
  road.step(dt, time, ears.bell, hands.stretch > 0.5 ? cups[hands.lead].rim : null)
  game.step(dt, time)
  counter.step(dt)
  crowd.step(dt)
  held.forEach((g, i) => {
    const s = i ? -1 : 1
    const w = g.hand.root.position
    { const k = clamp((w.y - 1.2) / 0.8); shoulder[i].set(s * lerp(0.27, 0.6, k), Math.max(1.02, Math.min(1.34, w.y - 0.02)) - k * 0.12, st.camera.position.z + lerp(0.12, -0.3, k)) }
    arms[i].set(w, g.elbow, shoulder[i])
    g.hand.root.visible = arms[i].mesh.visible = g.near > 0.02 || warm > 0
  })
  glasses.forEach((g, i) => {
    counter.standing[i].set(g.root.position.x, g.root.position.z, g.fullness, g.root.visible && g.root.position.y < TOP + 0.01 ? 1 : 0)
    const s = rowSteam[i]
    { s.move(g.root.position.x, g.level + 0.003, g.root.position.z); // at somebody's lips it goes up in front of his eyes
      const lips = clamp((g.root.position.y - 1.34) / 0.12); s.set(g.root.visible && i !== game.mine ? lerp(0.42, 0.9, lips) * clamp(g.volume / 4e-5) : 0, lerp(0.2, 0.3, lips), lerp(0.06, 0.1, lips)) }
  })
  cups.forEach((c, i) => { cupSteam[i].move(c.rim.x, c.level + 0.005, c.rim.z); cupSteam[i].set(c.volume > 2e-5 ? 0.6 * clamp((c.heat - 40) / 50) : 0) })
}
st.tick((dt, time) => {
  lamp.shadow.needsUpdate = true
  live(dt, time)
  if (warm > 0) warm--
  for (let i = 0; i < pace.hurry; i++) live(dt, time)
  mist.step(time)
  if (mirror.busy) plainly(() => mirror.turn(unseen))
  ears.step(dt, time, game.morning)
})

const hidden = () => [mist.mesh, ...held.map((g) => g.hand.root), ...arms.map((a) => a.mesh), ...cups.flatMap((c) => [c.root, c.surface]), ...glasses.flatMap((g) => [g.root, g.surface]), rope.mesh, loose.mesh, counter.top]
const plainly = (f: () => void) => { counter.plain.visible = self.visible = true; f(); counter.plain.visible = self.visible = false }
const look = () => plainly(() => mirror.take(unseen))
const unseen = hidden()
await st.before(look)
// every frame looks twice: first only at how things lie and how rough they are. What they shine with is for the second look
const shining = new Set<THREE.NodeMaterial>()
scene.traverse((o) => { for (const m of [(o as THREE.Mesh).material ?? []].flat() as any[]) if (m.emissiveNode) shining.add(m) })
for (const m of shining as Set<any>) { const own = m.emissiveNode; m.emissiveNode = (Fn as any)((b: any) => (b.renderer.getMRT()?.has('metalrough') ? vec3(0) : own))() }
// near things first, the sky last: what is behind an arm or the boiler need not be worked out
const nearest = (n: number, ...list: THREE.Object3D[]) => { for (const o of list) o.traverse((c) => { const m = c as THREE.Mesh; if (m.isMesh && !m.renderOrder && !(m.material as THREE.Material).transparent) m.renderOrder = n }) }
nearest(-3, ...held.map((g) => g.hand.root), ...arms.map((a) => a.mesh), ...cups.map((c) => c.root), ...glasses.map((g) => g.root))
nearest(-2, counter.group, place.root)
nearest(-1, ...road.people.map((m) => m.p.root))
if (navigator.webdriver) (window as any).__test = { game, hands, cups, rope, st, h, held, lamp, light, glasses, counter, mirror, place, road, p, THREE, sky, mist, homes, look, morning, pace, crowd, crew }

await st.ready()
await t.begun
ears.begin()
game.begin()
