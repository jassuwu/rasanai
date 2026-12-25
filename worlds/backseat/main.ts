import * as THREE from 'three/webgpu'
import { damp, random, smooth } from '@core/feel'
import { pointer } from '@core/pointer'
import { stage } from '@core/stage'
import { title } from '@core/title'
import { arrival, type Arrival } from './arrive.ts'
import { cabin, night } from './cabin.ts'
import { BEAT, drive } from './drive.ts'
import { family, type Lines } from './family.ts'
import { gaze } from './gaze.ts'
import { rain, wetShade, windows } from './glass.ts'
import { hand } from './hand.ts'
import { home } from './home.ts'
import { eyelids, lidPass, lids } from './lids.ts'
import { beam, gridLight } from './light.ts'
import { openCar } from './load.ts'
import { crumbs, meet } from './meet.ts'
import { passing } from './passing.ts'
import { road } from './road.ts'
import { sounds, type Sounds } from './sound.ts'
import { homeSounds } from './sound-home.ts'
import { file } from '@core/files'
const st = await stage({
  slug: 'backseat', fov: 54, near: 0.03, far: 260, dof: true, gi: { intensity: 5, radius: 2.5, thickness: 0.25 }, hdr: lidPass,
  look: { exposure: 3.4, focus: 1, focusRange: 1.1, bokeh: 1.1, contrast: 1.1, saturation: 1.14, vignette: 0.35, grain: 0.026, bloom: 0.3, bloomThreshold: 1, shadows: '#7c7f8a', highlights: '#85807a' },
})
const raw = pointer(st), p = hand(st, raw)
const { scene } = st
const rnd = random('night')
const d = drive()
const [car, out] = await Promise.all([openCar('/worlds/backseat/car.bin'), road(scene, d)])
const room = await cabin(scene, car)
const glass = windows(scene)
const people = await family(scene, gridLight(car), room.parts.coat[0].userData.worn)
const lines: Record<string, Lines> = await fetch(file('/worlds/backseat/voices.json')).then((r) => r.json())
people.use(lines.voices)
const g = gaze(st, p, { at: new THREE.Vector3(-0.43, 0.64, 0.74), az: 28, el: 20, tilt: 7, left: 82, right: 56, up: 30, down: 26, fov: 54, slide: 0.16 })
const eyes = eyelids()
raw.on('tap', () => { if (!p.tap()) eyes.blink() })
const high: [ReturnType<typeof beam>, ReturnType<typeof beam>] = [beam(scene, { glass: wetShade }), beam(scene, { glass: wetShade })]
const low = beam(scene, { soft: 7, taps: 20, lift: 0.02, reach: 1.6, aim: [0, 0.92, 0.2], glass: wetShade })
const pass = passing(out, d, g, high, low)
st.resize((w, h) => { (lids.aspect as any).value = w / h })

const caster = new THREE.Raycaster(), solid = [...room.parts.seat, ...room.parts.headrest, ...room.parts.headliner, ...room.parts.door, ...room.parts.pillars, ...room.parts.rails, ...room.parts.bench]
let focus = 1.2, look = 0
// Your own window. On a phone it only takes a line once you have turned to it, and never one that starts at the edge of the screen: that is the way back.
p.pane = {
  on: (at, finger) => (!end || end.a.state === 'drive' || end.a.state === 'slowing') && eyes.shut < 0.5 && !(finger && (Math.abs(at.x) > 0.78 || g.az.value > 2)) && !!glass.touch(at, st.camera, finger || !p.still ? solid : []),
  down: (at) => { const q = glass.touch(at, st.camera); if (q) glass.hand.down(q.x, q.y) },
  move: (at) => { const q = glass.touch(at, st.camera); if (q) rubbed += glass.hand.move(q.x, q.y) },
  up: () => glass.hand.up(), dot: (at) => { const q = glass.touch(at, st.camera); if (q) { glass.hand.dot(q.x, q.y); rubbed += 20 } },
}
let rubbed = 0, rub = 0, slept = false, inside = -1, frame = 0
let snd: Sounds | null = null, end: Arrival | null = null, turning = 0, lastAz = 0
let held: ((t: number) => void) | null = null
/** For shot.ts, and only when a script is driving the browser. */
const probe = {
  st, d, out, eyes, people, housed: null as Promise<unknown> | null, go: async () => {}, get end() { return end },
  /** Stops the clock, runs ahead with nothing drawn, then draws the last few frames. Pictures land exactly where they are asked for. */
  ahead: async (seconds: number, drawn = 14) => {
    const r = st.renderer as any, draw = r.render, loop = (held ??= r.getAnimationLoop()), to = st.time + seconds - drawn / 60
    r.setAnimationLoop(null)
    r.render = () => {}
    for (let i = 1; st.time < to; i++) { loop(performance.now()); await null; await null; if (i % 30 === 0) await new Promise((f) => setTimeout(f)) }
    r.render = draw
    for (let i = 0; i < drawn; i++) { await new Promise(requestAnimationFrame); loop(performance.now()); await null }
  },
}
if (navigator.webdriver) (window as any).__test = probe

