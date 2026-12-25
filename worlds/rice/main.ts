import * as THREE from 'three/webgpu'
import { hdri } from '@core/assets'
import { audio } from '@core/audio'
import { hand } from '@core/hand'
import { head } from '@core/camera'
import { damp, smooth } from '@core/feel'
import TAAUNode from 'three/addons/tsl/display/TAAUNode.js'
import { positionGeometry, uniform } from 'three/tsl'
import { pointer } from '@core/pointer'
import { reducedMotion, stage } from '@core/stage'
import { title } from '@core/title'
import { makeArm } from './arm'
import { bedMesh, grainMesh } from './grainMesh'
import { light, motes, sunlitAir } from './light'
import { shop } from './shop'
import { makeBed } from './sim/bed'
import { makeGrains } from './sim/grains'
import { GRID, MAX_SITES } from './sim/units'
import { sleeve } from './sleeve'
import { sound } from './sound'
import { makeThing } from './thing'

// The upscaler keeps old detail for as long as something like it is still there. On rice something like it always is, so
// rice on the move turned to paste. It asks for the depth threshold twice, first for uncovered ground and then for this
// hold on detail. The second answer is ours, and it lets go while grains move. The pass has no other handle.
const hold = uniform(0.0005)
let asked = 0
for (const [k, get] of Object.entries({ currentFrameWeight: () => 0.08, depthThreshold: () => (asked++ % 2 ? hold : 0.0005) })) Object.defineProperty(TAAUNode.prototype, k, { get, set() {} })
const air = sunlitAir()
const st = await stage({
  slug: 'rice', fov: 42, near: 0.03, far: 30, dof: true, gi: false,
  look: { exposure: 1, focus: 0.66, focusRange: 0.3, bokeh: 1.4, vignette: 0.34, contrast: 1.12, saturation: 1.05, bloom: 0.24, bloomThreshold: 1.15 },
  hdr: air.pass,
})
const { scene } = st
const p = pointer(st)

// Before you go in you stand back and see the shop. Then you lean over the sack.
const LOOK = {
  door: { eye: new THREE.Vector3(0.1, 0.56, 0.98), target: new THREE.Vector3(0.02, 0.16, -0.6), fov: 46 },
  over: { eye: new THREE.Vector3(-0.035, 0.46, 0.5), target: new THREE.Vector3(0.005, 0.015, -0.055), fov: 41 },
  hold: { eye: new THREE.Vector3(-0.055, 0.45, 0.46), target: new THREE.Vector3(0.0, 0.088, -0.045), fov: 41 },
  // Close enough to see what it is.
  show: { eye: new THREE.Vector3(-0.04, 0.5, 0.25), target: new THREE.Vector3(0.03, 0.2, -0.05), fov: 34 },
  // Past the arm, to where it lands.
  drop: { eye: new THREE.Vector3(-0.16, 0.47, 0.29), target: new THREE.Vector3(0.03, 0.2, -0.05), fov: 38 },
  // Leaning over it, so that you look down your own arm.
  deep: { eye: new THREE.Vector3(-0.06, 0.46, 0.33), target: new THREE.Vector3(0.015, -0.012, 0.01), fov: 42 },
}
const h = head(st, p, { eye: LOOK.door.eye.clone(), target: LOOK.door.target.clone(), fov: LOOK.door.fov, yaw: 0.07, pitch: 0.05, lean: 0.02 })

const bed = makeBed()
const bedMap = new THREE.DataTexture(new Float32Array(GRID * GRID), GRID, GRID, THREE.RedFormat, THREE.FloatType)
bedMap.needsUpdate = true

const [grains, skin, shirt, room, env, noise] = await Promise.all([makeGrains(st.renderer), hand({ side: 'right', skin: 'brown', sleeve: 'none' }), sleeve(), shop(st), hdri('carpentry_shop_02'), sound()])
scene.environment = env
scene.environmentIntensity = 0.09
const lamp = light(st)
const rice = grainMesh(grains)
scene.add(rice, bedMesh(bedMap), motes(st), skin.root, shirt.mesh)

const arm = makeArm(st, p, skin, bed.heightAt, () => grains.activity.carried, () => bed.gap)
// The forearm ends in a cut. The shirt begins well before it.
skin.material.maskNode = positionGeometry.z.lessThan(0.2275)
skin.skin.glow.value = 0.36
const fuzz = skin.root.getObjectByName('hair') as THREE.Mesh | undefined
if (fuzz) (fuzz.material as THREE.MeshStandardNodeMaterial).maskNode = positionGeometry.z.lessThan(0.226)
const query = new URLSearchParams(location.search)
const thing = makeThing(scene, skin, arm, bed.heightAt, query.has('day') ? Number(query.get('day')) : undefined)
const places = new Float32Array(MAX_SITES * 4)
const cuff = new THREE.Vector3(), elbow = new THREE.Vector3(), fore = new THREE.Vector3()

