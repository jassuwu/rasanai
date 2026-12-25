import * as THREE from 'three/webgpu'
import { clamp, damp, drift, smooth, story } from '@core/feel'
import { pointer } from '@core/pointer'
import { reducedMotion, stage } from '@core/stage'
import { title } from '@core/title'
import { bubbles, live as froth } from './bubbles'
import { dabba, plate } from './dabba'
import { dal, forgetDal, pot, receive, setDalTime, stepDal, thread } from './dal'
import { COUNTER, DAL_R, DAL_Y, DEPTH, pan, PAN_REST, POT, POT_H, POT_R, R, TALL, WALL } from './dims'
import { eyes } from './eyes'
import { flame } from './flame'
import { byKind, bodies, clearPan, events, inPan, spawn, stepFood, totals, type Kind } from './food'
import { foodView } from './foodview'
import { kitchen, sunlight, surroundings } from './kitchen'
import { add, fill, oil, stepOil, volumeAt } from './oil'
import { drawCaustics, lightDimmed, updateOptics } from './optics'
import { kadai, oilSurface } from './panview'
import { did, play } from './play'
import { powder } from './powder'
import { CAN_REST, dressing, knob, KNOB_AT, LID_REST, LIGHTER_AT, LIGHTER_TIP, oilCan, SPOUT } from './props'
import { sound } from './sound'
import { steam } from './steam'

const V = THREE.Vector3
const cloud = steam()
const st = await stage({
  slug: 'tadka', fov: TALL ? 50 : 36, near: 0.03, far: 14, dof: true, hdr: cloud.hdr, gi: { intensity: 2.6, radius: 3, thickness: 0.06 },
  look: { exposure: 1.3, bloom: 0.11, bloomThreshold: 1.3, focus: 0.6, focusRange: 0.22, bokeh: 0.7, contrast: 1.14, saturation: 1.3, vignette: 0.29, shadows: '#7d7f86', highlights: '#84807a' },
})
const { scene } = st
cloud.attach(st.camera)
const p = pointer(st)

// --- the set
const photograph = surroundings(st.renderer)
await st.before(() => { scene.environment = photograph() })
scene.environmentIntensity = 0.85
const [room, extras] = await Promise.all([kitchen(), dressing()])
const sun = sunlight()
const vessel = kadai()
const panGroup = new THREE.Group()
panGroup.add(vessel.group, oilSurface())
const food = foodView()
const fire = flame(st)
const suds = bubbles()
const dust = powder()
const box = dabba(TALL ? new V(0.135, COUNTER, 0.285) : new V(0.27, COUNTER, 0.062))
const dish = plate(TALL ? new V(-0.052, COUNTER, 0.332) : new V(0.302, COUNTER, -0.158))
const pan2 = pot(st)
const can = oilCan(), dial = knob(), dial2 = knob()
dial.position.set(KNOB_AT.x, 0, KNOB_AT.z)
dial2.position.set(-0.255, 0, KNOB_AT.z)
pan2.lid.position.copy(LID_REST)
pan2.lid.rotation.x = 1.309
const stream = thread(), pourer = thread()
scene.add(room.group, extras, sun, sun.target, panGroup, food.group, fire.group, suds.group, dust.mesh, box.group, dish.group, pan2.group, pan2.lid, can, dial, dial2, stream.mesh, pourer.mesh)

const hands = await play(st, p, { sources: [...box.sources, ...dish.sources], lid: pan2.lid, lidRest: LID_REST, can, canRest: CAN_REST, canSpout: SPOUT, knob: dial, knobAt: KNOB_AT, lighterAt: LIGHTER_AT })
const ears = await sound()

const look = eyes(st, p, hands, box.group.position), { study } = look

// --- the shape of it
fill(volumeAt(0.053))
const g = new V(), a = new V(), b = new V(), lipV = new V(), vapour = new V()
const near = { x: 0, z: 0, k: 0 }
let clock = 0, begun = false, poured = 0, quietFor = 0, lidFor = 0, sinceTouch = 0, veil = 0, roarPeak = 0, smothered = 0

/** Everything that has physics. Kept apart from drawing so that a test can run ahead. */
function live(dt: number) {
  clock += dt
  pan.inv.copy(pan.q).invert()
  g.set(0, -9.81, 0).sub(pan.acc).applyQuaternion(pan.inv)
  stepFood(dt, clock)
  stepOil(dt, clock, g, fire.lit ? 0.3 + 0.7 * hands.flame : 0)
  suds.update(dt)
  dust.update(dt)
  stepDal(dt)
}

