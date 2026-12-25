import * as THREE from 'three/webgpu'
import { uniform } from 'three/tsl'
import { act } from './act.ts'
import { body } from './body.ts'
import { head } from '@core/camera'
import { clamp, damp, drift, smooth } from '@core/feel'
import { join } from '@core/net'
import { pointer } from '@core/pointer'
import { reducedMotion, stage } from '@core/stage'
import { title } from '@core/title'
import { blown, curtain, ourBuilding, railing, washing } from './balcony.ts'
import { STICK, WICK, candle } from './candle.ts'
import { evening } from './clock.ts'
import { eye, lids, perceive, tune } from './eye.ts'
import { flame } from './flame.ts'
import { furnish } from './furniture.ts'
import { hands as twoHands } from './hands.ts'
import { Glow, ambient, dull, fix, litBy, loadLight, power } from './light.ts'
import { lives, onStreet } from './lives.ts'
import { besideFlame, ofSkin, skinTune } from './skin.ts'
import { FRIDGE_OFF, FRIDGE_ON, TRIES, mains, windowsOf } from './mains.ts'
import { lived, painted, plain } from './materials.ts'
import { company, neighbours, type Here } from './neighbours.ts'
import { meteor } from './meteor.ts'
import { moth } from './moth.ts'
import { PLATE_IN, PLATE_OUT, SEAT } from './plan.ts'
import { shade } from './shade.ts'
import { shell } from './shell.ts'
import { sky } from './sky.ts'
import { smoke } from './smoke.ts'
import { soundscape, type Sound } from './sound.ts'
import { street, uKeen, uSpark } from './street.ts'
import { BALLS, television } from './tv.ts'

const query = new URLSearchParams(location.search)
const testing = query.get('clock') === 'fixed'
// hooks for the shot scripts, which drive the page themselves; nobody else gets them
const scripted = testing || navigator.webdriver
if (testing) for (const e of ['error', 'unhandledrejection']) window.addEventListener(e, () => { (window as any).__broke = true; const s = (window as any).__stage; if (s && !s.ready) s.ready = true })
const st = await stage({ slug: 'powercut', fov: 58, near: 0.03, far: 400, gi: false, hdr: perceive, look: { bloom: 0.16, bloomThreshold: 0.95, contrast: 1.08, saturation: 1.02, vignette: 0.24, grain: 0.02 } })
const { scene } = st
const p = pointer(st)
const room = join<Here>('powercut')
const clock = evening(room, query.has('at') ? Number(query.get('at')) : testing ? -30 : null)
// Whoever comes for the first time gets the cut to themselves, and so does anybody who would be alone in it anyway.
let been = false
try { been = localStorage.getItem('powercut:been') === '1' } catch {}
clock.mine()

// --- the flat
const [wall, ceiling, floor, outside, tiles, kitchen, rail, slab] = await Promise.all([
  painted('painted_plaster_wall', '#86ab94', { depth: 0.8, roughness: 0.62, normal: 0.6, grime: lived() }),
  painted('beige_wall_001', '#cfd0c4', { depth: 0.7, normal: 0.7, grime: lived({ seed: 9 }) }),
  painted('terrazzo_tiles', '#a59c8a', { depth: 1, keep: 0.6, roughness: 0.42, normal: 0.5 }),
  painted('white_rough_plaster', '#b79f7c', { depth: 0.8, normal: 1 }),
  painted('smooth_concrete_floor', '#7b3a2c', { depth: 0.9, roughness: 0.8 }),
  painted('rounded_square_tiled_wall', '#c9c4b2', { depth: 0.8, roughness: 0.4 }),
  painted('beige_wall_001', '#39443c', { depth: 0.6, roughness: 0.7 }),
  painted('white_rough_plaster', '#9a9484', { depth: 0.9, world: true }),
])
const made = await furnish()
const glass = plain('#0c0e10', 0.15)
const headlight = new THREE.SpotLight('#fff0d0', 0, 0, 0.09, 0.5, 2)
headlight.castShadow = true
headlight.shadow.mapSize.set(1024, 1024)
headlight.shadow.camera.near = 4
headlight.shadow.camera.far = 60
headlight.shadow.bias = -0.0008
headlight.shadow.radius = 2
headlight.shadow.autoUpdate = false
headlight.shadow.camera.layers.set(2)
scene.add(headlight, headlight.target)
// the one warm light: whichever flame is burning
const FLAME = new THREE.Color('#ff9440')
const glowing = new Glow(FLAME, 0, 8, 2)
glowing.castShadow = true
glowing.shadow.mapSize.set(768, 768)
glowing.shadow.camera.near = 0.012
glowing.shadow.camera.far = 8
glowing.shadow.bias = -0.0015
glowing.shadow.normalBias = 0.006
glowing.shadow.radius = 2.5
glowing.shadow.autoUpdate = false
glowing.shadow.camera.layers.set(2)
scene.add(glowing)
const live = [headlight, glowing]

