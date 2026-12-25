import * as THREE from 'three/webgpu'
import { uniform } from 'three/tsl'
import { hdri } from '@core/assets'
import { audio } from '@core/audio'
import { head } from '@core/camera'
import { clamp, damp, smooth, story } from '@core/feel'
import { hand, type HandPose } from '@core/hand'
import { pointer } from '@core/pointer'
import { coarse, fixedClock, reducedMotion, stage } from '@core/stage'
import { title } from '@core/title'
import { book, type Line } from './book'
import { hold } from './hold'
import { encoder, thinner } from './ink/codec'
import { field } from './ink/field'
import { PENS, penIndex } from './ink/pens'
import { H, W } from './ink/size'
import { freshBall, stroke, type Ball, type Stroke } from './ink/stroke'
import { tooth } from './ink/tooth'
import { lights, SUN } from './light'
import { pad as makePad, THICK } from './pad'
import { people } from './people'
import { rack as makeRack, type Resting } from './rack'
import { BACK, FRONT, shop as makeShop, type Loose } from './shop'
import { sound } from './sound'
import { tall } from './tall'
import { torn as makeTorn } from './torn'

const query = new URLSearchParams(location.search)
const st = await stage({
  slug: 'penpad', fov: 36, near: 0.02, far: 12, dof: true, gi: query.has('gi') ? { intensity: 3, radius: 1.2, thickness: 0.08, ao: 1 } : false,
  look: { exposure: 1.16, contrast: 1.16, saturation: 1, warmth: 0.06, bloom: 0.16, bloomThreshold: 1.4, vignette: 0.34, grain: 0.03, focus: 0.55, focusRange: 0.3, bokeh: 1, shadows: '#7b8285', highlights: '#83807a' },
})
const { scene, camera } = st
const p = pointer(st)
const seq = story(st)

// ---------- the place
const env = await hdri('empty_play_room')
scene.environment = env
scene.environmentIntensity = 0.16
scene.environmentRotation.y = 2.2
scene.background = new THREE.Color('#0b0d0c')
const light = lights(scene)
const [shop, grip, left, f] = await Promise.all([
  makeShop(scene, env, st.renderer, coarse), hold(scene), hand({ side: 'left', skin: 'brown', sleeve: 'shirt', pose: 'rest' }),
  field(st.renderer, Math.min(coarse ? 2048 : 4096, (st.renderer.backend as any).device.limits.maxTextureDimension2D), tooth()),
])
const other = (query.get('pad') ?? '').replace(/[^a-z0-9]/g, '').slice(0, 12)
const name = other && '-' + other
const pages = book(f, name)
const pad = makePad(scene, f, { sun: uniform(SUN) as any, sunColour: light.sunColour as any, tube: light.tube as any }, shop.mugs)
shop.arrange(tall())
const rack = makeRack(scene, shop)
const under = makeTorn(shop.under, pages, f)
const snd = sound({ tube: new THREE.Vector3(0, 0.9, -1), bell: shop.bell.root.position, street: new THREE.Vector3(-1.5, 0.3, 3) })

left.root.visible = false
left.life = 0.6
left.elbow = new THREE.Vector3(-0.42, 0.04, 0.46)
scene.add(left.root)

// ---------- where the eyes go
const view = { eye: new THREE.Vector3(), target: new THREE.Vector3() }
// the gaze follows the pointer about the counter, but a head bent over a line of writing keeps still
const gaze = { at: new THREE.Vector2() }, glance = new THREE.Vector2()
const h = head(st, gaze as unknown as typeof p, { eye: view.eye, target: view.target, yaw: coarse ? 0 : 0.03, pitch: coarse ? 0 : 0.02, lean: 0.016, sway: 0.5 })
let near = 0
let writing: Writing | null = null
let nearAt = new THREE.Vector2(W / 2, H / 2)
let where: 'door' | 'pad' | 'glass' = 'door'
const lookAt = new THREE.Vector3()
function frame(cut = false) {
  const a = camera.aspect, TALL = tall()
  // narrow screens step back until the sheet fits across, and look down more steeply
  const wide = Math.max(1, 1.24 / a), back = TALL ? Math.max(1, 0.86 / a) : wide, steep = TALL ? 1 : clamp((1 - a) / 0.5)
  if (where === 'door') { view.eye.set(-0.16 * Math.min(1, a), 0.36, 0.66 + 0.2 * (back - 1)); view.target.set(0.015, -0.02, -0.12) } else if (where === 'pad') {
    view.eye.set(0.012 * (1 - steep), (0.4 + 0.043 * steep) * back, (0.288 - 0.072 * steep) * back + 0.012 * steep); view.target.set(0.006 * (1 - steep), 0, -0.026 + 0.038 * steep)
    if (near > 0) {
      pad.toWorld(nearAt.x, nearAt.y, lookAt)
      view.target.lerp(lookAt, near * 0.9)
      view.eye.lerp(lookAt.clone().add(new THREE.Vector3(0.004, 0.17 * Math.max(1, back * 0.7), 0.125)), near)
    }
  } else { view.eye.set(under.look.x, 0.27 * wide, under.look.z + (TALL ? 0.1 : 0.2)); view.target.set(under.look.x, -0.08, under.look.z - (TALL ? 0.06 : 0)) }
  if (cut) h.cut()
}
let upright = tall()
st.resize(() => {
  // a line drawn while the window is changing under it would leap
  if (writing) stop()
  if (tall() !== upright) {
    upright = tall()
    shop.arrange(upright)
    rack.settle()
    under.arrange()
    near = 0
    if (where === 'glass') where = 'pad'
  }
  frame()
})
frame(true)

