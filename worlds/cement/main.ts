import * as THREE from 'three/webgpu'
import { maps } from '@core/assets'
import { head } from '@core/camera'
import { clamp, damp, smooth, story } from '@core/feel'
import { pointer } from '@core/pointer'
import { reducedMotion, stage } from '@core/stage'
import { title } from '@core/title'
import { sparrow } from './bird.ts'
import { N, SIZE, Slab, TOOL, softness } from './field.ts'
import { daylight } from './light.ts'
import { clockNow, company, marksOf, practiceDays, reader } from './live.ts'
import { path } from './path.ts'
import { rig } from './rig.ts'
import { Skin, clouds, sand, slabMesh, weather } from './slab.ts'
import { sounds } from './sound.ts'
import { PITCH, street } from './street.ts'
import { play, type Mark } from './strokes.ts'
import { clock, dayName, dayWords, practice } from './time.ts'
import { tools } from './tools.ts'
import { visit } from './visit.ts'

const st = await stage({ slug: 'cement', fov: 40, near: 0.03, far: 140, dof: true, gi: false, look: { exposure: 1, focus: 1.4, focusRange: 1.1, bokeh: 0.5, contrast: 1.2, saturation: 1.06, lift: 0.006, shadows: '#7c8085', highlights: '#84807b', vignette: 0.3, bloom: 0.18, bloomThreshold: 1.1 } })
const { scene } = st
const now = clockNow(st)
const p = pointer(st)
p.smoothing = 34
const h = head(st, p, { eye: new THREE.Vector3(-0.3, 0.6, 1.62), target: new THREE.Vector3(0.12, 0.13, -1.1) })
const s = story(st)
const snd = sounds()

const startHour = practice ? clock(now).minute() / 60 : ((now() / 36e5) % 24)
const [read, light, bark] = await Promise.all([reader(), daylight(st, startHour), maps('brown_planks_03'), wait(practice ? 0 : 900)])
// The day begins when the server says so, so its clock is asked before anything is poured.
let time = clock(now)
const grit = sand(), stain = clouds()
const w = weather()
w.leaves = light.leaves
const skin = new Skin(st.renderer)

// A very full day may still be drying when everything else is ready. Then it opens smooth, and catches up.
const [place, field] = await Promise.all([street(st, light, stain), Promise.race([marksOf(time.day).then((m) => read.field(time.day, m)), wait(8000).then(() => undefined)])])
let slab = new Slab(time.day, field)
const wet = slabMesh(skin, w, grit, stain)
w.seed.value = (Math.abs(time.day) % 977) + 0.13
scene.add(wet)
skin.send(slab, 6400)

let old = path(scene, st.renderer, time.day, grit, stain, w, { marks: marksOf, bake: read.bake })
const r = rig(h, p, { last: old.count - 4, camera: st.camera, steer: () => st.steer })

const pan = () => clamp((hand.slip.x - SIZE / 2) / (SIZE * 0.6), -1, 1)
const live = company(slab, time.day, read, {
  replaced(d) { slab.H.set(d.H); slab.torn.set(d.torn); slab.pool.set(d.pool); slab.stones = d.stones; slab.bins = d.bins; slab.mark(0, 0, N - 1, N - 1) },
  heard(x, _y, moved) { snd.other((x / SIZE - 0.5) * 1.6, moved) },
})
if (!field) live.behind()
const hand = await tools(st, p, slab, read.stamps, w, {
  stain, leafMat: place.leafMat, bark: bark as any, minute: () => Math.min(1440, time.minute()), free: () => entered && r.kneel > 0.85 && !r.locked, sit: () => r.up, steady: () => r.steady, bent: r.bent,
  on: {
    bite(soft, kind) { snd.bite(soft, kind, pan()); h.nudge(0, -0.05 - 0.1 * soft, -0.04); st.look({}) },
    touch(_f, soft, kind) { snd.touch(soft, kind, pan()) },
    lift(depth, soft, _k, palm) { snd.lift(depth, soft, palm, pan()); if (depth > 3) h.nudge(0, 0.035 * soft, 0.02) },
    knock(size) { snd.knock(size, hand.touch.soft, pan()); h.nudge((Math.random() - 0.5) * 0.02, 0.008 * size * 0.5, 0) },
    take(k) { snd.take(k) },
    refuse() {},
    begin: (m) => live.begin(m), more: (b, from) => live.more(b, from), end: (m) => { live.end(m, st.time); wrote++; r.proud = true },
  },
})
let entered = false, wrote = 0

r.onStep = (hard, x, z) => snd.step(hard, Math.abs(x) > 0.7 || z > 0.7)
p.on('tap', () => {
  if (!entered || r.locked) return
  const ray = p.ray(st.camera).ray
  if (ray.direction.y > -0.03) return
  const t = -ray.origin.y / ray.direction.y, x = ray.origin.x + ray.direction.x * t, z = ray.origin.z + ray.direction.z * t
  if (Math.abs(x) > 1.3) return
  const n = Math.round(-z / PITCH)
  if (r.kneel > 0.85 && (n <= 0 || z > -1.05)) return
  r.go(n < 1 ? 0 : Math.min(n, Math.round(r.at) + 6))
})