for (const m of [wall, ceiling, floor, outside, tiles, kitchen]) litBy(m, 'shell', live)
const walls = shell({ wall, ceiling, floor, outside, tiles, kitchen })
scene.add(walls)
const cloth = washing(), drape = curtain()
const uWind = uniform(0.3)
const town = await street(st.uTime, uWind)
const folk = await lives(town)
const still = [...made.still, railing(rail), ourBuilding(slab, rail, glass, slab), cloth.rope, drape.pole, drape.mesh, ...cloth.cloths.map((c) => c.mesh), town.walls, town.signs]
made.airy.push(town.panes, town.lampHeads)
const far = new Set<THREE.Object3D>([town.walls, town.signs, town.panes, town.lampHeads])
const dressed = new Set<THREE.Material>()
for (const [list, occlude] of [[still, true], [made.airy, false]] as const) for (const o of list) {
  fix(o, { occlude })
  scene.add(o)
  o.traverse((x: any) => {
    if (!x.isMesh) return
    if (far.has(o)) x.castShadow = x.receiveShadow = false
    for (const m of [x.material].flat()) if (!dressed.has(m) && !m.isMeshBasicNodeMaterial) { dressed.add(m); far.has(o) ? litBy(m, onStreet, [], null, true) : litBy(m, 'vertex', live) }
  })
}
blown(drape.mesh.material, { long: 2.1, reach: 0.34, stiff: 5, seed: 1 }, st.uTime, uWind)
cloth.cloths.forEach((c, i) => blown(c.mesh.material, { long: [0.98, 0.7, 0.6][i], reach: 0.3, stiff: 7, seed: 3 + i * 2 }, st.uTime, uWind))
const near = ambient(), close = ambient()
made.fan.traverse((x: any) => { if (x.isMesh) { x.castShadow = true; litBy(x.material, near.node, live) } })
const heavens = await sky(st.uTime)
const falling = meteor()
scene.add(made.fan, made.tube, made.screen, town.far, folk.root, heavens.group, falling.mesh)
const tv = television(made.screen)
const seen = eye()
const lightWindows = windowsOf(town.windows)

if (query.has('bake')) {
  const { bake } = await import('./bake/bake.ts')
  ;(window as any).__bake = () => bake(town.lamps, Number(query.get('bake')))
} else await loadLight('/worlds/powercut/light.bin')
folk.light()