st.tick((dt, t) => {
  ;(lids.time as any).value = t
  const inCar = !end || end.a.state === 'drive' || end.a.state === 'slowing' || end.a.state === 'parked'
  eyes.sleepyWant = smooth(d.way, 0.1, 0.9)
  eyes.step(dt, p.shut, rnd)
  // About to look again: there is something to see.
  if (slept && !p.shut && inCar && !d.arriving) out.waking()
  slept = p.shut && eyes.shut > 0.97 && eyes.shutFor > 2.5
  const before = d.way
  d.step(dt, eyes.shut, eyes.shutFor)
  if (!d.arriving && eyes.shut > 0.99 && Math.floor(before * 12) !== Math.floor(d.way * 12)) out.rebuild()
  out.step(t)
  pass.step(dt, rnd)
  if (inCar) people.step(dt, d, end && end.a.state !== 'drive' ? end.a.tapeAt : snd?.tape ?? -1, rnd, { awake: !!snd, at: st.camera.position, shut: eyes.shut, shutFor: eyes.shutFor, right: p.look.x })
  // A bare bulb in a small room throws sparks into the bounce light.
  if (st.gi) st.gi.giIntensity.value = inCar ? 5 : 1.6
  ;(rain.amount as any).value = d.rain; (rain.time as any).value = t; (rain.speed as any).value = d.v
  ;(rain.mist as any).value = damp((rain.mist as any).value, 0.2 + d.rain * 0.8, 0.1, dt)
  // A hand at the glass, and your breath with it.
  glass.hand.near = damp(glass.hand.near, p.drawing ? 1 : glass.hand.since < 90 ? 0.8 : 0, p.drawing ? 2.2 : 0.06, dt)
  if (inCar) (rain.breath as any).value = 0.85 * glass.hand.near
  glass.hand.step(dt); glass.run()
  // No rain, no drops: five panes of nothing are still five panes. Until they get in everything is drawn once, to be ready.
  if (inside >= 0) for (const m of glass.drops) m.visible = d.rain > 0.004 || !inCar
  rub = damp(rub, rubbed / 512 / Math.max(dt, 1e-3), 14, dt); rubbed = 0
  g.still = p.still
  // The road bends, you slide to the middle, and from there you can see their hands.
  const at = people.touch.at
  g.lean = damp(g.lean, inCar && at >= 0 && at < 10.5 && !p.still && p.look.x > -0.4 ? 1 : 0, 0.8, dt)
  if (at >= 0 && at < 9 && !d.arriving) { d.bendWant = -0.7; d.bendFor = 1 }
  // Eyes that have been in the dark for a while begin to see by the dials.
  if (inside >= 0 && (inside += dt) > 2.6 && inCar) st.look({ exposure: 3.4 * (1 + 0.75 * pass.dark) })
  ;(rain.wiper as any).value = glass.wipe(snd?.wiper ?? 0)
  ;(night.arrow as any).value = d.on ? 1 : 0
  turning = damp(turning, Math.abs(g.az.value - lastAz) / Math.max(dt, 1e-3), 8, dt); lastAz = g.az.value
  if (snd) {
    snd.inside = inCar ? 1 : 0
    snd.step(dt, d, { shut: eyes.shut, shutFor: eyes.shutFor, turn: turning, under: out.under, breath: g.breath, rub, beat: t * BEAT, drowse: g.drowse, pass: Math.max(0, pass.pass.level), side: 0 })
  }
  d.hits.length = 0

  // The body on the seat: bumps come up through it, bends push it, brakes slide it.
  g.jolt.target.set(d.bend * -0.012, d.bump * 0.55, d.a * -0.004)
  g.nod.target.set(d.bump * 26 + d.a * 0.5, 0, d.bend * -2.4)
  g.drowse = damp(g.drowse, eyes.shut > 0.9 ? 1 : 0, 0.7, dt)
}, 50)

