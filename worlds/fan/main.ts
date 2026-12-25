import * as THREE from 'three/webgpu'
import { mul, uniform } from 'three/tsl'
import { audio } from '@core/audio'
import { head } from '@core/camera'
import { clamp, damp, drift, remap, smooth, spring, story, wander } from '@core/feel'
import { pointer } from '@core/pointer'
import { coarse, reducedMotion, stage } from '@core/stage'
import { title } from '@core/title'
import { HUB, fanBody } from './fanbody.ts'
import type { Cloth } from './cloth.ts'
import { flower } from './flower.ts'
import { lens } from './lens.ts'
import { hair, lint, motes, ribbons, spit } from './loose.ts'
import { net } from './net.ts'
import { nightSounds } from './night.ts'
import { reachingHand } from './reach.ts'
import { TABLE, room } from './room.ts'
import { sound } from './sound.ts'
import { letter, tumbler } from './table.ts'
import { makeAir, wind } from './wind.ts'

const glass = lens()
const st = await stage({
  slug: 'fan', fov: 41, gi: { intensity: 6, radius: 3, thickness: 0.3 }, hdr: glass.hdr,
  look: { exposure: 1.95, grain: 0.035, vignette: 0.26, bloom: 0.3, warmth: 0.05, shadows: '#7a8088' },
})
const { scene, camera } = st
const p = pointer(st)
const [machine, place, arm] = await Promise.all([sound(), room(st), reachingHand(scene)])
const m = machine.m
// The lamp as unlit shaders see it: direction, strength at the fan, and the dim everything-else.
const lamp: Record<string, any> = { dir: uniform(new THREE.Vector3()), view: uniform(new THREE.Vector3()), color: uniform(new THREE.Color()), fill: uniform(new THREE.Color(0.02, 0.022, 0.03)) }
const fan = fanBody(place.sun, lamp.color)
fan.root.position.y = TABLE
scene.add(fan.root, camera)
fan.root.updateMatrixWorld(true)
const hub = new THREE.Vector3(0, TABLE + HUB, 0)
const air = makeAir()
air.hub.copy(hub)

const uWind = uniform(0)
const strips = ribbons(scene, fan.head, place.linen.map)
const locks = hair(st, { dir: lamp.view, color: lamp.color, fill: lamp.fill })
const dust = motes(scene, place.lampReaches, mul(lamp.color, 0.5))
const fluff = lint(fan.head, st.uTime, uWind, mul(lamp.color, 0.062).add(lamp.fill.mul(1.6)))
const drops = spit(fan.head, { dir: lamp.view, color: lamp.color })
const cup = tumbler({ dir: lamp.dir, color: lamp.color, fill: lamp.fill }, st.uTime, place.sun)
const note = letter(scene, new THREE.Vector3(0.17, 0, 0.085), 0.5, TABLE)
const veil = net(scene)
cup.root.position.copy(note.centre)
cup.aim(place.lampWorld, 0)
scene.add(cup.root)

// --- where the face can be: sitting back on the bed, or a hand's width from the wires
const REST = { eye: new THREE.Vector3(0.12, 1.075, 1.2), target: new THREE.Vector3(0.07, 0.9, 0), fov: 41 }
/** Where your face goes while you sing: a little back and wide open, so that the whole flower fits around the badge. */
const OPEN = { eye: new THREE.Vector3(0.02, 0.985, 0.24), target: new THREE.Vector3(0.02, 0.966, 0), fov: 69 }
const NEAR = { eye: new THREE.Vector3(0.04, 1.028, 0.19), target: new THREE.Vector3(0.022, 0.992, 0), fov: 47 }
/** A phone held upright sits a little further back and sees a taller slice. Turning it over changes seats. */
const seat = () => {
  const tall = innerWidth < innerHeight
  REST.eye.set(tall ? 0.05 : 0.12, tall ? 1.12 : 1.075, tall ? 1.35 : 1.2)
  REST.target.set(tall ? 0 : 0.07, tall ? 0.915 : 0.9, 0)
  // Upright there is only room for the badge or the petals, and the petals matter more.
  NEAR.eye.set(tall ? 0.046 : 0.04, tall ? 1.046 : 1.028, tall ? 0.205 : 0.19)
  NEAR.target.set(tall ? 0.036 : 0.022, tall ? 1.028 : 0.992, 0)
  OPEN.eye.z = tall ? 0.4 : 0.24; OPEN.fov = tall ? 82 : 69
  REST.fov = tall ? 50 : 41; NEAR.fov = tall ? 58 : 47
}
seat()
addEventListener('resize', seat)
const h = head(st, p, { eye: REST.eye.clone(), target: REST.target.clone(), yaw: 0.36, pitch: 0.24, lean: 0.035 })
const lean = spring(0, 1.15, 0.2)
let settled = 0
/** 0..1, how far the view has opened for the flower. Quick to come, slow to go, so that a breath between two notes does not pump it. */
let open = 0