// --- fire, and the hands that keep it
const prop = candle()
const wick = flame(3, st.uTime), stick = flame(8, st.uTime)
const wisp = smoke(st.uTime)
const guest = moth()
scene.add(wick.mesh, stick.mesh, wisp.mesh, guest.root)
let ears: Sound | null = null
const h = head(st, p, { eye: SEAT.clone(), target: SEAT.clone().add(new THREE.Vector3(0, -0.06, -1)), yaw: 0.7, pitch: 0.42, lean: 0.05, quick: 2 })
const me = body(st, p, h)
let begun = false
const hold = await twoHands(st, p, prop, wick, stick, () => ears, {
  heading: () => me.heading,
  lit: () => acts.said('matches'),
  tried: () => {},
  stooped: () => me.stooped,
})
hold.spot.copy(PLATE_IN)
// fingers round a candle are lit from inside
hold.left.skin.glow.value = hold.right.skin.glow.value = 1
for (const m of prop.materials) litBy(m, close.node, live, dull)
for (const o of [hold.left, hold.right]) for (const m of [o.material, o.nails]) { litBy(m, close.node, live); await ofSkin(m) }
// what the flame can throw a shadow of; the last is whoever is holding it
const person = new THREE.Group()
for (const [y, a, b2] of [[-0.02, 0.095, 0.13], [-0.4, 0.2, 0.26], [-0.72, 0.17, 0.3]]) { const o = new THREE.Mesh(new THREE.SphereGeometry(1, 20, 14), new THREE.MeshBasicNodeMaterial()); o.scale.set(a, b2, 0.11); o.position.y = y; o.castShadow = true; o.layers.set(2); person.add(o) }
scene.add(person)
// the curtain and the washing move, so they throw their own
const moving = new Set<THREE.Object3D>([drape.mesh, ...cloth.cloths.map((c) => c.mesh)])
const stay = still.filter((x) => !far.has(x) && !moving.has(x))
for (const o of [walls, ...stay]) o.traverse((x: any) => { if (x.isMesh) { x.castShadow = false; x.receiveShadow = true } })
scene.add(shade(stay))
for (const o of [made.fan, ...moving, prop.plate, prop.box, prop.match, hold.left.root, hold.right.root]) o.traverse((x: any) => {
  if (!x.isMesh) return
  // nobody will miss the shadow of the hairs on an arm
  if (!x.userData.quiet && x.name !== 'hair') x.layers.enable(2)
  x.castShadow = x.receiveShadow = true
  x.material.forceSinglePass = true
})
const t = title(st, { name: 'the power going out', line: 'wait for it', enter: 'sit in the living room' })

const TUBE_POWER = 11
const tvTint = new THREE.Color('#9fc4ff'), sodium = new THREE.Color('#ffb271'), pink = new THREE.Color('#ff9f86'), night = new THREE.Color('#8fb0ff')
const look = new THREE.Vector3()

const DARK_IN = 0.0014, DARK_OUT = 0.012
/** Roughly how much light there is where the eyes point; 1 is this room with its tube on. */
function around(n: ReturnType<typeof mains>) {
  const out = smooth(st.camera.position.z, -2.3, -3.0)
  st.camera.getWorldDirection(look)
  const inwards = smooth(look.z, 0.0, 0.7)
  const o = out * (1 - inwards * 0.8)
  const inside = n.tube + n.tv * tv.mood * 0.09 + n.street * 0.02
  const outer = n.tube * 0.05 + n.street * 0.26
  return inside * (1 - o) + outer * o + DARK_IN * (1 - o) + DARK_OUT * o
}

/** And what the flame adds. */
function fireLight() {
  const d = st.camera.position.distanceTo(glowing.position)
  // a flame on the other side of the wall is only a glow in the doorway, unless one turns round and looks in at it
  const wall = Math.abs(smooth(st.camera.position.z, -2.3, -3.0) - smooth(glowing.position.z, -2.35, -2.9)) * (1 - 0.8 * smooth(look.z, 0, 0.6))
  return glowing.intensity * (0.14 + 0.2 / (0.45 + d * d)) * (1 - 0.85 * wall)
}

function power_(n: ReturnType<typeof mains>, time: number) {
  const flick = reducedMotion ? 1 : 1 - 0.012 * Math.max(0, drift(time * 9, 3))
  power.home.value = TUBE_POWER * n.tube * flick + 0.008 * n.after + 0.02 * n.ends
  made.tubeGlow.value = n.tube * flick
  made.tubeEnds.value = n.ends
  made.tubeAfter.value = n.after * 0.02
  made.lampRed.value = n.fanOn
  ;(power.tv.value as THREE.Color).copy(tvTint).multiplyScalar(n.tv > 0 ? n.tv * tv.mood * 2.0 : tv.mood * 1.2)
  ;(power.street.value as THREE.Color).copy(pink).lerp(sodium, smooth(n.lamps, 0.2, 0.9)).multiplyScalar(n.street * 2.6)
  ;(power.sky.value as THREE.Color).copy(night).multiplyScalar(0.0028)
  // the last of the city's glow hangs in the haze a little longer: it is what finds the doorway
  heavens.uAir.value = 0.04 + (clock.t >= 0 ? 0.95 * Math.exp(-clock.t / 3.6) : 0)
  heavens.uLimit.value = 2.2 + 4.7 * seen.ready
  town.uLamp.value = n.lamps; town.uSign.value = n.signs; town.uFar.value = n.far
}

