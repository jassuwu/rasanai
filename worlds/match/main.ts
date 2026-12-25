import * as THREE from 'three/webgpu'
import * as TSL from 'three/tsl'
import { clamp, damp, drift, lerp, smooth, spring } from '@core/feel'
import { pointer } from '@core/pointer'
import { coarse, fixedClock, reducedMotion, stage, type Buffers } from '@core/stage'
import { title } from '@core/title'
import { HALF, uTouch, uTrace } from './age'
import { aside } from './aside'
import { motes, smoke, sparks } from './bits'
import { body } from './body'
import { candles } from './candles'
import { flame as makeFlame } from './flame'
import { flameAt, flameSeen, swaying } from './gleam'
import { near, pair } from './hands'
import { holding } from './holding'
import { flameLight, NEAR } from './light'
import { memory, today } from './memory'
import { retina } from './retina'
import { dress } from './room'
import { sound } from './sound'
import { BOX, MATCH, match, matchbox } from './things'

const query = new URLSearchParams(location.search)
const again = query.has('again')
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z)

// --- the eye
const uFrame = (TSL as any).uniform(0)
const uClock = (TSL as any).uniform(0)
const fire = makeFlame(uClock)
const eye = retina()
const quick = aside()
/** The picture and its depth, caught while the pipeline is put together, for the memory to look at. */
let picture: [color: any, buffers: Buffers] | null = null
const st = await stage({
  slug: 'match', fov: 46, near: 0.03, far: 14, gi: { intensity: 5, radius: 3, thickness: 0.35, ao: 1 },
  // eyes in the dark see grain and almost no colour. the strike brings both back to what they are
  look: { exposure: 1, contrast: 1.08, saturation: 0.34, warmth: -0.5, vignette: 0.34, grain: 0.055, bloom: 0.1, bloomRadius: 0.75, bloomThreshold: 1.4 },
  hdr: (c, g) => { picture = [c, g]; return eye.see(quick.over(fire.shade(c, g)), g) },
})
const { scene, camera } = st
camera.layers.enable(NEAR)
const store = await memory(st)
if (picture) store.watch(...(picture as [any, Buffers]))
const spentToday = !again && store.kept.day === today()

const t = title(st, {
  name: 'one match in a dark room',
  line: spentToday ? 'that was today\u2019s. there is another tomorrow.' : 'you have one. look quickly.',
  enter: spentToday ? 'sit in the dark' : 'take it out of the box',
  behind: 1,
})
// The words come at once, the room when it has loaded.
const enter = t.root.querySelector<HTMLButtonElement>('.enter')!
const verb = enter.textContent!
enter.disabled = true
enter.textContent = spentToday ? 'finding the door' : 'feeling for the box'

// --- light
const lamp = flameLight(st.renderer, scene, uFrame)
scene.add(lamp.light)
/** The same flame as the hand and the box see it: a real one would burn them white in this eye. */
const glow = new THREE.PointLight('#ffab66', 0, 0, 1.9)
/** And what comes back from the room on your left and from your own shirt, which is all that the near side of the hand gets. */
const bounce = new THREE.PointLight('#ff9a58', 0, 0, 2)

// --- near things
const box = matchbox()
const stick = match()
near(box.root, glow, bounce)
near(stick.root, glow, bounce)
const { right, left, grips } = await pair(glow, bounce)
const grip = holding(right, left, grips, stick)
const { RIGHT } = grip
/** 0..1, how far the stick has been rolled up out of the hand, from striking to carrying. */
let risen = 0
const hold = new THREE.Group()
hold.add(box.root)
scene.add(hold, stick.root, right.root, left.root)
const spark = sparks((picture as any)[1].depth), fume = smoke(), dust = motes()
quick.scene.add(spark.mesh)
quick.camera = camera
scene.add(fume.mesh, dust.mesh)

const room = await dress(scene, store.kept)
const seven = candles(room.wicks)
scene.add(seven.mesh)
const p = pointer(st)
const me = body(camera)
me.blocks = room.blocks
if (store.kept.stand) { me.x = store.kept.stand.x; me.z = store.kept.stand.z; me.turn = store.kept.stand.yaw } else { me.x = room.start.x; me.z = room.start.z; me.turn = room.start.yaw }
const ear = sound()
seven.onCatch = (at, which) => { ear.takes(at, which); for (let i = 0; i < 3; i++) fume.puff(at, tmp2.set((Math.random() - 0.5) * 0.02, 0.1, (Math.random() - 0.5) * 0.02), 0.0012, 0.25, 1.4) }
seven.onDrown = (at) => { ear.drowns(at); for (let i = 0; i < 24; i++) fume.puff(at, tmp2.set((Math.random() - 0.5) * 0.008, 0.05 + i * 0.004, (Math.random() - 0.5) * 0.008), 0.001 + Math.random() * 0.0008, 0.5, 2.4) }

type Phase = 'title' | 'box' | 'take' | 'strike' | 'flare' | 'burn' | 'out' | 'dark'
let phase: Phase = 'title'
let since = 0
const go = (n: Phase) => { phase = n; since = 0 }

