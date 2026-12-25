import * as THREE from 'three/webgpu'
import { clamp, damp, random, smooth } from '@core/feel'
import { people, person, type Person, type PersonId } from '@core/people'
import { pointer } from '@core/pointer'
import { coarse, fixedClock, reducedMotion, stage } from '@core/stage'
import { title } from '@core/title'
import { cab } from './cab.ts'
import { CAR, FLOORS, LANDINGS, PANEL, STOREY } from './car.ts'
import type { Rider } from './doc.ts'
import { Body, glance, separate, type World } from './folk.ts'
import { eyes, fine, spark } from './eyes.ts'
import { gaze, smiles } from './gaze.ts'
import { hold as inHand, phone } from './kit.ts'
import { link, type Msg } from './link.ts'
import { me as makeMe } from './me.ts'
import { LAYER, mirror } from './mirror.ts'
import { doorAt, feel, trip, type Feel } from './motion.ts'
import { GRIP } from './own.ts'
import { OPEN, SHUT, type Button } from './panel.ts'
import { landing as makeLanding, places } from './places.ts'
import { sound } from './sound.ts'
import { steel } from './steel.ts'
import { ground as paved } from './stuff.ts'
import { warmer } from './warm.ts'

const query = new URLSearchParams(location.search)
const st = await stage({ slug: 'lift', fov: 44, near: 0.03, far: 90, dof: false, gi: query.has('gi') ? { intensity: 1, radius: 0.6 } : false, look: { exposure: 1.12, bloom: 0.16, bloomThreshold: 1.1, contrast: 1.14, saturation: 1.02, vignette: 0.34, grain: 0.03 } })
const { scene, camera } = st
camera.layers.enable(LAYER.direct)
const m = mirror(st)
const p = pointer(st)
const rnd = random(fixedClock ? query.get('seed') ?? 'lift' : `${Math.random()}`)
const bodies = (Object.keys(people) as PersonId[]).filter((id) => people[id].age >= 18)
const who = (query.get('who') as PersonId) || rnd.pick(bodies)
/** The people this lift can be filled with, in the order they are fetched. Only those already here are ever cast. */
const deck = bodies.slice()
for (let i = deck.length - 1; i > 0; i--) { const k = Math.floor(rnd() * (i + 1)); [deck[i], deck[k]] = [deck[k], deck[i]] }
const cast: string[] = []
const home = query.has('floor') ? Number(query.get('floor')) : rnd.pick(LANDINGS)

const [car, plaster] = await Promise.all([cab(st, m), paved('painted_plaster_wall', { repeat: [4, 1.3], tint: '#cdc3ae' })])
const hall = makeLanding(m, car, plaster)
const ground = new THREE.Group()
ground.add(hall.root)
scene.add(car.root, ground)
const hot = warmer(st, () => [mine.root, ground])
const floors = places(ground, hot.prepare, () => [who, ...deck.filter((id) => id !== who).slice(0, 9)])

// ---------- light: one good tube on the left, one bad one on the right, and whatever each floor sends in ----------
const spot = (hex: string, near: number, size: number, bias = -0.0006) => {
  const l = new THREE.SpotLight(hex, 0, 0, 1.3, 1, 2)
  if (size) {
    l.castShadow = true
    l.shadow.mapSize.set(size, size)
    l.shadow.camera.near = near
    l.shadow.bias = bias
    l.shadow.normalBias = 0.012
    l.shadow.radius = 5
    l.shadow.autoUpdate = false
    for (const n of Object.values(LAYER)) l.shadow.camera.layers.enable(n)
  }
  scene.add(l, l.target)
  return l
}
const key = spot('#fff1dc', 0.06, 2048)
const second = spot('#e4f5da', 0.06, 0)
// a tube a metre long does not fall off like a bulb: without this the foreheads under it burn out
key.decay = second.decay = 1.4
const sun = spot('#ffffff', 0.2, 1024)
const bounce = new THREE.PointLight('#fff0de', 0, 3.4, 1)
const under = new THREE.PointLight('#cbb8a4', 0, 2.6, 2)
const fill = new THREE.PointLight('#ffffff', 0, 6, 2)
scene.add(bounce, under, fill)

const me = makeMe(st, p)
const s = sound()
const mineRider: Rider = { i: 'me', w: who, k: '', r: 1, f: home, to: -1, s: 0, t: 0, p: null }
const mine = new Body('me', mineRider, true)
mine.eye = me.eye
const all: Body[] = [mine]
const looks = new Map<string, string>()

await Promise.all([floors.make(FLOORS[home].place), mine.load(scene), me.load(who).catch((e) => console.warn(String(e)))])

const net = link(st, { who, bodies: cast, enough: Math.min(4, deck.length - 1), rnd, quickTurn: query.has('turn'), heard, swapped() { swapped = true } })
const f: Feel = { y: home * STOREY, v: 0, a: 0, motor: 0, arrived: true, seconds: 0, stalled: 0 }
const w: World = { now: 0, y: 0, a: 0, open: 0, floor: home, shown: home, level: false, newcomer: { id: '', at: -1e12 }, stalled: 0, moving: 0, me: 'me', carBase: 9, landBase: 0, outside: true, rehearse: false }
let door = 0, doorSpeed = 0, legSeen = 0, dinged = false, braked = false, laughed = 0, stallSeen = 0, warm = false
const EYES = 4
let flick = 1, flickNext = 0, lampL = 1, lampR = 1
let holding: 'button' | 'door' | null = null, holdNext = 0, holdId = -1
let blackout = 0, swapped = false
let sayNext = 0

