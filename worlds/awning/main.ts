import * as THREE from 'three/webgpu'
import { hdri } from '@core/assets'
import { head } from '@core/camera'
import { clamp, damp, lerp, smooth, story, wander } from '@core/feel'
import { pointer } from '@core/pointer'
import { reducedMotion, stage } from '@core/stage'
import { title } from '@core/title'
import { arm } from './arm'
import { canopy } from './canopy'
import { cat } from './cat'
import { company } from './company'
import { curtain } from './curtain'
import { drops } from './drops'
import { FAR, film, NEAR } from './film'
import { ground } from './ground'
import { leaves } from './leaves'
import { mirror } from './mirror'
import { dusk, setLamp, U } from './mood'
import { moths } from './moths'
import { lamps, P } from './place'
import { rain } from './rain'
import { runoff } from './runoff'
import { shop } from './shop'
import { sound } from './sound'
import { spots } from './spots'
import { street } from './street'
import { traffic } from './traffic'
import { turns } from './turns'
import { mix, mx_noise_float, normalWorld, normalWorldGeometry, positionWorld, smoothstep, vec3 } from './tsl'
import { waves } from './waves'
import { amount, rainHere, rainSomewhere, strength, town, whereabouts, type Sky } from './weather'

const query = new URLSearchParams(location.search)
const water = film()
const st = await stage({
  slug: 'awning', fov: 52, near: NEAR, far: FAR, dof: !query.has('nodof'), gi: query.has('gi') ? { radius: 3, intensity: 5, ao: 1 } : false,
  look: { exposure: 1.15, bloom: 0.3, bloomThreshold: 1.2, focus: 6, focusRange: 9, bokeh: 1, contrast: 1.15, saturation: 1.02, vignette: 0.34 },
  hdr: water.hdr,
})
st.resize((_, tall) => water.fit(tall * st.renderer.getPixelRatio()))
const p = pointer(st)
const ahead = new THREE.Vector3(-0.72, 1.36, -6)
const h = head(st, p, { eye: P.eye.clone(), target: ahead.clone(), yaw: 0.62, pitch: 0.36, lean: 0.05 })
const { scene } = st

const env = await hdri('cobblestone_street_night')
scene.environment = env
scene.environmentIntensity = 0.1
;(scene as any).backgroundNode = (() => {
  const d = normalWorldGeometry
  const cloud = mx_noise_float(vec3(d.x.mul(3), d.y.mul(7), d.z.mul(3))).mul(0.5).add(mx_noise_float(vec3(d.x.mul(8), d.y.mul(17), d.z.mul(8))).mul(0.25)).add(0.5)
  return mix(vec3(U.horizon), vec3(U.sky), smoothstep(0, 0.6, d.y)).mul(cloud.mul(0.55).add(0.7)).mul(0.9).add(vec3(0.6, 0.75, 1).mul(U.flash).mul(cloud).mul(1.4))
})()
dusk(scene, positionWorld, normalWorld)

const glass = mirror(st)
const field = waves(st)
const [, , roof, stall] = await Promise.all([street(st), ground(st, glass, field), canopy(st), shop(st)])

// --- lights you can see the source of
const key = new THREE.SpotLight(lamps[0].color, lamps[0].power * 1.6, 26, 1.25, 0.5, 2)
key.position.copy(lamps[0].at)
key.target.position.set(0, 0.2, -0.4)
key.castShadow = true
key.shadow.mapSize.set(2048, 2048)
key.shadow.camera.near = 0.4
key.shadow.camera.far = 18
key.shadow.bias = -0.0006
key.shadow.normalBias = 0.012
key.shadow.radius = 3
key.shadow.autoUpdate = false
scene.add(key, key.target)
// the one over your shoulder, which is the only other one near enough to shine on anything
const over = new THREE.PointLight(lamps[5].color, lamps[5].power, 6, 2)
over.position.copy(lamps[5].at)
scene.add(over)

// --- water
const groundAt = (x: number, z: number) => (z > P.kerbZ || (z < P.farKerbZ && (x < P.laneL || x > P.laneR)) ? P.walkY : 0)
const falling = rain(st, water)
const fall = curtain(water)
const spray = drops(water, groundAt, (x, z, size) => { if (size > 0.0011) field.push(x, z, 0.012, 0.25) })
const ledges = runoff(spray), litter = leaves(st)
moths(st, water)
const reach = await arm(st, p, h, fall, spray, roof, water)
const noise = sound(st)
const coins = spots(st, spray, groundAt, (x, y, z, big) => {
  noise.tap({ x, y, z }, big)
  for (let i = 0; i < 5; i++) { const a = Math.random() * 6.283; spray.add(x, y + 0.004, z, Math.cos(a) * 0.5, 0.5 + Math.random() * 0.6, Math.sin(a) * 0.5, 0.0005 + Math.random() * 0.0006, 0.5) }
})
const others = company(st, water, spray, field, (at, k) => noise.step(at, k))
const puss = cat(st)
const cars = traffic(st, spray, (at, speed) => noise.traffic(at, speed, U.wet.value))
await others.across()

