import * as THREE from 'three/webgpu'
import { head } from '@core/camera'
import { damp, smooth } from '@core/feel'
import { pointer } from '@core/pointer'
import { stage } from '@core/stage'
import { title } from '@core/title'
import { bounce } from './bounce'
import { makeDoor } from './door'
import { friends, type Friends } from './friends'
import { HANDS, hands } from './hands'
import { makeSet, type Now } from './music/clock'
import { night } from './night'
import { MIRROR, ROOM } from './plan'
import { build } from './scene'
import { turnOver } from './soft'
import { sound } from './sound'
import { story, type Story } from './story'
import { touch } from './touch'
import { walker } from './walk'
import { later, reflections } from './warm'
import { water } from './water'

const st = await stage({ slug: 'party', fov: 50, look: { exposure: 1.2, contrast: 1.2, saturation: 1.08, vignette: 0.3, bloom: 0.3, bloomRadius: 0.75, bloomThreshold: 1.1, grain: 0.035 }, gi: { intensity: 3.4, radius: 3.2, thickness: 0.1 } })
const { scene, renderer, camera } = st
const p = pointer(st)
const h = head(st, p, { eye: new THREE.Vector3(0, 1.4, 0.6), target: new THREE.Vector3(0, 1, -1.35), yaw: 0.26, pitch: 0.15, lean: 0.035 })

// One song is nearly over when you come in, and nobody lets the next one finish. The one you like is third, two minutes
// away: long enough to wash your hands and look round, short enough that you are still here. Cut only where a part ends, or where its kick comes in.
const set = makeSet([{ song: 0, from: 72, to: 96 }, { song: 1, from: 4, to: 40 }, { song: 2 }, { song: 0 }, { song: 1 }, { song: 2 }])
// you are the one thing in here that should not light it
const light = bounce(renderer as THREE.WebGPURenderer, scene, new THREE.Vector3(-0.12, 1.22, -0.35))
const [w, snd, both] = await Promise.all([build(st, light.env), sound(set), hands()])
const tap = water(w.sink.mouth, w.sink.bowl, { bulb: w.u.bulb, lampAt: w.lamp.at, env: light.env }); scene.add(tap.root)
for (const o of both.things) { scene.add(o); w.dress(o) }
camera.layers.enable(HANDS)
tap.onDrip = () => snd.some('drip', 5, { at: w.sink.bowl, near: 0.6, gain: 0.12, room: 0.9, delay: 0.17 })

let pals: Friends | null = null
let hushed = false
let party = 0, outside = 0, steam = 0, shutFor = 0, plot: Story | null = null
const d = makeDoor({
  touch: (v) => snd.door.touch(v), release: () => snd.door.release(), bump: (v) => snd.door.bump(v), bolt: (shut) => snd.door.bolt(shut),
  click(v) { snd.door.click(v); lung = -0.8; h.shake(0.05 + 0.1 * v); w.string.shake(0.002 * v, 0.004 * v); jolt(v); plot?.shut(party) },
})
d.set(0.98)
const walk = walker(h, (hard, wood) => snd.step_(hard, wood, camera.position))
const lights = night(st, w)
const hand = touch(st, p, w, walk, d, both, snd, tap, lights, () => { snd.out('cheer', 0.6); for (const x of pals?.two ?? []) x.f.cheer(); h.nudge(0, -0.02, 0) })
/** What a blow to the door does to everything hung and everything wet. */
function jolt(v: number) { lights.hit(1.5 * v); tap.u.stir.value = Math.max(tap.u.stir.value as number, 0.9 * v) }
const MIRROR_Z = w.glass.at.z - 0.6, latch = w.door.keep.getWorldPosition(new THREE.Vector3())