// ----- the sparrow
const bird = sparrow(stain)
scene.add(bird.root)
const calm = () => !hand.busy && (p.still > 0.5 || p.speed < 0.3) && r.kneel > 0.9
const callBird = () => visit({ st, s, slab, stamps: read.stamps, live, snd, bird, minute: time.minute, calm, seed: Math.floor(now() / 1000) })

// ----- other people: you see the stick they hold, not a made-up face
const lent = [0, 1, 2, 3, 4].map(() => { const g = new THREE.Group(); g.add(hand.stick.children[0].clone()); g.visible = false; scene.add(g); return { g, key: '', seen: 0, up: 1 } })
function others(dt: number) {
  live.hands((key, tool, x, y, depth) => {
    if (tool !== TOOL.stick && tool !== TOOL.reed) return
    const n = lent.find((v) => v.key === key) ?? lent.find((v) => !v.g.visible)
    if (!n) return
    const px = x / 1000 - SIZE / 2000, pz = y / 1000 - SIZE / 2000
    if (n.key !== key) { n.key = key; n.g.position.set(px, 0.05, pz); n.g.rotation.set(-0.5 + (y % 7) * 0.03, 0, 0.35 - (x % 5) * 0.12); n.g.visible = true; n.up = 1 }
    n.seen = 0.35
    n.g.position.x = damp(n.g.position.x, px, 18, dt); n.g.position.z = damp(n.g.position.z, pz, 18, dt); n.g.position.y = damp(n.g.position.y, -depth / 1000, 16, dt)
  })
  for (const n of lent) if (n.g.visible && (n.seen -= dt) < 0) { n.g.position.y += dt * (0.1 + n.g.position.y * 6); n.g.position.z -= dt * 0.5; if (n.g.position.y > 1.4) { n.g.visible = false; n.key = '' } }
}

// ----- every frame
let shown = 0, range = 1.1, ranged = 0
const look = () => { const g = light.at(clamp(hourNow(), 0, 24)); place.air(light.key); return g }
const hourNow = () => time.minute() / 60
let grade = look()
st.look(grade)
let relit = 0, setting = 0, gone = false, focus = 1.4
st.tick((dt, t) => {
  const minute = time.minute(), soft = softness(Math.min(1440, minute))
  relit -= dt
  if (relit < 0) { relit = 1; grade = look(); st.look(grade, 1) }
  // Bleed water comes up in the first hours, stands, then goes.
  // It looks wet long after it has begun to hold: only the evening pales it.
  w.damp.value = clamp(Math.sqrt(soft) * 1.08)
  // In the morning every mark drowns, at noon only a deep one keeps a little, after that it is dry.
  w.water.value = 0.9 + 9.5 * Math.max(0, 0.98 - soft) ** 1.6
  w.sky.value.copy(light.key.haze).multiplyScalar(light.key.sky * 2.6)
  const stir = w.stir.value, busy = hand.touch.phase === 2 ? clamp(hand.touch.speed / 260) : 0
  stir.x = hand.slip.x; stir.y = hand.slip.y; stir.z = damp(stir.z, busy * 0.5, busy ? 20 : 2.4, dt); stir.w += dt * 17
  slab.soak(dt, soft)
  w.film.value = clamp((soft - 0.12) * 1.65)
  w.light.value.copy(light.key.dir)
  w.lamp.value.copy(light.lamp.position)
  w.near.value = light.key.near
  w.pixel.value = (2 * Math.tan((st.camera.fov * Math.PI) / 360)) / st.renderer.domElement.height
  hand.tick(dt)
  r.working = hand.busy ? 1 : 0
  r.reach.set(hand.slip.x / 1000 - SIZE / 2000, 0, hand.slip.y / 1000 - SIZE / 2000)
  r.tick(dt)
  light.focus.z = -Math.max(0, r.at - 0.4) * PITCH
  skin.send(slab)
  old.attend(r.at, 1)
  live.tick(dt, t)
  others(dt)
  snd.tick(dt, hand.touch, pan(), { hour: minute / 60, kneel: r.kneel, time: t })
  // The eye settles on what the hand is doing, or on the slab underfoot.
  const eye = st.camera.position
  const want = r.away > 0.5 ? 2.2 : r.kneel > 0.5 ? (r.up < 0.45 ? eye.distanceTo(hand.tip) : 1.9) : 1.75
  focus = damp(focus, want, 4, dt)
  const deep = r.away > 0.5 ? 2.4 : r.kneel > 0.5 ? 0.5 + 2.1 * smooth(r.up, 0.2, 0.9) : 1.6
  range = damp(range, deep, 4, dt)
  if (Math.abs(focus - shown) > 0.004 || Math.abs(range - ranged) > 0.01) { shown = focus; ranged = range; st.look({ focus, focusRange: range }) }

  // ----- the last hour: it can be heard going
  if (entered && minute > 1380 && !gone) {
    const near = clamp((minute - 1380) / 60)
    setting -= dt
    if (setting < 0) { setting = (0.05 + Math.random() * 2.4) * (1.15 - near); snd.set((0.35 + near * 0.9) * r.kneel) }
  }
  if (entered && minute >= 1440 && !gone) { gone = true; midnight() }
}, 10)

