import * as THREE from 'three/webgpu'
import { fog, positionView } from 'three/tsl'
import { head } from '@core/camera'
import { clamp, damp, smooth } from '@core/feel'
import { pointer } from '@core/pointer'
import { coarse, fixedClock, reducedMotion, stage } from '@core/stage'
import { title } from '@core/title'
import { makeAnts } from './ants'
import { forearm, outline } from './arm'
import { WASH, at, damp as dampness, special } from './clock'
import { OPEN, makeDay } from './day'
import { makeCourse } from './course'
import { makeEnding, sort } from './ending'
import { makeFlour } from './flour'
import { makeGrains } from './grains'
import { makeGround } from './ground'
import { makeGuide } from './guide'
import { makeHands } from './hands'
import { makeHouse } from './house'
import { makeLights } from './light'
import { makePour } from './pour'
import { STEP, kolamOf, type Kolam } from './pulli'
import { makeShare, type Line } from './share'
import { makeSky } from './sky'
import { makeSound } from './sound'
import { makeStill } from './still'
import { makeStreet } from './street'
import { makeFlower, makeShell, makeThread } from './things'
import { houseLine, lay, lies, layDots, type Stroke } from './strokes'
import { makeWear } from './wear'
import { makeWet } from './wet'

// rehearsals only: ?day= ?hour= ?large= ?grid= ?pick=, and `shared` to put a rehearsal on the common ground
const query = new URLSearchParams(import.meta.env.DEV ? location.search : '')
const num = (name: string) => (query.has(name) ? Number(query.get(name)) : undefined)
const rehearsal = fixedClock || query.has('rehearse')
const st = await stage({ slug: 'kolam', fov: 44, dof: true, near: 0.015, far: 160, look: { exposure: 1.2, bokeh: 1, contrast: 1.12, saturation: 1, vignette: 0.2, bloom: 0.13, bloomThreshold: 1.3, shadows: '#7a8089', highlights: '#83807b', grain: 0.026 }, gi: { intensity: 3, radius: 3 } })
const p = pointer(st)
const { scene, renderer } = st

// --- the morning. It is always this one: the real date decides the pattern and where the sun comes up, never the hour.
const day = makeDay()
if (query.has('hour')) day.since = (num('hour')! - WASH + 24) % 24
let date = 0, nth = 0
const share = makeShare(query.has('hour') || query.has('day') || (rehearsal && !query.has('shared')), () => date)
const today = () => at(share.now()).day + (num('day') ?? 0)
date = today()
/** The sun of one December morning. In June it would come up behind the house, and the kolam would lie in shade when it is done. */
const MORNING = Date.UTC(2026, 11, 25) + (WASH - 5.5) * 3600_000
const since = () => day.since

/** Everybody shares the first kolam of the day until it is whole. Whoever comes after that finds the next one. */
function pattern(n: number): Kolam {
  const feast = special(date)
  return kolamOf(date + n * 101, { large: query.has('large') ? query.get('large') === '1' : n === 0 && (feast.margazhi || feast.friday), grid: num('grid'), pick: num('pick') })
}
let kolam = pattern(0), radius = 0, half = 0
const measure = () => { radius = half = 0; for (const [x, z] of kolam.dots) { radius = Math.max(radius, Math.hypot(x, z) + kolam.grid.spacing * 0.36); half = Math.max(half, Math.abs(x) + kolam.grid.spacing * 0.36) } }
const guide = makeGuide(kolam)
const opening = () => houseLine(kolam, 0, 0, Math.round((kolam.strands[0].length / 4) * 0.22), 'first' + date + '.' + nth)
let traced = 20000
const trace = (s: Stroke) => { const kinds: number[] = []; traced++; for (let i = 0; i < s.length; i += 3) {
  const j = Math.max(0, i - 3), x = s[j] / 1e4, z = s[j + 1] / 1e4, dx = s[i] / 1e4 - x, dz = s[i + 1] / 1e4 - z
  // a leap from one good place to another is only as good as what lies between them
  const n = Math.min(400, Math.ceil(Math.hypot(dx, dz) / 0.02)) || 1
  let kind = 9
  for (let q = 1; q <= n; q++) kind = Math.min(kind, guide.cover(x + dx * q / n, z + dz * q / n, x + dx * (q - 1) / n, z + dz * (q - 1) / n, traced))
  kinds.push(kind)
} return kinds }
/** Finds the first of today's kolams that still has something open, and leaves the guide knowing what is drawn of it. */
function pickUp(lines: Line[], from: number): Stroke[] {
  for (nth = from; ; nth++) {
    kolam = pattern(nth); guide.use(kolam)
    trace(opening())
    // what somebody left lying beside the pattern has been swept away before the next one comes
    const kept: Stroke[] = []
    for (const l of lines) if (l.n === nth) sort(l.stroke, trace(l.stroke), 1, (run) => kept.push(run), null)
    guide.use(kolam); trace(opening()); kept.forEach(trace)
    if (nth > 40 || guide.loops() < kolam.dots.length) return kept
  }
}