// --- hands on things
type Grip = 'none' | 'face' | 'key' | 'knob'
let grip: Grip = 'none', gripKey = 0, pullFrom = 0, pulled = false, began = false, sings = false
const keyTravel = [0, 1, 2, 3].map(() => spring(0, 9, 0.5))
const knobTravel = spring(0, 8, 0.45)
// Fingers are bigger than keys. Each control answers over a patch around itself.
if (coarse) fan.desk.scale.setScalar(1.22)
const pads = [0, 1, 2, 3, 4].map((i) => {
  const pad = new THREE.Mesh(new THREE.BoxGeometry(i < 4 ? 0.031 : 0.034, 0.03, 0.1))
  // Down over the front lip too: the view is still settling when the finger arrives.
  pad.position.set(i < 4 ? -0.0685 + i * 0.031 : 0.072, 0.012, 0.024)
  pad.visible = false
  pad.userData.control = i < 4 ? fan.keyMeshes[i] : fan.knobCap
  fan.desk.add(pad)
  return pad
})
const finger = new THREE.Raycaster()
/** Tested where the pointer truly is. `p.at` trails it like a wrist, and a quick press would land where the finger was. */
const under = () => { finger.setFromCamera(p.raw, camera); return finger.intersectObjects(pads, false)[0]?.object.userData.control as THREE.Mesh | undefined }
/** 0 while the pointer is over the desk of keys, 1 elsewhere. The head holds still there, so a key stays where the eye found it. */
const roam = () => Math.max(smooth(Math.abs(p.at.x), 0.22, 0.5), smooth(p.at.y, -0.4, -0.1), smooth(-p.at.y, 0.74, 0.98))
/** Everything else within reach. It answers the press itself and never holds up the lean. */
const things = (() => {
  const box = (w: number, h: number, d: number, y: number, on: THREE.Object3D, name: string) => { const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d)); o.position.y = y; o.visible = false; o.userData.thing = name; on.add(o); return o }
  const stops = box(0.27, 0.3, 0.25, 0.13, fan.root, 'fan')
  const cage = new THREE.Mesh(new THREE.CylinderGeometry(0.215, 0.215, 0.1, 24)); cage.rotation.x = Math.PI / 2; cage.visible = false; cage.userData.thing = 'fan'; fan.head.add(cage)
  const cloths = [[note.mesh, note.cloth, 'letter'], [place.drapes[0], place.curtains[0], 'curtain'], [place.drapes[1], place.curtains[1], 'curtain']] as const
  for (const [o, cloth, name] of cloths) { o.userData.thing = name; o.userData.cloth = cloth }
  place.art.mesh.userData.thing = 'poster'
  return [stops, cage, box(0.1, 0.135, 0.075, 0.062, place.clock, 'clock'), box(0.084, 0.125, 0.084, 0.056, cup.root, 'glass'), ...cloths.map((c) => c[0]), place.art.mesh]
})()
const push = new THREE.Vector3(), spot = new THREE.Vector3(), gaze = new THREE.Vector3()
/** What the finger is on, if it is something that moves. A ribbon is thinner than a finger, so near it is good enough. */
function thing() {
  finger.setFromCamera(p.raw, camera)
  let best = 0.028, found: { name: string; at: THREE.Vector3; cloth?: Cloth } | null = null
  for (const { cloth } of strips.list) for (let r = 1; r < cloth.rows; r++) {
    const a = r * 9 + 3, d = Math.sqrt(finger.ray.distanceSqToPoint(spot.set(cloth.p[a], cloth.p[a + 1], cloth.p[a + 2])))
    if (d < best) { best = d; found = { name: 'ribbon', at: spot.clone(), cloth } }
  }
  if (found) return found
  const hit = finger.intersectObjects(things, false)[0]
  return hit && hit.object.userData.thing !== 'fan' ? { name: hit.object.userData.thing as string, at: hit.point, cloth: hit.object.userData.cloth as Cloth | undefined } : null
}
/** How lively each still is, 1 at the poke. */
const stir = { clock: 0, glass: 0 }
function poke() {
  const o = thing()
  if (!o) return
  camera.getWorldDirection(gaze)
  if (o.name === 'clock') { stir.clock = 1; machine.poke('clock') }
  else if (o.name === 'glass') { stir.glass = 1; machine.poke('glass') }
  else if (o.name === 'poster') { place.art.flick(); machine.poke('paper') }
  else if (o.cloth) {
    // Away from you, and a bit the way the finger was going.
    push.copy(gaze).multiplyScalar(o.name === 'letter' ? 0.2 : 2.6).addScaledVector(gaze.set(1, 0, 0).applyQuaternion(camera.quaternion), clamp(p.velocity.x * 1.4, -2, 2))
    push.y += o.name === 'letter' ? 1.7 : 0.5
    o.cloth.shove(o.at, push, o.name === 'curtain' ? 0.2 : 0.08)
    machine.poke(o.name === 'letter' ? 'paper' : 'cloth')
  }
}
let over: THREE.Object3D | undefined, shown: THREE.Object3D | undefined

