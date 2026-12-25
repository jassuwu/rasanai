import * as THREE from 'three/webgpu'
import { hdri, maps } from '@core/assets'
import { damp, random, smooth } from '@core/feel'
import { pointer } from '@core/pointer'
import { coarse, stage } from '@core/stage'
import { title } from '@core/title'
import { OUT, arrive } from './arrive.ts'
import { COATS, GLOVES, figure, wardrobe } from './body.ts'
import { field } from './field.ts'
import { animal } from './fox.ts'
import { fish, ice } from './ice.ts'
import { DOOR, onPorch, surface, walls } from './land.ts'
import { light } from './light.ts'
import { morning } from './morning.ts'
import { peers } from './peers.ts'
import { place } from './place.ts'
import { powder } from './powder.ts'
import { snow } from './snow.ts'
import { sound } from './sound.ts'
import { gloves, touch } from './touch.ts'
import { HOLE, dayName, foxPath, trail } from './trail.ts'
import { trees } from './trees.ts'
import { positionWorldDirection } from './tsl.ts'
import { walk } from './walk.ts'

// Everything is sent for at once; whoever needs it finds it here.
const hands = gloves()
void Promise.all([hdri('kiara_1_dawn'), maps('snow_02'), maps('snow_01'), wardrobe()])

const st = await stage({
  slug: 'snow', fov: 52, near: 0.03, far: 700, gi: false,
  look: { exposure: 1.12, contrast: 1.16, saturation: 1.1, bloom: 0.15, bloomThreshold: 1.2, vignette: 0.16, grain: 0.03 },
})
// Held upright, a phone would look through a slit.
const lens = (w: number, h: number) => { st.camera.fov = w < h ? 66 : 52; st.camera.updateProjectionMatrix() }
st.resize(lens); lens(innerWidth, innerHeight)
const p = pointer(st)
const li = await light(st)
st.scene.backgroundNode = li.skyNode(positionWorldDirection)
const f = field(st.renderer)
const under = ice(li)
const mine = 1 + Math.floor(Math.random() * (COATS.length - 1)) // red gloves want another colour next to them
const tl = trail({ coat: mine, add: (m) => f.add(m), angel() {} })
const sn = await snow(st, f, li, under)
const pw = powder(st, li)
const [tr, so, pl] = await Promise.all([trees(st, li), sound(), place(st, li)])
const wk = await walk(st, p, li, f, pw, so, {
  x: 0.02, z: 48.25, yaw: 0.1, coat: COATS[mine], now: tl.now,
  hooks: { printed: (m) => tl.step(m), kneel: (at) => tc.kneel(at), fall: () => tc.fall() },
})
const tc = await touch(st, p, li, f, pw, so, wk, { gloves: hands, color: GLOVES, stroke: tl.stroke, angel: tl.angel, hit: (x, y, z) => shake(x, y, z), land: (x, z) => reynard.startle(x, z), now: tl.now })
const carp = fish(under, so, { released() {} })
const others = peers(st, li, tl, so)
const reynard = animal(st, li, pw, foxPath(dayName(tl.now())))
const way = arrive(st, p, pl, so, { out(yaw, pitch, moved) { wk.mode = 'walk'; wk.enabled = true; wk.take(yaw, pitch, moved); wk.carry(0.02, OUT + 0.07, 0.1); wk.figure.show(true); outside = 0 } })
wk.mode = 'away'
wk.figure.show(false)
const day = morning(li, pl, so, {
  clack(at) { reynard.listen(at.x, at.z) },
  ask() { ti.say('look back.', 5) },
  // The first warmth on it is enough for the fir beside the house.
  thaw() { const s = tr.spots.reduce((a, b) => (Math.hypot(b.x + 7.7, b.z - 47.6) < Math.hypot(a.x + 7.7, a.z - 47.6) ? b : a)); shake(s.x + 0.4, surface(s.x, s.z) + 3.2, s.z - 0.5, 0.9) },
})

/** A fir that has been hit, or has simply had enough, lets go of its load. */
function shake(x: number, y: number, z: number, size = 0.5) {
  let near = tr.spots[0], d = Infinity
  for (const s of tr.spots) { const q = Math.hypot(s.x - x, s.z - z); if (q < d) { d = q; near = s } }
  if (d > 2) return
  const at = { x: x + (x - st.camera.position.x) * -0.02, y: Math.max(y, surface(near.x, near.z) + 1.6), z }
  pw.unload(at.x, at.y, at.z, size)
  so.fall(at, size + 0.3)
}