// ---------- the two lines there are to say, and never over somebody's face ----------
const LINES = [coarse ? 'drag to look. the buttons work.' : 'look around. the buttons work. so does holding the door.', coarse ? '' : 'c to clear your throat, p for your phone']
let line = -1, lineAt = 0, lineNext = 0, hushUntil = 0
function words() {
  if (g.met || st.time < hushUntil || w.outside || !mine.entered) return
  const since = w.now - mine.entered
  if (lineNext === 0 && since < 2600 || lineNext === 1 && since < 48_000 || !LINES[lineNext]) return
  line = lineNext++
  lineAt = st.time
  t.say(LINES[line], line ? 5 : 6)
}
function unsay() {
  if (line >= 0 && st.time - lineAt < 6) { t.say(''); if (st.time - lineAt < 3) lineNext = line }
  line = -1
}

const g = gaze(me, {
  meet(b, soft, hold) {
    unsay(); s.meet(soft); st.look({ vignette: soft ? 0.46 : 0.78, saturation: soft ? 1.04 : 0.9 }, 0.22); 
    if (soft) { b.smile = Math.max(b.smile, 0.15); b.glad = Math.max(b.glad, 0.8) }
    // most are startled. A few let it show, and go on showing it for a moment after they have looked away
    const back = !soft && smiles(b)
    if (back) b.small = hold / 1000 + 0.5
    if (back || soft) b.kept = mine.id
    b.who?.face({ browUp: soft ? 0.3 : back ? 0.16 : 0.6, wide: soft || back ? 0 : 0.35 })
  },
  part(b) { hushUntil = st.time + 4; b.who?.face({ browUp: 0, wide: 0 }); s.part(); st.look({ vignette: 0.34, saturation: 1.02 }, 0.9) },
})

// ---------- other people's doings ----------
function heard(msg: Msg, from: string) {
  const b = all.find((x) => x.id === from)
  if (!msg || typeof msg !== 'object') return
  if (msg.k === 'act' && msg.a?.a === 'press') { if (b) pressing(b, msg.a.f) }
  else if (msg.k === 'press') { if (b) pressing(b, msg.f) }
  else if (msg.k === 'cough' && b) ahem(b)
  else if (msg.k === 'laugh' && b) { b.laughing = 2.4; s.laugh(b.head, depth(b)) }
  else if (msg.k === 'shift' && b) s.cloth(b.head, 0.8)
}
const depth = (b: Body) => (people[b.who?.id ?? bodies[0]].sex === 'm' ? 0.85 : 0.2)
function pressing(b: Body, floor: number) {
  const btn = car.cop.buttons.find((x) => x.id === floor)
  if (!btn || !b.inside) return
  b.reachFor = btn.at
  b.reachUntil = w.now + 1100
  if (Math.hypot(b.at.x - btn.at.x, b.at.y) > 0.9) b.errandTo(0.24, 0.62, w.now + 1500)
  tap(btn, 0.7)
}
const taps: { b: Button; at: number; up: number }[] = []
function tap(b: Button, delay: number) { taps.push({ b, at: st.time + delay, up: st.time + delay + 0.16 }) }
function ahem(b: Body) { b.throat = 1; s.throat(b.head, depth(b)); stir(b.id) }
/** Someone makes a noise. Two people check, by way of the doors, and wish they had not. */
function stir(id: string) {
  let n = 0
  for (const b of all) if (!b.real && b.inside && b.id !== id && n < 2 && b.rnd() < 0.7) { b.force = { look: glance(b, id), until: w.now + 500 + b.rnd() * 500 }; n++ }
}

/**
 * Look past somebody at the buttons for a moment and they shuffle out of the way. It is the one thing everybody in a lift
 * can read. A hand going for the door needs no moment: they step to whichever side the door is not.
 */
let wanting = 0
function makeWay(dt: number) {
  const door = holding === 'door' || handAsked > 0
  if (!door) {
    const { eye, dir } = me, k = -eye.z / dir.z
    const x = eye.x + dir.x * k, y = eye.y + dir.y * k
    const there = !w.outside && dir.z < -0.05 && Math.abs(x - PANEL.x) < 0.19 && Math.abs(y - PANEL.y) < PANEL.h / 2 + 0.06
    wanting = there || me.busy ? wanting + dt : 0
    if (wanting < 0.22) return
  }
  const to = door ? edge.x : PANEL.x
  for (const b of all) {
    if (b === mine || !b.inside || !b.settled && w.now > b.errandUntil) continue
    const line = to + (mine.at.x - to) * clamp(b.at.y / Math.max(0.3, mine.at.y))
    // whoever has the corner next to the door leaves it to you
    if (door && b.at.x * doorSide > 0.3 && b.at.y < 0.8 && mine.at.y < 1) { b.errandTo(doorSide * 0.74, 0.8, w.now + 1400); continue }
    if (b.at.y > mine.at.y - 0.15 || (Math.abs(b.at.x - line) > 0.4 && w.now > b.errandUntil)) continue
    b.errandTo(door ? doorSide * -0.62 : Math.max(-0.7, line - 0.46), clamp(b.at.y, 0.42, 1.2), w.now + 1400)
  }
}