// --- the box in the left hand, everything in the space of the eyes
const tray = { x: 0, v: 0, want: 0, from: 0, stuck: true, runs: false }
/** How far the tray comes out, and how far it has to before two fingers fit in. */
const OPEN = 0.046, ENOUGH = 0.034
const rattle = { x: 0, v: 0 }
const tilt = spring(0, 2.2, 0.15)
const lift = spring(-0.34, 1.2, 0.1)
const give = { x: spring(0, 7, 0.4), z: spring(0, 7, 0.4) }
const boxAt = V(), boxQ = new THREE.Quaternion(), e = new THREE.Euler(0, 0, 0, 'YXZ')
const local = V(), world = V(), tmp = V(), tmp2 = V(), q = new THREE.Quaternion()

// --- the match
let held = false
const headAt = V(), headV = V()
let lastX = 0
let wasPressed = false
const bend = spring(0, 9, 0.35)
let heat = 0
let tries = 0
let contact = 0
let stroke = 0
let strokeFrom = 0
let strokeY = 0.5
let burnt = 0
/** When the stroke was last looked at, on the wall clock. */
let struck = 0
let shut = 0
let life = 0
let ember = 0
let night = 0.4
let shaken = 0
const turned = V(), flick = V(), wasAt = { x: 0, y: 0 }
let glare = 0
/** How fast the eyes turn, radians a second. */
let gazeX = 0, gazeY = 0, wasYaw = 0, wasPitch = 0
/** 0..1, how far the eye has closed against it. */
let pupil = 0
let settled = 0
const LASTS = 21

/** A point given in the space of the eyes, out in the room. */
const fromEye = (v: THREE.Vector3) => v.applyMatrix4(camera.matrixWorld)
/** Where the pointer is at some distance in front of the eyes. */
function pointAt(x: number, y: number, d: number, out: THREE.Vector3) {
  const h = Math.tan((camera.fov * Math.PI) / 360) * d
  return out.set(x * h * camera.aspect, y * h, -d)
}
const wide = () => clamp(camera.aspect / 1.6, 0.42, 1)
/** On a narrow screen the arms go out further, so that both hands and the open tray stay in the picture. */
const arm = () => 1 + (1 - wide()) * 0.45
/** A thumb travels about half a box on a phone where a mouse travels a whole one, so it counts for more. */
const thumb = () => (p.type === 'touch' ? 1.7 : 1)

// -------------------------------------------------------------------------------- the box

let pressed = false
let pressedIn: Phase = 'title'
let grabX = 0
let grabY = 0
p.on('down', () => {
  pressed = true
  pressedIn = phase
  pointAt(p.raw.x, p.raw.y, 0.27 * arm(), tmp)
  grabX = tmp.x
  grabY = tmp.y
  tray.from = tray.x
  tray.runs = false
  if (phase === 'strike') land()
  if (p.type === 'touch') { wasAt.x = p.raw.x; wasAt.y = p.raw.y }
})
p.on('up', () => {
  pressed = false
  // past the middle it goes the rest of the way by itself
  if (phase === 'box') { pointAt(p.raw.x, p.raw.y, 0.27 * arm(), tmp); tray.runs = tray.from + (tmp.x - grabX) * thumb() > OPEN * 0.45 }
})

function slideTray(dt: number) {
  pointAt(p.raw.x, p.raw.y, 0.27 * arm(), tmp)
  let push = 0
  if (pressed && phase === 'box') {
    tray.want = tray.from + (tmp.x - grabX) * thumb()
    const gap = tray.want - tray.x
    // cardboard on cardboard: nothing, nothing, then all at once
    if (tray.stuck && Math.abs(gap) > 0.0042) tray.stuck = false
    push = tray.stuck ? gap * 60 : gap * 420
    if (!tray.stuck && Math.abs(gap) < 0.0006 && Math.abs(tray.v) < 0.004) tray.stuck = true
  } else if (tray.runs && phase === 'box') { tray.stuck = false; push = (OPEN + 0.012 - tray.x) * 300 }
  else if (held) push = -tray.x * 60
  tray.v += push * dt * 3
  tray.v *= Math.exp(-dt * (tray.stuck && !held ? 90 : 26))
  if (tray.stuck && !held) tray.v *= 0.4
  const was = tray.x
  tray.x += tray.v * dt
  if (tray.x < 0) { if (tray.v < -0.03) ear.tok(clamp(-tray.v * 2)); tray.x = 0; tray.v = 0 }
  if (tray.x > OPEN) { if (tray.v > 0.04) ear.tok(clamp(tray.v * 1.6)); tray.x = OPEN; tray.v *= -0.12; tray.runs = false }
  const speed = Math.abs(tray.x - was) / Math.max(dt, 1e-3)
  ear.card(speed)
  give.x.target = pressed && phase === 'box' ? clamp((tray.want - tray.x) * 0.22, -0.006, 0.006) : 0
  // the match inside is loose, and late
  rattle.v -= tray.v * 9 * dt
  rattle.v *= Math.exp(-dt * 5)
  rattle.x += rattle.v * dt
  if (Math.abs(rattle.x) > 0.0042) { if (Math.abs(rattle.v) > 0.02 && !held) ear.tick(clamp(Math.abs(rattle.v) * 7)); rattle.x = 0.0042 * Math.sign(rattle.x); rattle.v *= -0.3 }
}