const who = new THREE.Vector3(), focus = new THREE.Vector3(), dir = new THREE.Vector3(), me = { x: 0, z: 0, still: false, low: false }
const rnd = random('morning')
let free: { a: number[]; b: number[] } | null = null
let lying = 0, iris = 1.12, outside = -1, load = 24, drawn = 0, lastSteps = 0, left = -1, sealed = false
st.tick((dt, t) => {
  pl.update(dt, t)
  way.update(dt, t)
  wk.update(dt, t)
  const busy = tc.mode
  tc.update(dt, t)
  const up = tc.mode === 'off'
  if (up && busy === 'off') wk.dress(dt, t, 0, wk.gait.hips, tc.busy ? { r: tc.hand.root.position } : undefined)
  tc.hang(dt)
  // The mitts are for your shadow and for the edge of the eye. When a real glove is out, it has the sleeve.
  const flung = tc.flung, bare = up && !tc.hung, held = tc.hand.root.visible
  wk.figure.sleeves(up || flung, up || held || flung, bare && !held, up || (tc.mode === 'lie' && !flung), bare)
  lying = damp(lying, tc.mode === 'lie' ? 1 : 0, 1.2, dt)
  pw.lying(lying)
  others.update(dt, t, st.camera.position)
  if (free) { const c = st.camera; c.position.set(free.a[0], surface(free.a[0], free.a[2]) + free.a[1], free.a[2]); c.lookAt(free.b[0], surface(free.b[0], free.b[2]) + free.b[1], free.b[2]); c.updateMatrixWorld() }
}, 90)
st.tick((dt, t) => {
  const c = st.camera, g = wk.gait
  f.follow(c.position.x, c.position.z)
  who.set(g.body.x, surface(g.body.x, g.body.y), g.body.y)
  li.shade(who)
  // The finest grid goes where the eye lands on the snow.
  dir.set(0, 0, -1).applyQuaternion(c.quaternion)
  li.u.glint.value.copy(c.position).addScaledVector(dir, 0.22)
  // Pupils: they close when you turn to the light and take a moment to open again.
  const sunward = smooth(dir.dot(li.u.sun.value), 0.25, 0.97), want = 1.16 - 0.42 * sunward - 0.14 * day.gold * (1 - sunward), was = iris
  iris = damp(iris, want, want < iris ? 3.2 : 1.1, dt)
  if (Math.abs(iris - was) > 0.0004) st.look({ exposure: iris })
  const h = c.position.y - surface(c.position.x, c.position.z), reach = dir.y < -0.05 ? Math.min(1.5, (h / -dir.y) * Math.hypot(dir.x, dir.z)) : 1.5, flat = Math.hypot(dir.x, dir.z) || 1
  focus.set(c.position.x + (dir.x / flat) * reach, 0, c.position.z + (dir.z / flat) * reach)
  sn.update(focus.x, surface(focus.x, focus.z), focus.z)
  tr.update(c.position.x, c.position.z)
  pw.update(dt, t)

  me.x = g.body.x; me.z = g.body.y; me.still = g.standing; me.low = tc.mode === 'kneel'
  if (g.steps !== lastSteps) { lastSteps = g.steps; if (g.onIce && Math.hypot(me.x - HOLE.x, me.z - HOLE.z) < 1.5) carp.scare(me.x, me.z, 0.55) }
  drawn = tc.onIce && tc.resting < 0.02 ? drawn + dt : 0
  reynard.update(dt, t, me, outside < 0 ? pl.door.value : 9)
  carp.update(dt, t, me, tc.onIce && drawn > 0.25 ? tc.target : null)

  if (outside < 0) return
  outside += dt
  if (left < 0 && !onPorch(me.x, me.z)) left = g.steps
  if (!sealed && me.z < 48.2) { sealed = true; pl.seal() }
  wk.gold = day.gold
  day.update(dt, c, left < 0 ? 0 : g.steps - left, Math.hypot(me.x - DOOR.x, me.z - DOOR.z), tc.mode === 'off', g.standing)
  if ((load -= dt) < 0) {
    load = 38 + rnd() * 50
    const s = tr.spots[Math.floor(rnd() * tr.spots.length)], d = Math.hypot(s.x - me.x, s.z - me.z)
    if (d > 7 && d < 60) shake(s.x + 0.4, surface(s.x, s.z) + 2 + rnd() * 3, s.z, 0.6 + rnd() * 0.5)
  }
}, 97)