function choose(key: number) {
  // Piano keys: pressing one lets the last one go. Pressing the one that is down does nothing but click.
  if (key === m.key) { machine.touch(1); keyTravel[key].kick(4); return }
  machine.press(key)
  for (let i = 0; i < 4; i++) if (i !== key && keyTravel[i].value > 0.5) keyTravel[i].kick(-9)
  h.nudge(0, -0.004, 0)
}
p.on('down', () => {
  if (!began) return
  const o = under()
  over = o
  if (o?.userData.key !== undefined) { grip = 'key'; gripKey = o.userData.key; choose(gripKey) }
  else if (o?.userData.knob) { grip = 'knob'; pullFrom = p.raw.y; pulled = false; machine.touch(0.6) }
  else { grip = 'face'; poke() }
})
p.on('up', () => {
  if (grip === 'knob' && !pulled) { machine.knob(!m.swinging); knobTravel.kick(m.swinging ? 14 : -14) }
  grip = 'none'
})
window.addEventListener('keydown', (e) => {
  if (!began || e.repeat || e.metaKey || e.ctrlKey) return
  if (/^Digit[0-3]$/.test(e.code)) choose(Number(e.code[5]))
  if (e.code === 'KeyO') machine.knob(!m.swinging)
})

/** `aside` is how far the open view has carried the eye away from where the mouth is. */
const face = { eye: new THREE.Vector3(), target: new THREE.Vector3(), aside: new THREE.Vector3() }, UP = new THREE.Vector3(0, 1, 0)
const v3 = new THREE.Vector3(), mouth = new THREE.Vector3(), headInverse = new THREE.Matrix4(), shadowColor = new THREE.Color()
/** Your voice, the way the picture follows it. `pull` is the eye refocusing from the wires to the petals. */
const petals = flower(reducedMotion)
/** The free end of the letter. */
const loose = note.centre.clone().add(new THREE.Vector3(0.055, 0, 0.09))
let pull = 0, fringe = 1, breath = 0, swell = 0, still = 0, creep = 0, hours = 0
const clockAt = place.clock.position.clone()
const base = { key: place.key.intensity, bounce: place.bounce.intensity }