// ---------- the sheets
const known = await pages.torn(8)
let sheet = known.length ? Math.max(...known.map((x) => x.n)) + 1 : 0
await Promise.all([pages.get(sheet), pages.get(sheet - 1), pages.get(sheet + 1)])
/** The one that can be written on right now. */
const open = () => sheet + (pad.lie === 'over' || pad.lie === 'held' ? 1 : 0)
await under.fill([...known, { n: -1, at: MADE() }, { n: -2, at: MADE() }])
pages.draw(sheet)
function MADE() { return Date.UTC(2026, 11, 24, 10) }

let coming = false, rung = -9, tornAt = -99
const crowd = people(scene, f, pad, {
  name,
  sheet: open,
  onLine: (l) => pages.add(l),
  onBell: () => { if (st.time - rung > 0.25) { rung = st.time; ring(false) } },
  // a sheet comes off when it is full, and one at a time
  onTear: (n) => { if (n === sheet && !coming && st.time - tornAt > 20 && pages.fullness(n) >= 0.9) { coming = true; void tornByOther(n, Math.round(crowd.room.now())).finally(() => { coming = false }) } },
})

// ---------- the pen in the hand
let holding: Resting | null = null
let busy = false
const balls = new Map<number, { ball: Ball; idle: number }>()
PENS.forEach((s, i) => { if (s.kind === 'ball') balls.set(i, { ball: freshBall(), idle: 0 }) })

const first = rack.pens[penIndex('ball-blue')]
{
  const tip = pad.toWorld(128, 148, new THREE.Vector3()), end = pad.toWorld(209, 176, new THREE.Vector3())
  tip.y += 0.0032; end.y += 0.0052
  rack.lay(first, tip, end.sub(tip))
}
grip.visible = false
grip.tip.set(0.3, 0.12, 0.4)

const ray = new THREE.Raycaster()
const eyes = new THREE.PerspectiveCamera()
const mm = new THREE.Vector2(), aim = new THREE.Vector3()
let hover: Resting | null = null
let over: 'page' | 'corner' | 'turned' | 'bell' | 'glass' | 'loose' | 'counter' | 'none' = 'none'
/** Pressed while the hand was still fetching something: the press waits, and so does the next pen. */
let early: PointerEvent | null = null
let next: Resting | null = null
let touched: Loose | null = null
/** A tap on the glass with the pen: where, and how much of it is left. */
const tapAt = new THREE.Vector3()
let tapping = 0
let turning = false
let blend = 1

interface Writing { id: number; ink: Stroke; line: Line; enc: (x: number, y: number, t: number, p: number) => string; thin: ReturnType<typeof thinner>; t0: number; fresh: string; sent: number; first: boolean; x: number; y: number; vx: number; vy: number; last: number; points: number; turn: number; dir: number }
interface Sample { x: number; y: number; t: number; p: number; tilt: number }
const samples: Sample[] = []
const now = (e?: PointerEvent): number => (fixedClock || !e ? (fixedClock ? st.time : performance.now() / 1000) : e.timeStamp / 1000)
const press = (e: PointerEvent) => (e.pointerType === 'pen' || (e.pointerType === 'touch' && e.pressure > 0 && e.pressure !== 0.5 && e.pressure !== 1) ? e.pressure : -1)
const lie = (e: PointerEvent) => (e.pointerType === 'pen' ? clamp((Math.hypot(e.tiltX, e.tiltY) - 38) / 20) : 0)

window.addEventListener('pointermove', (e) => {
  if (!writing) return
  const all = e.getCoalescedEvents?.() ?? []
  for (const c of all.length ? all : [e]) samples.push({ x: c.clientX, y: c.clientY, t: now(c), p: press(c), tilt: lie(c) })
}, { passive: true })

/** Screen to a ray, through the eyes as they were when the pen touched down: breathing must not draw. */
function look(x: number, y: number, frozen = false) {
  ray.setFromCamera(air2.set((x / innerWidth) * 2 - 1, 1 - (y / innerHeight) * 2), frozen ? eyes : camera)
  return ray.ray
}
const air2 = new THREE.Vector2()
/** A finger holds the pen by its grip: the point is a little way up from it, where you can see it. */
const thumb = () => p.type === 'touch' || (coarse && !p.touched)
const reachX = () => (thumb() ? -10 : 0), reachY = () => (thumb() ? -34 : 0)
const rawX = () => ((p.raw.x + 1) / 2) * innerWidth, rawY = () => ((1 - p.raw.y) / 2) * innerHeight

