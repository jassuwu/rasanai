import * as THREE from 'three/webgpu'
import { hdri } from '@core/assets'
import { head } from '@core/camera'
import { clamp, damp, lerp, smooth, spring, story } from '@core/feel'
import { pointer } from '@core/pointer'
import { coarse, reducedMotion, stage } from '@core/stage'
import { title } from '@core/title'
import { crochet } from './crochet'
import { dust } from './dust'
import { guest } from './guest'
import { recall, remember } from './keep'
import { daylight } from './light'
import { grain, nap } from './nap'
import { room } from './room'
import { sofa } from './sofa'
import { sounds } from './sound'
import { spare } from './spare'
import { POINT, TILT, touching } from './touch'
import { DRESS, cloth as fabric, velvet } from './velvet'

const mark = (name: string) => { if (import.meta.env.DEV) performance.mark('velvet:' + name) }
mark('code')
const st = await stage({
  slug: 'velvet', fov: 41, dof: true, gi: { intensity: 5, radius: 4, thickness: 0.35, ao: 0.75 },
  look: { exposure: 1, warmth: 0.22, focus: 1.2, focusRange: 0.75, bokeh: 1.2, vignette: 0.3, grain: 0.03, bloom: 0.16, bloomThreshold: 1 },
})
mark('stage')
const { scene, renderer } = st
const p = pointer(st)
p.smoothing = 34

/** Standing in front of it; sitting back with the room in view; bent over the cushion with a finger on it. */
const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z)
const STAND = { eye: V(0.86, 1.36, 0.62), target: V(-0.62, 0.6, -0.12) }
const BACK = { eye: V(0.6, 1.13, 0.17), target: V(-0.72, 0.665, -0.08) }
const OVER = { eye: V(0.29, 0.92, 0.09), target: V(-0.38, 0.475, -0.02) }
/** With somebody at the lamp: further back, so that you have them, the lamp and the whole seat in one look. */
const WATCH = { eye: V(0.66, 1.2, 0.15), target: V(-0.7, 0.635, -0.02) }
const h = head(st, p, { eye: STAND.eye.clone(), target: STAND.target.clone(), yaw: 0.12, pitch: 0.08, sway: 0.9, lean: 0.035 })

let seated = 0
let lens = 41
// A tall phone would only see a strip of cushion, so it stands a little further back in its lens.
st.resize((w, hh) => { lens = lerp(41, 64, clamp((1.1 - w / hh) / 0.6)); if (!seated) h.cut() })

const couch = sofa()
const noise = grain()
const pile = nap(renderer, couch.sheets, noise, coarse ? 2048 : 4096)
const cloth = velvet(pile, noise)
for (const s of couch.sheets) s.mesh.material = cloth
couch.trim.material = cloth
scene.add(couch.group)

const pillow = crochet()
mark('cloth')
const light = daylight(st)
const [touch, env, before] = await Promise.all([touching(st, p, couch, pile, pillow), hdri('lythwood_room'), recall(), room(st, couch, pillow)])
mark('things')
if (before?.length) pile.load(before)
scene.environment = env
const motes = dust(st)
// The graphics card starts on the shaders here, and the sounds are made while it is busy.
spare(scene)
const drawn = st.ready()
const sound = sounds()
const other = guest(st, light, sound)
mark('sound')

// ---------- the body

let near = 0
let watch = 0
let rest = 0
let sat = 0
let held: number | null = null, spied = 0
const seat = spring(0, 1.25, reducedMotion ? 0 : 0.28)
st.tick((dt, t) => {
  // You sit back and look round first, then bend over the cushion. Long before a press, or the cloth would slide under it.
  sat += seated * dt
  const bent = p.down || (sat > 1.8 && touch.idle < 9) || (sat > 3.2 && sat < 15)
  near = damp(near, bent ? 1 : 0, bent ? 1.1 : 0.6, dt)
  // somebody comes in, and you look up; but never out of a stroke
  rest = p.down ? 0 : rest + dt
  if (!p.down) watch = damp(watch, other.here && rest > 0.7 ? 1 : 0, other.here ? 1.5 : 0.8, dt)
  if (held !== null) { near = held; watch = spied }
  seat.target = seated
  const s = seat.step(dt)
  h.eye.lerpVectors(BACK.eye, OVER.eye, near).lerp(STAND.eye, 1 - Math.min(1, s))
  h.target.lerpVectors(BACK.target, OVER.target, near).lerp(STAND.target, 1 - Math.min(1, s))
  h.eye.lerp(WATCH.eye, watch); h.target.lerp(WATCH.target, watch); h.fov = lens * (1 + 0.14 * watch)
  // the cushion takes your weight, and gives some of it back
  h.eye.y -= Math.max(0, s - 1) * 0.5
  // your eyes open as the room goes
  st.look({ focus: lerp(lerp(1.35, 1.05, Math.min(1, s)), lerp(0.72, 1.15, watch), near), exposure: 1 + (0.12 * smooth(light.day, 0.55, 1) + 0.6 * smooth(light.day, 1, 1.6)) * (1 - light.lit) + 0.08 * light.lit })
  light.step(dt, touch.hand.root.visible || other.here || s < 0.98)
  motes.step(dt, t, light.sunColor)
}, 40)