const fanAt = made.fan.position.clone()
let spin = 0
// the lamps warm up at their own pace, also when the evening skips a little to meet everybody else's
let lamps = 9, haze = 9
function run(dt: number, time: number) {
  const n = mains(clock.t, reducedMotion)
  n.lamps = lamps = Math.min(n.lamps, clock.dark ? 9 : lamps + dt * 0.25)
  n.street = haze = Math.min(n.street, clock.dark ? 9 : haze + dt * 0.25)
  if (clock.t < 0) tv.show(clock.t, n.tv, dt); else tv.die(clock.t)
  power_(n, time)
  lightWindows(town.state, clock.t, reducedMotion)
  folk.step(dt, clock.t, time, 10 ** seen.gain, st.camera)
  town.push()
  spin -= n.fan * dt
  made.blades.rotation.y = spin
  const wob = clamp(n.fan / 26) * 0.006
  made.fan.rotation.set(Math.sin(spin) * wob, 0, Math.cos(spin) * wob)
  near.at(fanAt)
  const k = n.shudder * 0.0022
  made.fridge.position.set(Math.sin(time * 91) * k, 0, Math.sin(time * 77 + 1) * k)
  for (let i = 0; i < made.rattle.length; i++) made.rattle[i].position.set(Math.sin(time * 113 + i * 2) * k * 1.4, Math.abs(Math.sin(time * 97 + i)) * k, 0)
  scooter(clock.t)
  weather(dt, time, n.fan)
  fire(dt, time)
  heavens.at(st.camera.position)
  falling.step(clock.t)
  return n
}

// --- air
let gust = 0
const air = new THREE.Vector3(), breeze = new THREE.Vector3()
// the wind lets a flame get used to the balcony before it means it
let exposed = 0
function weather(dt: number, time: number, fan: number) {
  exposed = wick.level > 0 && glowing.position.z < -2.7 ? Math.min(1, exposed + dt / 22) : 0
  const g = Math.max(0, drift(time * 0.16, 21) + 0.25) ** 2 * 1.5 + 0.12 * (1 + drift(time * 0.7, 5))
  gust = clamp(g, 0, 1.3)
  uWind.value = gust * 0.9 + 0.06 + 0.2 * clamp(fan / 26) * 0
  const wx = 0.35 + 0.3 * drift(time * 0.9, 11), k = 1 + 0.35 * drift(time * 3.1, 12)
  breeze.set(wx, 0.05, 0.94).multiplyScalar(gust * 1.75 * k * (0.3 + 0.7 * exposed))
}
/** Metres a second at a place: wind outside, a little of it at the door, and whatever the fan is doing. */
function airAt(v: THREE.Vector3, time: number) {
  const o = smooth(v.z, -1.6, -3.1) * 0.93 + 0.07
  air.copy(breeze).multiplyScalar(o)
  const w = clamp(last.fan / 26)
  if (w > 0.02 && v.z > -2.5) { const a = time * 5; air.x += w * w * (0.7 + 0.6 * Math.sin(a)) * 1.3; air.z += w * w * (0.5 + 0.5 * Math.cos(a * 1.3)) * 1.3 }
  return air
}