let strokes = 0
let begun = false
let pinch = 0
const fingers = new Map<number, { x: number; y: number }>()
st.canvas.addEventListener('pointerdown', (e) => {
  if (!begun || e.button !== 0) return
  fingers.set(e.pointerId, { x: e.clientX, y: e.clientY })
  if (fingers.size > 1) { if (writing) stop(); pinch = spread(); return }
  p.raw.set((e.clientX / innerWidth) * 2 - 1, 1 - (e.clientY / innerHeight) * 2)
  sense(e.pointerType === 'touch')
  if (where === 'glass') { where = 'pad'; frame(); return }
  if (busy) {
    if (hover && hover !== holding) next = hover
    else if (over === 'page') { early = e; next = null }
    if (hover || over === 'page') return
  } else if (hover) { void swap(hover); return }
  if (over === 'bell') { ring(true); return }
  if (over === 'corner' || over === 'turned') { lift(); return }
  if (over === 'glass') { const l = under.pick(ray.ray); if (l) { where = 'glass'; under.look.copy(l.at); t.say(l.words, 5); frame() } return }
  if (over === 'loose' || over === 'counter') { tap(); return }
  if (over === 'page' && holding && !busy) start(e)
  else if (over === 'page' && !holding && !busy) void swap(first.state === 'home' ? first : rack.pens[0], e)
})
window.addEventListener('pointermove', (e) => {
  const q = fingers.get(e.pointerId)
  if (!q) return
  q.x = e.clientX; q.y = e.clientY
  if (fingers.size > 1) { const s = spread(); lean((s - pinch) / 260); pinch = s }
})
const spread = () => { const [a, b] = [...fingers.values()]; return Math.hypot(a.x - b.x, a.y - b.y) }
const lift2 = (e: PointerEvent) => { fingers.delete(e.pointerId); early = null; stop(); if (turning) { turning = false; pad.release(); if (pad.lie === 'over') snd.land(-0.1) } }
window.addEventListener('pointerup', lift2)
window.addEventListener('pointercancel', lift2)
window.addEventListener('blur', () => { fingers.clear(); early = null; stop(); if (turning) { turning = false; pad.release() } })

/** Bend closer, or stand up again. */
function lean(by: number) {
  if (where !== 'pad') return
  const was = near
  near = clamp(near + by)
  if (near > 0 && was < 0.02 || by > 0) { if (pad.toPage(look(rawX(), rawY()), mm, true)) nearAt.lerp(mm.set(clamp(mm.x, 20, W - 20), clamp(mm.y, 20, H - 15)), was < 0.02 ? 1 : 0.12) }
  frame()
}

// ---------- writing

function start(e: PointerEvent) {
  eyes.copy(camera)
  eyes.updateMatrixWorld()
  if (!pad.toPage(look(e.clientX + reachX(), e.clientY + reachY(), true), mm)) return
  const k = holding!.index, pen = PENS[k], b = balls.get(k)
  const seed = Math.floor(Math.random() * 1000), pr = press(e), tilt = lie(e)
  const line: Line = { n: open(), k, s: seed, d: '' }
  if (b && !b.ball.caught) line.w = [Math.round(b.ball.dist), Math.round(b.ball.turn * 10)]
  if (pr >= 0) line.p = 1
  if (pen.kind === 'lead' && tilt > 0.4) line.l = Math.round(tilt * 100)
  const enc = encoder(pr >= 0)
  const w: Writing = {
    id: (Math.random() * 1e9) | 0, line, enc, t0: now(e), fresh: '', sent: 0, first: true, x: mm.x, y: mm.y, vx: 0, vy: 0, last: now(e), points: 0, turn: 0, dir: 0,
    ink: stroke(f, pen, { seed: seed / 1000, ball: b?.ball, tilt: line.l === undefined ? undefined : line.l / 100 }),
    thin: thinner((x, y, t2, pp) => { const s = enc(x, y, t2, pp); w.fresh += s; w.line.d += s; w.points++ }),
  }
  writing = w
  samples.length = 0
  put(w, mm.x, mm.y, 0, pr)
  slip.copy(grip.tip).sub(pad.toWorld(mm.x, mm.y, writtenAt))
  snd.tap(0.8 + pen.heft * 0.55)
  p.pressure = 0
  strokes++
}

function put(w: Writing, x: number, y: number, t2: number, pr: number) {
  w.ink.add(x, y, t2, pr)
  w.thin.add(x, y, t2, pr)
}