/** What went over the lip this frame becomes a thread, and the thread becomes a noise in the dal. */
function pourOver(dt: number) {
  if (oil.spilled > 1e-10) {
    const r = Math.hypot(oil.spillX, oil.spillZ) || 1
    a.set((oil.spillX / r) * (R + WALL), DEPTH, (oil.spillZ / r) * (R + WALL)).applyQuaternion(pan.q).add(pan.pos)
    lipV.set(oil.spillX / r, 0.1, oil.spillZ / r).applyQuaternion(pan.q).multiplyScalar(0.16).add(pan.vel)
    stream.emit(a, lipV, oil.spilled)
  }
  stream.update(dt, st.camera.position, (x, y, z, volume) => {
    if (Math.hypot(x - POT.x, z - POT.z) < DAL_R && y < DAL_Y) { receive(x, z, volume, oil.t); poured += volume; return true }
    return y < 0
  })
  if (did.canPour > 0.05 && oil.volume < 9.5e-5) {
    a.copy(SPOUT).applyQuaternion(can.quaternion).add(can.position)
    lipV.set(-0.13, -0.05, 0)
    pourer.emit(a, lipV, did.canPour * 2.3e-5 * dt)
  }
  pourer.update(dt, st.camera.position, (x, y, z, volume) => {
    b.set(x - pan.pos.x, y - pan.pos.y, z - pan.pos.z).applyQuaternion(pan.inv)
    if (Math.hypot(b.x, b.z) < R && b.y < 0.014) {
      const before = Math.max(oil.volume, 2e-6)
      oil.t = (oil.t * before + 30 * volume) / (before + volume)
      oil.brown *= before / (before + volume)
      if (oil.volume < 1e-7) fill(1.2e-6)
      add(volume, clamp(b.x, -0.04, 0.04), clamp(b.z, -0.04, 0.04), 0.007)
      return true
    }
    return y < COUNTER
  })
}

function breathe(dt: number, t: number) {
  const w = totals.steam / Math.max(dt, 1e-3)
  if (oil.volume > 1e-7 || w > 0) {
    vapour.copy(pan.pos); vapour.y += 0.055
    vapour.x += drift(t * 0.7, 9) * 0.012
    const smoke = totals.smoke * 0.16 + Math.max(0, oil.t - 214) * 0.017 * clamp(oil.volume * 5e4) + dust.smoke * 0.8
    cloud.puff(vapour, 0.03, Math.min(16, w * 0.007), smoke, 0.18 + Math.max(0, oil.t - 60) * 0.0035 + Math.min(1.6, w * 0.001), 0.05)
  }
  for (const e of events) if (e.what === 'pop' || (e.what === 'spit' && e.power > 0.5)) { vapour.set(e.x, e.y + 0.012, e.z); cloud.puff(vapour, 0.013, 4 * e.power, 0, 1.6 * e.power, 0.14) }
  if (!hands.lidOn) {
    vapour.set(POT.x + drift(t * 0.4, 2) * 0.03, DAL_Y + 0.02, POT.z + drift(t * 0.37, 5) * 0.03)
    // Resting dal breathes a little. Oil makes it shout.
    cloud.puff(vapour, 0.045, 0.24 + dal.roar * 15, 0, 0.5 + dal.roar * 4.4, dal.roar * 0.32)
    if (dal.roar > 0.12) {
      vapour.set(dal.hitX || POT.x, DAL_Y + 0.05, dal.hitZ || POT.z)
      cloud.puff(vapour, 0.034, dal.roar * 17, 0, dal.roar * 3.4, dal.roar * 0.5)
    }
  } else if (lidFor < 60) {
    const q = t * 0.6
    vapour.set(POT.x + Math.cos(q) * POT_R, POT.y + POT_H, POT.z + Math.sin(q * 1.3) * POT_R)
    cloud.puff(vapour, 0.016, 0.7 * Math.exp(-lidFor / 14), 0, 0.8, 0.1)
  }
  // It rolls over you once, for a breath, however long the pot goes on shouting.
  roarPeak = Math.max(dal.roar * (hands.lidOn ? 0.2 : 1), roarPeak - dt * 0.7)
  smothered = roarPeak > 0.8 ? smothered + dt : Math.max(0, smothered - dt * 0.4)
  const want = 0.86 * clamp((roarPeak - 0.25) * 1.6) * (1 - 0.72 * smooth(smothered, 0.18, 0.6))
  veil = damp(veil, want, want > veil ? 5.5 : 2.8, dt)
  cloud.veil.value = veil * (reducedMotion ? 0.6 : 1)
  cloud.update(st.renderer, dt)
}

/** The seed that will go next. The ear finds it before the eye does. */
function findNext(dt: number) {
  let best = 0, bx = 0, bz = 0
  for (const s of byKind.rai) {
    if (!s.alive || s.popped || s.inOil < 0.05) continue
    const k = s.pressure / s.holds
    if (k > best) { best = k; bx = s.c.x - pan.pos.x; bz = s.c.z - pan.pos.z }
  }
  near.k = damp(near.k, smooth(best, 0.35, 1), 12, dt); near.x = bx; near.z = bz
}

