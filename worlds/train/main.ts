import * as THREE from 'three/webgpu'
import { clamp, damp, drift, smooth } from '@core/feel'
import { join } from '@core/net'
import { pointer } from '@core/pointer'
import { coarse, fixedClock, stage } from '@core/stage'
import { title } from '@core/title'
import { air as makeAir, pixel } from './air.ts'
import { shutter } from './blur.ts'
import { openEye } from './eye.ts'
import { crowd } from './crowd.ts'
import { egrets } from './egrets.ts'
import { fence } from './fence.ts'
import { fluff } from './fluff.ts'
import { gaze } from './gaze.ts'
import { grass as makeGrass, wind as makeWind } from './grass.ts'
import { kaash } from './kaash.ts'
import { land } from './land.ts'
import { mine } from './mine.ts'
import { FENCE_Z } from './plan.ts'
import { riders as makeRiders, type Place } from './riders.ts'
import { sound as makeSound } from './sound.ts'
import { timetable } from './timetable.ts'
import { train as makeTrain } from './train.ts'
import { trees } from './trees.ts'
import { materialColor } from './tsl.ts'
import { waves as makeWaves } from './waves.ts'
import { waving } from './waving.ts'
import { signal, wires } from './wires.ts'

const NEAR = 0.06, FAR = 3400
const lens = shutter(NEAR, FAR)
const st = await stage({
  slug: 'train', fov: 42, near: NEAR, far: FAR, gi: false, hdr: lens.pass,
  look: { exposure: 1, contrast: 1.3, saturation: 1.18, warmth: 0.06, highlights: '#84807c', shadows: '#7b7f88', bloom: 0.34, bloomThreshold: 1.0, bloomRadius: 0.85, vignette: 0.04, grain: 0.03 },
})
const p = pointer(st)
const room = join('train')
const times = timetable(st, room)
const air = makeAir(st)
const wind = makeWind(st, air)
/** Shots, `?test` and `?gpu`: they get the hooks at the bottom and a shelf of their own, so no visitor meets a made up wave. */
const testing = fixedClock || ['test', 'gpu'].some((k) => new URLSearchParams(location.search).has(k))
const waves = makeWaves(testing, () => room.me)
const [, grass, posts, soundReady, stored] = await Promise.all([land(st.scene, air), makeGrass(st, air, wind, coarse ? 0.6 : 1), fence(st, air), makeSound(), waves.refresh()])
void stored
const sound = soundReady
const train = makeTrain(st, air)
const plumes = kaash(st, wind)
const seeds = fluff(st, air, plumes.heads, coarse ? 320 : 720)
wires(st, air)
const lights = signal(st, air)
const birds = egrets(st, air, coarse ? 12 : 19)
trees(st, wind)
await crowd(train)
const people = await makeRiders(st, train, coarse ? 5 : 8, [air.light, air.fill, air.front])
const eyes = gaze(st, p)
const wave = waving(st, p)
const own = await mine(st, air, wave)