/** Mice report whole pixels. At a crawl that shows, so slow hands are smoothed and fast ones are left alone. */
function sample(w: Writing, s: Sample) {
  if (!pad.toPage(look(s.x + reachX(), s.y + reachY(), true), mm, true)) return
  if (mm.x < -1 || mm.x > W + 1 || mm.y < 4 || mm.y > H + 1) { stop(); return }
  const dt = Math.max(0.0005, s.t - w.last)
  const kv = 1 - Math.exp(-dt / 0.03)
  w.vx += ((mm.x - w.x) / Math.max(dt, 0.004) - w.vx) * kv; w.vy += ((mm.y - w.y) / Math.max(dt, 0.004) - w.vy) * kv
  const cut = (p.type === 'mouse' ? 5 : 11) + Math.hypot(w.vx, w.vy) * 0.11
  const k = 1 - Math.exp(-dt * cut * 6.2832)
  w.x += (mm.x - w.x) * k; w.y += (mm.y - w.y) * k
  w.last = s.t
  put(w, w.x, w.y, s.t - w.t0, s.p)
  if (w.points > 1500) stop()
}

function stop() {
  const w = writing
  if (!w) return
  writing = null
  w.ink.end()
  w.thin.end()
  crowd.room.send({ a: w.id, ...(w.first ? { l: head2(w.line) } : {}), d: w.fresh, e: 1 })
  if (w.line.d.length > 1) {
    pages.keep(w.line).catch(() => {})
    if (pages.fullness(w.line.n) >= 1 && w.line.n === sheet) seq.wait(0.8).then(() => t.say('this sheet is full. pull it off.', 6))
  }
  samples.length = 0
  snd.pen({ v: 0, p: 0, kind: 'gel', turn: 0, pan: 0 })
}
const head2 = (l: Line) => { const { d, ...rest } = l; void d; return rest }

// ---------- taking a pen, putting one back

const penSound = (r: Resting) => (r.where === 'mug' ? (r.mug === 0 ? 'steel' : 'clay') : r.where === 'tray' ? 'tin' : 'pad') as 'steel' | 'clay' | 'tin' | 'pad'
const side = (v: THREE.Vector3) => clamp(v.x * 2.2, -0.5, 0.5)
const natural = grip.axis.clone()
const tiltFor = (i: number, out: THREE.Vector3) => {
  const a = ((PENS[i].lean - 49) * Math.PI) / 180
  out.copy(natural)
  const flat = Math.hypot(out.x, out.z), e = Math.atan2(out.y, flat) + a
  out.x *= Math.cos(e) / flat; out.z *= Math.cos(e) / flat; out.y = Math.sin(e)
  return out.normalize()
}
rack.onLand = (r, hard) => snd.clack(penSound(r), hard, side(r.tip))

async function swap(to: Resting, e?: PointerEvent) {
  if (busy) { next = to; return }
  if (to === holding) return
  busy = true
  early = e ?? null
  stop()
  const quick = reducedMotion ? 0.5 : 1
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), c2 = new THREE.Vector3(), d = new THREE.Vector3()
  /** `seconds` is for a trip right across the counter. Between two pens in one cup it is a flick. */
  const glide = (seconds: number, tip: THREE.Vector3, axis: THREE.Vector3, high = 0, curve?: (k: number) => number, also?: (k: number) => void) => {
    a.copy(grip.tip); b.copy(grip.axis); c.copy(tip); c2.copy(axis)
    grip.across = tip.x < -0.14 ? 1 : 0
    return seq.over(seconds * quick * (0.4 + 0.6 * clamp(a.distanceTo(c) / 0.24)), (k) => {
      grip.tip.lerpVectors(a, c, k); grip.tip.y += Math.sin(k * Math.PI) * high
      grip.axis.lerpVectors(b, c2, k).normalize()
      also?.(k)
    }, curve)
  }
  /** Where the point would be if the fingers had this pen `far` along its barrel, the hand at its own angle. */
  const at = (r: Resting, far: number, up3: number, axis: THREE.Vector3) => aim.copy(r.tip).addScaledVector(r.axis, far + up3).addScaledVector(axis, -far)
  const back = holding
  if (back) {
    // over its place, let go, and let it fall the last bit by itself
    const mug = back.where === 'mug', far = mug ? 0.094 : 0.066
    grip.reach = far
    grip.lay0.copy(back.axis)
    snd.cap(false, side(back.tip))
    tiltFor(back.index, d)
    at(back, far, mug ? 0.085 : 0, d)
    if (!mug) aim.y += 0.014
    await glide(0.27, aim, d, 0.03, undefined, (k) => { grip.own = 1 - smooth(k, 0.15, 0.85) })
    grip.grip = 0
    grip.attach(null)
    holding = null
    rack.letGo(back)
  }
  tiltFor(to.index, d)
  if (!grip.visible) { grip.visible = true; grip.tip.set(0.26, 0.1, 0.34); grip.axis.copy(natural); grip.grip = 0; grip.reach = 0.05; grip.snap() }
  grip.grip = 0
  const mug = to.where === 'mug', wasPad = to.where === 'pad', far = mug ? 0.1 : wasPad ? 0.05 : 0.066
  grip.reach = far
  await glide(wasPad ? 0.42 : 0.3, at(to, far, 0, d), d, 0.04)
  grip.grip = 1
  if (!wasPad) snd.rattle(penSound(to) as 'steel', side(to.tip))
  await seq.wait(0.05 * quick)
  grip.lay0.copy(to.axis)
  grip.own = 0
  const above = at(to, far, 0.088, d).clone()
  rack.take(to)
  holding = to
  grip.attach(to.pen, PENS[to.index].grip)
  crowd.room.set({ k: to.index })
  if (mug) await glide(0.17, above, d, 0, (k) => k * k)
  if (to.index !== penIndex('lead') && to.index !== penIndex('nib-blue') && !wasPad) snd.cap(true, 0.1)
  grip.heft = PENS[to.index].heft
  // home: wherever the pointer has got to in the meantime
  b.copy(grip.axis); a.copy(grip.tip)
  grip.across = 0
  await seq.over((wasPad ? 0.36 : 0.3) * quick, (k) => {
    target(aim)
    grip.tip.lerpVectors(a, aim, k); grip.tip.y += Math.sin(k * Math.PI) * 0.03
    grip.axis.lerpVectors(b, d, k).normalize()
    grip.own = smooth(k, 0, 0.8)
    if (k > 0.35) grip.reach = PENS[to.index].hold
  })
  grip.own = 1
  grip.reach = PENS[to.index].hold
  if (wasPad) snd.click(0.05)
  blend = 1
  busy = false
  const wait = early, then = next
  early = next = null
  if (then && then !== holding) { void swap(then); return }
  if (!wait || !p.down || fingers.size > 1) return
  sense(wait.pointerType === 'touch')
  if (over === 'page') start(new PointerEvent('pointerdown', { clientX: rawX(), clientY: rawY(), pointerType: wait.pointerType, pressure: wait.pressure }))
}
const up2 = new THREE.Vector3()