// --- the weather, as numbers
/** `coming`: the air has turned but nothing has fallen. `soaked`: how much the canvas has drunk; only then does it give any back. */
const sky = { now: 0, want: 0, base: 0, quick: 0.5, dry: true, coming: false, soaked: 0 }
const dark = { sky: new THREE.Color('#223f66'), rim: new THREE.Color('#5a7594') }, clear = { sky: new THREE.Color('#4568a6').multiplyScalar(0.92), rim: new THREE.Color('#e89a7c') }
let gloom = 0
function weather(dt: number, time: number) {
  const gust = sky.want > 0.2 ? wander(time * 0.21, 9) * 0.09 + wander(time * 0.8, 10) * 0.04 + (U.gust.value as number) * 0.12 : 0
  sky.now = damp(sky.now, sky.want, sky.quick, dt)
  U.rain.value = clamp(sky.now * (1 + gust))
  const r = U.rain.value as number
  U.wet.value = clamp((U.wet.value as number) + (r * 0.36 - (r < 0.01 ? 0.004 : 0)) * dt)
  U.pool.value = damp(U.pool.value as number, clamp(0.35 * (U.wet.value as number) + r * 1.1), r > 0.1 ? 0.15 : 0.02, dt)
  gloom = damp(gloom, sky.coming ? 1 : smooth(sky.want, 0, 0.3), sky.coming ? 0.6 : 0.35, dt)
  sky.soaked = clamp(sky.soaked + (r > 0.02 ? r * 0.42 : -0.01) * dt)
  U.dust.value = damp(U.dust.value as number, sky.coming ? 1 : 0, sky.coming ? 0.8 : 0.75, dt)
  U.sky.value.copy(clear.sky).lerp(dark.sky, gloom)
  U.horizon.value.copy(clear.rim).lerp(dark.rim, gloom)
}
/** Straight to the middle of it, for tests and for the poster. The evening then stays where it is put. */
let held = query.has('hold')
function already(r: number) {
  held = true
  sky.now = sky.want = sky.base = r
  gloom = smooth(r, 0, 0.3)
  sky.soaked = r > 0 ? 1 : 0
  fall.bead.fill(r > 0)
  U.wet.value = r > 0 ? 1 : 0
  U.pool.value = clamp(0.35 + r * 1.1) * (r > 0 ? 1 : 0)
  for (const b of roof.bellies) b.water = r > 0 ? 2.6 : 0.3
}

/** When the rain last began to thicken past seeing through, and how thick it is now. */
const white = { from: -99, now: 0 }
/**
 * Now and then the wind leans in: the hem slaps, the curtain swings at you and some of it arrives.
 * It is the only thing here that reaches you without being asked.
 */