// ---------- nothing happens, and somebody cannot stand it ----------
const blank = phone()
blank.glow.value = 0
scene.add(blank.root)
let blanked: Body | null = null, throatSeen = -1, blankSeen = -1
const lots = (n: number) => { const x = Math.sin(n * 127.1) * 43758.5453; return x - Math.floor(x) }
/** The same person for everyone watching, because only the clock is asked. */
function whose(n: number, free: boolean) {
  let best: Body | null = null, least = 2
  for (const b of all) {
    if (b.real || !b.inside || !b.ready || !b.settled || b.rider.k === 'phone' || (free && b.held?.hands)) continue
    const h = lots(n + (b.seed % 1000) * 0.37)
    if (h < least) { least = h; best = b }
  }
  return best
}
function awkward(now: number) {
  if (blanked && (now > blanked.pretend || !blanked.inside)) { blanked.pretend = 0; blanked = null }
  if (w.outside || w.stalled || g.met || !mine.entered || now - mine.entered < 9000) return
  const a = Math.floor(now / 34_000), b = Math.floor(now / 47_000)
  if (a !== throatSeen && now % 34_000 > 4000 + lots(a) * 26_000) { throatSeen = a; const x = whose(a, false); if (x) ahem(x) }
  // a phone comes out. It is off. It is looked at all the same
  if (b !== blankSeen && now % 47_000 > 3000 + lots(b + 0.5) * 36_000) { blankSeen = b; const x = whose(b + 0.5, true); if (x) { blanked = x; x.pretend = now + 5200; s.cloth(x.head, 0.5) } }
}

// ---------- a floor you got off at ----------
const LAMP = new THREE.Vector3(-(CAR.gap + 0.3), 1.22, CAR.landingZ - 0.012), OFF = new THREE.Vector3(0, 0, -1)
/** seconds you have stood on it, or -1; whether the lift has been called; how long you have looked as far round as you can */
const visit = { here: -1, called: false, edge: 0, free: true }
function turnRound(way: number) {
  mine.about = !mine.about
  mine.turnBy(way)
  me.centre()
  visit.edge = 0
  visit.free = false
}
function call() {
  if (visit.called || me.busy) return
  visit.called = true
  mine.errandTo(-0.34, -1.02, w.now + 60_000)
  mine.reachFor = LAMP
  mine.reachUntil = w.now + 1500
  me.reach(LAMP, OFF, 'point', () => { s.click(LAMP); hall.halo.visible = true; net.at(mine.rider.f); net.ask(1) }, 0.62, false, true)
}
/** Nobody turns you round but you, or ten seconds of it. Then you press the button, like anybody. */
function visiting(dt: number, near: boolean) {
  const r = mine.rider
  if (r.s === 1 && !w.outside && door < 0.01) visit.here = -1
  if (r.s === 1 || !w.outside) { mine.about = visit.called = false; if (r.s === 1) hall.halo.visible = true; if (visit.here >= 0) visit.here += dt; return }
  if (r.s === 0 && visit.here < 0) return
  if (visit.here < 0) { visit.here = 0; mine.about = true; hall.halo.visible = visit.called = false; me.centre() }
  if (mine.at.y < -0.75 || visit.here > 0) visit.here += dt
  const e = me.edge
  if (!e) visit.free = true
  visit.edge = e && visit.free ? visit.edge + dt : 0
  if (visit.here > 1.2 && visit.edge > (p.type === 'mouse' ? 0.9 : 0.35)) turnRound(e)
  else if (mine.about && (visit.called ? near : visit.here > 10)) turnRound(1)
  if (!mine.about && !visit.called && Math.cos(mine.heading) < -0.8) call()
}