/** Where the point should be for this pointer when it is not writing. */
function target(out: THREE.Vector3) {
  if (thumb() && !fingers.size) {
    // nobody is pointing at anything: stay a moment where the last line ended, then get out of the way of the page
    if (resting < 0.9 && writtenAt.y > 0) return out.copy(writtenAt).add(up2.set(0.01, 0.016, 0.01))
    return out.set(0.098, THICK + 0.022, 0.08)
  }
  const r = look(rawX() + reachX(), rawY() + reachY())
  if (pad.toPage(r, mm)) { pad.toWorld(mm.x, mm.y, out); out.y += 0.0075; return out }
  // off the sheet the hand rises to clear whatever is standing there
  let low = 0.02, high = 0.115
  for (let i = 0; i < 7; i++) {
    const y = (low + high) / 2
    out.copy(r.origin).addScaledVector(r.direction, (y - r.origin.y) / r.direction.y)
    if (0.02 + 0.095 * smooth(-out.z, 0.085, 0.15) > y) low = y; else high = y
  }
  out.x = clamp(out.x, -0.4, 0.36); out.z = clamp(out.z, -0.3, 0.2)
  return out
}

// ---------- turning the sheet, tearing it off

function lift() {
  if (busy) return
  const was = pad.lie
  turning = true
  if (was === 'flat') {
    pad.picture()
    pages.draw(sheet + 1)
    void pages.get(sheet + 2)
  }
  pad.grab()
  snd.flutter(-0.2)
}
pad.onDown = () => { snd.land(-0.1); pages.draw(sheet); crowd.room.set({ n: open() }) }
let ripped = 0
async function tear(mine: boolean, at: number) {
  turning = false
  busy = true
  const n = sheet
  sheet = n + 1
  tornAt = st.time
  void pages.get(sheet + 1)
  if (mine) {
    crowd.room.send({ tear: n, at })
    pages.tear(n, at).catch(() => {})
  }
  await under.receive(pad.turning.mesh, { n, at }, seq, snd)
  pad.forget()
  ripped = 0
  busy = false
  crowd.room.set({ n: open() })
}
async function tornByOther(n: number, at: number) {
  stop()
  if (turning) { turning = false }
  if (pad.lie === 'flat') { pad.picture(); pages.draw(n + 1); pad.grab(); snd.flutter(-0.2) }
  for (let i = 0; i < 9; i++) { snd.rip(0.2 - i * 0.05); await seq.wait(0.045) }
  if (sheet === n) await tear(false, at)
}

/** Nothing here is for sale to you, but it is all there: things give a little, the counter answers. */
function tap() {
  const r = ray.ray, on = over === 'loose' ? touched : null
  // where the eye meets it: the shoulder of the thing, or the glass
  tapAt.copy(r.origin).addScaledVector(r.direction, ((on ? on.high * 0.7 : 0.0012) - r.origin.y) / r.direction.y)
  if (on) {
    up2.copy(on.root.position).sub(tapAt).setY(0)
    if (up2.lengthSq() < 1e-6) up2.set(0.3, 0, -1)
    up2.normalize()
    on.vel.x += up2.x * 0.16; on.vel.y += up2.z * 0.16
    tapAt.copy(on.root.position).addScaledVector(up2, -on.radius).setY(on.high * 0.7)
  }
  tapping = 0.17
  snd.knock(on ? on.kind : 'counter', side(tapAt))
}