const wind = { at: -9, force: 0.8, told: true }
const gust = (force = 0.9) => { wind.at = st.time; wind.force = force; wind.told = false }
function blow(dt: number, time: number) {
  const k = time - wind.at
  const v = wind.force * smooth(k, 0, 0.8) * smooth(k, 4.6, 1.7) * (1 + 0.22 * wander(time * 3.3, 21))
  U.gust.value = damp(U.gust.value as number, k < 0 || k > 5 ? 0 : v, 9, dt)
  const g = U.gust.value as number, r = U.rain.value as number
  fall.wind.x = g * 1.1; fall.wind.z = g * (3.3 + 1.2 * wander(time * 2.7, 22))
  if (g < 0.02 || r < 0.02) return
  // what it tears off the edge and carries in under the canvas
  for (let n = g * r * dt * 190 + Math.random(); n >= 1; n--) spray.add(P.eye.x + (Math.random() - 0.5) * 2.6, 0.9 + Math.random() * 1.3, P.edgeZ, (Math.random() - 0.3) * 0.9, -0.4 - Math.random(), (1.6 + Math.random() * 2.2) * (0.5 + g), 0.0004 + Math.random() ** 3 * 0.0012, 0.9)
}
const shift = { dy: 0, dz: 0 }, palmAt = new THREE.Vector3()
const sprayed = new THREE.Vector3()
/** Everything that moves by itself, without drawing: the tests run it ahead of the picture. */
function flow(dt: number, time: number) {
  blow(dt, time)
  weather(dt, time)
  roof.update(dt, time)
  ledges.update(dt)
  litter.update(dt, time)
  coins.update(dt, time)
  fall.surge.fill(0)
  for (const s of roof.spill) for (let i = 0; i < fall.EDGE; i++) fall.surge[i] += s.rate * 1.1 * Math.exp(-(((fall.hx[i] - s.x) / s.wide) ** 2))
  for (let i = 0; i < fall.EDGE; i++) { roof.hemShift(fall.hx[i], shift); fall.origin(i, shift.dy, shift.dz) }
  // where a hand is held out there is always something to catch
  const into = reach.out.value * (1 - reach.high.value) * (U.rain.value as number)
  if (into > 0.05) { reach.hand.tip('palm', palmAt); for (let i = 0; i < fall.EDGE; i++) { const u = (fall.hx[i] - palmAt.x) / 0.085; if (u * u < 5) fall.surge[i] += 0.75 * into * Math.exp(-u * u) } }
  fall.feed(time, (U.rain.value as number) * smooth(sky.soaked, 0.12, 0.95))
  fall.update(dt, reach.bumps, reach.box.isEmpty() ? null : reach.box, groundAt)
  for (const l of fall.landed) {
    if (Math.random() < 0.5) field.push(l.x, l.z, 0.014, 0.35)
    const n = Math.random() < 0.6 * Math.min(1, l.q + 0.3) ? 1 + (l.q > 1 ? 1 : 0) : 0
    for (let i = 0; i < n; i++) { const a = Math.random() * 6.283, s = 0.25 + Math.random() * 0.7; spray.add(l.x, groundAt(l.x, l.z) + 0.004, l.z, Math.cos(a) * s, 0.5 + Math.random() * 1.1, Math.sin(a) * s, 0.0006 + Math.random() * 0.0011, 0.6) }
  }
  for (const b of fall.shed) spray.add(b.x + (Math.random() - 0.5) * 0.02, b.y, b.z + (Math.random() - 0.5) * 0.02, (Math.random() - 0.5) * 0.5, b.vy * 0.96, (Math.random() - 0.5) * 0.5, 0.0007 + Math.random() * 0.0011, 0.6)
  spray.update(dt)
}

const known = new THREE.Vector3()
/** The cat hears and sees what you do. */
function animal(dt: number, time: number) {
  const out = reach.out.value > 0.5 && reach.high.value < 0.4
  if (out) reach.hand.tip('palm', palmAt)
  known.copy(puss.root.position).setY(puss.root.position.y + 0.3).sub(st.camera.position).normalize()
  puss.update(dt, time, st.camera.position, out ? palmAt : null, smooth(known.dot(look), 0.9, 0.97), { land: (at, k) => noise.hop(at, k) })
}
let dumping = 0, focus = 6, range = 9
st.tick((dt, time) => {
  reach.before(dt)
  flow(dt, time)
  reach.after(dt)
  cars.update(dt)
  others.update(dt, time)
  animal(dt, time)
  others.tell(Math.atan2(-look.x, -look.z), Math.asin(clamp(look.y, -1, 1)), reach.out.value * (1 - reach.high.value))
  field.update(dt, time)

  // the same numbers, heard
  reach.hand.tip('palm', sprayed)
  if (reach.entry > 0) { noise.splat(reach.entry, sprayed); if (!reducedMotion) h.shake(0.05) }
  const spilling = roof.spill.reduce((a, s) => a + s.rate, 0)
  if (spilling > 6 && dumping <= 0) { dumping = 0.9; noise.dump(clamp(spilling / 26), roof.spill[0].x); puss.startle(roof.spill[0].x, 0.5, -0.8) }
  dumping -= dt
  if (roof.slap > 0.15) noise.slap(roof.slap, roof.poke.x)
  noise.update(dt, time, reach.load, sprayed, clamp(reach.load), fall.total, sky.dry)
  if (noise.neck) { h.nudge(0, -0.05, -0.05); shrug = 1 }
  shrug = Math.max(0, shrug - dt * 1.3)
  h.roll = -0.035 * Math.sin(shrug * Math.PI) * (reducedMotion ? 0.2 : 1)

  // eyes refocus on whatever the hand is doing
  const near = smooth(reach.out.value, 0.1, 0.8)
  focus = damp(focus, lerp(6, 1.05, near), 3.2, dt)
  range = damp(range, lerp(9, 3.2, near), 3.2, dt)
  st.look({ focus, focusRange: range })

  if ((U.gust.value as number) > 0.3 && !wind.told) { wind.told = true; noise.gust(wind.force); if ((U.rain.value as number) > 0.15 && !reducedMotion) h.nudge(0, 0.012, 0.04) }
  falling.face(look, st.camera)
  water.sync(st.camera)
  key.shadow.needsUpdate = true
  glass.render()
}, 98)
let shrug = 0
const look = new THREE.Vector3()
st.tick(() => { st.camera.getWorldDirection(look) }, 91)

