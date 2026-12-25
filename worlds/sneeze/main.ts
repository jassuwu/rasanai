import * as THREE from 'three/webgpu'
import { lightShadowMatrix, shadow, texture } from 'three/tsl'
import { RectAreaLightTexturesLib } from 'three/addons/lights/RectAreaLightTexturesLib.js'
import { hdri } from '@core/assets'
import { audio } from '@core/audio'
import { head } from '@core/camera'
import { clamp, damp, drift, lerp, smooth, spring, story } from '@core/feel'
import { pointer } from '@core/pointer'
import { reducedMotion, stage, type Buffers } from '@core/stage'
import { title } from '@core/title'
import { air, FRONT } from './air.ts'
import { wallClock } from './clock.ts'
import { eyes, look, rested } from './eyes.ts'
import { fall } from './fall.ts'
import { hands } from './hands.ts'
import { lamps } from './lamps.ts'
import { lap } from './lap.ts'
import { lastPage } from './last.ts'
import { motes } from './motes.ts'
import { track } from './motion.ts'
import { nose, type Loss } from './nose.ts'
import { own } from './own.ts'
import { paper } from './paper.ts'
import { PHONE, phone } from './phone.ts'
import { pigeon } from './pigeon.ts'
import { readers } from './readers.ts'
import { room, TABLE_Y, WINDOW_ROW } from './room.ts'
import { sound } from './sound.ts'
import { beam, SUN, sun, sunAt, sunlight } from './sun.ts'

THREE.RectAreaLightNode.setLTC(RectAreaLightTexturesLib.init() as any)

let buffers!: Buffers
const st = await stage({
  slug: 'sneeze', fov: 50, dof: true, far: 60,
  gi: { intensity: 6, radius: 5, thickness: 0.6 },
  look: { shadows: '#7a8084', exposure: 1.02, contrast: 1.14, focus: 2.2, focusRange: 9, bokeh: 0.8, bloom: 0.2, bloomThreshold: 1.6, vignette: 0.34, grain: 0.04 },
  hdr: (c, g) => { buffers = g; return look(c) },
})
const { scene, camera } = st
const p = pointer(st)
const EYE = new THREE.Vector3(-0.56, 1.21, 0.2), FACE = new THREE.Vector3(-0.17, 0.72, -3)
const h = head(st, p, { eye: EYE.clone(), target: FACE.clone(), yaw: 0.62, pitch: 0.36, lean: 0.035 })

scene.environment = await hdri('school_hall')
scene.environmentIntensity = 0.1
const place = await room(scene)
const light = sunlight(scene)
// The shaft wants the same map the sun shades with, and that map is only made on the first frame.
const blank = new THREE.DepthTexture(1, 1); blank.compareFunction = THREE.LessEqualCompare
const tap: any = texture(blank)
const shade: any = shadow(light)
const make = shade.setupRenderTarget
shade.setupRenderTarget = function (this: any, ...a: any[]) { const r = make.apply(this, a); tap.value = r.depthTexture; return r }
;(light.shadow as any).shadowNode = shade
beam(scene, buffers, { node: tap, matrix: lightShadowMatrix(light) })

const day = new THREE.RectAreaLight('#ffdcb0', 1.05, 13, 2.6)
day.position.set(WINDOW_ROW, 4.3, -5.8); day.lookAt(-2, 1.5, -5.8)
scene.add(day)

const lit = lamps(scene, place.brass)
const clock = wallClock(scene, place.brass, place.dark)
const book = own(scene)
const dust = motes(scene, st.renderer)
const sheets = paper(scene, st.renderer)
const falling = fall(scene, place.lib, { mesh: place.wallBooks, books: place.books }, { group: place.loose, books: place.looseBooks })
const bird = pigeon(scene)
const cell = phone(scene)
const crowd = await readers(scene)
const mine = await hands(scene)
const knees = lap(scene)
const last = lastPage(scene, crowd.cast[0].p, EYE)
const snd = sound()
const n = nose((Math.random() * 1e9) | 0)
// Everything here runs on the world's own clock, so that a test can stop it, or run a minute of it in one frame.
let now = 0
const beats = new Set<() => void>()
const s = story({ get time() { return now }, tick: (f: any) => { const g = () => f(0, now); beats.add(g); return () => beats.delete(g) } })