function ring(mine: boolean) {
  bellHit = mine ? 1.6 : 1
  snd.bell(mine ? 0.34 : 0.16)
  if (mine) crowd.room.send({ bell: 1 })
}
let bellHit = 0

// ---------- what is under the pointer

function sense(touch = false) {
  const r = look(rawX(), rawY())
  hover = null
  over = 'none'
  if (where === 'glass') return
  if (pad.nearCorner(r)) { over = 'corner'; return }
  if (pad.lie !== 'held') hover = rack.under(r, touch ? 0.013 : 0.0065)
  if (hover) return
  if (r.distanceSqToPoint(up2.copy(shop.bell.root.position).setY(0.024)) < 0.034 ** 2) { over = 'bell'; return }
  if (pad.overTurned(r)) { over = 'turned'; return }
  if (pad.toPage(look(rawX() + reachX(), rawY() + reachY()), mm)) { over = 'page'; return }
  const eye = look(rawX(), rawY())
  for (const l of shop.loose) if (eye.distanceSqToSegment(up2.copy(l.root.position).setY(l.radius * 0.5), up3.copy(l.root.position).setY(Math.max(l.radius * 0.5, l.high - l.radius * 0.6))) < (l.radius * 1.05) ** 2) { touched = l; over = 'loose'; return }
  if (under.pick(eye)) { over = 'glass'; return }
  up2.copy(eye.origin).addScaledVector(eye.direction, -eye.origin.y / eye.direction.y)
  if (up2.z > BACK && up2.z < FRONT && Math.abs(up2.x) < 0.9) over = 'counter'
}
const up3 = new THREE.Vector3()

// ---------- the other hand: thumb under the corner, finger on top, and the wrist follows as far as wrists go
const NEARLY: HandPose = { thumb: { out: 36, drop: 50, roll: 90, mcp: 20, ip: 2 }, index: { mcp: 40, pip: 36, dip: 20, spread: -5 }, middle: { mcp: 34, pip: 36, dip: 16, spread: -2 }, ring: { mcp: 28, pip: 32, dip: 15, spread: -6 }, pinky: { mcp: 23, pip: 27, dip: 13, spread: -12 }, cup: 0.45, wrist: 14 }
const corner = new THREE.Vector3(), cx = new THREE.Vector3(), cy = new THREE.Vector3(), cz = new THREE.Vector3()
const cm = new THREE.Matrix4(), cq = new THREE.Quaternion()
let leftPose: unknown = null
function pinch2(dt: number) {
  const pose = turning ? 'pinch' : NEARLY
  if (pose !== leftPose) { left.pose(pose, turning ? 0.09 : 0.2); leftPose = pose }
  const over2 = pad.lie === 'flat' ? 0 : pad.open
  // The far corner is behind the tumbler, so the fingers run along the edge to where an arm can reach over the pad, and
  // come down on it from above: from the side the wrist would be in the glass. On a narrow counter both cups are in the
  // way, and the hand has let go by then.
  const past = tall() ? 0 : smooth(over2, 0.66, 0.97)
  pad.corner(corner, past * 0.13)
  left.elbow!.set(-0.4 + corner.x * 0.3 + past * 0.06, 0.06 + corner.y * 0.5 + past * 0.2, 0.42 + corner.z * 0.3)
  cz.copy(left.elbow!).sub(corner); cz.y += 0.03; cz.normalize(); cz.y += past; cz.normalize()
  cy.set(over2 * 0.35, 1 - over2 * 0.75, -over2 * 0.9)
  cy.addScaledVector(cz, -cy.dot(cz)).normalize()
  cx.crossVectors(cy, cz)
  cq.setFromRotationMatrix(cm.makeBasis(cx, cy, cz)).multiply(leftHeld.copy(left.held.quaternion).invert())
  left.root.quaternion.slerp(cq, leftIn < 0.1 ? 1 : 1 - Math.exp(-dt * 16))
  // coming in low from the left
  corner.x -= (1 - leftIn) * 0.2; corner.z += (1 - leftIn) * 0.16; corner.y += (1 - leftIn) * 0.05 + (turning ? 0 : 0.004)
  left.root.position.copy(corner).sub(cx.copy(left.held.position).applyQuaternion(left.root.quaternion))
  // once the sheet is over, the thumb is on its other side: the whole hand comes back by half a thumb
  left.root.position.addScaledVector(cy, -0.0115 * over2)
  left.update(dt)
}
const leftHeld = new THREE.Quaternion()

// ---------- every frame
let leftIn = 0, caught = 0, passing = -1, nextPasser = 14, lastTip = new THREE.Vector3(), dirx = 1, dirz = 0
let rattle = 0, still = 0, resting = 0
/** Where the last line has got to, and how far the hand still is from it: it lands, it does not jump. */
const writtenAt = new THREE.Vector3(), slip = new THREE.Vector3()