// --- fire
const was = new THREE.Vector3(), from = new THREE.Vector3(), wickAt = new THREE.Vector3(), headAt = new THREE.Vector3()
let blowing = 0, flash = 0
const lamp = new THREE.Vector3()
function blow() { if (blowing <= 0) { blowing = 0.42 } }
function fire(dt: number, time: number) {
  hold.step(dt, time)
  prop.plate.localToWorld(wickAt.copy(WICK))
  from.copy(wickAt).sub(was).divideScalar(Math.max(dt, 1e-4)); was.copy(wickAt)
  if (from.length() > 4) from.set(0, 0, 0)
  airAt(wickAt, time).multiplyScalar(1 - 0.93 * hold.shield).addScaledVector(from, -0.8)
  if (blowing > 0) { const b = blowing; blowing -= dt; if (b > 0.22 && blowing <= 0.22) ears?.blow(wickAt); if (blowing < 0.22) { st.camera.getWorldDirection(look); air.addScaledVector(look, 3.5) } if (blowing <= 0) { wick.out(); wisp.start() } }
  if (wick.step(dt, time, wickAt, air, 0.036)) { ears?.blow(wickAt); wisp.start(); acts.lost() }
  if (wick.level > 0.5) wisp.stop()
  const lum = (power.home.value as number) * 0.028
  wisp.step(dt, wickAt, air, lum * 0.86 + 0.0002, lum + 0.00027, lum * 0.98 + 0.00038)
  headAt.set(0, STICK * (1 - 0.72 * prop.char.value), 0); prop.match.localToWorld(headAt)
  airAt(headAt, time).multiplyScalar(0.3)
  const lit = stick.level
  stick.step(dt, time, headAt, air, 0.021 + 0.02 * flash)
  if (stick.level > 0 && lit < 0.05) flash = 1
  flash = damp(flash, 0, 5, dt)
  guest.step(dt, time, clock.dark ? wick.level : 0, wick.heart, prop.plate, wick.lean, Math.max(hold.shield, stick.level, hold.doing === 'nothing' ? 0 : 1), st.frame < 12)
  prop.glow.value = wick.level * 0.5
  prop.ember.value = wick.level > 0 ? 1.2 : damp(prop.ember.value, 0, 0.7, dt)
  const a = wick.level * 0.34 * (1 - 0.3 * Math.min(1, wick.lean)), b = stick.level * (0.2 + 0.9 * flash)
  const sum = a + b
  const unsteady = 1 + (reducedMotion ? 0.015 : 0.045) * drift(time * 5.3, 2) + 0.1 * wick.lean * drift(time * 7, 4)
  glowing.intensity = sum * unsteady
  // Behind the title once as well, so that the first match does not stutter. A steady flame redraws its shadows every
  // other frame: plate and hand move with it, so nobody can tell. A match in the fingers does not wait.
  if (st.frame < 12 || (sum > 0 && (stick.level > 0 || hold.doing !== 'nothing' || st.frame % 2 === 0))) glowing.shadow.needsUpdate = true
  // a flame has a size, and next to a hand it shows
  glowing.shadow.radius = 2.5 + 3 * hold.shield
  if (sum > 0) { lamp.copy(wick.heart).multiplyScalar(a).addScaledVector(stick.heart, b).divideScalar(sum); glowing.position.copy(lamp) }
  person.position.copy(st.camera.position); person.rotation.y = me.heading
  person.position.x += Math.sin(me.heading) * 0.14; person.position.z += Math.cos(me.heading) * 0.14
  const o = smooth(glowing.position.z, -2.35, -2.9)
  ;(power.inside.value as THREE.Color).copy(FLAME).multiplyScalar(glowing.intensity * (1 - o))
  ;(power.outside.value as THREE.Color).copy(FLAME).multiplyScalar(glowing.intensity * o)
  const g = 10 ** seen.gain
  besideFlame(glowing.position, glowing.intensity * g, prop.plate, hold.holding)
  const shown = Math.max(0.02, 2.3 / g)
  wick.show(shown); stick.show(shown * (1 + flash))
  uSpark.value = Math.min(0.3, 3.2 / g)
  uKeen.value = clamp((80 / g) ** 0.4, 1, 3)
  close.at(lamp.copy(st.camera.position).addScaledVector(st.camera.getWorldDirection(look), 0.4))
}