let lung = 1
const now = {} as Now, breath = { x: 0.5, y: 0.6, k: 0 }
let began = false, frozen = false
const fixed = new URLSearchParams(location.search).get('clock') === 'fixed'
st.tick((dt) => {
  party += dt; walk.hush = damp(walk.hush, plot?.hush ?? 0, plot?.hush ? 14 : 2, dt)
  if (hushed && !plot?.hush) { snd.sigh(0.8); lung = 0 } hushed = !!plot?.hush
  lung += dt * 1.45 * (1 - walk.hush); turnOver.value = st.frame % 64
  if (began && !fixed) { const e = snd.time() - party; party += Math.abs(e) > 0.12 ? e : e * Math.min(1, dt * 3) } else if (began) snd.follow(party)
  set.at(party, now)
  const out = camera.position.z < ROOM.z0 - 0.02
  outside = damp(outside, camera.position.z < ROOM.z0 - 0.15 ? 1 : 0, 5, dt)
  if (plot) { plot.step(dt, party, out); if (plot.falling && !frozen) d.step(dt) }
  hand.step(dt, pals)
  // with a door in your hand you look through the gap, not at your hand
  h.follow = damp(h.follow, hand.busy === 'door' ? 0.2 : 1, 3, dt)
  w.door.pose(d)
  walk.swing = d.angle; walk.step(dt, now.beat)
  both.step(dt, camera)
  lights.step(dt, now, d.gap, outside, d.speed, party)
  tap.step(dt, party)
  w.string.step(dt, lights.thump, party)

  const open = d.gap > 0.0015 || out
  w.party.root.visible = w.crew.root.visible = open
  if (pals) { pals.root.visible = pals.here && open; if (!pals.here && !open) pals.arrive(); pals.light(Math.max(0.62 * smooth(d.gap, 0.1, 0.55), outside) * (0.6 + 0.4 * lights.bulb)) }
  if (open) w.crew.update(dt, now.beat, now.score.energy, hand.favourite ? 1 : 0.1 + now.score.energy * 0.42, out ? camera.position : null, d.gap > 0.22 ? camera.position : null)
  hand.cups.place()
  const seen = walk.spot === 'sink' ? w.glass.face((camera.position.x - MIRROR.x) / MIRROR.w + 0.5, (camera.position.y - 0.03 - MIRROR.y) / MIRROR.h + 0.5) : 0, before = w.you.relief
  if (!out) w.you.update(dt, camera, walk.spot === 'bath', seen, both, walk.hush, latch)
  // you both let go of it, and nothing is allowed to fog that over for a while
  if (before < 0 && w.you.relief >= 0) { w.glass.keep(16); snd.sigh() }
  if (w.you.relief >= 0 && w.you.relief < 4.6 && walk.spot === 'sink' && hand.busy === 'none') walk.face(camera.position.x, MIRROR_Z, -0.19, 0.9); else if (walk.spot === 'sink') walk.toward = null
  walk.sink = 0.02 * (smooth(w.you.relief, 0.9, 2.6) - 0.35 * smooth(w.you.relief, 0, 0.9)) * (walk.spot === 'sink' ? 1 : 0)

  // you breathe on it, the hot tap breathes on it, and the open door dries it
  const near = walk.spot === 'sink' ? 1 : 0
  breath.x = (camera.position.x - MIRROR.x) / MIRROR.w + 0.5; breath.y = (camera.position.y - 0.03 - MIRROR.y) / MIRROR.h + 0.5
  breath.k = damp(breath.k, near * (0.62 + 0.3 * Math.max(0, Math.sin(lung))), 1.2, dt)
  steam = damp(steam, tap.flow * tap.hot * 0.75, 0.25, dt)
  w.glass.step(dt, steam, breath, 0.4 - 0.25 * Math.min(1, d.gap))
  w.wick.flame.rotation.y = Math.atan2(camera.position.x - w.wick.root.position.x, camera.position.z - w.wick.root.position.z) - w.wick.root.rotation.y
  // from out there the lamp's shadows are a strip of floor behind you
  w.lights.bulb.shadow.needsUpdate = lights.bulb > 0.004 && (!out || st.frame % 6 === 0); w.lights.wash.shadow.needsUpdate = open || shutFor < 3; shutFor = open ? 0 : shutFor + 1
  snd.step(dt, { party, gap: d.gap, outside, handle: d.handle, speed: d.speed, angle: d.angle, flow: tap.flow, hot: tap.hot, full: tap.full, mood: hand.favourite ? 1 : 0.4, breath: lung, close: near })
})

const view = new THREE.Frustum(), eye = new THREE.Matrix4(), tiles = new THREE.Box3(new THREE.Vector3(ROOM.x0, -0.05, ROOM.z0), new THREE.Vector3(ROOM.x1, 0.05, ROOM.z1)), pane = new THREE.Box3().setFromObject(w.glass.glass).expandByScalar(0.12)
w.glass.view.camera.layers.enable(1); w.floorView.camera.layers.enable(1)
st.tick(() => {
  // no point reflecting what nobody is looking at. While the title is up everything is drawn once, so that nothing is new later
  const inside = camera.position.z > ROOM.z0
  if (!inside) return
  light.step(st.dt, d.gap, lights.bulb)
  view.setFromProjectionMatrix(eye.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse), camera.coordinateSystem, (camera as any).reversedDepth)
  if (view.intersectsBox(tiles)) w.floorView.render(renderer, scene, camera.position)
  if (camera.position.z > ROOM.z0 + 0.1 && (!began || view.intersectsBox(pane))) w.glass.view.render(renderer, scene, camera.position)
}, 96)
w.glass.fill(0.42)

const t = title(st, { name: 'the bathroom at a party', line: 'stay as long as you like', enter: 'lock the door', note: 'voices: elevenlabs.io' })
if (import.meta.env.DEV) (window as any).__test = { p, d, h, w, st, walk, hand, snd, tap, lights, both, get pals() { return pals }, get party() { return party }, get plot() { return plot }, jump(to: number) { party = to; snd.follow(to) }, hold: (v: boolean) => { frozen = v } }
const lit = reflections(st, w.floorView).then(() => st.before(() => light.now()))
await snd.first
await Promise.all([lit, st.ready()])
void snd.rest()
void later(st, both.show, both.things).then(async () => {
  const two = await friends(w.crew, [w.lights.kickA, w.lights.kickB, w.air.thrown], w.dusk)
  two.root.visible = false; scene.add(two.root)
  await later(st, (v) => { two.root.visible = v }, [two.root], () => { w.lights.wash.shadow.needsUpdate = true; w.floorView.render(renderer as THREE.WebGPURenderer, scene, camera.position) })
  pals = two
  const me = await w.you.real(); w.reach(me.root); w.eyes(me.parts.eyes); scene.add(me.root)
  await later(st, (v) => { me.root.visible = v }, [me.root], () => { w.glass.view.render(renderer as THREE.WebGPURenderer, scene, camera.position); w.floorView.render(renderer as THREE.WebGPURenderer, scene, camera.position) })
  me.root.visible = true; w.you.become(me)
}).catch((e) => console.warn('[party] your friends are late: ' + String(e)))
await t.begun
party = 0; began = true
snd.begin(0)
plot = story(set, { d, walk, snd, night: lights, touch: hand, say: (text, seconds) => t.say(text, seconds), bang(v) { d.knock(v); jolt(0.8 * v); w.string.shake(0.0012 * v, 0.0022 * v); snd.some('touch', 3, { at: latch, near: 0.8, gain: 0.1 * v }) } })