// With nothing disturbing it a heap comes to rest and stays there, silent and nearly free to draw.
let quiet = 0, frozen = false
function simulate(dt: number, t: number) {
  const loaded = arm.mode !== 'over' && arm.mode !== 'away' && arm.mode !== 'in' && !(arm.mode === 'rising' && arm.depth < 0)
  const stirred = loaded || bed.giving > 0.04 ? 1 : bed.touched ? arm.slideSpeed + (arm.mode === 'over' ? 0 : Math.abs(arm.sink)) : 0
  quiet = stirred > (arm.mode === 'over' ? 0.04 : 0.015) ? 0 : grains.activity.airborne > 60 ? Math.max(0, quiet - dt) : quiet + dt
  test.quiet = quiet; test.frozen = frozen
  bed.step(dt, arm.colliders, arm.sink, arm.slideSpeed, arm.stir, grains.activity)
  // A few still on the hand, or on their way down from it, need so little that one coarse step will do.
  const calm = !arm.wantFill && !bed.touched && quiet > 1.6
  frozen = calm && bed.resting && (grains.activity.clinging + grains.activity.aloft === 0 || (quiet > 4 && Math.abs(arm.sink) + arm.slideSpeed < 0.01))
  if (frozen) { grains.rest(); return }
  grains.setBed(bed.pairs)
  const m = bedMap.image.data as unknown as Float32Array
  for (let i = 0; i < m.length; i++) m[i] = bed.pairs[i * 2 + 1]
  bedMap.needsUpdate = true
  if (arm.wantFill) { const n = arm.sites(places, arm.wantFill); grains.fill(places, n) }
  const broke = arm.broke > 0.99
  // The heap learns where the arm is once it has been moved by it. The first grains are thrown before that.
  if (broke) bed.at.set(arm.tipX, arm.tipZ)
  grains.step(dt, t, arm.colliders, { moving: arm.moving, cling: arm.mode === 'rising' || arm.mode === 'grab' || arm.mode === 'show' ? 0.004 : 0, slick: arm.slick, settle: smooth(quiet, 0.12, 0.9), light: calm, late: quiet > 4, loose: false, giving: bed.giving, broke, at: bed.at, lo: arm.lo, hi: arm.hi })
}

