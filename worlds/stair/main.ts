import * as THREE from 'three/webgpu'
import { hdri } from '@core/assets'
import { clamp, damp, smooth } from '@core/feel'
import { pointer } from '@core/pointer'
import { reducedMotion, stage } from '@core/stage'
import { title } from '@core/title'
import { ahead as lookAhead } from './ahead.ts'
import type { Floor } from './bake.ts'
import { body } from './body.ts'
import { Bounce } from './bounce.ts'
import { eyes } from './eyes.ts'
import { grip } from './grip.ts'
import { legs } from './legs.ts'
import { nights, type Name, type Night } from './nights.ts'
import type { Place, Rig } from './place.ts'
import { smear } from './smear.ts'
import { sound } from './sound.ts'

const FOV = 58
const blur = smear()
const st = await stage({ slug: 'stair', fov: FOV, near: 0.03, far: 70, gi: { intensity: 12, radius: 5, ao: 1.1 }, look: { exposure: 1.2 }, hdr: blur.pass })
const p = pointer(st)
const { scene } = st

const rig: Rig = {
  key: new THREE.SpotLight('#fff', 1), second: new THREE.SpotLight('#fff', 1), side: new THREE.SpotLight('#fff', 0),
  room: new THREE.HemisphereLight('#fff', '#fff', 0),
  fill: [0, 1, 2].map(() => new Bounce()),
  gi: st.gi?.giIntensity ?? { value: 0 }, still: st.gi?.giIntensity.value ?? 0,
}
for (const [l, n] of [[rig.key, 2048], [rig.second, 1024], [rig.side, 1024]] as const) {
  l.castShadow = true
  l.shadow.mapSize.set(n, n)
  l.shadow.bias = -0.0006
  l.shadow.normalBias = 0.012
  scene.add(l, l.target)
}
scene.add(rig.room, ...rig.fill)

const seed = Number(new URLSearchParams(location.search).get('seed')) || (new URLSearchParams(location.search).get('clock') === 'fixed' ? 3 : 1 + Math.floor(Math.random() * 1e6))
const night = nights(seed)
const [env, first, noises] = await Promise.all([hdri('dikhololo_night'), night.build(night.current), sound()])
scene.environment = env
let place: Place = first
const b = body(() => place.holds)
const see = eyes(st, p, b, FOV)
const [limbs, palm] = await Promise.all([legs(b, scene), grip(b, scene)])

function arrive(next: Place, at = 1) {
  if (place !== next) { scene.remove(place.group); place.dispose() }
  place = next
  scene.add(place.group)
  rig.side.intensity = 0
  rig.side.shadow.autoUpdate = false
  place.light(rig)
  st.look(place.look)
  scene.environmentIntensity = place.env
  b.place(at)
  see.cut()
  palm.cut()
  noises.forget()
}
arrive(first)

palm.onGrab = (mat) => noises.grab(mat, palm.at)
const floor = (i: number) => place.holds[i].mat as Floor
/** Seconds since the floor lied. */
let shock = 9
b.onLand((c) => {
  noises.contact(floor(c.hold), c, 0)
  place.touch?.(c.hold, c.speed, st.time)
  if (Math.abs(c.surprise) > 0.05 && !c.careful) shock = 0
})

b.onLift(() => noises.lift())

// --- one press, one foot
let inside = false
let changing = false
const down = () => {
  if (!inside || changing) return
  if (place.act && b.done) { if (place.act.press(noises)) return; leaving = true; return }
  b.press()
}
const up = () => { place.act?.release(); b.release() }
const from = new THREE.Vector2()
p.on('down', () => { from.set(p.at.x, p.at.y); down() })
p.on('up', up)
const held = new Set<string>()
const FEET = /^(Key[A-LN-Z]|Digit\d|Space|Enter|Arrow(Left|Right|Down)|Slash|Period|Comma|Semicolon|Quote|Shift(Left|Right))$/
window.addEventListener('keydown', (e) => {
  if (!inside || e.repeat || e.metaKey || e.ctrlKey || e.altKey || !FEET.test(e.code)) return
  e.preventDefault()
  held.add(e.code)
  down()
})
window.addEventListener('keyup', (e) => { if (held.delete(e.code) && !held.size) up() })
window.addEventListener('blur', () => { held.clear(); up() })
let scrolled = 0
let sinceScroll = 9

// --- from one night into the next
let leaving = false
let dark = 0
let wake = 9
const frames = (n: number) => { const until = st.frame + n; return new Promise<void>((done) => { const off = st.tick(() => { if (st.frame >= until) { off(); done() } }, 998) }) }
const warm = lookAhead(st, () => changing)
/** The staircase after this one: built, on its way to the graphics card, and finished there. */
let coming: { night: Night; place: Promise<Place>; drawn: Promise<void>; ready: Promise<void> } | null = null
function foresee() {
  const n = night.after
  const built = night.build(n)
  let drawn = () => {}
  coming = { night: n, place: built, drawn: new Promise((f) => (drawn = f)), ready: built.then((p) => warm(p.group, drawn)).catch(() => drawn()) }
  void night.prepare().catch(() => {})
}
async function onward() {
  changing = true
  noises.leave()
  if (coming?.night !== night.after) foresee()
  const next = await coming!.place
  await coming!.ready
  await noises.baked
  night.next()
  arrive(next)
  // still dark, so this is the moment to build what comes after. If that takes long it goes on behind your back.
  foresee()
  await Promise.race([coming!.drawn, frames(70)])
  // a few frames for shadows and history to settle
  await frames(6)
  leaving = false
  wake = 0
  changing = false
  noises.enter(place)
}