const ti = title(st, { name: 'first footprints', line: 'walk', enter: 'open the door', behind: 1, fadeIn: 0.8 })
// Only for tools/shot.ts, which always names a quality.
if (new URLSearchParams(location.search).has('q')) (window as any).__test = { st, li, f, sn, tr, pl, wk, pw, so, tc, tl, carp, way, others, reynard, surface, walls, HOLE, view(a: number[], b: number[]) { free = { a, b } }, own() { free = null }, skip() { way.skip() }, day, sun(v: number, gold = 0) { li.setSun(v, gold); day.update = () => {} }, THREE }

// Whatever is first seen later is drawn once behind the title, so that no first touch costs a pause: your own body, the
// gloves, a ball, a little powder, and one stranger, because everybody else wears the same cloth.
const stranger = await figure(li, { coat: COATS[0] })
const warm = (v: boolean) => { wk.figure.show(v); tc.warm(v); if (v) wk.figure.sleeves(true, true, true, true) }
stranger.root.position.y = -30
st.scene.add(stranger.root)
pw.puff(0, -40, 40, 0.1, 3); pw.spawn(0, -40, 40, 0, 0.01, 0, 3, 0.01, 0, 0, 0, 1, 0)
const hold = st.tick(() => warm(true), 99)
warm(true)
const [today] = await Promise.all([tl.ready.then((d) => { f.fill(d.marks); return d }), st.ready()])
hold(); warm(false)
// It is only drawn when the sun moves, and the hidden frames may have drawn it with half the wood missing.
li.touch()
stranger.root.removeFromParent(); stranger.dispose()
await ti.begun
so.begin()
way.begin()

const count = today.who.size
void tl.first().then(async (won) => {
  while (outside < 1.6) await new Promise((r) => setTimeout(r, 200))
  if (won && !count) ti.say('nobody has been here yet. only a fox.', 7)
  else if (count) ti.say(count === 1 ? 'one other has walked here this morning.' : `${count} others have walked here this morning.`, 6)
})

// ---------- small words, each once, and only if you have not found it yourself
const told = new Set<string>()
const tell = (k: string, s: string) => { if (told.has(k)) return; told.add(k); ti.say(s, 5) }
let done = { ran: false, walked: false, knelt: false, fell: false, bowed: false }, note = '', gone = false, idle = 0, veil = 1, inside = 0, last = 'off'
setInterval(() => {
  if (outside < 0) return
  const m = tc.mode, g = wk.gait
  tl.here(g.body.x, g.body.y, m === 'off' ? g.yaw : wk.look.yaw.value, m === 'kneel' ? 1 : m === 'lie' || m === 'fall' ? 2 : 0)
  if (g.steps > 3 && !onPorch(g.body.x, g.body.y)) done.walked = true
  if (m === 'kneel') done.knelt = done.bowed = true
  if (wk.look.pitch.value < -1) done.bowed = true
  if (m === 'lie') done.fell = true
  if (g.run > 0.5) done.ran = true
  inside = m === last ? inside + 0.25 : 0; last = m
  if (m === 'kneel' && tc.doing === 'none' && inside > 2 && inside < 9) tell('draw', 'draw with a finger, or hold still to gather a handful.')
  else if (m === 'kneel' && tc.doing === 'none' && inside > 14) tell('stand', coarse ? 'tap the far snow to stand.' : 'press w to stand.')
  else if (m === 'lie' && inside > 1.5 && tc.spread < 0.5) tell('sweep', 'sweep your arms.')
  else if (m === 'lie' && inside > 11) tell('up', 'tap to get up.')
  idle = g.standing && m === 'off' ? idle + 0.25 : 0
  if (!done.walked && outside > 9 && idle > 1.5) tell('walk', coarse ? 'hold to walk. drag to look.' : 'hold the mouse to walk, or use w.')
  else if (done.walked && !done.bowed && g.steps > 5 && outside > 9) tell('look', 'look down.')
  else if (!done.ran && left >= 0 && day.seen && day.gold > 0.99 && outside > 20 && idle === 0 && m === 'off') tell('run', coarse ? 'tap, then hold, to hurry.' : 'hold shift to hurry.')
  else if (done.walked && !done.knelt && outside > 48 && idle > 1.5) tell('kneel', 'look down at the snow and hold.')
  else if (done.knelt && !done.fell && outside > 120 && m === 'off' && idle > 1.5) tell('fall', 'look straight up and hold.')
  const n = others.count, next = n ? (n === 1 ? 'someone else is out here' : `${n} others are out here`) : ''
  if (next !== note) ti.note((note = next))
}, 250)
st.tick((dt) => {
  if (tl.tick(dt) && !gone) { gone = true; ti.say('it has snowed again.', 4) }
  if (gone) { veil = damp(veil, 0, 0.7, dt); st.look({ fade: 1 - veil }, 0.1); if (veil < 0.02) location.reload() }
}, 98)