// ---------- what a hand can do in here ----------
const OUT = new THREE.Vector3(0, 0, 1)
function reachButton(b: Button) {
  const far = Math.hypot(b.at.x - me.eye.x, b.at.z - me.eye.z)
  if (far > 0.95) mine.errandTo(0.2 + mine.at.x * 0.15, 0.66, w.now + 60_000)
  const seconds = 0.26 + clamp(far - 0.55) * 0.62
  mine.reachFor = b.at
  mine.reachUntil = w.now + seconds * 1000 + 500
  me.reach(b.at, OUT, 'point', () => {
    b.pressed = true
    s.click(b.at)
    taps.push({ b, at: -1, up: st.time + 0.14 })
    if (b.id === OPEN) net.send({ k: 'hold' })
    else if (b.id === SHUT) net.send({ k: 'shut' })
    else if (b.id < FLOORS.length) net.send({ k: 'press', f: b.id })
    else s.buzz(b.at)
  }, seconds)
}
const edge = new THREE.Vector3(), inward = new THREE.Vector3()
let doorSide = 1, handAsked = 0
/** The feet go at once, and so does the word to the doors. The hand waits until it can get there past people, not through them. */
function reachDoor() {
  doorSide = me.hit.x < 0 ? -1 : 1
  edge.set(0, clamp(me.eye.y - 0.21, 1.15, 1.5), CAR.doorZ - 0.01)
  follow()
  inward.set(-doorSide, 0, 0.25).normalize()
  // to one side of it, or you are the thing in the way
  mine.errandTo(doorSide * 0.29, 0.46, w.now + 60_000)
  handAsked = st.time
}
/** The hand rides on the edge of the door, wherever that is by now. */
const follow = () => { edge.x = doorSide * Math.max(0.015, door * CAR.gap - 0.02) }
function handOut() {
  if (!handAsked) return
  if (st.time - handAsked < 0.5 && blocked()) return
  handAsked = 0
  mine.reachFor = edge
  mine.reachUntil = w.now + 1400
  me.reach(edge, inward, 'flat', () => { net.send({ k: 'hold' }); if (door < 0.97) s.doorsMeet(0.25) }, 0.3 + clamp(mine.at.y - 0.5) * 0.35, true)
}
/** Whether anybody stands between this shoulder and that door. */
function blocked() {
  const x = mine.at.x + 0.16, z = mine.at.y, dx = edge.x - x, dz = edge.z - z, l = dx * dx + dz * dz
  for (const b of all) {
    if (b === mine || !b.inside || !b.root.visible) continue
    const k = clamp(((b.at.x - x) * dx + (b.at.y - z) * dz) / l)
    if (Math.hypot(x + dx * k - b.at.x, z + dz * k - b.at.y) < 0.28) return true
  }
  return false
}

// ---------- and what comes of it ----------
let heldAt = -1e12, owed: Body | null = null, owedAt = 0, noticed = -1e12
/** Whoever comes in through a door you are holding looks straight at you, and nods. */
function thanks(b: Body) {
  if (b === mine || w.now - heldAt > 3500) return
  noticed = w.now
  if (!b.real) b.thank(mine.id, 0, w.now, 1.9)
  owed = b
}
/** When the doors have shut and everybody is facing them again, somebody finds you in the steel and lets you know. */
function noticing() {
  if (holding === 'door' || holding === 'button' && door > 0.3) { heldAt = w.now; if (!owed && w.now - noticed > 25_000) owed = nearest() }
  if (!owed) return
  const b = owed
  if (b.real || w.now - heldAt > 20_000) { owed = null; return }
  if (door > 0.02 || w.outside || !mine.settled || !b.inside || !b.settled) { owedAt = w.now + 700; return }
  if (w.now < owedAt || g.met) return
  owed = null
  noticed = w.now
  b.thank(mine.id, 1, w.now, 2.6)
}
function nearest() {
  let best: Body | null = null, least = 9
  for (const b of all) if (!b.real && b.inside && b.ready && b.rider.k !== 'phone') { const d = b.at.distanceTo(mine.at); if (d < least) { least = d; best = b } }
  return best
}
function cough() {
  if (w.outside && door < 0.1) { s.throat(me.eye, depth(mine)); return }
  if (w.stalled > 1) { net.send({ k: 'laugh' }); s.laugh(me.eye, depth(mine)); mine.laughing = 2.4; laughed = Math.max(laughed, 1); for (const b of all) if (!b.real) b.laughing = 1.2 + b.rnd() * 2; return }
  net.send({ k: 'cough' })
  s.throat(me.eye, depth(mine))
  stir(net.me)
}
function togglePhone() { me.phone = !me.phone; mine.phone = me.phone; s.cloth(me.eye, 0.7) }
function shift(way: number) { me.shift(way); s.cloth({ x: me.eye.x, y: 0.9, z: me.eye.z }, 0.9); net.send({ k: 'shift' }) }

let begun = false
p.on('down', () => {
  if (!begun) return
  if (p.type !== 'mouse') me.land(w, mine, all, car.cop.buttons)
  const r = me.regard, b = me.button
  if (b && !w.outside) { reachButton(b); if (b.id === OPEN) { holding = 'button'; holdId = OPEN } return }
  if (r.kind === 'doorway' && !w.outside && door > 0.04) {
    // while they stand open the way out is a way out; once they move, or someone is running, it is a hand in the gap
    const running = net.doc?.who.some((x) => x.n && x.s === 0)
    if (door > 0.98 && net.doc?.door.to === 1 && !running && Math.abs(me.hit.x) < CAR.gap * 0.8) { net.ask(2); return }
    reachDoor()
    holding = 'door'
  }
})
p.on('up', () => { holding = null; holdId = -1 })
p.on('tap', () => {
  if (!begun) return
  if (w.outside) { if (visit.here > 0.8) { if (mine.about) turnRound(1); else call() } return }
  const r = me.regard
  if (r.kind !== 'button' && r.kind !== 'floor') me.turnTo()
  if (r.kind === 'self') cough()
  else if (r.kind === 'floor' || (me.phone && me.dir.y < -0.25)) togglePhone()
})
window.addEventListener('keydown', (e) => {
  if (!begun || e.repeat || e.metaKey || e.ctrlKey) return
  if (e.code === 'KeyC') cough()
  else if (e.code === 'KeyP') togglePhone()
  else if (visit.here > 0.8 && w.outside) { if (/^(Space|Arrow(Up|Down)|Key[WS])$/.test(e.code)) { e.preventDefault(); if (mine.about) turnRound(1); else call() } }
  else if (e.code === 'KeyA' || e.code === 'ArrowLeft') shift(-1)
  else if (e.code === 'KeyD' || e.code === 'ArrowRight') shift(1)
  else if (e.code === 'Space') { e.preventDefault(); if (!w.outside && door > 0.04) { reachDoor(); holding = 'door' } }
  else if ((e.code === 'ArrowUp' || e.code === 'KeyW') && !w.outside && door > 0.95) net.ask(2)
})
window.addEventListener('keyup', (e) => { if (e.code === 'Space') holding = null })