async function midnight() {
  snd.gone()
  h.shake(reducedMotion ? 0 : 0.12)
  await s.wait(2.6)
  t.say("that's it. it's concrete now.", 6)
  await s.wait(9)
  await t.ask('see the new one')
  if (practice) location.search = `?hour=0.02&day=${dayName(time.day + 1)}`
  else location.reload()
}

// Tests and pictures only: a real visit has no handle on the slab.
if (practice) (window as any).__test = {
  slab: () => slab, wet, place, r, hand, live, time, callBird, bird, light, old, w, st, h,
  /** Practice only: fill today or another day with marks made elsewhere. */
  async put(marks: Mark[], day?: number) { if (day !== undefined && day !== time.day) { practiceDays.set(day, marks); return } for (const m of marks) play(slab, m, read.stamps); slab.finish() },
  enter() { entered = true; r.away = 0 },
  reload: () => old.load(),
}

const t = title(st, { name: 'writing in wet cement', line: 'one slab a day. it stays forever.', enter: "check nobody's looking", behind: 0.86 })
// What turns up later is compiled now, out of sight, or its first appearance would freeze the hand.
const late: THREE.Object3D[] = []
for (const o of [bird.root, ...lent.map((n) => n.g), ...old.near, ...place.falling]) { o.position.y -= 3; o.traverse((v) => { if (!v.visible) { v.visible = true; late.push(v) } }) }
await st.ready()
for (const v of late) v.visible = false
void old.load()

// ----- coming in
await t.begun
snd.start(hourNow())
await s.wait(0.25)
// Left, then right. Nobody. Then down on your knees.
let glance = 0
const gentle = reducedMotion ? 0.3 : 1
void s.over(2.5, (k) => { h.yaw = 0.2; r.away = 1 - smooth(k, 0.5, 1); glance = Math.sin(smooth(k, 0, 0.62) * Math.PI * 2) * 0.34 * gentle * (1 - smooth(k, 0.55, 0.75)) }, (k) => k)
const tgt = new THREE.Vector3()
const offGlance = st.tick(() => { tgt.copy(h.target).sub(h.eye); const c = Math.cos(glance), q = Math.sin(glance); h.target.set(h.eye.x + tgt.x * c - tgt.z * q, h.target.y, h.eye.z + tgt.x * q + tgt.z * c) }, 20)
await s.wait(2.2)
entered = true
offGlance()
r.away = 0
t.say(hint(), 5)

function hint() {
  const m = time.minute(), hh = Math.floor(m / 60) % 24, mm = String(Math.floor(m % 60)).padStart(2, '0'), left = 24 - m / 60
  const state = m < 420 ? 'still soup' : m < 660 ? 'soft' : m < 900 ? 'just right' : m < 1140 ? 'getting firm' : left > 1 ? 'nearly gone' : 'going'
  return `it is ${hh}:${mm} at the slab, and it's ${state}.`
}

// ----- people who stay
let noted = ''
const label = () => {
  if (r.kneel < 0.1 && !r.walking) {
    const i = Math.round(r.at) - 1
    if (i >= 0 && old.written.has(i)) return dayWords(time.day - 1 - i) + (old.written.get(i)!.length ? '' : '. nobody wrote.')
    return i >= 0 ? 'from before the first day' : ''
  }
  const n = live.others
  return r.kneel > 0.9 && n ? (n === 1 ? 'one other person is here' : `${n} other people are here`) : ''
}
st.tick(() => {
  if (!entered) return
  const v = label()
  if (v !== noted) t.note(noted = v)
})
// Once they have written something, the street is worth mentioning.
void (async () => { await s.until(() => wrote > 2 && !hand.busy && p.still > 3); if (r.at < 0.5) t.say('the older ones go back down the street.', 5) })()
void (async () => {
  let since = st.time
  for (;;) {
    await s.until(() => st.time - since > 60 && wrote > 0 && p.still > 4 && calm() && !live.writing && softness(time.minute()) > 0.1 && hourNow() > 5.8 && hourNow() < 18.8)
    if (await live.birdMayCome(time.minute())) await callBird()
    since = st.time + 240
  }
})()

// ----- the way back from other days
let back = false
st.tick(() => {
  if (!entered || back || r.kneel > 0.1 || r.walking) return
  back = true
  t.ask('back to the wet one').then(() => { r.go(0); back = false })
})
st.tick(() => { if (back && r.kneel > 0.5) { back = false; t.root.querySelector('.ask')?.classList.remove('up') } })

function wait(ms: number) { return new Promise((done) => setTimeout(done, ms)) }