st.tick((dt) => {
  still = writing ? 1.6 : Math.max(0, still - dt)
  resting = fingers.size ? 0 : resting + dt
  // reaching for something at the edge turns the head a little further than the hand has gone
  const out = Math.abs(p.at.x) - 0.62
  glance.copy(p.at)
  if (out > 0 && where === 'pad') glance.x += Math.sign(p.at.x) * out * 1.6
  if (!still) gaze.at.lerp(glance, 1 - Math.exp(-dt * (over === 'page' ? 1.1 : 3.5)))
  h.sway = damp(h.sway, still ? 0.12 : 0.5, 5, dt)
  st.canvas.style.cursor = begun && where === 'pad' && holding ? 'none' : begun && (hover || over === 'glass' || over === 'bell' || over === 'loose') ? 'pointer' : ''
  const w = writing
  let wiping = 0
  if (w) {
    for (let i = 0; i < samples.length && writing; i++) sample(w, samples[i])
    samples.length = 0
    // the hand has stopped but time has not: catch up with it, and let wet pens pool
    if (writing) sample(w, { x: rawX(), y: rawY(), t: now(), p: w.line.p ? Math.max(0.05, p.pressure) : -1, tilt: 0 })
    if (w.ink.smears) wiping = f.queued
  }
  if (writing) {
    slip.multiplyScalar(Math.exp(-dt * 38))
    grip.tip.copy(pad.toWorld(writing.x, writing.y, writtenAt)).add(slip)
    blend = 0
  } else if (begun && !busy) {
    sense()
    if (thumb() && !fingers.size) { hover = null; if (!turning) over = 'none' }
    if (over === 'corner' || turning) { /* the pen hand waits, the other one has something to do */
      aim.set(0.19, THICK + 0.05, 0.12).lerp(grip.tip, Math.exp(-dt * 7))
    } else if (hover) { aim.copy(hover.tip).addScaledVector(hover.axis, 0.075); aim.y += 0.035; aim.z += 0.012 } else if (over === 'bell') { aim.copy(shop.bell.root.position); aim.y += bellHit > 0.35 ? 0.0455 : 0.059 } else if (tapping > 0) aim.copy(tapAt); else target(aim)
    blend = Math.min(1, blend + dt * 6)
    if (holding && where === 'pad') {
      const rate = over === 'page' || bellHit > 0.35 || tapping > 0 ? 60 : thumb() && !fingers.size ? 5 : 16
      grip.tip.lerp(aim, 1 - Math.exp(-dt * rate * (0.35 + 0.65 * blend)))
    }
  }

  // friction: what the paper does to the fingers, and what they hear
  const pen = holding ? PENS[holding.index] : null
  if (writing && pen) {
    const k = writing.ink
    const dry = pen.kind === 'ball' && k.flow < 0.9 ? clamp((0.95 - k.flow) * 1.6) : 0
    const v = k.speed * (st.time - lastMove < 0.05 ? 1 : 0)
    const vx = grip.tip.x - lastTip.x, vz = grip.tip.z - lastTip.z, l = Math.hypot(vx, vz)
    if (l > 1e-5) { const c = (vx * dirx + vz * dirz) / l; writing.turn = damp(writing.turn, clamp(1 - c, 0, 1.4), 18, dt); dirx = vx / l; dirz = vz / l; lastMove = st.time }
    snd.pen({ v, p: k.pressure, kind: dry > 0.35 ? 'dry' : pen.kind === 'lead' && k.tilt > 0.5 ? 'side' : pen.kind, turn: writing.turn, pan: side(grip.tip) })
    rattle = damp(rattle, dry * clamp(v / 160) + (pen.kind === 'lead' ? 0.18 : pen.kind === 'nib' ? 0.1 : 0.03) * clamp(v / 300), 14, dt)
    grip.lay = pen.kind === 'lead' ? k.tilt : 0
    if (k.caughtAt >= 0 && caught === 0) { caught = 1; h.nudge(0, -0.006, -0.004); snd.tap(0.35) }
    if (k.caughtAt < 0) caught = 0
    pad.press(writing.x, writing.y, damp(pad.live.press.amount, 1, 20, dt))
  } else {
    rattle = damp(rattle, 0, 16, dt)
    grip.lay = damp(grip.lay, 0, 3, dt)
    if (pad.live.press.amount > 0.001) pad.press(pad.live.press.x * 1000, pad.live.press.z * 1000, damp(pad.live.press.amount, 0, 6, dt))
  }
  lastTip.copy(grip.tip)
  grip.rattle = reducedMotion ? rattle * 0.3 : rattle
  for (const [i, b] of balls) { if (holding?.index === i && writing) b.idle = 0; else if ((b.idle += dt) > 150 && b.ball.caught) b.ball = freshBall() }

  // the other hand
  const wantLeft = begun && (over === 'corner' || (turning && !(tall() && pad.open > 0.66))) && where === 'pad'
  leftIn = damp(leftIn, wantLeft ? 1 : 0, wantLeft ? 11 : 7, dt)
  left.root.visible = leftIn > 0.02
  if (turning) pad.drag(look(rawX(), rawY()))
  if (left.root.visible) {
    pinch2(dt)
  }
  // a full sheet, pulled right over and kept pulling, gives
  if (turning && pad.open > 0.7 && pages.fullness(sheet) >= 1) {
    const go = clamp(pad.speed * 1.4 + 0.12) * dt * 1.5
    const was = Math.floor(ripped * 40)
    ripped = Math.min(1, ripped + go)
    pad.rip = ripped
    if (Math.floor(ripped * 40) > was) snd.rip(-0.2 + ripped * 0.4)
    if (ripped >= 1) void tear(true, Math.round(crowd.room.now()))
  }
  pad.update(dt)
  snd.paper(pad.speed, -0.15)
  crowd.update(dt)
  if (st.frame % 3 === 0 && begun) {
    pad.toPage(ray.ray.copy(look(rawX(), rawY())), mm, true)
    const x = writing ? writing.x : mm.x, y = writing ? writing.y : mm.y
    here[0] = +clamp(x, -160, 400).toFixed(1); here[1] = +clamp(y, -160, 300).toFixed(1); here[2] = Math.round(clamp((grip.tip.y - THICK - 0.009) * 1000, 0, 120))
    crowd.room.set({ p: here.slice(), n: open() })
  }
  if (writing && (writing.fresh.length > 700 || (writing.fresh && st.time - writing.sent > 0.09))) {
    crowd.room.send({ a: writing.id, ...(writing.first ? { l: head2(writing.line) } : {}), d: writing.fresh })
    writing.fresh = ''; writing.first = false; writing.sent = st.time
  }

  // left of the sheet the elbow goes round it, so that the arm is never lying across what you wrote
  if (!busy) grip.across = grip.tip.x < -0.15 ? 1 : grip.tip.x > -0.13 ? 0 : grip.across
  grip.update(dt)
  rack.update(dt, busy ? null : hover)
  bellHit = damp(bellHit, 0, 9, dt)
  tapping = Math.max(0, tapping - dt)
  for (const l of shop.loose) {
    if (l.vel.lengthSq() + l.off.lengthSq() < 1e-10) continue
    // it slides two or three millimetres, and the felt pads bring it most of the way back
    const n = Math.max(1, Math.ceil(dt * 240)), k = dt / n
    for (let i = 0; i < n; i++) { l.vel.addScaledVector(l.off, -900 * k).multiplyScalar(Math.max(0, 1 - 26 * k)); l.off.addScaledVector(l.vel, k) }
    l.root.position.set(l.home.x + l.off.x, 0, l.home.z + l.off.y)
    l.root.rotation.set(l.off.y * 9, 0, -l.off.x * 9)
  }
  shop.bell.button.position.y = -Math.min(1, bellHit) * 0.0026
  shop.bell.dome.rotation.set(bellHit * 0.02 * Math.sin(st.time * 90), 0, bellHit * 0.02)
  f.flush({ smear: wiping ? [0, wiping] : undefined })
  f.step(dt)

  // the street
  nextPasser -= dt
  if (nextPasser < 0) { passing += dt * 0.55; light.passer.value = passing; if (passing > 1) { passing = -1; nextPasser = 18 + 22 * Math.abs(Math.sin(st.time * 12.9)) } }
  snd.update(dt)
  const d = camera.position.distanceTo(where === 'glass' ? view.target : writing ? grip.tip : pad.root.position)
  const g = st.grade
  if (Math.abs(g.focus - d) > 0.002) st.look({ focus: damp(g.focus, d, 5, dt), focusRange: damp(g.focusRange, where === 'door' ? 0.16 : 0.16 + d * 0.5, 4, dt) })
  if (p.wheel) lean(-p.wheel * 0.16)
}, 96)
let lastMove = 0
const here = [0, 0, 0]