st.tick((dt, t) => {
  hands.update(dt, t)
  if (did.lighter) { did.lighter = 0; fire.click(LIGHTER_TIP); ears.spark(false) }
  if (did.powder) { dust.shed(did.powder.take, did.powder.at, did.powder.n); did.powder = null }
  live(dt)
  pourOver(dt)
  panGroup.position.copy(pan.pos)
  panGroup.quaternion.copy(pan.q)
  food.sync()
  updateOptics()
  setDalTime(t)
  drawCaustics(st.renderer)
  fire.level = hands.flame
  if (begun && hands.flame <= 0.01 && fire.lit) fire.off()
  else if (begun && hands.flame > 0.05 && !fire.lit && !lighting) void strike(1)
  fire.update(dt, t)
  breathe(dt, t)
  findNext(dt)
  look.update(dt, t)
  ears.update(dt, t, hands, near, fire.lit ? 0.35 + 0.65 * hands.flame : 0)
  sinceTouch = p.down || hands.carrying ? 0 : sinceTouch + dt
  quietFor = poured > 2e-5 && dal.roar < 0.02 ? quietFor + dt : 0
  lidFor = hands.lidOn ? lidFor + dt : 0
}, 10)

const s = story(st)
let lighting = false
/** Two clicks that do nothing, and the third one catches. It is never the first. */
async function strike(tries = 3) {
  lighting = true
  for (let i = 1; i <= tries; i++) {
    fire.spark()
    ears.spark(i === tries)
    if (i === tries) { await s.wait(0.05); fire.light() } else await s.wait(0.46)
  }
  lighting = false
}

const t = title(st, { name: 'mustard seeds in hot oil', line: 'wait for the oil to shimmer', enter: 'light the stove' })
// For the picture scripts, which run in a driven browser.
let held: any = null
if (navigator.webdriver) (window as any).__test = {
  oil, bodies, spawn, pan, look, h: look.head, THREE, fire, cloud, totals, froth, dal, hands, st, fill, study, food, clearPan, forgetDal, volumeAt, PAN_REST, did, can,
  /** World to screen fractions, for the scripted pointer. */
  at(x: number, y: number, z: number) { a.set(x, y, z).project(st.camera); return [a.x / 2 + 0.5, 0.5 - a.y / 2] },
  source(take: string) { const q = [...box.sources, ...dish.sources].find((o) => o.take === take)!; return [q.at.x, q.at.y, q.at.z] },
  /** Stops the clock between pictures and moves it by whole frames, so that a slow screenshot costs no time. */
  hold(on: boolean) { const R = st.renderer; if (on) { held = R.getAnimationLoop(); R.setAnimationLoop(null) } else if (held) { R.setAnimationLoop(held); held = null } },
  step(n: number) { for (let i = 0; i < n; i++) { (st.renderer as any)._animation.nodes.nodeFrame.update(); held(performance.now()) } },
  skip(sec: number) { for (let i = 0; i < sec * 60; i++) live(1 / 60) },
  /** The end of the pour without the pour: hot oil and spices already on the dal. */
  serve(ml = 60, wide = 0.045) { for (let i = 0; i < ml * 2; i++) { const q = i * 2.4, r = Math.sqrt(i / (ml * 2)) * wide; receive(POT.x + Math.cos(q) * r, POT.z + Math.sin(q) * r, 5e-7, 185) } },
  drop(k: Kind, n: number) { for (let i = 0; i < n; i++) { const b = spawn(k, new V(POT.x + (Math.random() - 0.5) * 0.09, 0.2 + Math.random() * 0.05, POT.z + (Math.random() - 0.5) * 0.09), new V(), clock); if (b) { b.brown = 0.25; b.water = 0.1 } } },
  put(k: Kind, n: number, r = 0.04, y = 0.1) { for (let i = 0; i < n; i++) spawn(k, new V((Math.random() - 0.5) * r, y + Math.random() * 0.03, (Math.random() - 0.5) * r), new V(), clock) },
}
lightDimmed(scene.environment!)
await st.ready()
await t.begun
ears.start()
st.canvas.style.cursor = 'none'
await s.wait(0.55)
begun = true
await strike()

// One line each, once, and only for somebody who is stuck.
;(async () => {
  if (!(await s.until(() => hands.touchedAnything, 11))) t.say('a pinch of mustard, from the dabba', 5)
  await s.until(() => look.popsSeen > 14 || inPan() > 40)
  if (!(await s.until(() => poured > 0, 38)) && sinceTouch > 6 && inPan() > 10) t.say('when it smells right, tip it into the dal', 5)
  await s.until(() => quietFor > 9 || hands.lidOn)
  if (hands.lidOn) return
  t.say('put the lid on it', 4)
  await s.until(() => hands.lidOn, 4)
  t.say('')
})()