// ------------------------------------------------------------------ the face
const blink = { k: 0, next: 3, at: -1, slow: 1 }
const lid = spring(0, 5, 0.1), nz = spring(0, 6, 0.35), side = spring(0, 9, 0.55), wrinkle = spring(0, 7, 0.2), tip = spring(0, 2.1, 0.22), wetness = { v: 0, slide: 0 }
const shove = spring(0, 3.2, 0.3)
/** all of you going over the table: 1 is as far as a back bends */
const bow = spring(0, 6)
let slid = 0
// what stays behind after each time it went away: nothing says so, everything shows it a little
let near = 0, hitch = 0, idle = 0, alone = 0, wait = 7, eager = false, before = false, slack = 0, wasHeld = false, empty = false
let lightIn = 0, stare = 0, pulse = 0, churn = 0, clamped = 0, nextTwitch = 5, haze = 0, face = 1, rest = 0
const fwd = new THREE.Vector3(), q = new THREE.Quaternion(), sv = new THREE.Vector3(), tmp = new THREE.Vector3()
const calm = reducedMotion ? 0.35 : 1
const gape = spring(0, 1.4, 0)
const doBlink = (slow = 1) => { blink.at = 0; blink.slow = slow; blink.next = Math.max(blink.next, 2.6) }

let bothered = 0
// Where the eyes go by themselves. Softly on a wide screen, and all the way when the picture is too narrow for everybody.
const aside = { on: 0, k: 0, x: 0, y: 0, close: 0, near: 0, no: 0 }
const glance = (x: number, y: number, seconds: number, close = 0) => {
  const no = ++aside.no; aside.x = x; aside.y = y; aside.close = close; aside.on = 1
  s.wait(seconds).then(() => { if (aside.no === no) { aside.on = 0; aside.close = 0 } })
}
/** The same for something at a place in the room. */
const toward = (p: { x: number; y: number; z: number }, seconds: number, close = 0, much = 1) => {
  const far = 3.2 / Math.max(0.5, EYE.z - p.z), k = (tall() ? 1 : 0.55) * much
  glance((EYE.x + (p.x - EYE.x) * far - FACE.x) * k, (EYE.y + (p.y - EYE.y) * far - FACE.y - (tall() ? 0.25 : 0.1)) * k, seconds, close)
}
n.on.press = () => { snd.lips(); shove.kick(-0.35); if (!n.climbing) tip.kick(0.6 * calm) }
n.on.sniff = () => { snd.sniff(); nz.kick(5); wrinkle.kick(6); side.kick(Math.random() < 0.5 ? 4 : -4) }
n.on.gasp = (_i, force, mine) => {
  // each catch of the chest throws the head back a little further, and it does not quite come down again
  tip.kick(0.32 * force * calm); shove.kick(-0.5 * force * calm); nz.kick(1.6 * force); if (mine) wrinkle.kick(3)
}
const speakers = () => crowd.mouths
n.on.loss = (kind: Loss, peak: number) => {
  if (peak > 0) alone = 0
  bothered = 0
  if (peak < 0) return // it was only pretending
  blink.next = 3.2 // whatever happens now has to be seen
  const m = speakers()
  const who = n.losses % 2
  crowd.react(kind, who)
  // held upright, the picture is too narrow for both of them, so the eyes go to whoever it was
  if (tall() && (kind === 'phone' || kind === 'shush' || (kind === 'bless' && who === 1))) glance(m[1].x + 0.35 - FACE.x, 0.2, kind === 'phone' ? 3.4 : 2.8)
  if (kind === 'fade') { s.wait(0.55).then(() => doBlink(1.5)); s.wait(1.5).then(() => { doBlink(1); if (Math.random() < 0.55) snd.sniff() }); if (peak > 0.8 && Math.random() < 0.4) snd.voice('sigh', m[0], 0.55, 2.2) }
  if (kind === 'bless') { snd.blessing(crowd.women[who] ? 0 : 1, m[who], { gain: 0.95 }); doBlink(1) }
  if (kind === 'phone') { cell.ring(); snd.phone(PHONE, 2); snd.thump(PHONE, 0.35, 1.78); s.wait(0.6).then(() => doBlink(0.9)) }
  if (kind === 'cough') { snd.cough(); puff(); shove.kick(2.6 * calm); tip.kick(-1.6 * calm); doBlink(0.7); s.wait(0.22).then(() => { shove.kick(1.5 * calm); doBlink(0.7) }) }
  if (kind === 'shush') { snd.shush(m[1], 0.55); s.wait(0.5).then(() => doBlink(1)) }
  if (kind === 'yawn') {
    snd.yawn(m[0], 0.86, 0.5)
    // it takes a moment to catch
    s.wait(2.1).then(() => { gape.target = 1; snd.yawn(undefined, 1.12) }); s.wait(2.6).then(() => { clamped = 0.88 })
    s.wait(3.9).then(() => { gape.target = 0; clamped = 0; wetness.v = Math.max(wetness.v, 0.75) }); s.wait(4.2).then(() => snd.yawn(m[1], 1.45))
  }
  if ((kind === 'bless' || kind === 'shush') && Math.random() < 0.5) snd.voice('throat', m[4], 0.6, 2.6)
  if (n.due) s.wait(kind === 'yawn' ? 6.2 : 3.1).then(theRealOne)
}
/** The breath of a cough: enough for whatever lies loose in front of you, and no more. */
function puff() {
  air.from.value.copy(camera.position).add(tmp.set(0, -0.1, -0.1)); air.dir.value.set(0.12, -0.35, -1).normalize()
  air.since.value = 0; air.power.value = 1.9; sheets.stir()
}
clock.onTick = (i) => snd.tick(i, clock.root.position)
crowd.onPage = (at) => snd.page(at, 0.5)
// forty books landing at once are not forty times as loud
let pile = 0
falling.onHit = (at, g) => { snd.thump(at, g * 0.36 / (1 + pile * 0.6)); pile++ }
falling.onCreak = (k) => snd.creak(place.loose.position, k)