// The eye settles on whatever is in front of it, and takes its time.
st.tick((dt) => {
  look -= dt
  if (look < 0) {
    look = 0.25
    if (g.carry.on > 0.5) focus = end?.a.carry.state.face || 3.2
    else if (end?.a.state === 'bed') focus = 2.4
    else {
      caster.setFromCamera(new THREE.Vector2(0, 0), st.camera)
      const hit = caster.intersectObjects(solid, false)[0]
      focus = hit ? hit.distance : d.rain > 0.3 ? 0.42 : 9
    }
  }
  const f = damp(st.grade.focus, focus, 2.4, dt)
  st.look({ focus: f, focusRange: 0.5 + f * 0.75, bokeh: 1.05 + eyes.sleepy * 0.5 + smooth(eyes.shut, 0.1, 0.7) * 1.2 })
  // A lamp that is out needs no shadows, and through shut eyes nobody can tell this one from the last.
  frame++
  if (inside >= 0) for (const b of [...high, low]) b.light.shadow.autoUpdate = b.light.intensity > 1e-3 && (eyes.shut < 0.995 || frame % 6 === 0)
}, 96)

const t = title(st, { name: 'the back seat, driving home at night', line: 'hold to close your eyes', enter: 'get in', note: 'voices: elevenlabs.io' })
st.look({ exposure: 7.2 }) // the title lies over it like a hand; you should still see where you are
const early = crumbs()
scene.add(early)
await st.ready()
scene.remove(early)
const made = sounds() // silent until they get in, and made now so that getting in does not stumble
// The house is built and handed over while they drive.
const housed = (async () => {
  const house = await home(scene, [...room.parts.blanket, ...room.parts.hem], room.parts.coat[0].userData.worn)
  await house.things
  for (const o of [...house.bags, house.hung]) o.visible = true
  await meet(st.renderer, [...out.all.filter((g) => !g.visible), room.shell, room.coat, house.group])
  for (const o of [...house.bags, house.hung]) o.visible = false
  return house
})()
probe.housed = housed
await t.begun
p.inside()
st.look({ exposure: 3.4 }, 2.5)
inside = 0
snd = made
snd.talk(true)
// Making the sounds of the house takes a fifth of a second in one piece. It is done behind closed eyes.
let unseen = () => {}
const dark = new Promise<void>((f) => (unseen = f))
const ending = Promise.all([housed, dark]).then(([house]) => (end = arrival({ st, d, road: out, room, glass, people, g, eyes, pass, high, low, house, snd: snd!, home: homeSounds(snd!), pointer: { x: () => p.look.x, y: () => p.look.y }, lines: lines['voices-home'] })))
let coming = false, late = 0
const go = (probe.go = async () => { if (coming) return; coming = true; unseen(); await (await ending).run(); people.use(lines.voices); coming = false })
// Almost there. It happens while you are not looking, or it happens anyway.
st.tick((dt) => { if (eyes.shut > 0.98 || d.way > 0.7) unseen(); late = d.way >= 1 && !coming ? late + dt : 0; if (!coming && d.way >= 1 && (eyes.shutFor > 2 || late > 8)) void go() }, 70)
