import * as THREE from 'three/webgpu'
import { DynamicLighting } from 'three/addons/lighting/DynamicLighting.js'
import { hdri } from '@core/assets'
import { loadMaps } from '@core/hand/maps'
import { clamp, damp, drift, smooth } from '@core/feel'
import { pointer } from '@core/pointer'
import { coarse, stage } from '@core/stage'
import { title } from '@core/title'
import { carriage } from './carriage.ts'
import { city } from './city.ts'
import { couple } from './couple.ts'
import { EYES, LOW } from './dims.ts'
import { mirror } from './mirror.ts'
import { needles } from './needles.ts'
import { phone, stayAwake } from './phone.ts'
import { rail } from './rail.ts'
import { sound } from './sound.ts'
import { them } from './them.ts'
import { unpack, unpacked } from './unpack.ts'
import { howLong, longest } from './words.ts'
import { you } from './you.ts'

const marks: [string, number][] = [], mark = (n: string) => marks.push([n, Math.round(performance.now())])
mark('script')
const arm = needles()
const st = await stage({
  slug: 'shoulder', fov: 56, near: 0.03, far: 30, dof: true, gi: { intensity: 5, radius: 2.4, thickness: 0.35 },
  screen: arm.pass,
  look: { exposure: 1.2, contrast: 1.1, saturation: 1.05, vignette: 0.36, grain: 0.028, focus: 0.5, focusRange: 0.5, bokeh: 1.3, bloom: 0.26 },
})
// Lamps without shadows go round one loop instead of being written out five times in every shader. Half the text, half the wait.
;(st.renderer as any).lighting = new DynamicLighting({ maxPointLights: 4 })
mark('stage')
const p = pointer(st)
const { scene, camera } = st
camera.layers.enable(EYES)
camera.layers.enable(LOW)
const train = rail()
const night = city(st, train)
const glass = mirror(st, night)
void loadMaps().then((skin) => unpack(...Object.values(skin)))
const [car, env, two] = await Promise.all([carriage(st, train, glass, night.texture).finally(() => mark('carriage')), hdri('warm_restaurant_night').finally(() => mark('sky')), couple(st, mark)])
mark('people')
glass.faces.hers = two.head
glass.around = (on) => two.hair.distant(on)
// The sill hides floor, seats, legs and bags from the reflection, so it need not draw them.
const box = new THREE.Box3()
scene.updateMatrixWorld(true)
scene.traverse((o: any) => { if (o.isMesh && !o.isSkinnedMesh && o.layers.mask === 1 && box.setFromObject(o).max.y < 0.68) o.layers.set(LOW) })
scene.environment = env
scene.environmentIntensity = 0.05
const me = you(st, p, train)
const her = them(me, train)

const best = longest.get()
const t = title(st, {
  name: 'someone asleep on your shoulder', line: 'don’t move', enter: 'sit still',
  note: coarse ? 'it feels the phone move. lay it on your chest' : best > 50 ? `longest so far, ${howLong(best)}` : 'voices: elevenlabs.io',
})
const body = phone(me)
let felt: Promise<boolean> | null = null
if (coarse) t.root.querySelector('.enter')?.addEventListener('click', () => { felt ??= body.ask() })
const handAt = new THREE.Vector3()
const ears = sound(train, me, her, { mouth: two.mouth, shoulder: two.me.at.shoulderR, hand: handAt })
// Only when they wake do you find out how long it was.
her.on('told', (s) => { longest.keep(s); t.say(howLong(s), 5) })
her.on('land', () => body.buzz(45))
her.on('heavier', () => body.buzz(25))

// --- where the eye rests. With nothing to do, attention wanders by itself: hair, hand, the two of you in the glass.
const spots = [
  { at: new THREE.Vector3(), near: 0.34, far: 0.4, range: 0.2 },   // their hair
  { at: new THREE.Vector3(), near: 0.75, far: 0.8, range: 0.35 },  // their hand
  { at: new THREE.Vector3(0.16, 1.22, -2.0), near: 2.02, far: 3, range: 1.3 },   // the window
]
let focus = 0.5, deep = 0.5, range = 0.4, mood = 2, wander = 6
let reached = 0, wide = 0
const v = new THREE.Vector3(), f = new THREE.Vector3()
function attend(dt: number) {
  wander -= dt
  if (wander <= 0) { wander = 9 + Math.random() * 11; mood = her.lean < 0.6 ? 2 : [0, 2, 2, 1, 0][Math.floor(Math.random() * 5)] }
  if (her.state === 'falling') { mood = 0; wander = 7 }
  if (her.state === 'waking') { mood = her.close || her.since < 1 ? 0 : 2; wander = 4 }
  if (reached > 0 && reached < 9) { mood = 1; wander = 5 }
  if (train.power < 0.5) { mood = 2; wander = 5 }
  spots[0].at.copy(two.head).add(v.set(-0.03, 0.09, -0.02))
  spots[0].near = spots[0].far = Math.max(0.2, spots[0].at.distanceTo(camera.position) - 0.015)
  // Turned round, it is their eyes that are sharp.
  if (me.turn > 0.02) spots[0].near = spots[0].far = spots[0].near + (me.face.distanceTo(camera.position) - spots[0].near) * smooth(me.turn)
  two.lap.tip('palm', spots[1].at)
  spots[1].near = spots[1].far = spots[1].at.distanceTo(camera.position)
  f.set(0, 0, -1).applyQuaternion(camera.quaternion)
  let best = 0, score = -9
  for (let i = 0; i < 3; i++) {
    const s = f.dot(v.copy(spots[i].at).sub(camera.position).normalize()) + (i === mood ? 0.16 * (1 - Math.min(1, me.gaze.length() * 1.4)) + 0.02 : 0)
    if (s > score) { score = s; best = i }
  }
  const s = spots[best]
  // eyes refocus quickly inwards, lazily outwards
  const rate = s.near < focus ? 3.2 : 1.9
  focus = 1 / damp(1 / focus, 1 / s.near, rate, dt)
  deep = 1 / damp(1 / deep, 1 / s.far, rate, dt)
  range = damp(range, s.range, rate, dt)
  st.look({ focus, focusRange: range, exposure: 1.2 + wide * 1.1 })
  night.blur.value = clamp(0.0112 * (1 / deep - 1 / 400) + 0.0016, 0.0105 - wide * 0.0065, 0.02)
}