const loading = Promise.all([makeHouse(), makeStreet(), Promise.race([share.today(date).catch(() => []), new Promise<Line[]>((ok) => setTimeout(() => ok([]), 8000))])])
measure()
const wear = makeWear(renderer, date, radius)
const flour = makeFlour(renderer, wear.texture, coarse ? 1024 : 2048)
const sky = makeSky(renderer, scene)
const wet = makeWet(st, sky)
const course = makeCourse(renderer)
const [ground, [house, street, kept]] = await Promise.all([makeGround(flour, wet, course), loading])
scene.add(ground.mesh, house.root, street.root)
const lights = makeLights(scene, sky, ground)
const dress = () => {
  lights.set(MORNING + since() * 3600_000)
  ground.damp.value = dampness(since())
  street.windows.value = sky.dark
}
await st.before(() => { sky.forget(); dress() })
st.look({ exposure: lights.exposure })
scene.fogNode = fog(sky.haze, (positionView as any).length().sub(5).max(0).mul(-0.011).exp().oneMinus())

// --- today's kolam. The house lays the dots and begins the line; whoever comes carries on.
const before = pickUp(kept, 0)
measure(); wear.use(date + nth, radius)
layDots(flour, kolam, date + nth)
lay(flour, opening(), 0.25, 'first' + date)
before.slice(0, 900).forEach((s, i) => lay(flour, s, 0.4, i, 0, undefined, 2.4))

const grains = makeGrains(st)
scene.add(grains.mesh)
const pour = await makePour({ scene, camera: st.camera, pointer: p, flour, grains, guide, reach: () => radius + 0.1 })
/** low enough to have the step, the sandals and the end of the street over the pattern all the time */
const SEAT = { eye: new THREE.Vector3(0.08, 0.5, 0.71), target: new THREE.Vector3(-0.04, 0, -0.28), fov: 49 }
/** where the head goes to see the whole of it, when it is done */
const END = { eye: new THREE.Vector3(0.05, 0.62, 0.82), target: new THREE.Vector3(-0.03, 0, -0.09), fov: 46 }
// the thread is tied round the wrist as it is while it works, so the arm goes there once before anybody looks
{
  const { position, quaternion } = st.camera, p0 = position.clone(), q0 = quaternion.clone()
  position.copy(SEAT.eye); st.camera.lookAt(SEAT.target); st.camera.updateMatrixWorld()
  pour.away = 0
  for (let i = 0; i < 90; i++) pour.update(1 / 60, i / 60, since())
  pour.away = 1
  position.copy(p0); quaternion.copy(q0); st.camera.updateMatrixWorld()
}
const fore = forearm(pour.hand), wrist = outline(pour.hand, 0.043), thread = makeThread(wrist.r)
thread.position.set(wrist.x, wrist.y, 0.04); thread.applyMatrix4(fore.rest); fore.bone.add(thread)
const shell = makeShell()
shell.position.set(-0.4, 0, 0.3); shell.rotation.set(0.03, 2.1, -0.04)
const flower = makeFlower()
flower.position.set(-0.495, 0, 0.215); flower.rotation.y = date
flower.visible = special(date).margazhi
scene.add(shell, flower)
wet.fill([house.root, street.root, shell, ...(flower.visible ? [flower] : [])], [pour.hand.mesh, pour.sleeve])
const ants = makeAnts(kolam, flour, date + nth, since())
scene.add(ants.mesh)
const still = makeStill(p, ants, flour)
const sound = makeSound()
const t = title(st, { name: 'drawing a kolam at dawn', line: 'pinch the flour and let it fall', enter: 'sit on the step' })