// ------------------------------------------------------------------ the one that comes
let storming = 0, sneezing = 0, veil = 0, mute = 0, blast = 99, forced: { p: number; air: number; flow: number; jolt: number } | null = null
/** Seconds after it: the air has all gone out, everything it lifted hangs there, and then it remembers its weight. */
const HANG = [0.3, 1.85]
/** the next window along */
const NEXT = { x: 5, y: 5, z: -12.05 }
/** where most of the paper is */
const ALOFT = new THREE.Vector3(-0.9, 2.9, -3.4)
const hang = () => (blast > 3 ? 1 : 1 - 0.93 * smooth(blast, HANG[0] - 0.08, HANG[0] + 0.12) * smooth(blast, HANG[1] + 0.5, HANG[1]))
const gust = spring(0, 3.6, 0.35)
async function theRealOne() {
  if (n.taken) return
  try { await itself() } finally {
    // whatever happened in there, the next breath has to be possible
    forced = null; mute = clamped = sneezing = 0; bow.target = 0; tip.hz = 2.1; n.forget(); empty = false; n.taken = false; wait = 16
  }
  // back to their books, one of them with a page on his head
  await s.wait(13); crowd.react('calm'); storming = 0
}
async function itself() {
  // everything is ordinary again. that is what makes it possible.
  n.taken = true; n.climbing = false
  const f = (forced = { p: 0.02, air: 0.25, flow: 0, jolt: 0 })
  nz.kick(4); await s.wait(0.42)
  f.jolt = 0.8; f.flow = 0.75; n.on.gasp(1, 0.8, false)
  await s.over(0.34, (k) => { f.p = 0.1 + k * 0.45; f.air = 0.25 + k * 0.35; f.jolt = 0.8 * (1 - k) }, (k) => k)
  f.flow = 0.06; await s.wait(0.2)
  f.jolt = 1; f.flow = 1; n.on.gasp(2, 1.3, false); tip.kick(0.9 * calm)
  await s.over(0.46, (k) => { f.p = 0.55 + k * 0.45; f.air = 0.6 + k * 0.4; f.jolt = 1 - k * 0.6 }, (k) => 1 - (1 - k) * (1 - k))
  // the smallest silence in the whole thing
  f.flow = 0; mute = 1; clamped = 0.97
  // the head is as far back as it goes, and for a moment nothing happens at all
  tip.target = 1.22; await s.wait(0.46)
  // and then everything in one frame: eyes wide, head thrown down, the picture a hand's breadth further in
  // it takes the heavy lids, the water and the pressure with it: the room has not been this clear all day
  empty = true; near = 0; wetness.v = Math.min(wetness.v, 0.3)
  sneezing = 1; clamped = 0; face = 0; lid.set(0); blink.at = -1; blink.k = 0; blink.next = 7.4; blast = 0; gust.kick(26 * calm)
  snd.sneeze(); f.flow = -1; f.p = 0; f.air = 0.1
  tip.target = 0; tip.hz = 6; tip.kick(-9 * calm); shove.kick(5.2 * calm); h.shake(0.95 * calm)
  bow.hz = 4.6; bow.bounce = 0; bow.target = 1; bow.kick(17)
  snd.scrape(0.5, 0.3, 0.07); slid = 1
  s.wait(0.3).then(() => { bow.hz = 1.15; bow.bounce = 0.12; bow.target = 0; snd.scrape(0.16, 0.16, 0.1) })
  s.wait(1.6).then(() => { tip.hz = 2.1 })
  air.from.value.copy(camera.position).add(tmp.set(0, -0.1, -0.12))
  air.dir.value.set(0.08, 0.1, -1).normalize()
  // the wind changes with the hour, and at some hours most of the paper went the other way
  air.time.value = 2.4
  air.since.value = 0; air.power.value = 15; churn = 1.5; storming = 1; haze = 0.2
  last.off(); bird.home(); crowd.guard(0); sheets.go(); snd.storm(18, HANG[1]); if (sun.open.value < 1) snd.blind(NEXT)
  lit.blast(air.from.value, air.dir.value, 2.5, FRONT); falling.blast(air.from.value, FRONT)
  s.wait(0.08).then(() => crowd.react('big'))
  lit.power.value = 0.25; s.wait(0.5).then(() => { lit.power.value = 0.9 }); s.wait(0.62).then(() => { lit.power.value = 0.45 }); s.wait(1.05).then(() => { lit.power.value = 1 })
  await s.wait(0.2)
  f.flow = -0.3; mute = 0.94
  await s.wait(0.5)
  f.flow = 0; forced = null
  await s.until(() => blast > HANG[1])
  mute = 0; crowd.watch(ALOFT, 2)
  // the only one here who did not come to read
  s.wait(2.3).then(() => { bird.leave(); snd.wings(() => bird.root.position); crowd.watch(bird.root.position, 3); crowd.over(1.5) })
  await s.until(() => falling.tilt.mode === 'think', 7)
  s.wait(0.5).then(() => { bird.land(); snd.wings(() => bird.root.position, 13) })
  await s.wait(2.0); falling.onCreak(0.2)
  await s.wait(2.3); falling.onCreak(0.4)
  await s.wait(1.15); falling.letGo()
  await s.until(() => falling.tilt.mode === 'down', 6)
  crowd.guard(1)
  // nobody says anything for exactly as long as it takes to be sure it is over
  last.fall()
  // one blink now, and then none until it has been seen lying there
  doBlink(1); blink.next = 10; s.wait(2.6).then(() => glance(tall() ? 0.8 : 0.16, 0.2, 6.6, 0.3))
  await s.until(() => last.landed, 7)
  snd.page(speakers()[0], 0.35, true)
  crowd.capped()
  // The room answers one at a time. He is the only one who does not know why it takes them so long.
  const m = speakers()
  // whenever the eyes go to somebody else they blink on the way, and never while there is something to see
  const next = (p: { x: number; y: number; z: number }, seconds: number, close: number, much: number) => { doBlink(0.8); blink.next = 9; toward(p, seconds, close, much) }
  blink.next = 9
  await s.wait(1.9); crowd.guard(0.6); snd.page(m[1], 0.22)
  // whoever wants to breathe again already may, and the room goes on without them
  eager = false
  const pause = async (t: number) => { if (!eager) await s.until(() => eager, t); return eager }
  if (!(await pause(1.6))) {
    next(tall() ? m[1] : { x: -0.75, y: 1.15, z: -3.4 }, 2.6, 0.55, 1); crowd.does(5, 'hide')
    if (!(await pause(2.7))) {
      next(m[3], 4.8, 1.25, tall() ? 1 : 1.65); await pause(0.9); crowd.does(3, 'mouths')
      if (!(await pause(3.6))) {
        next(bird.root.position, 3.6, 0.2, tall() ? 0.7 : 0.35); await pause(1.3); bird.shake(); snd.ruffle(bird.root.position)
        if (!(await pause(2.1))) { next(m[0], 3.4, 0.45, 1); await pause(0.7) }
      }
    }
  }
  if (eager) { aside.no++; aside.on = aside.close = 0 }
  crowd.does(0, 'bless'); snd.blessing(crowd.women[0] ? 0 : 1, m[0], { gain: 1.2 })
  after(m)
}
/** By now the next one may begin whenever it likes, and what is left of this goes on around it. */
async function after(m: { x: number; y: number; z: number }[]) {
  await s.wait(1.5); crowd.guard(1); snd.voice('laugh', m[1], 0.75)
  await s.wait(2.6); snd.blessing(2, m[2], { gain: 0.9 })
  await s.wait(1.9); snd.blessing(3, m[4], { gain: 0.85 })
  await s.wait(1.6); snd.voice('throat', m[2], 0.7); crowd.guard(0)
  // held upright, she is just outside the picture, and she is worth it
  if (tall() && !n.climbing) { await s.wait(0.5); toward(m[1], 3.2, 0.3) }
}
falling.onCrash = (at) => {
  snd.crash(at); h.shake(0.38 * calm); haze = Math.min(0.35, haze + 0.15); churn = Math.max(churn, 0.75)
  air.from.value.copy(at).setY(0.1); air.dir.value.set(0, 0.6, 1).normalize(); air.since.value = 0; air.power.value = 5
}