st.tick((dt, time) => {
  train.step(dt)
  body.step(dt)
  me.step(dt, time)
  her.step(dt, time)
  car.update(dt, time)
  car.street(night.lamp, night.spill, night.sweep, night.centre, night.behind)
  const c = camera.position
  car.heads[0].set(c.x, c.y - 0.01, c.z + 0.03, 0.115); car.heads[1].set(two.head.x, two.head.y, two.head.z, 0.12)
  car.heads[2].set(c.x, c.y - 0.36, c.z + 0.03, 0.22); car.heads[3].copy(two.her.at.chest as any).setW(0.2)
  car.spark.intensity = 1.1 * her.look * train.power
  // eyes open up in the dark, slowly, and shut quicker than that
  const dark = 1 - train.power
  wide = damp(wide, dark, dark > wide ? 0.7 : 1.6, dt)
  scene.environmentIntensity = 0.05 * (1 - 0.6 * dark)
  glass.strength.value = 0.72 - 0.27 * wide
  two.face.eyes.copy(camera.position)
  two.update(dt, time, me, her, train)
  const landing = her.state === 'falling' ? smooth(her.lean, 0.35, 1) : her.state === 'asleep' ? 1 - smooth(her.asleepFor, 2, 9) : 0
  me.drawTo = damp(me.drawTo, landing, 2.4, dt)
  // Whoever has just been woken on your shoulder gets looked at.
  me.turn = damp(me.turn, her.close, her.close ? 1.9 : 1.3, dt)
  two.eyes(me.face)
  // When a hand finds your sleeve you look, but only with your eyes, and only for a while.
  reached = her.hand > 0.12 ? reached + dt : 0
  me.glanceDown = damp(me.glanceDown, reached > 0 ? 1 - 0.7 * smooth(reached, 9, 16) : 0, 0.9, dt)
}, 10)
st.tick((dt) => { me.aim(camera); attend(dt) }, 90)
st.tick((dt, time) => {
  // A hand on the sleeve is the one thing that helps.
  arm.amount.value = her.numb * (1 - 0.6 * her.hand)
  arm.flare.value = damp(arm.flare.value, clamp(me.rough * 3.5 + Math.max(0, drift(time * 0.3, 77) - 0.5) * 0.5), me.rough > 0.05 ? 9 : 0.8, dt)
  // Lying on you with nobody looking at it, the screen turns itself down.
  arm.dim.value = damp(arm.dim.value, me.phone.on && me.still > 9 && her.state === 'asleep' ? 1 : 0, me.still > 9 ? 0.25 : 5, dt)
  two.lap.tip('palm', handAt)
  ears.step(dt, time)
  night.update(dt)
  glass.update()
}, 96)

;if (import.meta.env.DEV) (window as any).__test = {
  marks,
  /** Lets time pass without drawing it. */
  warp(seconds: number) { for (let i = 0, n = seconds * 60; i < n; i++) { const time = st.time - seconds + i / 60; train.step(1 / 60); me.step(1 / 60, time); her.step(1 / 60, time) } },
  train, night, glass, car, two, me, her, arm, THREE, st, look: (o: any) => st.look(o), setMood: (m: number) => { mood = m; wander = 1e9 } }
mark('wired')
await unpacked()
mark('unpacked')
const ready = st.ready()
// After ready() has given every picture its size, since a new size would throw the compiling away.
const lights = night.warm()
await ready
mark('drawn')
await lights
void glass.warm().then(() => { mark('reflection'); return ears.make() })
await t.begun
her.allowed = true
stayAwake()
if (coarse && !(await (felt ?? body.ask()))) t.say('no motion sensor here, so your finger will do', 5)