// ---------- every frame ----------
const byId = new Map<string, Body>([['me', mine]])
function people_() {
  const d = net.doc
  if (!d) return
  if (swapped) {
    // the lift I had to myself turns out not to be the one everybody else is in
    swapped = false
    for (const b of all) if (b !== mine) { byId.delete(b.id); s.leak(b.id, null, 0); b.dispose() }
    all.length = 0
    all.push(mine)
    if (mine.inside) blackout = 1
  }
  if (mine.id !== net.me) { byId.delete(mine.id); mine.id = net.me; byId.set(mine.id, mine) }
  for (const r of d.who) {
    let b = byId.get(r.i)
    if (!b) {
      b = new Body(r.i, r, false)
      b.onStep = step
      byId.set(r.i, b)
      all.push(b)
      b.place(w.now)
      b.load(scene, hot.prepare).catch((e) => console.warn(String(e)))
    }
    if (b === mine && b.rider.s === 1 && r.s === 0) blackout = 1
    b.rider = r
    if (b === mine && r.s === 1 && b.at.y < -1 && w.now - r.t > 9000) blackout = 1
  }
  for (let i = all.length - 1; i >= 0; i--) {
    const b = all[i]
    if (b === mine || d.who.some((r) => r.i === b.id)) continue
    all.splice(i, 1)
    byId.delete(b.id)
    s.leak(b.id, null, 0)
    b.dispose()
  }
}
const feet = new THREE.Vector3()
function step(b: Body, hard: number) { if (b.root.visible || b.mine) s.step(feet.set(b.at.x, 0, b.at.y), hard, b.at.y < -0.1) }
mine.onStep = step

function others() {
  looks.clear()
  const peers = net.peers()
  if (peers) for (const peer of peers.values()) {
    const b = byId.get(peer.id)
    if (!b) continue
    const x = peer.state
    b.phone = x.h === 1
    if (typeof x.l === 'string' && byId.has(x.l)) { b.told = glance(b, x.l, x.v === 0 ? 0 : 1); looks.set(b.id, x.l) }
    else if (Array.isArray(x.g) && x.g.length === 2 && x.g.every(Number.isFinite)) {
      const y = x.g[0], q = clamp(x.g[1], -1.4, 1.2)
      b.toldPoint.set(b.head.x - Math.sin(y) * Math.cos(q) * 2, b.head.y + Math.sin(q) * 2, b.head.z - Math.cos(y) * Math.cos(q) * 2)
      b.told = x.h === 1 ? PHONE : POINT
    }
  }
}
const POINT = { kind: 'point' } as const, PHONE = { kind: 'phone' } as const