function placeBox(dt: number) {
  // on a phone the words stand where the hands would be, so they are held above them until the door opens
  const up = phase === 'title' ? -0.02 + (arm() - 1) * 0.29 : phase === 'box' || phase === 'take' || phase === 'strike' ? 0 : -0.42
  lift.target = up
  lift.hz = phase === 'flare' || phase === 'burn' ? 0.55 : 1.25
  lift.step(dt)
  tilt.target = held ? 1 : 0
  tilt.step(dt)
  give.x.step(dt)
  give.z.step(dt)
  const k = tilt.value
  local.set(-0.012 + k * 0.006 + give.x.value, -0.062 + lift.value + k * 0.038 + give.z.value, -0.262 + k * 0.012 - (lift.value < -0.05 ? 0.05 : 0)).multiplyScalar(arm())
  local.x -= (arm() - 1) * 0.04
  boxAt.copy(fromEye(local))
  e.set(0.76 - k * 0.55, 0.14 - k * 0.05, -0.05 + k * 0.02)
  boxQ.copy(camera.quaternion).multiply(q.setFromEuler(e))
  hold.position.copy(boxAt)
  hold.quaternion.copy(boxQ)
  hold.visible = lift.value > -0.38
  left.root.visible = hold.visible
  box.tray.position.x = tray.x
  grip.box(boxAt, boxQ, 0.02)
  left.elbow = (left.elbow ?? V()).copy(fromEye(tmp.set(-0.30, -0.36 + lift.value, 0.03)))
}
// -------------------------------------------------------------------------------- the right hand and the match

const a = V(), b = V(), point = V(), across = V()

function reachIn() {
  grip.reach(boxAt, boxQ, tray.x, rattle.x, smooth(tray.x, 0.012, 0.036), lift.value < -0.03 ? 0.05 : 0, p.at)
  right.elbow = (right.elbow ?? V()).copy(fromEye(tmp.set(0.36, -0.34, 0.0)))
}

const face = BOX.d / 2 + 0.0015
const half = BOX.w / 2
/** Where the finger came down on the side of the box, and where the head of the match was put for it. */
const down = { x: 0, y: 0 }, put = { x: 0, y: 0 }, side = { x: 0, y: 0 }

/** Where the pointer falls on the side of the box, which is now turned to face you, in the box's own space. */
function onSide() {
  pointAt(p.raw.x, p.raw.y, 0.25, tmp).applyMatrix4(camera.matrixWorld)
  const o = tmp2.copy(tmp).sub(camera.position).normalize()
  q.copy(boxQ).invert()
  const from = a.copy(camera.position).sub(boxAt).applyQuaternion(q)
  const dir = b.copy(o).applyQuaternion(q)
  const k = (face - from.z) / (Math.abs(dir.z) < 0.05 ? -0.05 : dir.z)
  side.x = from.x + dir.x * k
  side.y = from.y + dir.y * k
  return side
}
/** A finger would cover the box, so wherever it lands the match is set down on the striker, and moves as the finger moves. */
function land() {
  const s = onSide()
  if (p.type === 'touch') { down.x = s.x; down.y = s.y; put.x = clamp(s.x, -half, half); put.y = clamp(s.y, -0.004, 0.004) } else down.x = down.y = put.x = put.y = 0
  lastX = put.x + (s.x - down.x) * thumb()
  wasPressed = true
}

function strike(dt: number) {
  const s = onSide()
  const sx = put.x + (s.x - down.x) * thumb()
  const sy = put.y + s.y - down.y
  const on = pressed && Math.abs(sx) < BOX.w / 2 + 0.02 && Math.abs(sy) < 0.05
  contact = damp(contact, on ? 1 : 0, on ? 40 : 18, dt)
  // a quick flick can cross the whole side of the box between two frames
  const went = wasPressed && Math.abs(sy) < 0.05 ? clamp(sx, -half, half) - clamp(lastX, -half, half) : 0
  lastX = sx
  wasPressed = pressed
  // a late frame has let the hand travel for longer than the clock admits
  const now = performance.now() / 1000
  const span = fixedClock ? dt : Math.max(dt, now - struck)
  struck = now
  const y = on ? clamp(sy, -0.0062, 0.0062) : sy
  const x = on ? clamp(sx, -BOX.w / 2 - 0.004, BOX.w / 2 + 0.004) : sx
  world.set(x, y, face + (1 - contact) * 0.016).applyQuaternion(boxQ).add(boxAt)
  point.set(...RIGHT.strike.point).applyQuaternion(camera.quaternion)
  across.set(...RIGHT.strike.across).applyQuaternion(camera.quaternion)
  grip.aim(world, point, across, on ? 0.018 : 0.05)
  right.elbow = (right.elbow ?? V()).copy(fromEye(tmp.set(0.3, -0.34, 0.05)))

  headAt.set(x, y, face)
  headV.x = damp(headV.x, contact > 0.3 || Math.abs(went) > 0.004 ? went / Math.max(span, 1e-3) : 0, 60, dt)
  const speed = Math.abs(headV.x)
  const touching = went !== 0 || (on && contact > 0.3 && Math.abs(x) < half)
  bend.target = touching ? clamp(-headV.x * 0.5, -0.2, 0.2) : 0
  give.x.target = touching ? clamp(headV.x * 0.018, -0.006, 0.006) : 0
  give.z.target = touching ? -0.0016 : 0
  ear.scrape(touching ? speed : 0, contact, x / BOX.w)
  if (!on && stroke > 0.004) { box.scratch(strokeFrom / BOX.w + 0.5, headAt.x / BOX.w + 0.5, strokeY, clamp(stroke * 14)); tries++; stroke = 0 }
  heat = Math.max(0, heat - dt * 2.6)
  if (!touching) return
  if (stroke === 0) { strokeFrom = x; strokeY = 0.5 - y / BOX.h }
  stroke += speed * dt
  // each scrape leaves the head a little warmer and rawer, so nobody stands here for ever
  heat += Math.max(0, speed - 0.12) * (62 + tries * 22) * thumb() * dt
  stick.root.localToWorld(tmp.set(0, 0, -MATCH.hold))
  if (speed > 0.05 && Math.random() < speed * 1.6) spark.throw(tmp, tmp2.set(Math.sign(headV.x) * 0.6, 0.4, 0.3), 1, 0.35 + speed * 0.5, 0.5, 0.16)
  me.kick.p.kick(speed * 0.012 * (Math.random() - 0.5))
  if (heat > 1 && speed > 0.17) ignite(tmp)
}