const test = { hold: false } as Record<string, any>
// after the head has moved, whatever else happens
st.tick(() => air.follow(st.camera), 900)
let gaze = 0
let cool = 0, bumps = 0, dust = 0
let began = 0
let met = false, metAt = 0
let rides = 9
st.tick((dt, t) => {
  // Pictures take time to save. Studies hold the hand and the rice still while they do.
  rice.userData.still.value = test.hold || frozen ? 1 : 0
  if (test.hold) { shirt.still(); return }
  arm.update(dt, t)
  skin.root.visible = shirt.mesh.visible = arm.mode !== 'away'
  // Only people who stay find it: the third time down, or later, and deep.
  if (arm.mode === 'in' && arm.depth < 0.02 && !met && arm.dives >= 3 && t - began > 35) arm.thing.ready = true
  if (arm.thing.touched && !met) { met = true; metAt = arm.dives; noise.found(); h.nudge(0, -0.05, -0.02); say(1.3, 'that is not rice') }
  if (arm.mode === 'show' && thing.state === 'lost') thing.hold()
  if (arm.mode === 'show' && arm.since > 0.9 && arm.since - dt <= 0.9) noise.chime()
  if (arm.mode === 'drop' && arm.since > 0.42) thing.letGo()
  if (arm.mode === 'over' && thing.state === 'lost') { if (met && !arm.thing.touched && arm.dives - metAt > 5) met = false }
  thing.update(dt)
  if (thing.landed) noise.chime(0.35)
  noise.update(dt, t, arm, grains.activity, smooth(quiet, 0.5, 2), bed.giving)
  if (t > rides) { room.passing.at = t; room.passing.from = Math.random() < 0.5 ? 1 : -1; noise.bell(room.passing.from); rides = t + 24 + Math.random() * 40 }
  simulate(dt, t)
  room.update(dt, t)
  // the real forearm, as it was finally drawn
  skin.root.getWorldPosition(cuff)
  fore.set(0, 0, 1).applyQuaternion(skin.joint('forearm' as XRHandJoint).getWorldQuaternion(q))
  elbow.copy(cuff).addScaledVector(fore, 0.33)
  cuff.addScaledVector(fore, 0.222)
  shirt.follow(cuff, elbow, arm.shoulder)

  const k = smooth(arm.depth, 0.02, 0.22)
  // Putting it back, the eye stays close and goes down with it until it lies in the rice.
  const drop = arm.mode === 'drop'
  const a = arm.mode === 'away' ? LOOK.door : arm.mode === 'show' ? LOOK.show : drop ? LOOK.drop : arm.mode === 'carry' || arm.mode === 'pour' ? LOOK.hold : LOOK.over
  if (arm.mode === 'show' || drop) a.target.copy(arm.palm).lerp(thing.mesh.position, drop ? 0.72 : 0).y += 0.005
  h.eye.copy(a.eye).lerp(LOOK.deep.eye, k)
  h.target.copy(a.target).lerp(LOOK.deep.target, k)
  h.fov = a.fov + (LOOK.deep.fov - a.fov) * k
  // Leaning in and out is most of the camera's travel. Whoever asked for less of it gets a third.
  if (reducedMotion && arm.mode !== 'away') { h.eye.lerp(LOOK.over.eye, 0.66); h.fov += (LOOK.over.fov - h.fov) * 0.66; if (arm.mode !== 'show' && !drop) h.target.lerp(LOOK.over.target, 0.5) }
  // With the hand out of the rice there is a shop to look at. With it in, the head keeps still, so that aiming does not change.
  const free = arm.mode === 'over' && !p.down ? 1 : 0
  h.yaw = damp(h.yaw, 0.07 + free * 0.1, free ? 1.2 : 5, dt); h.pitch = damp(h.pitch, 0.05 + free * 0.07, free ? 1.2 : 5, dt)
  // A phone held upright sees a narrow strip, so stand further back and look wider.
  const narrow = Math.max(0, 1.05 - st.camera.aspect)
  if (narrow > 0) { h.fov += narrow * 26; h.eye.sub(h.target).multiplyScalar(1 + narrow * 0.3).add(h.target) }
  // Below the surface it is cool. The picture loses a little warmth, and the arm notices.
  const under = arm.depth > 0.006 ? 1 : 0
  cool = damp(cool, under, under ? 7 : 1.1, dt)
  bumps = damp(bumps, under ? smooth(arm.depth, 0.03, 0.16) : 0, under ? 1.6 : 0.35, dt)
  dust = Math.max(dust, smooth(arm.depth, 0.02, 0.2) * 0.08)
  skin.skin.goosebumps.value = bumps; skin.skin.hair.value = bumps * 0.8; skin.skin.dusting.value = dust
  st.look({ vignette: 0.34 + k * 0.12, warmth: -0.13 * cool })
  if (arm.mode !== 'away') audio.muffle('world', k * 0.34, 0.2)
  if (arm.broke > 0.99) h.nudge(0, -0.045, -0.03)
  hold.value = frozen && arm.slideSpeed < 0.03 ? 0.0005 : -1
  // The eye rests on the rice until the hand has something in it.
  const lifted = arm.mode === 'carry' || arm.mode === 'pour' || arm.mode === 'show' || drop ? 1 : 0
  gaze = damp(gaze, lifted, 5, dt)
  focal.set(arm.wrist.x * 0.5, 0.02, -0.02).lerp(drop ? thing.mesh.position : arm.palm, gaze)
  // Then everything between the hand and the sack is in focus, because grains fall through all of it.
  st.look({ focus: st.camera.position.distanceTo(focal) + gaze * 0.09, focusRange: 0.3 + gaze * 0.2, bokeh: 1.4 - gaze * 0.6 })
}, 20)
let hint = 0, wriggled = false, returned = false
const say = (after: number, text: string) => { const end = st.time + after; const off = st.tick(() => { if (st.time > end) { off(); t.say(text, 4) } }) }
const q = new THREE.Quaternion(), focal = new THREE.Vector3()

const t = title(st, { name: 'putting your whole hand in a sack of rice', line: 'push down. keep going.', enter: 'roll up your sleeve' })
// The brass is made ready with the rest, or finding it would stall.
thing.mesh.visible = true
await st.ready()
thing.mesh.visible = false
// Handles for the picture scripts. The built site has none.
if (import.meta.env.DEV) (window as any).__test = Object.assign(test, { arm, grains, bed, st, lamp, room, h, LOOK, air, skin, thing, noise })
await t.begun
noise.begin()
began = st.time
rides = st.time + 11
arm.enter()
st.tick(() => {
  if (arm.mode === 'scoop') hint = -1
  if (arm.stir > 0.35 && arm.depth > 0.08) wriggled = true
  if (!returned && arm.mode === 'show' && arm.since > 4.5) { returned = true; t.say('press to put it back', 4) }
  if (arm.mode === 'in' && arm.stir > 0.35) wriggled = true
  if (!wriggled && arm.mode === 'in' && arm.since > 3.2 && arm.depth > 0.06) { wriggled = true; t.say('wriggle a little and it lets you in', 4) }
  if (hint >= 0 && arm.dives >= 2 && arm.mode === 'over' && arm.since > 0.6 && hint < 1) { hint = 1; t.say('press again on the way up to keep some', 5) }
})