let still = false
const frame = (dt: number) => {
  if (still) { net.skip(-dt * 1000); dt = 1e-5 }
  net.update(dt)
  const now = (w.now = net.now)
  people_()
  others()
  const d = net.doc
  const before = door
  if (d) {
    feel(d.leg, now, f)
    door = doorAt(d.door, now)
    w.floor = d.leg.b
    if (d.leg.t !== legSeen) { legSeen = d.leg.t; dinged = braked = false; if (d.leg.a !== d.leg.b) s.brake(0.22) }
    if (d.leg.a !== d.leg.b) {
      const left = trip(d.leg).arrive - f.seconds
      const near = !w.outside || d.leg.b === mine.rider.f
      if (!dinged && left < 0.9 && left > -0.5) { dinged = true; if (near) s.ding(d.leg.b > d.leg.a, { x: 0, y: 2.25, z: w.outside ? -0.4 : 0.1 }) }
      if (!braked && f.arrived && left > -1) { braked = true; if (near) s.brake(0.42) }
    }
  } else { f.y = (home >= 5 ? home - 3 : home + 3) * STOREY; f.v = f.a = f.motor = 0 }
  doorSpeed = damp(doorSpeed, (door - before) / dt, 24, dt)
  if (before > 0.02 && door <= 0.02) s.doorsMeet(0.7)
  if (before <= 0.001 && door > 0.001) s.doorsStart()
  w.y = f.y
  w.a = f.a
  w.open = door
  w.level = f.arrived
  w.moving = clamp(Math.abs(f.v) / 1.5)
  w.stalled = f.stalled

  // ---------- which side of the doors the world is measured from ----------
  w.outside = mine.at.y < CAR.landingDoorZ
  const mineFloor = mine.rider.s === 0 || w.outside ? mine.rider.f : w.floor
  if (w.outside) { w.carBase = f.y - mineFloor * STOREY; w.landBase = 0 } else { w.carBase = 0; w.landBase = w.floor * STOREY - f.y }
  car.root.position.y = w.carBase
  ground.position.y = w.landBase
  car.root.visible = !w.outside || door > 0.001 || Math.abs(w.carBase) < 0.4
  const shown = w.outside ? mineFloor : w.floor
  w.shown = shown
  const there = FLOORS[shown]
  const seen = w.outside || door > 0.001
  // drawn once behind shut doors as the trip begins, so that nothing is new when they part
  w.rehearse = !!d && door < 0.001 && !(w.outside && there.place === 'beach') && (f.seconds > 0.4 && f.seconds < 0.55 || f.seconds > 2 && f.seconds < 2.15)
  ground.visible = seen || w.rehearse
  for (const x of floors.all()) x.root.visible = false
  const set = floors.get(there.place)
  if (set) set.root.visible = true
  else floors.make(there.place)
  hall.name(there.label)
  hall.lone = there.place === 'beach' && w.outside
  if (set?.round) set.round.visible = w.outside
  if (set && ground.visible) {
    const cues = set.air.cues
    if (cues && visit.here > 0) for (let i = 0; i < cues.length; i++) if (visit.here >= cues[i] && visit.here - dt < cues[i]) s.happen(there.place, i)
    set.air.tick?.(dt, st.time, visit.here, camera.position)
    mine.stand = set.air.stand ?? -1.3
    me.tip = set.air.tip ?? 0
  }

  for (const l of car.leaves) { l.root.position.x = l.side * door * CAR.gap; l.tilt.value.set(l.side * 0.0014 + 0.0004 + Math.sin(st.time * 31 + l.side) * 0.0001 * w.moving + doorSpeed * 0.0012, l.side * 0.0011 + Math.sin(st.time * 23.7) * 0.0004 * w.moving) }
  const outer = !w.outside || Math.abs(w.carBase) < 0.05 ? door : 0
  for (const l of hall.leaves) l.root.position.x = l.side * outer * CAR.gap
  car.climb.value = f.y
  car.crack.visible = door < 0.02

  // ---------- numbers ----------
  const at = Math.max(0, Math.min(FLOORS.length - 1, Math.round(f.y / STOREY)))
  const dir = d && !f.arrived && !w.stalled ? Math.sign(d.leg.b - d.leg.a) : 0
  const label = w.stalled > 0.6 ? '-' : FLOORS[at].label
  car.num.show(label, dir, st.time)
  hall.num.show(label, dir, st.time)
  car.num.power.value = w.stalled ? 0.55 : 1
  let real = 0
  if (d) for (const r of d.who) if (r.r && r.s === 1) real++
  car.cert.draw(Math.max(1, real))

  // ---------- lamps ----------
  if (st.time > flickNext && !reducedMotion) {
    // never more than two dips in a second
    const bad = Math.sin(st.time * 0.23) > 0.35
    flick = flick < 0.9 ? 1 : rnd() < (bad ? 0.7 : 0.25) ? rnd.range(0.12, 0.55) : 1
    if (flick < 0.9 || rnd() < 0.3) s.relay()
    flickNext = st.time + (flick < 0.9 ? rnd.range(0.05, 0.13) : rnd.range(0.55, bad ? 1.6 : 6))
  }
  const q = w.stalled
  const dip = !q ? 1 : q < 0.12 ? 1 : q > 1.3 && q < 1.62 ? 0.34 : q > 16.6 ? smooth(q, 16.6, 16.75) * (q < 16.95 ? 0.6 : 1) : 0.02
  lampL = damp(lampL, dip, 26, dt)
  lampR = damp(lampR, dip * flick, 34, dt)
  // the battery lamp comes on a breath later: enough to see who you are stuck with
  const battery = smooth(q, 0.9, 1.5) * (q < 16.7 ? 1 : 0)
  car.lamps[0].value = lampL
  car.lamps[1].value = lampR * 0.9
  steel.lamps.value = lampL * 0.66 + lampR * 0.34 + battery * 0.09
  steel.open.value = w.outside ? 0 : door
  const base = w.carBase
  key.position.set(-0.52, base + CAR.h - 0.05, 0.42); key.target.position.set(0.16, base, 0.98)
  second.position.set(0.56, base + CAR.h - 0.05, 0.5); second.target.position.set(0.05, base, 0.9)
  // on the landing the shut doors throw some of the floor's own light back at whoever waits
  const shutOut = w.outside ? 1 - door : 0
  bounce.position.set(0.05 + shutOut * 0.3, base * (1 - shutOut) + 1.36 + shutOut * 0.2, 0.14 - shutOut * 0.95); under.position.set(0, base + 0.3, 0.95)
  const spill = w.outside ? door : 1
  key.intensity = 11 * lampL * spill
  second.intensity = 5.4 * lampR * spill
  bounce.color.set(battery ? '#ffa866' : '#fff0de')
  bounce.intensity = (1.3 * (lampL * 0.7 + lampR * 0.3) + battery * 1.15) * spill + shutOut * 0.8
  under.intensity = (0.9 * lampL + battery * 0.16) * spill
  const air = set?.air
  if (air) {
    const k = w.outside ? 2.2 : smooth(door, 0, 0.12)
    sun.color.set(air.sun.color); sun.intensity = air.sun.power * k; sun.angle = air.sun.angle; sun.penumbra = air.sun.soft
    sun.position.fromArray(air.sun.from).y += w.landBase; sun.target.position.fromArray(air.sun.to).y += w.landBase
    fill.color.set(air.fill.color); fill.intensity = air.fill.power * (w.outside ? 2.3 : door * 2.1); fill.distance = air.fill.far
    fill.position.fromArray(air.fill.at).y += w.landBase
    steel.outside.value.set(air.glow).multiplyScalar(2.2)
  }
  spark.position.set(0.12, (w.outside ? 0 : base) + 2.05, w.outside && !shutOut ? -0.1 : -0.35)
  spark.intensity = EYES * (w.outside ? 1 : (lampL * 0.75 + lampR * 0.25) * 0.92 + battery * 0.24 + 0.02)
  scene.environmentIntensity = damp(scene.environmentIntensity, w.outside ? 0.62 : 0.72 * (steel.lamps.value * 0.94 + 0.06), 8, dt)

  // ---------- bodies, eyes, hands ----------
  separate(all)
  for (const b of all) {
    const was = b.at.y
    b.update(dt, w, all)
    if (b.rider.s === 1 && was < 0 && b.at.y >= 0) w.newcomer = { id: b.id, at: now }
    if (b.rider.s === 1 && was < -0.6 && b.at.y >= -0.6) thanks(b)
    if (b.rider.k === 'headphones') s.leak(b.id, b.root.visible && b.ready ? b.head : null, b.seed)
    if (b.rider.k === 'phone' && b.inside && !w.outside && b.rnd() < dt / 40) s.buzz(b.head)
  }
  const talk = me.regard
  if (begun) {
    if (talk.kind === 'who') looks.set(mine.id, talk.id)
    g.update(w, mine, all, looks, warm)
  }
  me.update(dt, w, mine, all, car.cop.buttons)
  mine.told = me.regard.kind === 'who' ? glance(mine, me.regard.id, me.regard.via) : me.phone && me.dir.y < -0.2 ? PHONE : POINT
  mine.toldPoint.copy(me.eye).addScaledVector(me.dir, 2)
  if (begun && now > sayNext) { sayNext = now + 95; net.say({ g: [+Math.atan2(-me.dir.x, -me.dir.z).toFixed(2), +Math.asin(clamp(me.dir.y, -1, 1)).toFixed(2)], l: mine.told.kind === 'who' ? me.regard.id : null, v: me.regard.via, h: me.phone ? 1 : 0 }) }

  // ---------- fingers on buttons ----------
  for (let i = taps.length - 1; i >= 0; i--) {
    const x = taps[i]
    if (x.at >= 0 && st.time > x.at) { x.b.pressed = true; s.click(x.b.at); x.at = -1 }
    if (x.at < 0 && st.time > x.up && holdId !== x.b.id) { x.b.pressed = false; s.click(x.b.at, true); taps.splice(i, 1) }
  }
  if (holding && st.time > holdNext) { holdNext = st.time + 0.38; net.send({ k: 'hold' }); me.stay(); mine.reachUntil = now + 700 }
  follow()
  if (begun) { handOut(); makeWay(dt); noticing(); awkward(now) }
  blank.root.visible = !!blanked && blanked.root.visible
  if (blanked?.who) { blank.root.visible &&= blanked.pretend - now < 4700; inHand(blanked.who, 'R', blank.root, blanked.head) }
  if (!me.busy && !handAsked) mine.errandUntil = 0
  car.cop.update(dt, d?.calls ?? [], holdId, now)

  // ---------- the turn ----------
  if (q > 0) {
    if (!stallSeen) { stallSeen = now; laughed = 0; s.brake(1); me.nod(-0.5) }
    const funny = all.filter((b) => !b.real && b.inside && b.ready).sort((a, b) => (a.seed % 1000) - (b.seed % 1000))
    if (q > 10.4 && laughed < 1) { laughed = 1; const b = funny[0]; if (b) { b.laughing = 3.4; s.laugh(b.head, depth(b)) } else s.laugh({ x: -0.3, y: 1.6, z: 1.3 }, 0.4) }
    if (q > 12.3 && laughed < 2) { laughed = 2; for (const [i, b] of funny.entries()) b.laughing = Math.max(b.laughing, 1.4 + i * 0.5); const b = funny[1]; if (b) s.laugh(b.head, depth(b), true) }
    if (q > 16.6 && laughed < 3) { laughed = 3; s.relay(); s.relay() }
  } else if (stallSeen) { stallSeen = 0; warm = true }

  // ---------- getting out, and wanting back in ----------
  if (begun && d) visiting(dt, d.leg.b === mine.rider.f && (dinged && d.leg.a !== d.leg.b || door > 0.02))

  if (blackout) {
    if (blackout === 1) { st.look({ fade: 1 }, 0.12); blackout = 2 + st.time }
    else if (st.time - blackout + 2 > 0.3) { mine.place(now); st.look({ fade: 0 }, 0.7); blackout = 0 }
  }
  s.update(dt, { v: f.v, a: f.a, motor: f.motor, y: f.y, open: door, doorSpeed, lamps: lampR, stalled: q, inside: !w.outside, place: there.place, floor: shown })

  if (begun) words()
}
st.tick(frame, 0)