// --- a closed loop is answered: one string from inside the house, the flame stands up, light runs out over the flour,
// and the grains of that loop hop. More quietly when it was somebody else's.
const GLOW = 0.7
let gentle = false, ripple = 9, idle = 0, given = 0, first = guide.covered()
const hands = makeHands(flour, grains, (x, z, fromX, fromZ, who) => { gentle = true; const kind = guide.cover(x, z, fromX, fromZ, who); gentle = false; return kind })
const ending = makeEnding({ flour, grains, guide, hands, pour, brush: () => sound.brush() })
let lastX = 0, lastZ = 0
const answer = (x: number, z: number, count: number) => {
  const g = gentle ? 0.4 : 1
  lastX = x; lastZ = z
  sound.pluck(count, g)
  lights.swell = Math.max(lights.swell, g)
  ground.wave.value.set(x, z, 0, g * GLOW); ripple = 0
  const r = kolam.grid.spacing * 0.354
  for (let i = 0; i < 130; i++) {
    const a = Math.random() * 6.2832, c = Math.cos(a), s = Math.sin(a), k = r + (Math.random() - 0.5) * 0.005, out = (Math.random() - 0.4) * 0.09
    grains.add(x + c * k, 0.0012, z + s * k, c * out, 0.18 + Math.random() * 0.34 * g, s * out, 0.00022 + Math.random() * 0.00024, 0.12)
  }
}
const whole = () => {
  day.whole(); ending.start(kolam, date + nth); course.start(kolam, lastX, lastZ); said = false
  sound.strum(); sound.bell(0.1, 1.6); sound.bell(0.085, 4.8); street.startle(); lights.swell = 1.4
  hands.each(nth, (p, kinds) => sort(p, kinds, 2, null, ending.stray))
}

let mine: Stroke = [], kinds: number[] = [], look = 0, said = true
pour.on({
  start() { mine = []; kinds = []; sound.pinch() },
  point(x, z, mm3, kind) { kinds.push(kind); mine.push(Math.round(x * 1e4), Math.round(z * 1e4), Math.round(mm3 * 10) / 10); still.gave(x, z); given++; share.live(nth, mine, st.time) },
  end(stroke) { sort(mine, kinds, 2, null, ending.stray); if (stroke.length >= 9) share.keep(nth, stroke) },
})
ants.on({ take() { if (still.low > 0.6) sound.grain() } })
share.heard((_who, line, points, offset, n) => { if (n >= nth) hands.hear(line, n, points, offset) })

/** Is it whole? The house closes the small gaps, and in the end also a kolam that somebody began and then left. */
function inspect(dt: number) {
  idle = pour.pouring ? 0 : idle + dt
  look += dt
  if (day.after >= 0 || look < 0.15) return
  look = 0
  if (guide.loops() >= kolam.dots.length) { whole(); return }
  const open = guide.gaps(0.025)
  if (hands.busy || given === 0 || idle < 1.2) return
  // What a quick hand skipped is closed behind it, once there is enough to see where it was going.
  const left = idle > 25 && st.time - began > 480 ? 99 : guide.covered() > 0.6 ? 0.06 : 0.035
  for (const [n, a, b] of open) {
    // went round it wide, but went round it: that is the loop, and nobody draws it again the right way
    let there = 0
    for (let i = a; i < b; i++) if (lies(flour, kolam, n, i)) there++
    if (there > (b - a) * 0.6) { guide.accept(n, a, b); continue }
    if ((b - a) * STEP >= left) continue
    const l = houseLine(kolam, n, a - 4, b + 4, 'rest' + a); hands.house(l); share.keep(nth, l)
  }
}