function ignite(where: THREE.Vector3) {
  box.scratch(strokeFrom / BOX.w + 0.5, headAt.x / BOX.w + 0.5, strokeY, 1)
  // most of them go the way the hand went, and a few go anywhere
  spark.throw(where, tmp2.set(Math.sign(headV.x) * 0.8, 0.5, 0.2).applyQuaternion(camera.quaternion), 38, 1.25, 0.34, 0.55)
  spark.throw(where, tmp2.set(0, 0.5, 0.2).applyQuaternion(camera.quaternion), 24, 0.8, 0.8, 0.7)
  for (let i = 0; i < 26; i++) fume.puff(where, tmp2.set((Math.random() - 0.5) * 0.34 + headV.x * 0.3, Math.random() * 0.34, (Math.random() - 0.5) * 0.34), 0.004 + Math.random() * 0.006, 0.8, 1.6)
  ear.flare()
  st.look({ bloom: 0.03, saturation: 1.02, warmth: 0, grain: 0.032 })
  glare = reducedMotion ? 0.7 : 3.4
  pupil = 0
  me.kick.p.kick(0.16); me.kick.z.kick(0.05); me.kick.y.kick(0.02)
  life = 0
  burnt = 0.0006
  ember = 1
  eye.uSince.value = 0
  eye.close(false)
  turned.set(0, 0, 0)
  store.kept.day = today()
  store.kept.nights++
  store.kept.stand = { x: me.x, z: me.z, yaw: me.turn }
  void store.save()
  t.root.classList.add('idle')
  go('flare')
}

// -------------------------------------------------------------------------------- burning