// only for tools/shot.ts, which always says how large it draws. A visitor's page has none of this.
if (query.has('q')) (window as any).__awn = {
  /** Look from here to there, now. */
  view(ex: number, ey: number, ez: number, tx: number, ty: number, tz: number) { P.eye.set(ex, ey, ez); h.eye.copy(P.eye); h.target.set(tx, ty, tz); h.cut() },
  skip(seconds: number) { for (let i = 0; i < seconds * 60; i++) { reach.before(1 / 60); flow(1 / 60, st.time - seconds + i / 60); reach.after(1 / 60); cars.update(1 / 60); others.update(1 / 60, st.time - seconds + i / 60); animal(1 / 60, st.time - seconds + i / 60); if (seconds * 60 - i < 40) field.update(1 / 60, st.time - seconds + i / 60) } },
  gust, coins,
  already, wind, sky, U, st, h, p, reach, puss, stall, glass, get life() { return life }, white, spray, fall, roof, water, lamps, setLamp, others, cars, noise, THREE,
}

const t = title(st, {
  name: 'waiting out the rain', line: "it only opens when it's raining where you are", enter: 'check the sky',
  note: 'asks for your rough location, once, and keeps nothing.',
})
t.root.querySelector('.aside')!.insertAdjacentHTML('beforeend', ' weather by <a href="https://open-meteo.com/" target="_blank" rel="noopener">open-meteo</a>, <a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noopener">cc by 4.0</a>.')
noise.prepare()
await st.ready()
await t.begun
noise.start()

const s = story(st)
const mine = { at: 0 }

/** Wind and dust, thunder a town away, drops you can count, and then all of it at once on the cloth over your head. */
async function begin(r: number, line: string) {
  sky.dry = false
  sky.coming = true
  sky.base = r
  gust(1)
  noise.thunder(2, 0.9, 0.7)
  t.say('you can smell it coming.', 3.6)
  await s.wait(2.3)
  coins.start()
  others.runIn()
  await s.wait(3)
  if (!held) { sky.quick = 1.8; sky.want = 0.1 }
  await s.wait(1.3)
  sky.coming = false
  noise.thunder(1, 1.5)
  if (!held) { sky.quick = 1.15; sky.want = r }
  mine.at = st.time
  life.start(st.time, 15)
  others.enter()
  await s.wait(0.5)
  t.say(line, 7)
}

const DOOR = "stand in somebody else's rain"
let asked: Promise<Sky | null> | null = null, askedAt = 0
async function elsewhere() {
  h.target.copy(ahead).setY(5.2)
  const [there] = await Promise.all([asked && st.time - askedAt < 600 ? asked : rainSomewhere(), s.wait(1.1)])
  asked = null
  h.target.copy(ahead)
  if (there?.raining) await begin(strength(there.mm), `it's raining in ${town(there.place)}. ${amount(there.mm)}.`)
  else if (there) {
    t.say("it isn't raining anywhere we looked. try again in a while.", 7)
    await t.ask('look again')
    await elsewhere()
  } else await begin(0.66, "can't reach the weather, so this rain is made up.")
}