const ahead = new THREE.Vector3(), foot = new THREE.Vector3()
let peek = 0
const live = { t: 0, dt: 0, along: 0, eye: see.eye }
st.tick((dt, t) => {
  // a notch of the wheel is a foot; a long swipe is a few of them, never a landslide
  sinceScroll += dt
  scrolled = damp(scrolled, 0, 3, dt) + Math.max(0, Math.abs(p.wheel))
  if (scrolled > 0.85 && sinceScroll > 0.34) { scrolled = Math.min(scrolled - 0.85, 0.5); sinceScroll = 0; down(); up() }
  // a thumb that slides is a step, only one that rests is feeling for the floor
  if (p.down && !place.act && Math.hypot(p.at.x - from.x, p.at.y - from.y) > 0.09) b.release()
  b.side = damp(b.side, p.touched ? clamp(p.at.x * 1.15, -1, 1) * st.steer : 0, 1.6, dt)

  b.step(dt)
  // Sound is given its orders early enough to be in the ear 15 ms before the eye is done.
  const next = b.soon(dt + 0.03)
  if (next) noises.contact(floor(next.hold), { ...next, careful: false, side: b.side }, Math.max(0, next.in - 0.015))

  const h = place.holds
  const reach = 5 + b.trust * 2.5 - b.alarm * 2.5
  const i = Math.min(h.length - 1, b.along + reach)
  const a = h[Math.floor(i)], c = h[Math.min(h.length - 1, Math.floor(i) + 1)], k = i - Math.floor(i)
  ahead.set(a.x + (c.x - a.x) * k, a.y + (c.y - a.y) * k + 0.82 + b.trust * 0.3 - b.alarm * 0.35, a.z + (c.z - a.z) * k)
  if (h.length - 1 - b.along < 1.5) ahead.addScaledVector(see.heading, 1.5)
  // on the way down the eyes stay on the way down
  const far = Math.hypot(ahead.x - see.eye.x, ahead.z - see.eye.z)
  ahead.y = Math.min(ahead.y, see.eye.y - far * 0.6)
  see.gaze.copy(ahead)
  // feeling for the tread: you look at your foot
  peek = damp(peek, b.careful ? 1 : 0, b.careful ? 4.5 : 2.2, dt)
  const toe = b.feet[b.lead]
  see.gaze.lerp(foot.set(toe.x, toe.y + 0.12, toe.z).addScaledVector(see.heading, 0.55), peek * 0.85)
  place.gaze?.(b.along, see.gaze)
  // held upright, a phone is a keyhole: let it see its own feet
  const keyhole = clamp((1.15 - st.camera.aspect) / 0.6)
  // caught: the eyes go to the hand that did it, and then back to where they were going
  shock += dt
  see.snatch.copy(palm.at)
  see.pull = palm.holding ? (reducedMotion ? 0.25 : 0.55 + 0.3 * keyhole) * smooth(shock, 0.02, 0.2) * (1 - smooth(shock, 0.75, 1.5)) : 0
  see.fov = FOV + 18 * keyhole
  see.update(dt, t)
  blur.set(see.smear, st.camera)
  limbs.update(see.heading)
  live.t = t; live.dt = dt; live.along = b.along
  place.live?.(rig, live)
  if (place.act) place.act.frame(dt, t, palm, noises, see.eye, see.heading, rig)
  palm.elbow.copy(limbs.elbow)
  palm.update(dt, place.rails, see.heading)
  limbs.reach(see.chest, palm.hand.root)
  noises.frame(b, dt, t, palm)

  // Every staircase ends in the dark, and the dark is where the next one starts.
  if (!inside) return
  wake += dt
  const end = h.length - 1
  const gone = place.act ? 0 : smooth(b.along, end - 3.1, end - 0.9)
  dark = changing ? 1 : leaving ? Math.min(1, dark + dt * 0.7) : Math.max(gone, 1 - smooth(wake, 0.1, 2.6))
  st.look({ fade: dark, exposure: (place.look.exposure ?? 1) * (0.55 + 0.45 * smooth(wake, 0.3, 4)) })
  if (!changing && dark > 0.995 && wake > 3 && (leaving || b.along > end - 1.2)) void onward()
}, 50)

if (navigator.webdriver) (window as any).__test = {
  b, see, rig, palm, st, THREE, night, noises, get place() { return place },
  go(i: number) { b.place(i); see.cut(); palm.cut() },
  async visit(name: Name, trick?: Place['trick']) { await noises.baked; arrive(await night.build({ name, trick: trick ?? ({ stairwell: 'early', cinema: 'early', last: 'none' } as any)[name] ?? 'extra' })); wake = 9; noises.enter(place) },
  press() { down() }, release() { up() },
}
await st.ready()
foresee()
const card = title(st, { name: "the stair that isn't there", line: 'down. one foot, then the other.', enter: 'leave the light off' })
await card.begun
noises.enter(place)
// let the title's own fade finish before the walk takes over the light
const go = st.time + 0.35
await new Promise<void>((done) => { const off = st.tick(() => { if (st.time >= go) { off(); done() } }, -40) })
inside = true
wake = 9