// A scooter comes down the lane, bounces over the breaker and turns into our street; its lamp crosses the ceiling.
const rider = new THREE.CatmullRomCurve3([[1.9, -8.2, -46], [2.3, -8.15, -33], [1.7, -8.15, -23], [2.6, -8.15, -15.5], [6.4, -8.15, -11.2], [15, -8.2, -10]].map(([x, y, z]) => new THREE.Vector3(x, y, z)))
let riding = false
function scooter(at: number) {
  const k = clamp((at - 9) / 8.5)
  const on = k > 0 && k < 1
  headlight.intensity = on ? 60 * smooth(k, 0, 0.15) * smooth(1 - k, 0, 0.2) : 0
  headlight.shadow.autoUpdate = on || st.frame < 12
  if (!on) { if (riding) ears?.scooter(headlight.position, 0); riding = false; return }
  riding = true
  rider.getPointAt(k, headlight.position)
  ears?.scooter(headlight.position, 0.35 + 0.4 * Math.sin(k * 9) ** 2 + 0.25 * k)
  headlight.target.position.set(0.8, 1.1, -2.8)
  // the cone only ever has to hold our doorway, and a tight depth range keeps light from creeping round the corners
  const d = headlight.position.distanceTo(headlight.target.position)
  headlight.angle = Math.atan(2.5 / d)
  const c = headlight.shadow.camera
  c.near = Math.max(1, d - 4); c.far = d + 9
  c.updateProjectionMatrix()
}

// film likes deep blacks; an eye in the dark has none
const DAY = { contrast: 1.08, lift: 0, bloom: 0.16, bloomRadius: 0.7 }, NIGHT = { ...DAY, contrast: 0.98, lift: 0.012 }
// out there a flame has nothing near it to shine on: a wide glow would only lie over the street like a red cloth
const OPEN = { contrast: 1.06, lift: 0.004, bloom: 0.13, bloomRadius: 0.12 }
let wearing = DAY
function dress(seconds: number) {
  const to = !clock.dark ? DAY : me.s > 0.8 ? OPEN : NIGHT
  if (to !== wearing || !seconds) { wearing = to; st.look(to, seconds) }
}
function settle() {
  lamps = haze = 9
  dress(0)
  seen.reset()
  blink = 1
  // whoever walks in on the dark has been sitting in it for a while: the room is there, not a black page
  if (clock.t >= 0) seen.settle(me.s > 0.8 ? DARK_OUT : DARK_IN, testing ? clock.t : Math.max(18, clock.t))
}
let blink = 0
clock.jumped(settle)
settle()
let last = mains(clock.t, reducedMotion)
// tests stop the evening at one moment and take their time looking at it
let stopAt: number | null = null
const passing = (dt: number) => (stopAt !== null && clock.t >= stopAt && clock.t < stopAt + 1 ? 0 : dt)
st.tick((dt, time) => { me.step(dt); const d = passing(dt); if (d) clock.step(d); last = run(d, time) }, 10)
st.tick((raw, time) => {
  const dt = passing(raw)
  // everything that needs to know where the head ended up
  seen.see(around(last), fireLight(), dt, smooth(st.camera.position.z, -2.4, -3.0))
  // somewhere else in the evening all at once: open the eyes on it
  if (blink > 0) { blink = Math.max(0, blink - dt * 1.6); lids(smooth(blink, 0, 0.8)) }
  const outdoors = smooth(st.camera.position.z, -2.2, -2.9)
  dress(!clock.dark ? 0.6 : clock.t < 5 ? 5 : 1.4)
  // out there is something to look up at, and something to lean over
  h.pitch = 0.42 + 0.42 * outdoors
  others.step(dt, time, Math.max(wick.level, stick.level), (glowing.position.x - 0.7) / 1.4, outdoors, clock.alone)
  acts.step(dt, clock.t, clock.dark)
  steps()
  if (begun && time > nextNote) {
    nextNote = time + 1
    // said once, and again only when somebody comes or goes. In an evening of one's own there is nobody to speak of
    const words = clock.alone || (clock.dark && clock.t < 6) || others.others === told ? '' : company(others.others, clock.dark)
    if (words) { told = others.others; nextNote = time + 5 }
    t.note(words)
  }
  ears?.frame({ fridge: last.fridge, tube: last.tube, tv: last.tv, street: last.street, fan: last.fan, fanOn: last.fanOn, dark: clock.dark, t: clock.t, gust, outside: outdoors, flame: Math.max(wick.level, stick.level), lean: wick.lean, flameAt: glowing.position })
}, 96)