// ---------- begin
const t = title(st, { name: 'trying pens at the stationery shop', line: 'pick one. scribble.', enter: 'step up to the counter', note: 'one pad for everybody. what you draw stays on it.' })
function people2() {
  const n = crowd.count
  t.note(n ? `${n} other${n > 1 ? 's' : ''} at the counter` : '')
}
crowd.room.on('join', people2)
crowd.room.on('leave', people2)
await audio.load().catch(() => {})
await st.ready()
await Promise.all([t.begun, snd.ready])
begun = true
snd.start()
where = 'pad'
frame()
people2()
await seq.wait(0.25)
if (!holding && !busy) await swap(first)
if (sheet === 0) t.say('the marks already here are ours. the next ones are everybody’s.', 6)

// what the picture-taking scripts hold on to. a visitor's page has none of it
if (query.has('q')) (window as any).__test = { f, shop, left, crowd, pages, pad, rack, grip, under, light, swap: (id: string) => swap(rack.pens[penIndex(id)]), get holding() { return holding && PENS[holding.index].id }, get sheet() { return sheet }, toScreen(x: number, y: number) { const v = pad.toWorld(x, y, new THREE.Vector3()).project(camera); return [(v.x + 1) / 2, (1 - v.y) / 2] }, view, frame, h, st }