st.tick((dt, t) => {
  machine.step(dt)
  const near = clamp(lean.value)
  air.time = t
  air.power = clamp(Math.abs(m.speed) / 16.6, 0, 1.1)
  air.axis.set(Math.sin(m.yaw), 0, Math.cos(m.yaw))
  air.right.set(Math.cos(m.yaw), 0, -Math.sin(m.yaw))

  // --- the machine
  const quake = m.shake * (reducedMotion ? 0.4 : 1)
  fan.head.rotation.set(-0.045 + quake * 2.4, m.yaw, quake * 0.8)
  fan.head.position.set(quake * 0.35, quake * 0.5, 0)
  // An eye gathers light for about a twenty-fifth of a second. A humming head samples it at the pitch of the hum.
  petals.update(dt, t, m)
  fan.rotor.set(m.turn, m.speed, 1 / 25, petals, 1 + 0.3 * swell)
  for (let i = 0; i < 4; i++) {
    keyTravel[i].target = m.key === i ? 1 : grip === 'key' && gripKey === i ? 1.12 : over === fan.keyMeshes[i] ? 0.1 : 0
    const k = keyTravel[i].step(dt)
    fan.keys[i].rotation.x = 0.19 * k
    fan.keys[i].position.y = 0.0125 - 0.0032 * k
  }
  const tug = grip === 'knob' ? clamp((p.at.y - pullFrom) * 7, -1, 1) : 0
  if (grip === 'knob' && !pulled && Math.abs(tug) > 0.55 && tug > 0 !== m.swinging) { pulled = true; machine.knob(tug > 0); knobTravel.kick(tug > 0 ? 16 : -16) }
  knobTravel.target = (m.swinging ? 1 : 0) + (pulled ? 0 : tug * 0.35)
  fan.knob.position.y = 0.004 + clamp(knobTravel.step(dt), -0.1, 1.2) * 0.011
  fan.knob.rotation.y = knobTravel.value * 0.3

  arm.step(dt, grip === 'key' ? fan.keyMeshes[gripKey] : grip === 'knob' ? fan.knobCap : grip === 'none' ? shown ?? over ?? null : null, grip === 'key' || grip === 'knob')

  // --- a long note. Whatever hangs in the air stops there, and the curtains breathe slowly with you.
  const long = petals.held
  machine.held(long)
  breath = long > 0.01 ? breath + dt : 0
  swell = long * (0.5 - 0.5 * Math.cos(breath * 1.5))
  air.breath = swell * 1.5
  const turning = smooth(Math.abs(m.yawSpeed), 0.03, 0.12)
  still = long * (1 - turning)

  // --- everything it blows
  for (const c of place.curtains) c.step(dt, air)
  if (open > 0.05 && still < 0.5) strips.part(camera.position, hub, open * (1 - 2 * still))
  strips.step(dt * clamp(1 - 1.03 * still), air)
  note.step(dt, air)
  veil.step(dt, air)
  dust.step(dt, air, still)
  machine.flap(strips.flutter)
  // Speaking into it blows back: the fluff on the wires flattens for as long as the vowel lasts.
  uWind.value = damp(uWind.value, air.power * 1.4 * (1 - 0.65 * m.voice * near), 14, dt)
  // --- the table. At speed three the motor gets into the wood, and whatever stands there shivers and creeps.
  const loud = smooth(Math.abs(m.speed), 13.6, 16.3) * (reducedMotion ? 0.25 : 1)
  stir.clock *= Math.exp(-dt * 4.2); stir.glass *= Math.exp(-dt * 2.4)
  const rung = stir.clock > 0.05 ? stir.clock * (reducedMotion ? 0.3 : 1) : 0
  creep = clamp(creep + loud * dt * 0.012 * drift(t * 0.21, 71), -0.16, 0.16)
  place.clock.position.set(clockAt.x + (wander(t * 23, 72) * 0.0009 * loud), clockAt.y + Math.max(0, wander(t * 27, 73)) * 0.0012 * loud + rung * 0.0012 * Math.abs(Math.sin(t * 70)), clockAt.z + wander(t * 25, 74) * 0.0009 * loud)
  place.clock.rotation.set(0, 0.95 + creep + rung * 0.05 * Math.sin(t * 61), wander(t * 21, 75) * 0.019 * loud + rung * 0.045 * Math.sin(t * 74))
  cup.root.position.set(note.centre.x + wander(t * 26, 76) * 0.0008 * loud, note.centre.y, note.centre.z + wander(t * 22, 77) * 0.0008 * loud)
  cup.root.rotation.z = Math.sin(t * 38) * 0.02 * stir.glass * stir.glass
  if (loud > 0.05) {
    // Air gets under the free end and holds it up a finger's width, where it chatters. Any higher and the wind would have the whole sheet.
    const c = note.cloth.p, up = c[c.length - 2] - note.centre.y
    note.cloth.shove(loose, push.set(0, loud * clamp(0.17 + (0.007 + 0.015 * Math.abs(wander(t * 5, 79)) - up) * 9 + 0.12 * wander(t * 23, 78), 0, 0.5), 0), 0.09)
  }
  // The water takes the pitch of whoever is singing, you or the fan, and a tap makes one ring after another.
  const ringing = Math.max(petals.mine, stir.glass * 0.9)
  cup.song.value = damp(cup.song.value, ringing, ringing > cup.song.value ? 25 : 5, dt)
  cup.rings.value = damp(cup.rings.value, petals.mine > 0.1 ? 1 + petals.open * 0.62 : 2.4, 8, dt)
  cup.buzz.value = 0.012 + air.power * 0.05 + loud * 0.09 + Math.abs(m.shake) * 14
  place.towel.step(dt, air)
  // Even the clock waits.
  hours += dt * (1 - long)
  place.tick(hours)
  const at = place.art.mesh.getWorldPosition(v3)
  const q = wind(air, at.x, at.y, at.z, v3)
  place.art.step(dt, 0.35 * air.power + q.length() * 1.6, drift(t * 5.2, 40))

  // --- the mains sags while the fan has something to say, and the whole street sags with it
  const level = Math.pow(m.mains, 1.7)
  place.key.intensity = base.key * level
  place.bounce.intensity = base.bounce * level
  place.keyPower.value = base.key * level

  // --- your face
  if (p.wheel) settled = clamp(settled - p.wheel * 0.11, -0.28, 1)
  const held = grip === 'face' || p.keys.has('Space')
  lean.target = held ? 1 : settled
  lean.step(dt)
  const k = lean.value < 0 ? lean.value : smooth(lean.value)
  const singing = petals.mine > 0.25 && m.voice > 0.1, wide = smooth(near, 0.3, 0.75)
  open = damp(open, singing ? wide : 0, singing ? 3 : 4 - 3.1 * wide, dt)
  // A fan that has turned shows the flower from the side, so the open view goes most of the way round with it.
  const round = m.yaw * 0.65
  face.eye.copy(OPEN.eye).applyAxisAngle(UP, round); face.target.copy(OPEN.target).applyAxisAngle(UP, round)
  h.eye.lerpVectors(REST.eye, face.eye.lerpVectors(NEAR.eye, face.eye, open), k)
  h.target.lerpVectors(REST.target, face.target.lerpVectors(NEAR.target, face.target, open), k)
  face.aside.copy(face.eye).sub(NEAR.eye).multiplyScalar(clamp(k))
  h.fov = REST.fov + (NEAR.fov + (OPEN.fov - NEAR.fov) * open - REST.fov) * k
  // Close up, the pointer slides your face across the wires instead of turning your head.
  h.yaw = 0.36 - 0.2 * near; h.pitch = (0.24 - 0.12 * near) * (0.5 + 0.5 * smooth(p.at.y, -0.2, 0.15)); h.lean = 0.035 + 0.02 * near
  // A finger that has gone is not looking anywhere, so on glass the view comes home to the fan after every touch.
  const looks = coarse && p.type === 'touch' ? (grip === 'face' ? 0.8 : 0) : Math.max(near, roam())
  h.follow = damp(h.follow, sings && held ? 0.45 : looks, 7, dt)
  if (sings) machine.sing(held && began, clamp(0.5 + p.at.y * 0.62), clamp(0.5 + p.at.x * 0.75))
  // The chest is on the bed and the jaw is on the wires: loud vowels shake the picture a very little.
  const buzz = m.voice * near * (reducedMotion ? 0 : 1)
  if (buzz > 0.02) h.nudge(drift(t * 31, 61) * 0.012 * buzz, drift(t * 29, 62) * 0.012 * buzz, 0)

  if (st.frame % 3 === 0 && began && grip === 'none') { over = p.type === 'touch' ? undefined : under(); st.canvas.style.cursor = over ? 'pointer' : '' }
}, 10)