// --- another morning: other dots, and everybody who comes finds them
let next: Line[] = [], asked = false, wetted = false, began = 0
function another() {
  if (today() !== date) { date = today(); next = []; nth = -1 }
  guide.onLoop(null)
  const before = pickUp(next, nth + 1), key = date + nth
  measure(); wear.use(key, radius); ants.use(kolam, key, 0); still.forget(); flour.clear(); hands.clear()
  hands.dots(kolam, key); hands.house(opening(), 110)
  before.slice(0, 900).forEach((s, i) => lay(flour, s, 0.4, i, 0, undefined, 2.4))
  guide.onLoop(answer)
  given = 0; mine = []; asked = wetted = false; ending.clear(); began = st.time; first = guide.covered()
}
day.onNew(another)

// --- the head
const STAND = { eye: new THREE.Vector3(0.28, 1.16, 1.5), target: new THREE.Vector3(-0.12, 0.5, -1.2) }
const h = head(st, p, { eye: STAND.eye.clone(), target: STAND.target.clone(), yaw: 0.17, pitch: 0.2, fov: 58 })
let seated = 0, sitting = false, near = 0, free = false
const lean = new THREE.Vector3(), sight = new THREE.Vector3(), a = new THREE.Vector3(), b = new THREE.Vector3()
let hidden = 1, gone = 0, jump = 0, back = 0, veil = 1
st.tick((dt, time) => {
  day.update(dt, (guide.covered() - first) / Math.max(0.05, 1 - first), still.low > 0.1, p.down)
  dress()
  still.open = !day.passing
  still.update(dt)
  // the hand comes in while the body is still settling
  hidden = damp(hidden, seated > 0.35 ? 0 : 1, 2.6, dt)
  // The arm goes before the head does, and comes back only when the head is up again. When the kolam is whole there is
  // nothing left for it to do until the next morning.
  const leave = still.state !== 'up' || still.low > 0.2 || (day.after > 0.7 && !pour.pouring && !ending.sweeping)
  gone = damp(gone, leave ? 1 : 0, leave ? 4 : 6, dt)
  pour.away = Math.max(gone < 0.004 ? 0 : gone, hidden < 0.004 ? 0 : hidden)
  // no flour falls from a body that is still moving
  pour.settled = day.after < 0 && (pour.settled || (seated > 0.98 && st.camera.position.distanceTo(h.eye) < 0.02))
  pour.update(dt, time, since())
  hands.update(dt, since(), nth)
  if (sitting) inspect(dt)
  ending.update(dt); course.update(dt, grains)
  if (!said && day.after > 2.2) { said = true; t.say('it is for the ants now', 5) }
  if (day.passing) {
    if (!asked && day.after > 80) { asked = true; share.today(date).then((l) => { next = l }) }
    if (!wetted && since() > 23.35) { wetted = true; sound.wash() }
    // whoever cannot bear things rushing past is spared the afternoon
    if (reducedMotion && veil < 0.02) day.skip()
  }
  if (reducedMotion) veil = damp(veil, day.passing ? 0 : 1, 2.4, dt)
  ripple += dt
  const w = ground.wave.value
  w.z = kolam.grid.spacing * 0.36 + Math.max(0, ripple - 0.12) * 0.5; w.w = ripple < 4 ? w.w * Math.exp(-1.35 * dt) : 0
  ants.update(dt, time, since())
  grains.flush()
  wear.step(since())
  flour.step(since())
  street.update(time, dt)
  lights.update(time, pour.at, house.flicker)
  grains.light.value.copy(lights.onGrain)
  wet.set(sky.key, sky, 3.4 * house.flicker.value)

  // sitting down takes as long as sitting down does; the head comes toward the hand while it works, along the line of
  // sight, so that nothing slides underneath the fingers
  seated = sitting ? Math.min(1, seated + dt / (reducedMotion ? 0.6 : 2.4)) : 0
  const sat = smooth(seated)
  near = damp(near, p.down && day.after < 0 ? 1 : 0, p.down ? 1 : 0.6, dt)
  back = damp(back, day.after > 0.3 ? 1 : 0, day.after > 0 ? 1.7 : 0.7, dt)
  lean.copy(pour.at).setY(0.03)
  if (!free) {
    // on an upright screen sit a little higher and keep the whole pattern in view: no leaning in
    const tall = clamp(1 - st.camera.aspect), far = 1 + tall * 0.12
    // and from the street an upright picture has to turn toward the lamp to have it in
    b.copy(STAND.target).x -= tall * 1.05
    h.target.copy(b)
    a.lerpVectors(STAND.eye, b.lerpVectors(SEAT.eye, END.eye, back).multiplyScalar(far), sat)
    sight.lerpVectors(SEAT.target, END.target, back)
    // an arm is only so long: past that the whole body goes along
    const f = Math.max(near * 0.1 * (1 - clamp(tall * 2)), sat * (1 - pour.away) * Math.min(0.15, Math.max(0, 1 - (0.92 * far) / a.distanceTo(lean))))
    a.lerp(lean, f)
    b.copy(h.target).lerp(sight, sat).lerp(lean, f)
    const low = smooth(still.low) * (reducedMotion ? 0.35 : 1)
    h.eye.lerpVectors(a, still.eye, low)
    h.target.lerpVectors(b, still.target, low)
    const sit = Math.max(SEAT.fov - clamp(0.33 - half, 0, 0.08) * 60 + (END.fov - SEAT.fov) * back, 2 * Math.atan((half + 0.05) / ((0.9 + back * 0.1) * far) / st.camera.aspect) * 57.3), stand = 58 + tall * 26
    h.fov = (stand + (sit - stand) * sat) * (1 - low) + (25 + tall * 10) * low
    h.follow = (1 - near * 0.8) * (1 - low * 0.93) * (1 - back * 0.7)
    h.sway = 1 - low * 0.6
    if (jump > 0) { jump--; h.cut() }
  }
  const f = st.camera.position.distanceTo(still.low > 0.5 ? still.focus : sat > 0.3 && pour.away < 0.5 ? lean : b)
  st.look({ focus: damp(st.grade.focus, f, 2.5, dt), focusRange: 0.42 * (1 - still.low) + 0.05, bokeh: 1 + still.low * 1.4, exposure: lights.exposure * veil, saturation: 1 - sky.night * 0.18, contrast: 1.12 - sky.night * 0.06 })
  if (sitting) sound.update(dt, time, { flow: pour.flow, speed: pour.speed, pan: 0, hour: (since() + WASH) % 24, still: p.still, crows: street.crows, ants: 0 })
}, 10)