let turnRate = 0
/** The press that lit the candles is over and done with, however long somebody goes on holding it. */
let spentPress = false
/** 0..1, how far the candles have opened the room up. */
let open = 0
const FOV = 46
let finger = 0
/** 0..1, how far the match has been offered to a candle, which one, and where the head of the stick is from the fire on it. */
let offer = 0
/** 0..1, how far somebody has straightened up from the cake to look at what they have lit, and where the pointer was when they began. */
let rise = 0
let from = 0
/** 0..1, how much the cake draws somebody who is walking towards it anyway. */
let drawn = 0
/** 0..1, the hand with the dead match hanging down again. */
let rest = 0
const wick = V(), headFrom = V()
const DIP = V(...RIGHT.dip.point), DOWN = V(...RIGHT.dip.across)
/** Hand and eyes together: the pointer is what you look at, the flame rides a little under it. */
function roam(dt: number) {
  // a finger would sit on the flame, so on glass it rides above it
  finger = damp(finger, p.type === 'touch' ? 1 : 0, 6, dt)
  const px = clamp(p.at.x, -1, 1), py = clamp(p.at.y + finger * 0.22, -1, 1)
  const out = Math.max(0, Math.abs(px) - 0.34) / 0.66
  turnRate = damp(turnRate, -Math.sign(px) * Math.pow(out, 1.5) * 1.4, 6, dt)
  me.turn += turnRate * dt
  me.lookYaw = -px * 0.30
  // the first candle has caught: up from the cake and a step back, to see what it does
  if (seven.since && !from) { from = clamp(py, -0.9, -0.05); if (pressed) spentPress = true }
  rise = damp(rise, seven.since > 0.7 ? 1 : 0, 1.3, dt)
  me.fov = FOV + (reducedMotion ? 3 : 7) * rise
  me.lookPitch = (py - from * rise) * 0.52 - 0.07 - me.lean * 0.58 * (1 - drawn) - rise * 0.10
  // held down, you go towards what you are looking at. a finger has to rest first, since it is always down.
  const still = coarse || p.type === 'touch' ? smooth(p.held, 0.35, 0.9) * (1 - smooth(p.speed, 0.15, 0.6)) : smooth(p.held, 0.05, 0.4)
  let walk = pressed ? still : 0
  if (p.keys.has('KeyW') || p.keys.has('ArrowUp')) walk = 1
  if (p.keys.has('KeyS') || p.keys.has('ArrowDown')) walk = -0.7
  if (p.keys.has('KeyA') || p.keys.has('ArrowLeft')) me.turn += dt * 1.2
  if (p.keys.has('KeyD') || p.keys.has('ArrowRight')) me.turn -= dt * 1.2
  if (!pressed) spentPress = false
  if (spentPress) walk = 0
  if (seven.since > 0.6 && seven.since < 1.9) walk = -0.75
  const cx = seven.middle.x - me.x, cz = seven.middle.z - me.z, away = Math.hypot(cx, cz)
  let aside = Math.atan2(-cx, -cz) - me.turn
  aside -= Math.PI * 2 * Math.round(aside / (Math.PI * 2))
  drawn = damp(drawn, phase === 'burn' && !seven.since && walk > 0 ? smooth(away, 2.9, 2.2) * (1 - smooth(Math.abs(aside), 0.45, 0.8)) * (1 - smooth(Math.abs(px), 0.45, 0.8)) : 0, 4, dt)
  // walking, the feet go to where the eyes are, and to the cake if that is about where they are
  if (walk > 0) me.turn += (aside * 1.7 * drawn - px * 0.9 * (1 - drawn)) * walk * dt
  me.over = drawn * smooth(away, 1.3, 0.8)
  // the nearer it is the more it is what you look at, so that it never goes out of the picture under you
  me.lookPitch = lerp(me.lookPitch, py * 0.3 + 0.1 - Math.atan2(camera.position.y - seven.middle.y, Math.max(0.2, Math.hypot(seven.middle.x - camera.position.x, seven.middle.z - camera.position.z))), drawn * smooth(away, 1.75, 1.0))
  me.walk = walk * 0.62
  const w = wide()
  const reach = (0.43 + py * 0.03 + clamp(me.speed) * 0.05) * (1 + (arm() - 1) * 0.7)
  pointAt(clamp(px * 0.72 + 0.13 * w, -0.62, 0.8), clamp(py * (py < 0 ? 0.42 : 0.62) - 0.30 + finger * 0.16, -0.64, 0.4), reach, local)
  // the arm swings with the walk and is never quite still
  local.x += drift(st.time * 0.7, 71) * 0.004
  local.y += drift(st.time * 0.8, 72) * 0.004
  rest = damp(rest, phase !== 'flare' && phase !== 'burn' && seven.since ? 1 : 0, 2.2, dt)
  local.y -= rest * 0.34 + rise * 0.05; local.x += rest * 0.1 + rise * 0.05 + drawn * 0.05
  world.copy(fromEye(local))
  // over the cake, the hand knows what a match is for
  const meant = phase === 'burn' ? seven.wanted(camera, px, py, wick, me.over * smooth(me.lean, 0.2, 0.7)) : 0
  offer = damp(offer, meant, meant > offer ? 5 : 3, dt)
  if (offer > 0.002) world.lerp(tmp2.copy(wick).add(headFrom), offer)
  // the wrist turns with where it goes, and lets the stick droop a little as it burns down
  const drop = clamp(burnt / MATCH.last) * 0.16
  point.set(RIGHT.carry.point[0] - px * 0.16, RIGHT.carry.point[1] - drop + py * 0.12, RIGHT.carry.point[2]).lerp(DIP, offer).applyQuaternion(camera.quaternion)
  across.set(...RIGHT.carry.across).lerp(DOWN, offer).applyQuaternion(camera.quaternion)
  risen = damp(risen, 1, 7, dt)
  grip.seat(lerp(lerp(RIGHT.strike.roll, RIGHT.carry.roll, risen), RIGHT.dip.roll, offer))
  grip.aim(world, point, across, 0.085)
  right.elbow = (right.elbow ?? V()).copy(fromEye(tmp.set(0.27 + px * 0.05 + offer * 0.18, -0.40 + offer * 0.1, 0.06 - offer * 0.14)))
}

function burn(dt: number, time: number) {
  life += dt
  const k = clamp((life - 1.2) / LASTS)
  const late = smooth(k, 0.78, 1)
  fire.flare = phase === 'flare' ? smooth(life, 0, 0.035) * (life < 0.3 ? 0.93 + 0.07 * Math.sin(life * 71) : 1) * (1 - smooth(life, 0.2, 1.05)) : 0
  fire.vigour = smooth(life, 0.12, 1.3) * (1 - late * 0.55)
  fire.blue = late * late
  if (phase === 'flare' && life > 1.1) { go('burn'); st.look({ bloom: 0.1 }, 1.2) }
  // held low with the head down it runs up the stick; held up it takes its time
  tmp.set(0, 0, -1).applyQuaternion(stick.root.quaternion)
  const lean = clamp(1 - tmp.y * 0.55, 0.6, 1.5)
  burnt += dt * (life < 1.2 ? 0.0042 : ((MATCH.last - 0.005) / LASTS) * (0.85 + lean * 0.18)) * (1 + drift(time * 0.9, 81) * 0.3)
  if (burnt > MATCH.last || k >= 1) { out(false); return }

  // shaking it: the air has to change its mind four times. somebody still scrubbing at the box in a hurry must not lose the
  // only match of the day by it, so it takes no notice of the first few seconds
  tmp.set((p.raw.x - wasAt.x) / Math.max(dt, 1e-3), (p.raw.y - wasAt.y) / Math.max(dt, 1e-3), 0)
  if (dt > 0) { wasAt.x = p.raw.x; wasAt.y = p.raw.y; flick.lerp(tmp, 1 - Math.exp(-dt * 30)) }
  if (flick.length() > 3 && phase === 'burn' && life > 3.5) {
    if (flick.dot(turned) < 0) shaken += 1
    turned.copy(flick)
  }
  shaken = Math.max(0, shaken - dt * 1.5)
  if (shaken > 3.1) out(true)
}

function out(shook: boolean) {
  go('out')
  // eyes that have lost their light see grain
  st.look({ grain: 0.058 }, 5)
  fire.vigour = 0
  fire.flare = 0
  settled = 0
  ear.out(shook)
  eye.uSince.value = 0.0001
  if (!seven.lit) { eye.close(true); remember() }
}
const remember = () => void store.recall().then(() => store.save())
let candlelit = false