st.tick((dt, t) => {
  const cam = camera.position
  cup.look(cam)
  // Only the eye steps back for the view. The mouth stays at the wires, or the voice and the spit would thin out with it.
  const back = Math.min(Math.max(0, face.aside.z), Math.max(0, cam.z - NEAR.eye.z))
  machine.mouth({ x: cam.x - face.aside.x - hub.x, y: cam.y - 0.055 - hub.y, z: cam.z - back - hub.z })
  fan.head.updateWorldMatrix(true, false)
  headInverse.copy(fan.head.matrixWorld).invert()
  const u = fan.rotor.u
  u.key.value.copy(place.lampWorld).applyMatrix4(headInverse).normalize()
  shadowColor.copy(place.keyColor.value).multiplyScalar(place.keyPower.value / place.lampWorld.distanceToSquared(hub))
  u.keyColor.value.copy(shadowColor)
  lamp.color.value.copy(shadowColor)
  lamp.dir.value.copy(place.lampWorld).sub(hub).normalize()
  lamp.view.value.copy(lamp.dir.value).transformDirection(camera.matrixWorldInverse)
  u.front.value.set(0.03, 0.036, 0.05); u.back.value.set(0.035, 0.05, 0.07)
  camera.updateMatrixWorld()
  // Your hair blows out of your eyes for as long as you sing.
  fringe = damp(fringe, petals.mine > 0.3 ? 0 : 1, petals.mine > 0.3 ? 9 : 2.6, dt)
  locks.step(dt, air, fringe)
  // The face in the fan's own frame: where spit lands.
  mouth.set(cam.x - face.aside.x, cam.y - 0.045, cam.z - back).applyMatrix4(headInverse)
  if (mouth.z < 0.3 && mouth.z > 0 && m.voice > 0.25) drops.spray(dt, mouth.x, mouth.y, (m.voice - 0.2) * smooth(mouth.z, 0.3, 0.12))
  drops.step(dt, air.power, t)
  const d = cam.distanceTo(hub)
  fluff.visible = d < 0.75
  const close = smooth(d, 0.5, 0.2)
  strips.show(cam, camera.fov)
  // The petals stand seven centimetres behind the wires. The eye goes most of the way to them, slowly enough to be felt, and the spit still reads.
  pull = damp(pull, petals.mine, petals.mine > pull ? 8 : 5.5, dt)
  glass.set(st, headInverse, Math.max(0.09, d - 0.06 - 0.012 * close + 0.05 * pull * close), remap(d, 0.18, 1.1, 8.5, 17), Math.max(smooth(Math.abs(m.speed), 6, 1.5), close * 0.75, pull))
}, 96)