// after the head has moved, and only while there is water to look into
st.tick(() => { if (ground.damp.value > 0.06) wet.draw() }, 95)

if (import.meta.env.DEV && rehearsal) (await import('./hooks')).hooks({
  st, scene, h, pour, flour, guide, still, ants, sound, lights, day, hands, share, since, SEAT, END, wet, street, house, answer, whole, another, inspect,
  kolam: () => kolam,
  cam(e: number[], g: number[], fov = 44) { free = true; h.eye.fromArray(e); h.target.fromArray(g); h.fov = fov; h.follow = 0; h.cut() },
  seat() { free = false; seated = 1; hidden = 0; gone = 0; jump = 3 },
})

await st.ready()
await t.begun
sitting = true; began = st.time
guide.onLoop(answer)
st.canvas.style.cursor = 'none'
sound.start()
const drawn = new Set(kept.filter((k) => k.n === nth).map((k) => k.from)).size
let shown = ''
st.tick(() => {
  const n = share.others()
  const text = n > 0 ? (n === 1 ? 'one other person is here' : `${n} other people are here`) : drawn > 0 && st.time < 90 ? (drawn === 1 ? 'one hand has drawn on this today' : `${drawn} hands have drawn on this today`) : ''
  if (text !== shown) { shown = text; t.note(text) }
})