const others = neighbours(room, town)
const acts = act(st, p, me, hold, prop, wick, t, { blow, begun: () => begun })
let nextNote = 0, told = -1, foot = 0
function steps() {
  const k = Math.floor(me.walked / 0.62)
  if (k === foot) return
  foot = k
  ears?.foot(st.camera.position, clock.dark && !wick.level ? 0.7 : 1)
  // the corner of the table is where it always was
  if (clock.dark && clock.t < 60 && !wick.level && !bumped && me.s > 0.2 && me.s < 0.4) { bumped = true; ears?.toe(); h.shake(0.35); h.nudge(0.12, -0.1, 0.1) }
  me.pace = !clock.dark ? 1.05 : wick.level > 0 ? 0.85 : 0.62
}
let bumped = false

// --- the sounds of it, in order
const cue = (at: number, f: (s: Sound) => void) => clock.on(at, () => { if (ears) f(ears) })
clock.on(0.03, () => { if (!reducedMotion) h.nudge(0, 0.035, 0.02) })
cue(0, (s) => { s.trip(); s.tubeDies(); s.screenDies() })
cue(FRIDGE_OFF, (s) => s.fridgeStops())
cue(2.75, (s) => s.ohh())
cue(4.7, (s) => s.dog(-10, -19, 4)); cue(6.6, (s) => s.dog(16, -40, 3, 0.3)); cue(38, (s) => s.dog(-24, -30, 5, 0.3))
// the torch has found it
cue(56.2, (s) => s.dog(5.3, -22.4, 1, 0.3))
cue(19.5, (s) => s.gecko()); cue(63, (s) => s.gecko())
cue(27, (s) => s.cooker(0.22)); cue(35.5, (s) => s.cooker(0.2)); cue(-44, (s) => s.cooker(0.3)); cue(-15, (s) => s.kitchenCooker()); cue(-33, (s) => s.dog(9, -22, 2, 0.3))
for (let i = 5; i < 104; i++) cue(i + 0.4, (s) => s.clock())
for (const b of BALLS) { cue(b, (s) => { s.bat(); s.roar(0.5, 0.3) }); if (b < -1) cue(b + 3.2, (s) => s.roar(0, 2.5)) }
cue(-71.9, (s) => { s.roar(0, 0.1); s.yay() })
cue(-72 + 0.95, (s) => s.stabiliser()); cue(-72 + FRIDGE_ON, (s) => s.fridgeStarts())
TRIES.forEach((x, i) => cue(-72 + x, (s) => { if (!reducedMotion) s.starter(i) }))
clock.on(0, () => { bumped = false; if (begun) try { localStorage.setItem('powercut:been', '1') } catch {} })

if (scripted) (window as any).__test = {
  h, power, clock, town,
  at(to: number, stop: number | null = null) { stopAt = stop; clock.jump(to) },
  go(where: 'sofa' | 'rail', x = 0, y = 0, z = -1) { me.set(where === 'rail' ? 1 : 0, Math.atan2(-x, -z), Math.atan2(y, Math.hypot(x, z))); me.step(1e-4); h.cut(); hold.here() },
  candle(where: 'in' | 'out' | 'hand') { hold.spot.copy(where === 'in' ? PLATE_IN : PLATE_OUT); wick.light(1); if (where === 'hand') hold.take(true) },
  hold, me, wick, stick, blow, room, tune, skinTune, seen, here: () => out, others: () => others,
  act: (w: 'strike' | 'take' | 'put' | 'relight') => acts.perform(w),
  state: () => ({ t: clock.t, gain: seen.gain, ...last }),
}
await st.ready()
// nobody waits for whoever comes out on the balcony across
const out = folk.come(st).catch((e) => console.warn('[powercut] nobody on the balcony', e))
if (been && others.others) { clock.ours(); settle() }
hold.step(1e-3, 0)
ears = soundscape()
void ears.warm()
t.begun.then(() => { begun = true; clock.begin(); ears?.open() })