place.curtains.forEach((c) => c.settle(3, air))
veil.settle(2, air)
place.towel.settle(2.5, air)
strips.list.forEach((r) => r.cloth.settle(1.5, air))
const ui = title(st, { name: 'talking into the fan', line: 'lean in and say aaaaaa', enter: 'switch it on', note: 'wear headphones and allow the microphone. your voice never leaves this page.' })
// Only the scripted browser that takes the pictures gets handles. Players do not.
if (import.meta.env.DEV && navigator.webdriver) (window as any).__test = {
  get now() { return { grip, lean: lean.value, began } },
  machine, petals, m, fan, air, h, st, choose, thing, cup, note, place, strips,
  lean: (v: number) => { settled = v }, sings: (v: boolean) => { sings = v },
  point: (i: number) => { shown = i < 0 ? undefined : i > 3 ? fan.knobCap : fan.keyMeshes[i] },
}
// Your finger is already on the switch.
shown = fan.keyMeshes[2]
await st.ready()
await ui.begun

// The click that lets you in is the click of the key.
began = true
audio.room({ seconds: 0.42, damp: 0.75, early: 0.35, level: 0.7 })
nightSounds()
grip = 'key'; gripKey = 2
choose(2)
const beat = story(st)
beat.wait(0.28).then(() => { grip = 'none'; shown = undefined })
machine.listen().then((mic) => {
  // Answered late, after the hold had already begun to sing: their own voice is better.
  if (mic === 'on') { sings = false; machine.sing(false, 0.4, 0) }
  if (mic === 'refused') { sings = true; ui.say('no microphone. hold anywhere and it sings for you.', 6) }
})
machine.unplugged = () => { sings = true; ui.say('the microphone went away. hold anywhere and it sings for you.', 6) }

// The few things a person may need to be told, once each, and only if it comes to that.
let waited = 0, quiet = 0, unanswered = 0, silent = 0, told = false, warned = false, showing = false, asked = false, spoke = false
st.tick((dt) => {
  if (m.voice > 0.3 && !sings && !spoke) { spoke = true; if (asked) ui.say('') }
  if (lean.value > 0.6) {
    // Done is done: nobody needs to read what they are already doing.
    if (showing) { showing = false; ui.say('') }
    told = true
    if (machine.mic === 'on' && !sings) { quiet += dt; if (!spoke) silent += dt }
    // The browser is still asking, and nobody has answered it.
    else if (machine.mic === 'unasked' && !sings && (unanswered += dt) > 3) { sings = true; ui.say('or just hold, and it sings for you.', 5) }
  } else if (!told) waited += dt
  if (!told && waited > 6) { told = showing = true; ui.say(coarse ? 'press and hold to lean in' : 'hold to lean in', 5) }
  if (!sings && quiet > 9 && machine.heard < 0.0015) { sings = true; ui.say('nothing is coming from the microphone. hold and it sings for you.', 6) }
  else if (!sings && !asked && silent > 2.5) { asked = true; ui.say('say aaaaaa', 4) }
  // A working microphone and a quiet person: somebody is asleep next door.
  else if (!sings && !spoke && silent > 11) { sings = true; ui.say('or just hold, and it sings for you.', 5) }
  if (!warned && m.caught > 0) { warned = true; ui.say('that howl is your speakers. headphones stop it.', 6) }
}, 50)