function afterglow(dt: number) {
  eye.uSince.value += dt
  eye.uDark.value = damp(eye.uDark.value, candlelit ? 0.1 : 1, 9, dt)
  ember = damp(ember, 0, 0.75, dt)
  // whatever the match lit goes on without it, and the dark starts when that is over
  if (candlelit !== seven.lit > 0) { candlelit = seven.lit > 0; if (!candlelit) { settled = 0; eye.uSince.value = 0.0001; eye.close(true); remember() } }
  settled += candlelit ? Math.min(dt, Math.max(0, 5 - settled)) : dt
  // smoke comes off the end in one thread for as long as it is hot
  if (settled < 4.5 && Math.random() < dt * 46) {
    stick.root.localToWorld(stick.point(Math.max(0.001, burnt - 0.002), tmp))
    fume.puff(tmp, tmp2.set((Math.random() - 0.5) * 0.006, 0.075, (Math.random() - 0.5) * 0.006), 0.0011 + Math.random() * 0.0007, 0.85 * Math.exp(-settled * 0.3), 2.6)
  }
  if (phase === 'out' && settled > 7.5) { go('dark'); if (!said) { said = true; t.say('that was today\u2019s', 6) } }
  if (phase === 'dark' && held && settled > 11) letGo()
}
let said = false

/** The dead match goes on the floor, and stays there. */
function letGo() {
  held = false
  // far enough ahead to be found again when somebody looks down, and never inside the furniture
  let x = me.x, z = me.z
  for (const far of [1.15, 0.9, 0.65, 0.35]) {
    x = me.x - Math.sin(me.yaw) * far + 0.08
    z = me.z - Math.cos(me.yaw) * far
    if (Math.abs(x) < HALF.x - 0.05 && Math.abs(z) < HALF.z - 0.05 && !me.blocks.some((k) => Math.abs(x - k.x) < k.w / 2 && Math.abs(z - k.z) < k.d / 2)) break
  }
  const s = { p: [x, 0.0012, z] as [number, number, number], r: Math.random() * 6.28, front: burnt }
  store.kept.spent.push(s)
  if (store.kept.spent.length > 80) store.kept.spent.shift()
  store.kept.stand = { x: me.x, z: me.z, yaw: me.turn }
  room.litter(s)
  ear.drop(tmp.set(x, 0, z))
  stick.root.visible = false
  void store.save()
}

// -------------------------------------------------------------------------------- every frame

me.onStep = (x, z, r, l) => { store.step({ x, z, r, left: l }); ear.step(tmp.set(x, 0, z), room.floorAt(x, z)) }

/** Said once each, and only to somebody who is stuck or new. */
const told = new Set<string>()
function tell(text: string, seconds: number) { if (!told.has(text)) { told.add(text); t.say(text, seconds) } }
function hint() {
  if (phase === 'box' && since > 7 && tray.x < ENOUGH && !pressed) tell('slide the box open', 4)
  if (phase === 'strike' && since > 7 && !tries) tell('draw it along the side of the box', 4)
  if (phase === 'strike' && tries > 2 && !pressed) tell('a little faster', 3)
  if (phase === 'burn' && store.kept.nights === 1 && life > 2.2) tell(coarse ? 'rest a finger to step closer' : 'hold to step closer', 3)
}