// ------------------------------------------------------------------ every frame
const tall = () => innerWidth / innerHeight < 0.8
function frameUp() {
  const up = tall()
  h.fov = up ? 66 : 50
  FACE.set(up ? -0.3 : -0.17, up ? 0.8 : 0.72, -3)
}
frameUp(); st.resize(frameUp)

function sim(dt: number) {
  now += dt
  const t = now
  for (const f of [...beats]) f()
  const asked = began && (p.down || p.keys.has('Space') || press)
  if (asked && !before && n.taken && last.landed) eager = true
  before = asked
  // somebody who only watches still has a nose
  idle = asked || !began || n.taken || forced ? 0 : idle + dt
  if (idle > wait) { idle = 0; alone = 7 + Math.random() * 2; wait = 3 + Math.random() * 1.5 }
  alone = asked || n.taken ? 0 : Math.max(0, alone - dt)
  const held = asked || alone > 0
  if (p.touched && !p.down) rest += dt
  if (began) n.step(dt, held, clamp(lightIn * stare))
  blast += dt; pile = damp(pile, 0, 5, dt)
  const sd = dt * hang()
  gust.step(dt); gape.step(dt); bow.step(dt)
  if (blast < 1 && sun.open.value < 1) { sun.open.value = smooth(blast, 0.22, 0.5); place.blind(sun.open.value) }
  near = empty ? 0 : damp(near, n.near, 0.9, dt); hitch = damp(hitch, 0, 6, dt)
  const P = forced ? forced.p : n.p, A = forced ? forced.air : n.air, F = forced ? forced.flow : n.flow + hitch * 0.7, J = forced ? forced.jolt : Math.max(n.jolt, hitch)
  const pace = n.taken ? (forced ? lerp(1, 0.35, smooth(P, 0.5, 1)) : 1) : n.pace
  const rd = sd * pace

  // --- the sun in the eyes
  fwd.set(0, 0, -1).applyQuaternion(camera.quaternion)
  stare = damp(stare, smooth(fwd.dot(SUN), 0.72, 0.985), 6, dt)
  sun.swell.value = Math.max(near * 0.15, smooth(P, 0.35, 0.97) * (0.34 + stare * 0.2))
  lightIn = damp(lightIn, sunAt(camera.position), 8, dt)
  sun.power.value = 26 * (1 + smooth(P, 0.5, 1) * 0.35 + near * 0.2)

  // --- head: chin up, chest full, drawn toward the window
  const lift = smooth(P, 0.06, 0.98)
  // the neck gives way the moment the breath is let go, whatever the nose decides later
  if (wasHeld && !held && n.climbing && !n.taken) tip.kick(-1.3 * calm * smooth(P, 0, 0.3))
  wasHeld = held; slack = damp(slack, held || forced ? 0 : 1, 16, dt)
  if (!sneezing) tip.target = Math.max(lift * (1 - slack * 0.55), held && !n.taken ? 0.07 : 0) + gape.value * 0.55
  tip.step(dt); shove.step(dt)
  const back = tip.value * calm
  h.eye.set(EYE.x + lift * 0.02, EYE.y + A * 0.035 + lift * 0.04 - Math.max(0, shove.value) * 0.1, EYE.z + lift * 0.07 + (A - 0.2) * 0.02 - Math.max(0, shove.value) * 0.2)
  aside.k = damp(aside.k, aside.on, 4.5, dt)
  at.x = damp(at.x, aside.x, 5, dt); at.y = damp(at.y, aside.y, 5, dt); aside.near = damp(aside.near, aside.close, 3, dt)
  h.target.copy(FACE); h.target.x += at.x * aside.k; h.target.y += at.y * aside.k
  h.roll = back * -0.035 + drift(t * 0.6, 5) * 0.01 * lift
  h.fov = (tall() ? 66 : 50) - lift * 3.5 + gape.value * 5 * calm + gust.value * 9 - aside.near * 24
  h.sway = 1 + lift * 1.4
  h.follow = 1 - lift * 0.25

  // --- lids
  if (blink.at < 0) { blink.next -= dt; if (blink.next < 0 && P < 0.5) { doBlink(1); blink.next = 2.2 + Math.random() * 4.5; if (Math.random() < 0.15) blink.next = 0.28 } }
  if (blink.at >= 0) { blink.at += dt / blink.slow; const k = blink.at; blink.k = k < 0.085 ? smooth(k, 0, 0.085) : 1 - smooth(k, 0.11, 0.33); if (k > 0.34) { blink.at = -1; blink.k = 0 } }
  const dazzle = lightIn * stare * 0.34
  const squint = forced || n.climbing || n.p > 0.05 ? smooth(P, 0.12, 0.95) * 0.86 : 0
  lid.target = clamp(Math.max(squint, dazzle, near * 0.27) + J * 0.05 * lift); lid.step(dt)
  const shut = Math.max(blink.k, clamped)
  face = damp(face, shut, clamped ? 26 : blink.at >= 0 ? 60 : 13, dt)
  const slit = clamp(lid.value)
  eyes.upper.value = Math.max(slit * 0.93, face)
  eyes.lower.value = Math.max(Math.pow(slit, 1.5) * 0.86, face * 0.98)
  eyes.tremble.value = smooth(P, 0.55, 0.97) * calm
  // --- water
  wetness.v = clamp(wetness.v + (smooth(P, 0.45, 1) * 0.42 + lightIn * stare * 0.05 + near * 0.05 - wetness.v * (0.09 + (blink.at >= 0 ? 1.4 : 0))) * dt)
  wetness.slide += dt * (0.02 + wetness.v * 0.12)
  eyes.wet.value = wetness.v; eyes.slide.value = wetness.slide
  // --- nose
  nextTwitch -= rd
  if (nextTwitch < 0 && !n.climbing) { 
    nextTwitch = (3 + Math.random() * 6 - n.tickle * 2) * (1 - near * 0.6); side.kick((Math.random() < 0.5 ? -1 : 1) * (2 + n.tickle * 4 + near * 3)); nz.kick(1 + n.tickle * 2.5 + near * 2)
    // by now the chest does it without being asked
    if (near > 0.3 && !n.taken && Math.random() < 0.35 + near * 0.6) { hitch = 0.35 + near * 0.5; tip.kick(0.45 * near * calm); shove.kick(-0.4 * near * calm) }
  }
  const quiver = drift(t * 17, 12) * smooth(P, 0.4, 0.95)
  nz.target = lift * 0.78 + 0.09 + n.tickle * 0.05; nz.step(dt); side.step(dt); wrinkle.target = smooth(P, 0.2, 0.9); wrinkle.step(dt)
  eyes.noseUp.value = nz.value + quiver * 0.05; eyes.noseSide.value = side.value * 0.5 + quiver * 0.1; eyes.scrunch.value = clamp(wrinkle.value); eyes.flare.value = clamp(F * 0.6 + lift * 0.7 + J * 0.4, 0, 1.6)
  // --- blood
  pulse = damp(pulse, 0, 7, dt)
  if (snd.beat < 0.03) pulse = 1
  eyes.push.value = smooth(P, 0.3, 1) * calm + 3.4 * Math.exp(-blast / 0.06) * calm; eyes.pulse.value = pulse * smooth(P, 0.4, 0.95) * calm
  eyes.sun.value = lightIn; eyes.stare.value = stare; eyes.time.value = t; eyes.aspect.value = camera.aspect
  eyes.sunView.value.copy(sv.copy(SUN).applyQuaternion(q.copy(camera.quaternion).invert()))

  rested()
  // --- the room, at whatever speed it is running
  air.since.value += sd
  // all that paper has swept the air on its way down
  const settled = storming ? smooth(blast, 9, 18) : 0
  // the dust is always there. it is wet eyes that make a wall of it
  sun.dust.value = damp(sun.dust.value, 0.6 - settled * 0.45 + 0.75 * smooth(P, 0.3, 1) + wetness.v * 0.4 + near * 0.16, 2.5, dt)
  if (storming || churn > 0.01) { churn = damp(churn, 0, churn > 0.5 ? 0.11 : 0.085, sd) }
  haze = damp(haze, 0, 0.14 + settled * 0.4, dt)
  sun.haze.value = damp(sun.haze.value, haze, 5, dt); sun.drift.value += rd * (1 + churn * 3); sun.frame.value = st.frame % 64
  air.churn.value = churn; air.time.value += rd
  air.nose.value.copy(camera.position).addScaledVector(fwd, 0.1); air.nose.value.y -= 0.07
  air.breath.value = F * 2.6
  // The page in front of the mouth is lifted by the air going in, and stays up as long as the chest does.
  const suck = clamp(F) * (1.1 + J)
  book.step(dt * lerp(1, 0.55, smooth(P, 0.7, 0.97)), suck - clamp(-F) * 0.7 + (air.since.value < 0.6 ? 9 : 0), smooth(P, 0.3, 0.95) * 0.5 + (air.since.value < 3 ? 1.2 : 0), smooth(P, 0.3, 0.92))
  if (book.slap > 0) snd.page({ x: -0.55, y: TABLE_Y, z: -0.45 }, clamp(book.slap / 7, 0.15, 1), true)
  clock.step(rd); lit.step(rd); dust.step(rd); sheets.step(sd); falling.step(sd); bird.step(rd); cell.step(sd); crowd.step(rd, sd, forced ? { p: P, climbing: true } : n, camera.position); last.step(rd)

  // --- the eye's own focus: the book, then nothing at all
  focus = damp(focus, lerp(p.touched ? lerp(1.5, 4, smooth(p.at.y, -0.6, 0.4)) : 2.2, 0.85, lift), 3, dt)
  veil = damp(veil, lift, 6, dt)
  st.look({ focus, focusRange: lerp(9, 3.4, veil), bokeh: lerp(0.8, 2.1, veil), bloom: lerp(0.2, 0.36, veil), exposure: 1.02 * lerp(1, 1.12, veil) * lerp(1, 0.86, sun.haze.value) * lerp(1, 1.7, clamp(bow.value)), warmth: lerp(near * 0.12, 0.35, veil), saturation: lerp(1.08, 1.16, veil), vignette: lerp(0.34 + near * 0.14, 0.6, veil) })
  snd.step(dt, { p: P, air: A, flow: F, jolt: J, pace, edge: n.edge, climbing: n.climbing || !!forced, near }, t, mute)
  if (storming && churn > 0.12 && Math.random() < dt * churn * 9) snd.rustle(Math.min(1, churn))
}
const at = { x: 0, y: 0 }
let frozen = false, press = false
st.tick((dt) => sim(frozen ? 0 : dt), 0)
let focus = 2.2, began = false
// The neck's own spring is slow and heavy. A gasp is not, so it goes on top.
const nod = new THREE.Quaternion(), ne = new THREE.Euler(0, 0, 0, 'YXZ')
st.tick(() => {
  const back = tip.value * calm
  // the back folds, the chin goes to the chest, and the chair goes the other way
  const over = bow.value * (reducedMotion ? 0.3 : 1)
  camera.position.y -= over * 0.2; camera.position.z += slid * 0.05 - over * 0.12
  knees.position.z = slid * 0.05
  ne.set(back * 0.27 - Math.max(-0.4, shove.value) * 0.42 - over * 0.98, -back * 0.24, drift(now * 23, 8) * 0.004 * eyes.tremble.value)
  camera.quaternion.multiply(nod.setFromEuler(ne))
}, 91)
st.tick((dt) => mine.step(dt, now, sneezing ? 0 : forced ? forced.p : n.p, camera, sneezing && air.since.value < 1.6 ? 1 : 0), 92)
st.tick(() => track(camera), 96)