// ---------- the steel is drawn last, when everyone is where they are going to be ----------
const behind: THREE.Object3D[] = [], ahead = new THREE.Vector3()
let turn = 0
st.tick(() => {
  // nobody in a lift moves fast enough for a shadow to need every frame, so the two lamps take turns
  turn++
  // with your back to the steel there is nothing to reflect, and that is a second drawing of everything saved
  const half = Math.tan((camera.fov * Math.PI) / 360) * Math.hypot(1, camera.aspect), way = camera.getWorldDirection(ahead).z * (w.outside ? 1 : -1)
  const steelSeen = way > -half / Math.hypot(1, half) - 0.03
  key.shadow.needsUpdate = key.intensity > 0.01 && turn % 2 === 0
  sun.shadow.needsUpdate = sun.intensity > 0.01 && turn % 2 === 1
  if (!steelSeen) return
  behind.length = 0
  if (w.outside) { behind.push(car.root); for (const b of all) if (b.at.y > CAR.landingDoorZ) behind.push(b.root, ...(b.held?.loose ?? [])) }
  else { behind.push(ground); for (const b of all) if (b.at.y < CAR.doorZ) behind.push(b.root, ...(b.held?.loose ?? [])) }
  m.render(w.outside ? CAR.landingDoorZ - 0.015 : CAR.doorZ, behind)
}, 99)