const words = ['none', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve', 'thirteen']
/** Light only moves on for somebody who stays: each train they have watched is one step into the evening. */
let evening = 0, eveningWant = 0
let watched = 0
let begun = false
let boarded = NaN, asked = NaN, kept = NaN, told = NaN, counted = NaN, noticed = NaN, tooted = NaN
let answers = 0, lastAnswer = -100, letGo = -100, patience = 0
/** Who has answered and is still too far up the line to turn to. */
let waiting: Place | null = null
/** Which of them was looked at last. */
let seenWho = -1
let shown = { real: 0, mine: 0 }
let waved = false
/** The train whose last door waved goodbye. */
let goodbye = NaN
/** 0..1 while a face in the train is being looked at. */
let face = 0
let shade = 0, disc = 1
let frozen: number | null = null
let held: Place | null = null
const spot = new THREE.Vector3()
const tops = new THREE.Plane(new THREE.Vector3(0, 1, 0), -0.62)
const was = new THREE.Vector2(NaN, 0), going = new THREE.Vector2()

/** Their arm goes up at once. The head only turns when they are near enough to be a person. */
function look(place: Place) {
  const x = place.x + times.nose
  if (x < -34) return
  waiting = null
  if (x > (place.tail || place.full ? -5 : -17)) return
  held = place; seenWho = place.who
  eyes.take(() => {
    const at = place.x + times.nose
    // Whoever has the last door is watched until they are small.
    if (at <= (place.tail ? 66 : 2.5) && at > -60) return people.head(place, spot)
    // The first face after the driver may come soon. After that a while of only watching it go by.
    letGo = st.time; patience = place.kind === 'driver' ? 1.3 : 1.8; held = null
    return null
  })
}

st.tick((dt) => {
  times.step(dt)
  const { nose, since, after, number } = times
  air.nose.value = nose

  // --- who is aboard
  if (since > -26 && asked !== number) { asked = number; void waves.refresh() }
  if ((since > -13 || nose > -500) && boarded !== number) { boarded = number; people.board(number, waves.all); answers = 0; waiting = null; waved = false; shown = { real: 0, mine: 0 } }

  // --- waving, and being waved at
  const passing = nose > -170 && after < 0.6
  if (wave.amount > 0.35 && begun) {
    if (passing) waved = true
    const driver = people.driver
    if (tooted !== number && driver && nose > -200 && nose < -13) {
      tooted = number
      driver.answered = true
      waiting = driver
      setLater(0.32, () => { sound.answer(times.nose); driver.going = 0; birds.startle() })
    }
    const busy = held?.kind === 'driver' || waiting?.kind === 'driver'
    // First one person, alone. Then another, and from then on it runs down the train.
    if (nose > -30 && after < -2.4 && !busy && st.time - lastAnswer > [0.25, 2.2, 1.1][Math.min(answers, 2)] && st.time - letGo > (answers ? 0 : 0.9)) {
      const who = people.answer(nose, !answers)
      if (who) { answers++; lastAnswer = st.time; if (answers === 1 || who.full) waiting = who }
    }
  }
  // The last door comes by whatever the hand is doing now. Somebody waved at this train, so somebody waves goodbye.
  const last = people.tail
  if (last && waved && goodbye !== number && last.x + nose > -33 && last.x + nose < 0) { goodbye = number; last.going = 0; last.answered = true; waiting = last }
  if (!waiting && !held && begun && st.time - letGo > patience) waiting = people.waving(nose, seenWho)
  if (waiting && (held ? waiting.tail && held.x + nose < -12 : waiting.tail || waiting.full || st.time - letGo > patience)) look(waiting)
  if (nose > -62 && after < 0) birds.startle()
  if (after > 2.2 || nose < -300) birds.settle()
  people.step(dt, nose)
  if (after < 1) shown = people.seen(nose)
  if (begun && kept !== number && nose > -200 && after < 2.5) {
    const full = wave.recording()
    if (full && (wave.amount < 0.12 || full.w.length >= 88)) { kept = number; wave.forget(); void waves.keep(full).then((ok) => { if (!ok) kept = NaN }) }
  }

  // --- the light
  if (begun && after > 1 && counted !== number && nose < 900) { counted = number; watched++; eveningWant = Math.min(3, [0, 0.95, 1.95, 2.55, 3][Math.min(4, watched)]) }
  if (frozen === null) { if (evening < eveningWant) evening = Math.min(eveningWant, evening + dt / 62) } else evening = frozen
  // A face that is looked at gets a little more of what the field gives back.
  face = damp(face, held && held.kind !== 'driver' ? 1 : 0, 4.5, dt)
  air.face = 1 + face * 0.8
  air.step(evening)
  const open = air.pastEye(nose)
  disc = damp(disc, open, 5.5, dt)
  air.disc.value = disc
  // Eyes open a little in the train's shadow and are caught out when it leaves.
  shade = damp(shade, nose > -1 && after < 0 ? 1 : 0, nose > -1 && after < 0 ? 1.1 : 1.6, dt)
  st.look({ exposure: air.exposure * (1 + shade * 0.34) })

  // --- the air
  const gust = clamp(0.45 + drift(st.time * 0.13, 3) * 0.55)
  wind.speed.value = damp(wind.speed.value, (0.55 + gust * 0.75) * (after > 1 ? 0.45 + 0.55 * smooth(after, 14, 34) : 1), 0.8, dt)
  grass.step(dt)
  plumes.step(dt)
  seeds.step(dt, nose, gust)
  birds.step(dt)
  posts.step(dt)
  train.step(nose, evening)
  air.lamp.value = train.cabin.value * 1.2
  lights.step(dt, nose, after, evening)

  // --- the head
  const here = nose > 0 && after < 0
  eyes.buffet = here ? 0.75 + 0.25 * Math.cos((nose / 22.3) * 6.283) : after > 0 ? Math.exp(-after * 1.3) * 0.7 : smooth(nose, -60, 0) * 0.3
  if (nose > 1.5 && nose < 12 && noticed !== number) { noticed = number; eyes.kick(-0.055, 0.022, -0.05, 0.06) }
  if (after > 0.03 && after < 0.3 && told !== -number) { told = -number; eyes.kick(-0.05, -0.012, 0.03, -0.05) }
  const coming = smooth(since, -24, -12), gone = smooth(after, 0.2, 2.2) * smooth(after, 11, 6)
  eyes.yaw = eyes.home + coming * (since < 0 ? 0.24 : 0.06) - gone * 0.62
  eyes.pitch = 0.035 + (here ? 0.035 : 0)
  wave.near = nose > -200 && after < 4
  // Close enough to see teeth. At the last door the eye goes after them instead, as far as it can.
  eyes.zoom = !held || held.kind === 'driver' ? 18 : held.tail ? 18 + 10 * smooth(held.x + nose, 6, 52) : 27
  eyes.beside = held?.tail ? smooth(held.x + nose, 0, 12) * (0.2 - 0.045 * smooth(held.x + nose, 8, 50)) : 0
  eyes.follow = wave.by === 'h' ? 1 : 1 - Math.max(wave.raised, wave.maybe)
  eyes.keep = wave.from
  pixel.value = (2 * Math.tan((st.camera.fov * Math.PI) / 360)) / Math.max(400, Math.min(innerHeight * devicePixelRatio, 1100))
  lens.open.value = (1 - 0.4 * eyes.holding) / 58 / dt
  lens.frame.value = st.frame % 64
  lens.heat.value.set(st.time, clamp(1 - evening * 0.6))
  sound.step(dt, { nose, since, after, number, gust, evening, hand: wave.raised * clamp(wave.speed), focus: eyes.holding, grass: Math.min(1, going.length()) * (1 - wave.raised), where: clamp(p.at.x, -1, 1) })

  // --- one quiet line when it has gone
  if (begun && after > (goodbye === number ? 8.4 : 4.8) && after < 14 && told !== number) {
    told = number
    const { real, mine: own2 } = shown
    const strangers = real - own2
    const first = !waves.all.some((w) => !w.mine)
    let line = strangers === 1 ? 'one of those waves was real. somebody stood here before you.' : strangers > 1 ? `${words[strangers] ?? strangers} of those waves were real. people stood here before you.` : ''
    if (own2) line = strangers ? line.replace(/ [^.]*\.$/, ' and one was you, from before.').replace('. and', ', and') : 'that was you waving back, from before.'
    else if (!line && first && waved) line = 'they waved back. nobody has waved here before you.'
    if (line) t.say(line, 6.5)
    if (waved && kept === number) setLater(line ? 8.5 : 0.1, () => t.say('your wave rides on the next train.', 5.5))
  }
  for (let i = later.length - 1; i >= 0; i--) if (st.time >= later[i].at) later.splice(i, 1)[0].f()
})
let stopAt = Infinity, stopped = false, auto = false
let loop: any = null
let stopIf: (() => boolean) | null = null
st.tick((_dt, time) => {
  if (auto) { p.raw.x = Math.sin(time * 11.5) * 0.24; p.touched = true }
  if (stopIf?.()) { stopIf = null; stopAt = -Infinity }
  if (times.since >= stopAt) {
    stopAt = Infinity
    loop = (st.renderer as any).getAnimationLoop()
    // One more turn of the loop draws this second; then it holds.
    queueMicrotask(() => { st.renderer.setAnimationLoop(null); stopped = true })
  }
}, 85)
// After the head has turned: where the sun is in the picture.
st.tick(() => {
  const s = spot.copy(air.sunDir.value).multiplyScalar(1000).add(st.camera.position).project(st.camera)
  const edge = Math.max(Math.abs(s.x), Math.abs(s.y))
  lens.sun.value.set(s.x * 0.5 + 0.5, 0.5 - s.y * 0.5, s.z < 1 ? disc * clamp(1.35 - (edge - 1) * 1.6) * (1 - clamp(1 - st.camera.aspect, 0, 0.6) * 0.9) * (1 - face * 0.3) : 0)
  lens.sunTint.value.copy(air.sunColor.value)
}, 95)
const later: { at: number; f: () => void }[] = []
const setLater = (seconds: number, f: () => void) => later.push({ at: st.time + seconds, f })

// Fingers through the top of the grass, wherever the pointer goes below the line.
st.tick((dt) => {
  const hit = begun && p.touched ? p.onPlane(st.camera, tops, spot) : null
  const near = hit && Math.hypot(hit.x, hit.z) < 7 && hit.z < -0.6 ? hit : null
  if (near) {
    // Only what the hand does counts, not the head turning over the field.
    const vx = Number.isNaN(was.x) ? 0 : (near.x - was.x) / dt, vz = Number.isNaN(was.x) ? 0 : (near.z - was.y) / dt
    const moved = clamp(p.speed * 1.6)
    going.x = damp(going.x, clamp(vx * 0.5, -1.5, 1.5) * moved, 9, dt); going.y = damp(going.y, clamp(vz * 0.5, -1.5, 1.5) * moved, 9, dt)
    was.set(near.x, near.z)
    wind.hand.value.set(near.x, near.z, 0, 1)
  } else { was.x = NaN; going.multiplyScalar(Math.exp(-6 * dt)) }
  wind.handPush.value.copy(going)
}, 20)

// A finger on the fence.
const plane = new THREE.Plane(new THREE.Vector3(0, 0, 1), -(FENCE_Z + 0.075))
p.on('tap', () => {
  const hit = p.onPlane(st.camera, plane, spot)
  if (!hit) return
  const i = posts.pluck(hit.x, hit.y, 0.55)
  if (i >= 0) sound.pluck(i, hit.x, 0.7)
})

const t = title(st, { name: 'waving at a train', line: 'a train is coming. wave.', enter: 'stand by the fence', note: 'uses your camera to see your hand. no picture is ever sent or kept.', behind: 1 })
// three only gives an object today's light and air if its material has a node of its own. A plain colour keeps the ones it
// was first drawn with: hills, stones and tree trunks stood in the afternoon until midnight.
st.scene.traverse((o) => {
  const has = (o as THREE.Mesh).material
  for (const m of has ? (Array.isArray(has) ? has : [has]) : []) if (!Object.values(m).some((x) => (x as any)?.isNode)) (m as any).colorNode = materialColor
})
people.warm(true)
own.root.visible = true
// For tools/shot.ts. Nobody else gets it.
if (testing) (window as any).__test = {
  times, waves, people, wave, evening: (v: number) => { frozen = v },
  /** Stops the picture on an exact second of the pass, so that a slow screenshot still shows that second. */
  stopAt: (since: number) => { stopAt = since; stopped = false },
  /** Puts a train at this many seconds with everybody aboard again and nobody having waved yet. */
  run: (since: number) => { times.jump(since); people.forget(); boarded = kept = told = tooted = goodbye = NaN; held = waiting = null; lastAnswer = letGo = -100 },
  /** Stops when the one being looked at is this far along. */
  stopWith: (x: number) => { stopped = false; stopIf = () => !!held && held.going >= 0 && held.x + times.nose >= x && held.x + times.nose < x + 6 },
  get held() { return held },
  /** Turns the head to one of them as if they had answered. */
  watch: (i: number, wave = false) => { const p = people.places[i]; if (wave && p.going < 0) p.going = 0; eyes.take(() => (p.x + times.nose < 2.5 ? people.head(p, spot) : null)) },
  /** Where on the screen the face is that is being looked at. */
  face(p = held) { if (!p) return null; const h = people.head(p, new THREE.Vector3()).project(st.camera); return [h.x * 0.5 + 0.5, 0.5 - h.y * 0.5] },
  get stopped() { return stopped },
  go: () => { stopped = false; if (loop) st.renderer.setAnimationLoop(loop) },
  auto: (on: boolean) => { auto = on },
}
await st.ready()
people.warm(false)
own.root.visible = false
await t.begun
begun = true

const without = coarse ? 'wave with your finger, side to side.' : 'wave with the mouse, side to side.'
const hands = await Promise.race([t.ask('wave with my own hand', coarse ? 'wave with a finger' : 'wave with the mouse'), new Promise<string>((done) => { const off = st.tick(() => { if (wave.by !== 'h' && wave.amount > 0.6 && times.nose > -200 && times.after < 0) { off(); done('') } }) })])
t.root.querySelector('.ask')?.classList.remove('up')
if (!hands.includes('own')) times.hurry(25)
if (hands.includes('own')) {
  t.say('one moment. it is learning to see a hand.', 30)
  const eye = await openEye((s) => wave.see(s))
  times.hurry(25)
  t.say(eye ? 'hold up a hand and wave.' : `no camera here. ${without}`, 6)
} else if (hands) t.say(without, 5)