const card = title(st, { name: 'a sneeze that won\'t come', line: 'hold to breathe in', enter: 'sit down and be quiet', note: 'voices: elevenlabs.io' })
if (import.meta.env.DEV) (window as any).__test = {
  n, eyes, sun, air, falling, last, st, h, p, sheets, crowd, bird, camera, hands: mine, forced: () => forced, now: () => ({ blast, haze, p: n.p, hang: hang() }), lose: (k: Loss) => { n.losses++; n.on.loss(k, 0.9, 1) },
  real: () => { n.hurry(); n.reset(); n.p = 0; theRealOne() },
  hurry: () => n.hurry(),
  freeze: (v: boolean) => { frozen = v }, press: (v: boolean) => { press = v },
  // The scripts in here wait on promises, which only move on when the loop lets go for a moment.
  run: async (seconds: number) => { for (let i = 0; i < seconds * 60 - 0.01; i++) { sim(1 / 60); for (let k = 0; k < 6; k++) await null } },
}
// The storm's pipelines are built behind the title, so that the first big one is not also the first big hitch.
sheets.mesh.count = sheets.mesh.instanceMatrix.count
const later = [last.mesh, ...crowd.leaves]
for (const m of later) m.visible = true
sheets.warm(); dust.step(0)
await st.ready()
for (const m of later) m.visible = false
sheets.mesh.count = sheets.calm
await card.begun
began = true; blink.next = 5
audio.level('voice', 1.15)