async function check() {
  if (query.has('rain')) {
    const r = clamp(Number(query.get('rain')))
    if (query.has('now')) { const h = held; already(r); held = h; sky.dry = r <= 0; mine.at = st.time; life.start(st.time, 15); others.runIn(true); if (!query.has('alone')) others.enter(); return }
    if (r > 0) return begin(r, `it's raining in ${query.get('place') ?? 'a test'}.`)
  }
  // you look up; it is what anybody does
  h.target.copy(ahead).setY(5.6)
  const looked = s.wait(2.2)
  const at = query.has('rain') ? null : await whereabouts()
  const here: Sky | null = at ? await rainHere(at) : null
  await looked
  h.target.copy(ahead)
  if (here?.raining) return begin(strength(here.mm), `it's raining ${here.place === 'where you are' ? 'where you are' : 'in ' + town(here.place)}. ${amount(here.mm)}.`)
  // so that the other door opens the moment it is asked to
  asked = rainSomewhere(); askedAt = st.time
  await s.wait(0.8)
  if (here || query.has('rain')) t.say("it isn't raining where you are. come back when it does.", 60)
  else if (at) t.say("can't reach the weather where you are.", 60)
  else t.say('no location, no matter.', 60)
  // weather you cannot have, going on behind the roofs
  let calling = true, next = st.time + 2.5
  const far = st.tick(() => { if (st.time > next) { next = st.time + 13 + Math.random() * 9; noise.thunder(2, 3.2, 0.85) } })
  // reaching out finds nothing, and it should say so once
  const empty = st.tick(() => { if (calling && reach.out.value > 0.85 && reach.high.value < 0.4) { calling = false; t.note('not a drop.'); s.wait(4).then(() => { if (sky.dry) t.note('') }) } })
  await t.ask(DOOR)
  far(); empty()
  t.say(''); t.note('')
  await elsewhere()
}

// --- what the rain gets up to while you stand there
const pouring = () => (U.rain.value as number) > 0.3
const bang = (x: number, y: number, z: number, wait: number) => { void s.wait(wait).then(() => puss.startle(x, y, z, 0.7)) }
const life = turns([
  { name: 'brim', takes: 6, can: pouring, go() { roof.fill(-0.3); noise.strain(-0.3, 3.4) } },
  { name: 'thunder', takes: 9, can: () => true, go() { noise.thunder(2, 4.5); bang(-3, 3, -20, 5) } },
  { name: 'cat', takes: 6, can: () => true, go() { puss.come(stall.seat) } },
  { name: 'white', takes: 15, can: pouring, go() { white.from = st.time } },
  { name: 'van', takes: 14, can: () => true, go() { cars.go(); void s.wait(5).then(() => others.shy(6)) } },
  { name: 'gust', takes: 5, can: pouring, go() { gust(0.6 + Math.random() * 0.4); others.shy(4) } },
])
st.tick(() => {
  const k = st.time - white.from
  // it thickens until there is no street, only noise and the edge of the canvas, and then the lane comes back
  white.now = smooth(k, 0, 4.5) * smooth(k, 15, 9)
  water.mist.value = 1 + 5.5 * white.now * white.now
  if (mine.at && !held) life.update(st.time)
})

// --- who is here, plainly
const count = ['', 'only you', 'two people', 'three people', 'four people', 'five people', 'six people', 'seven people']
let said = '', shownAt = -1
st.tick(() => {
  // one thing said at a time: where the rain is, how to reach it, and then who else is here
  if (!mine.at || (!said && !held && st.time - mine.at < 14.5)) return
  if (shownAt >= 0 && st.time - shownAt > 8) { shownAt = -1; t.note('') }
  const n = Math.min(7, others.real)
  const text = `${count[n]} under here${n > 1 ? ', all real' : ''}.${others.stranger ? ' the man across the road is made up.' : ''}`
  if (text !== said) { said = text; shownAt = st.time; t.note(text) }
})

// --- it eases; heads go up; nobody goes yet; then someone does
const LAP = 330
let left = false, hinted = false
st.tick(() => {
  if (!mine.at || held) return
  const jump = Number(query.get('turn') ?? 0)
  const k = (others.since(st.time - mine.at) + jump) % LAP
  const swell = k < 200 ? 1 : k < 222 ? lerp(1, 0.1, smooth(k, 200, 222)) : k < 276 ? lerp(0.1, 0.025, smooth(k, 222, 240)) : lerp(0.025, 1, smooth(k, 276, 310))
  if (k > 8 || jump) { sky.want = lerp(sky.base * swell, 1, white.now); sky.quick = 0.8 }
  others.ease(smooth(k, 216, 226) * smooth(k, 268, 258))
  if (k > 206 && k < 210) life.hold(st.time, 85)
  if (k > 238 && k < 250 && !left) { left = true; others.strangerGoes(); puss.leave() }
  if (k < 200 && left) { left = false; others.runIn() }
  if (!hinted && st.time - mine.at > 4.4) { hinted = true; if (!p.down && reach.soaked < 0.05) t.say(p.type === 'touch' ? 'press and hold to put your hand out.' : 'hold to put your hand out.', 5) }
})

await check()