let carried = 0
let time = 0
st.tick((dt) => {
  time += dt
  since += dt
  uFrame.value = st.frame % 64
  uClock.value = time
  const lit = phase === 'flare' || phase === 'burn'
  if (phase === 'title' || phase === 'box' || phase === 'take' || phase === 'strike') {
    me.lookPitch = damp(me.lookPitch, phase === 'title' ? -0.3 : -0.42, 3, dt)
    me.lookYaw = damp(me.lookYaw, -p.at.x * 0.03, 4, dt)
    me.walk = 0
  } else if (phase === 'flare' && life < 0.2) me.lookPitch = damp(me.lookPitch, -0.3, 2, dt)
  else roam(dt)
  me.update(dt, time)
  ear.room(dt, time)

  hint()
  placeBox(dt)
  slideTray(dt)
  bend.step(dt)
  if (phase === 'title') reachIn()
  else if (phase === 'box') {
    reachIn()
    pointAt(p.raw.x, p.raw.y, 0.27 * arm(), tmp)
    // with the tray out: let go, or lift, and the fingers close on it
    ready = tray.x > ENOUGH && !pressed && Math.abs(tray.v) < 0.03 ? ready + dt : 0
    if (ready > 0.32 || (tray.x > ENOUGH && pressed && tmp.y - grabY > 0.012)) take()
  }
  right.update(dt)
  left.update(dt)
  if (held) {
    if (phase === 'take') {
      carried += dt
      const k = smooth(carried, 0, 0.42)
      pointAt(p.at.x, p.at.y, 0.25 * arm(), local)
      local.x = clamp(local.x, -0.05, 0.1); local.y = clamp(local.y, -0.06, 0.06)
      world.copy(fromEye(local))
      point.set(...RIGHT.strike.point).applyQuaternion(camera.quaternion)
      across.set(...RIGHT.strike.across).applyQuaternion(camera.quaternion)
      grip.aim(world, point, across, 0.07 + (1 - k) * 0.1)
      if (carried > 0.55) {
        go('strike')
        // still holding on from the tray is not a stroke yet, but somebody in a hurry has already started one
        if (pressed && pressedIn === 'take') land()
        else { pressed = wasPressed = false; if (p.type === 'touch') { const s = onSide(); down.x = s.x; down.y = s.y; put.x = 0.034; put.y = -0.012 } }
      }
    } else if (phase === 'strike') strike(dt)
    grip.carry(dt, phase === 'take' ? 9 : 40, bend.value)
  }
  stick.front.value = burnt
  stick.curl.value = damp(stick.curl.value, burnt > 0.004 ? 9 + drift(3, 5) : 0, 0.5, dt)
  stick.up.value.set(0, 1, 0).applyQuaternion(q.copy(stick.root.quaternion).invert())
  stick.ember.value = ember * (lit ? 5 : 11)

  // --- fire
  if (lit) burn(dt, time)
  else if (phase === 'out' || phase === 'dark') afterglow(dt)
  stick.root.updateMatrixWorld(true)
  const at = stick.point(Math.max(0.0012, burnt - 0.0032), fire.base)
  stick.root.localToWorld(at)
  headFrom.set(0, 0, -MATCH.hold).applyMatrix4(stick.root.matrixWorld).sub(at)
  headFrom.y -= 0.005
  fire.stick.set(0, 0, -1).applyQuaternion(stick.root.quaternion)
  fire.update(dt, time, camera)
  if (phase === 'out' || phase === 'dark') fire.output = 0
  seven.update(dt, time, phase === 'burn' ? fire.base : null, fire.height, lit)
  const wax = !lit && seven.lit > 0
  // one candle is a small thing next to a match. a few of them are the light of the room, and the match is a thing in it
  const cake = lit ? smooth((seven.output * 0.55) / Math.max(fire.output, 0.3), 0.4, 1.4) : wax ? 1 : 0
  lamp.light.position.copy(fire.centre).lerp(seven.centre, seven.lit ? cake : 0)
  lamp.light.position.x += drift(time * 9, 91) * 0.0012
  lamp.light.position.z += drift(time * 8, 92) * 0.0012
  // close to something pale, the eye shuts down a little
  const at2 = lamp.light.position
  const wall = Math.min(HALF.x - Math.abs(at2.x), HALF.z - Math.abs(at2.z))
  const flat = 1 - smooth(wall, 0.25, 1.6)
  shut = damp(shut, Math.max(me.lean * 1.6, offer * 4.6, (1 - smooth(clear(at2), 0.02, 0.55)) * lerp(1.5, 0.7, cake), flat * 3.2), 3, dt)
  const squint = 1 / (1 + shut)
  lamp.light.intensity = lit || wax ? POWER * squint * ((lit ? fire.output : 0) + seven.output * (0.55 + open * 0.06)) : 0
  const cool = lit ? clamp(fire.blue * 0.8) : 0
  lamp.light.color.setRGB(1, 0.53 + fire.flare * 0.11 - cool * 0.12, 0.235 + fire.flare * 0.15 + cool * 0.1)
  // burning sulphur is one bright point: its shadows are cut with a knife, and it reaches the walls. The flame after it is
  // as long as a fingertip and lights a table.
  // every candle more is a wider light, softer in its shadows, that reaches a little further: the ceiling first, then the
  // paper chains, then the pictures on the walls
  open = cake * smooth(seven.full, 0.5, 7)
  lamp.size.value.set(0.011 - fire.flare * 0.0088, 0.0045 - fire.flare * 0.0025 + open * 0.02)
  // against a wall the light would be the same everywhere, so there it keeps to a pool
  lamp.falls.value.set(0.72 - flat * 0.38 + fire.flare * 0.58 + open * 0.85, 1.6 - flat * 0.7 + fire.flare * 1.5 + open * 2.5)
  lamp.light.updateMatrixWorld()
  room.glass.reflect(lamp.light.position, lamp.light.intensity / POWER, lit ? fire.height + fire.flare * 0.04 : 0.02)
  // a hair towards the eye, so that the fingers have an edge and are not a hole in the picture
  glow.position.copy(fire.centre).addScaledVector(tmp.copy(camera.position).sub(fire.centre).normalize(), 0.006)
  glow.position.y += 0.004
  glow.color.copy(lamp.light.color)
  glow.intensity = lit ? 0.019 * fire.output : ember * 0.00065
  if (!lit && ember > 0.001) glow.color.setRGB(1, 0.2, 0.03)
  if (wax) { glow.position.copy(seven.centre); glow.color.copy(lamp.light.color); glow.intensity = 0.03 * seven.output }
  // before that there is only what the night lets in, from behind the box and to the left: it catches edges and leaves the rest
  night = lit || wax || ember > 0.001 ? 0 : damp(night, phase === 'dark' ? 0.4 : 1, 1.6, dt)
  // held flat it comes from far behind, and is only a rim. once the box is turned to be struck it is nearer and higher
  const turn = clamp(tilt.value)
  glow.distance = night ? lerp(0.66, 0.40, turn) * arm() : 0
  if (night) { glow.position.copy(fromEye(tmp.set(...NIGHT.low).lerp(tmp2.set(...NIGHT.at), turn).multiplyScalar(arm()))); glow.color.set(NIGHT.colour); glow.intensity = lerp(3.2, 0.75, turn) * night }
  glow.updateMatrixWorld()
  // blood shows through a finger by the light of a flame. by the light of the burst it would be paint.
  right.skin.glow.value = left.skin.glow.value = night ? 0.1 : 2.8 - fire.flare * 2.1
  if (night) bounce.position.copy(fromEye(tmp.set(...NIGHT.glint).multiplyScalar(arm())))
  else bounce.position.copy(fromEye(tmp.set(-0.26, 0.06, -0.12)))
  bounce.distance = night ? 0.13 * arm() : 0
  bounce.color.copy(glow.color)
  bounce.intensity = night ? lerp(0.009, 0.0055, turn) * night : glow.intensity * 1.6
  bounce.updateMatrixWorld()
  fire.uGlow.value = lit ? 0.00021 * squint * Math.min(fire.output, 1.6) : 0
  flameAt.value.copy(lamp.light.position)
  flameSeen.value = lit || wax ? Math.min(3, lamp.light.intensity / (POWER * squint)) * 2.2 : 0
  swaying.value = time
  dust.light.value.copy(lamp.light.position); dust.power.value = lit || wax ? 0.02 * Math.max(lit ? fire.output : 0, seven.output * 0.55) : 0; dust.time.value = time
  fume.light.value.copy(lit || wax ? lamp.light.position : fire.centre)
  const s = lit ? 0.9 * fire.output : wax ? 0.6 * seven.output : ember * 0.30
  fume.colour.value.setRGB(s, s * (lit || wax ? 0.6 : 0.24), s * (lit || wax ? 0.32 : 0.05))
  if (lit && Math.random() < dt * (2 + fire.blue * 16)) { tmp.copy(fire.centre); tmp.y += fire.height * 0.7; fume.puff(tmp, tmp2.set(0, 0.2, 0), 0.0016, 0.06 + fire.blue * 0.2, 1.2) }
  spark.update(dt)
  fume.update(dt, time)
  ear.burn(lit ? fire.output : 0, fire.wind.length(), fire.blue, fire.centre)

  // --- the eye
  glare = damp(glare, 0, glare > 1.4 ? 16 : 7.5, dt)
  eye.uVeil.value = glare
  pupil = lit ? damp(pupil, phase === 'flare' && !reducedMotion ? 1 : 0, phase === 'flare' ? 3.2 : 2, dt) : damp(pupil, 0, 1.1, dt)
  eye.uShut.value = pupil
  tmp.copy(fire.centre).project(camera)
  eye.uSpot.value.set(tmp.x * 0.5 + 0.5, 0.5 - tmp.y * 0.5)
  // how bright the room is to somebody standing in it, as they would have it after a second of getting used to it
  const shine = lit ? Math.max(fire.output, seven.output * 0.5) : wax ? seven.output * 0.55 : 0
  if (dt > 0) { gazeX = damp(gazeX, (me.yaw - wasYaw) / dt, 14, dt); gazeY = damp(gazeY, (me.pitch - wasPitch) / dt, 14, dt); wasYaw = me.yaw; wasPitch = me.pitch }
  eye.step(dt, time, shine, gazeX, gazeY, stir)
  if (lit || wax) store.look(dt)
  if (lit) eye.uDark.value = 0
  // Seeing in the dark comes back slowly. In the light the old trace is there but nobody could notice it.
  const known = lit || wax ? 0.05 : phase === 'out' || phase === 'dark' ? smooth(settled, 1.2, 9) : spentToday ? smooth(since, 1, 9) : 0.55
  // and it goes when you stare: a resting eye loses faint things, a moving one finds them again
  stir = damp(stir, smooth(p.speed * 0.8 + me.speed + Math.abs(turnRate), 0.04, 0.35), 0.8, dt)
  uTrace.value = damp(uTrace.value, known * TRACE * (0.55 + 0.45 * stir), lit || wax ? 8 : 1.2, dt)
  uTouch.value = damp(uTouch.value, lit ? 0.02 : phase === 'out' ? 0.08 * smooth(settled, 1, 5) : phase === 'dark' ? 0.08 : 0.05, lit ? 30 : 1.6, dt)
  lamp.update(camera)
}, 90)
const POWER = 44
/** Where the night comes from while the box lies flat and while it is struck, and what little of it finds the striker and the stick. */
const NIGHT = { low: [-0.10, 0.17, -0.74] as const, at: [-0.08, 0.15, -0.46] as const, colour: '#93b4f0', glint: [0.01, -0.05, -0.165] as const }
const TRACE = 0.15
/** Metres from a point to the nearest piece of furniture, seen from above. */
function clear(at: THREE.Vector3) {
  let near = 9
  for (const k of me.blocks) near = Math.min(near, Math.hypot(Math.max(0, Math.abs(at.x - k.x) - k.w / 2), Math.max(0, Math.abs(at.z - k.z) - k.d / 2)))
  return near
}
/** 0..1, how much the eyes have been moving. */
let stir = 1
/** Seconds the tray has been out with nobody pulling at it. */
let ready = 0

function take() {
  held = true
  carried = 0
  ear.tick(0.5)
  grip.matchQ.copy(stick.root.quaternion)
  go('take')
}

// a candle that has never burnt would otherwise stop the picture on the frame it is lit
seven.mesh.visible = true
await st.ready()
quick.busy = () => spark.alive > 0
enter.disabled = false
enter.textContent = verb
await t.begun
ear.begin()
if (spentToday) { ear.linger(); stick.root.visible = false; right.root.visible = false; go('dark'); said = true; settled = 20 } else go('box')