// ---------- what the hand does to the place

let landed = 0, lifted = 0, beaten = 0, dirty = 0
st.tick((dt, t) => {
  if (touch.landed !== landed && touch.on) {
    landed = touch.landed
    sound.land(t, false, touch.point)
    motes.puff(touch.point, 3, 0.08)
  }
  if (touch.pressed !== beaten) {
    beaten = touch.pressed
    sound.land(t, true, touch.point)
    motes.puff(touch.point, 26, 0.22)
    h.nudge(0, -0.012, 0)
  }
  if (touch.lifted !== lifted) { lifted = touch.lifted; sound.lift(touch.wasPalm, touch.point) }
  if (touch.on && touch.speed > 0.35 && Math.random() < dt * 30 * touch.speed) motes.puff(touch.point, 1, 0.1 * touch.speed)
  sound.rub(dt, t, touch, p.at.x)
  dirty = touch.on ? 1.2 : dirty - dt
  if (dirty < 0 && dirty > -dt * 1.5 && pile.count) void remember(pile.save())
}, 93)
st.tick((dt) => pile.step(dt), 92)
addEventListener('pagehide', () => { if (pile.count) void remember(pile.save()) })

let pinned = false
const hour = (k: number) => { if (!pinned) light.set(k) }
const t = title(st, { name: 'drawing on a velvet sofa', line: 'stroke it one way, then the other', enter: 'sit down' })
if (import.meta.env.DEV) (window as any).__test = {
  fabric, dress: DRESS, tilt: TILT, h, light, touch, pile, couch, st, p, STAND, BACK, OVER, WATCH, sound, other, scene,
  at(k: number, lamp = false) { pinned = true; light.set(k); light.light(lamp); light.snap() },
  sit() { seated = 1; seat.set(1); touch.awake = true },
  /** The visitor, now. */
  visit: () => other.visit(story(st), () => light.light(true)),
  /** The pointing hand with some of its joints changed. */
  point: (o: Record<string, object>) => Object.fromEntries(Object.entries(POINT).map(([k, v]) => [k, typeof v === 'object' ? { ...v, ...o[k] } : o[k] ?? v])),
  /** Holds the head over the cushion (1) or back (0). */
  lean(k: number | null, w = 0) { held = k; spied = w },
}
await drawn
mark('drawn')
// they are not needed for a minute yet, and nobody has to wait for them
void other.load().then(() => mark('other'), (e) => console.warn(String(e)))
await t.begun
touch.awake = true
sound.begin()
const s = story(st)
seated = 1
void s.wait(0.42).then(() => { sound.sit(st.time); h.nudge(0, -0.05, 0) })

// ---------- the afternoon, for people who stay

const AFTERNOON = 55
await s.wait(8)
// it waits for your first strokes, but not for ever: some people only look
for (let i = 0; i < 48 && touch.strokes < 60; i++) await s.wait(0.25)
await s.over(AFTERNOON, (k) => { hour(k); sound.dusk(smooth(k, 0.6, 1)) }, (k) => Math.pow(k, 1.5))
void s.over(10, (k) => hour(1 + k), (k) => k)
await s.wait(1)
for (let i = 0; i < 3; i++) { sound.strike(i); await s.wait(1.7) }
await other.visit(s, () => { if (!pinned) light.light(true) })
// and then you look at what they saw
touch.idle = Math.min(touch.idle, 1)