// ---------- arriving ----------
// what you see first is made ready first: the landing and yourself. The car and the strangers are made while you read
car.root.visible = false
const t = title(st, { name: 'a lift full of strangers', line: 'face the front', enter: 'get in', note: 'voices: elevenlabs.io' })
await st.ready()
hot.heard()
let built = false
void hot.prepare(car.root).then(() => { built = true })
if (import.meta.env.DEV) (window as any).__test = {
  lights: [key, second, bounce, under, sun, fill], ground,
  net, all, me, w, mine, gaze: g, floors, scene, car, cast, mirror: m, steel, visit, spark, fine, blank, smiles, floorsMade: () => [...floors.all()].length, grip: GRIP, press: reachButton, flat: new THREE.MeshBasicNodeMaterial({ color: '#888' }),
  owing: () => JSON.stringify({ owed: owed?.id, in: Math.round(owedAt - w.now), held: Math.round(w.now - heldAt), noticed: Math.round(w.now - noticed), glad: all.map((b) => [b.id, +b.glad.toFixed(1), +b.smile.toFixed(2), b.settled, +b.v.length().toFixed(3)]) }),
  /** Everything stops, so that a slow camera photographs the moment it was asked for. */
  still(v: boolean) { still = v },
  /** Lets time pass without drawing it. */
  skip(seconds: number) { for (let i = 0; i < seconds * 30; i++) { net.skip(1000 / 30); frame(1 / 30) } },
  stall() { const d = net.doc!; d.leg = { ...d.leg, s: [Math.max(0.1, (w.now - d.leg.t) / 1000), 19] }; d.v++ },
  go(n: number) { const d = net.doc!; d.calls = [n]; d.shut = Math.min(d.shut, w.now); for (const r of d.who) if (!r.r) r.to = n === r.to ? (n + 1) % 9 : r.to },
  /** Everyone stops what they are doing and looks at you in the steel. */
  stare(i = 0) { const b = all.filter((x) => !x.real && x.inside)[i]; b.force = { look: glance(b, mine.id), until: w.now + 330 + 520 + 160 }; return b.head.toArray() },
}
// the first four strangers, then the rest of the building, arrive while somebody is reading the title
const strangers = deck.filter((id) => id !== who)
/** One of each is kept, unseen: as long as it lives, so do its shaders. */
const kept: Person[] = []
const fetchBody = (id: PersonId) => person(id).then(async (x) => { eyes(x).update(0); await hot.prepare(x.root); kept.push(x); return [id] }).catch((e) => { console.warn(String(e)); return [] })
const four = Promise.all(strangers.slice(0, 4).map(fetchBody)).then((all) => { cast.push(...all.flat()) })
const LATER = ['office', 'corridor', 'lobby', 'party', 'beach', 'carpark', 'works'] as const
void four.then(async () => { for (const x of LATER) await floors.make(x).catch((e) => console.warn(String(e))) })
await t.begun
begun = true
// lifts take their time. This one also waits until it can be drawn
const called = st.time
const off = st.tick(() => { if (!built && st.time < called + 8) return; off(); net.start(home) }, 98)
// nobody new gets on for a while, so whoever they are can come over the wire meanwhile, one at a time
void (async () => {
  await four
  const pause = (seconds: number) => new Promise<void>((ok) => { const until = st.time + seconds, off = st.tick(() => { if (st.time > until) { off(); ok() } }, 98) })
  for (const [i, id] of strangers.slice(4, 9).entries()) { await pause([14, 8, 40, 60, 120][i]); cast.push(...(await fetchBody(id))) }
})()
