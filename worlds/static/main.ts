import * as THREE from 'three/webgpu'
import { reflector, screenSize, screenUV, step, uniform, vec2, vec4 } from 'three/tsl'
import { head } from '@core/camera'
import { clamp, damp, lerp, smooth, wander } from '@core/feel'
import { hand as makeHand } from '@core/hand'
import { pointer } from '@core/pointer'
import { reducedMotion, stage } from '@core/stage'
import { title } from '@core/title'
import { charge } from './charge'
import { glass } from './glass'
import { hair } from './hair'
import { TubeLight } from './light'
import { lint } from './lint'
import { motes } from './motes'
import { GLASS } from './place'
import { reception } from './reception'
import { room } from './room'
import { baked } from './scan'
import { television } from './set'
import { inTheGlass } from './mirror'
import { sleeve } from './sleeve'
import { sound } from './sound'
import { sparks } from './spark'
import { strands } from './strands'
import { touch } from './touch'
import { tube } from './tube'

const HAND = 2
/** An eye used to the dark sees by much less. */
const LIFT = 2.4

// Everything that comes over the wire sets off at once, before there is anything to draw it on.
const coming = Promise.all([reception(), baked(), makeHand({ side: 'right', skin: 'olive' })])
const st = await stage({
  slug: 'static', fov: 34, near: 0.03, far: 12, dof: true, gi: { intensity: 6, radius: 2.5, thickness: 0.3 },
  look: { exposure: 1.15, focus: 0.9, focusRange: 0.5, bokeh: 1, bloom: 0.2, bloomThreshold: 1.1, bloomRadius: 0.6, contrast: 1.08, saturation: 0.96, vignette: 0.3, grain: 0.03 },
})
const { scene, camera } = st
const p = pointer(st)
const h = head(st, p, { eye: new THREE.Vector3(), target: new THREE.Vector3(), yaw: 0.075, pitch: 0.05, lean: 0.035, sway: 1.1 })

const [air, still, arm] = await coming
const field = charge(st)
const crt = tube(st, air, field)
const tv = television(still)
const place = room(st, still, crt.picture)
scene.add(tv.root)

// --- reflections: the room out of a file, and the hand every frame
const mirror: any = reflector({ resolutionScale: 0.5, bounces: false, depth: true } as any)
mirror.target.position.set(GLASS.x, GLASS.y, GLASS.z - 0.004)
scene.add(mirror.target)
mirror.reflector.getVirtualCamera(camera).layers.set(HAND)
// Behind bright snow nobody can see it, so there it is not drawn at all.
const shown = uniform(1)
const draw = mirror.reflector.updateBefore
mirror.reflector.updateBefore = function (f: any) { return shown.value > 0 ? draw.call(this, f) : false }
// four looks a pixel apart, or its outline is a staircase
const nearby = () => {
  const at = screenUV.flipX()
  const look = (x: number, y: number) => { const q: any = at.add(vec2(x, y).div(screenSize).mul(1.3)); return vec4(mirror.sample(q).rgb, step(mirror.getDepthNode().sample(q).r, 0.9999)).toVar() }
  const all = [look(-1, -0.4), look(0.4, -1), look(1, 0.4), look(-0.4, 1)].map((c: any) => vec4(c.rgb.mul(c.a), c.a))
  const sum: any = all[0].add(all[1]).add(all[2]).add(all[3])
  return vec4(sum.rgb.div(sum.a.max(1)), sum.a.div(4).mul(shown))
}
const face = glass(crt, field.dust, field.light, field.tex, still.view, nearby, st.uTime)
scene.add(face.mesh)

const lamp = new TubeLight(crt.picture)
scene.add(lamp, lamp.target)

scene.add(arm.root)
const cuff = sleeve(arm, still)
// The hand has hair of its own now, but it all stands up together. Here every hair has to decide for itself.
const given = arm.root.getObjectByName('hair')
if (given) given.visible = false
const HAIRS = 2900
const fuzz = strands(HAIRS, { root: '#0d0704', tip: '#3a2314' })
scene.add(fuzz.mesh)
const down = hair(arm, field, fuzz, HAIRS)
const threads = strands(240, { root: '#a39f97', tip: '#c2beb4' }, 0.6)
scene.add(threads.mesh)
const bits = lint(field, threads, 240)
const dust = motes(900, field, crt.picture, lamp.breath)
scene.add(dust.mesh)
const arcs = sparks(st.uTime)
scene.add(arcs.group)

inTheGlass(arm, cuff, crt.picture, HAND)
// a thumb is not a lampshade: with the street behind it the nail went red
arm.skin.glow.value = 0

const me = touch(st, p, arm, tv, field, air, arcs, { get on() { return crt.power === 'on' || crt.power === 'warming' }, set: (on) => crt.toggle(on) })

// --- where you are: across the room, in front of the set, or right up to the gap
const FAR = { eye: new THREE.Vector3(-0.66, 1.16, 2.5), look: new THREE.Vector3(-0.06, 0.86, 0), fov: 34 }
const NEAR = { eye: new THREE.Vector3(-0.27, 0.985, 0.83), look: new THREE.Vector3(0.035, 0.765, 0), fov: 34 }
const CLOSE = { eye: new THREE.Vector3(-0.3, 0.905, 0.46), look: new THREE.Vector3(0.05, 0.765, 0.05), fov: 33 }
let come = 0
let from = 1e9
let hurry = false
const k1 = new THREE.Vector3()
function sit() {
  const tall = clamp(1.25 - camera.aspect, 0, 0.8)
  const L = me.lean * (reducedMotion ? 0.5 : 1) * (1 - tall * 0.5)
  h.eye.lerpVectors(FAR.eye, NEAR.eye, come)
  h.target.lerpVectors(FAR.look, NEAR.look, come)
  if (come > 0.5) {
    k1.copy(CLOSE.eye); k1.x += me.feel.x * 0.5; k1.y += me.feel.y * 0.45
    h.eye.lerp(k1, L)
    k1.copy(CLOSE.look); k1.x += me.feel.x * 0.45; k1.y += me.feel.y * 0.45
    h.target.lerp(k1, L)
  }
  // a narrow window has to stand further back
  h.eye.sub(h.target).multiplyScalar(1 + tall * 0.55).add(h.target)
  h.fov = lerp(34, CLOSE.fov, L) + tall * 22
  // on a phone the set fills the width, so turning toward the knobs would push the picture out of the window
  h.yaw = 0.075 * (1 - Math.min(0.85, tall * 1.1))
}

let adapt = 0
let attend = 0
let warm = 0
const cold = new THREE.Color('#b9c6da')
const night = new THREE.Color('#7c8eae')
place.street.shadow.autoUpdate = false
let odd = false
const mid = new THREE.Vector3()
function live(dt: number, t: number) {
  air.step(dt, t)
  // finger, then glass, then phosphor: the light has to be under the nail and not where it was a frame ago
  me.step(dt, t)
  field.step(dt, crt.voltage)
  crt.step(dt, t)
  arm.update(dt)
  // not in the title picture, except for the first dark frames, which is when its shaders get built
  arm.root.visible = fuzz.mesh.visible = me.here > 0.25 || ++warm < 14
  arm.skin.goosebumps.value = clamp(down.wrist * 0.8)
  if (arm.root.visible) down.step(dt, t, Math.max(me.feel.near, 0.8 * me.feel.rub))
  bits.step(dt, t, me.feel, me.finger)
  if (me.feel.over !== 'none') dust.stir(me.finger, arm.tipVelocity)
  dust.step(dt, t)
  arcs.step(dt, t)
  face.u.finger.value.set(me.finger.x - GLASS.x, me.finger.y - GLASS.y, me.feel.gap)
  face.u.shimmer.value = damp(face.u.shimmer.value, me.feel.over === 'glass' ? smooth(me.feel.gap, 0.036, 0.004) * (me.feel.touching ? 0.6 : 1) : 0, 18, dt)
  face.u.busy.value = crt.power === 'on' || crt.power === 'warming' ? smooth(air.u.snow.value, 0.22, 0.4) : crt.since < 1.3 ? 1 : 0
  face.u.dark.value = damp(face.u.dark.value, crt.power === 'on' || crt.power === 'warming' ? 0 : 1, 2.2, dt)
  face.u.flash.value = Math.max(face.u.flash.value * Math.exp(-dt * 24), me.feel.spark)

  // --- eyes. The room is only as dark as the last bright thing you looked at.
  const bright = clamp(crt.level / 0.28)
  adapt = damp(adapt, 1 - clamp(bright * 1.6), adapt < 1 - bright ? 0.55 : 3.5, dt)
  place.street.intensity = lerp(16, 190, adapt)
  // snow is never quite the same brightness twice, and in a dark room the walls show it
  lamp.breath.value = 1 + (reducedMotion ? 0.03 : 0.19) * wander(t * 6, 61) + (reducedMotion ? 0.01 : 0.1) * wander(t * 17, 62)
  lamp.dusk.value = 0.16 * adapt
  shown.value = warm < 14 ? 1 : arm.root.visible ? smooth(face.u.dark.value, 0.02, 0.1) : 0
  // Until there is a hand the street's shadows stand still, and beside the snow they are faint enough to be drawn every other time.
  odd = !odd
  if (warm < 14 || (arm.root.visible && (odd || adapt > 0.1))) place.street.shadow.needsUpdate = true
  // a dark tube throws no shadow worth drawing again
  lamp.shadow.autoUpdate = crt.level > 1e-4 && arm.root.visible
  // It is thrown from deep inside the set. What glows under a fingertip lights the hand from the front of the glass.
  lamp.shadow.intensity = crt.level > 0.004 ? 0.8 : 0
  lamp.lift.value = lerp(1, LIFT, clamp(1 - crt.level * 60) * face.u.dark.value)
  lamp.cool.value.setRGB(lerp(1, 0.78, face.u.dark.value), 1, lerp(1, 1.32, face.u.dark.value))
  place.fill.intensity = 0.04 + 0.3 * adapt
  place.fill.color.copy(cold).lerp(night, adapt)
  place.fill.groundColor.copy(place.fill.color).multiplyScalar(0.55)
  dust.lamp.value = lerp(0.03, 0.75, adapt)
  sit()
  // The arm knows first, so for that moment the arm is what is sharp; on landing it is the finger. The lens also closes
  // down a little, because a hair standing against the wall is blurred like the wall.
  const arrived = me.feel.over === 'glass' && !me.feel.touching && down.wrist > 0.12 ? smooth(me.feel.gap, 0.05, 0.02) : 0
  attend = damp(attend, arrived, arrived > attend ? 3.2 : 5, dt)
  mid.copy(me.finger).lerp(k1.copy(arm.root.position).lerp(arm.elbow ?? arm.root.position, 0.25), attend * 0.75)
  const focus = lerp(camera.position.distanceTo(GLASS), mid.distanceTo(camera.position), me.lean)
  st.look({ exposure: lerp(1.5, 1.9, adapt), focus, focusRange: lerp(lerp(lerp(1.4, 0.42, come), 0.2, me.lean), 0.5, attend), bloomThreshold: lerp(1.1, 0.3, face.u.dark.value), bloom: lerp(0.2, 0.42, face.u.dark.value), bokeh: lerp(0.8, 1.15, me.lean) * (1 - 0.82 * attend) })
}
let held = false
st.tick((dt, t) => live(held ? 0 : dt, t), -10)

/** For the camera tool: lets time pass without drawing it. */
function skip(seconds: number, cut = true) {
  p.at.copy(p.raw)
  for (let i = 0; i < seconds * 60; i++) { if (p.down) p.held += 1 / 60; live(1 / 60, st.time + i / 60) }
  if (cut) h.cut()
}

sit()
h.cut()
const words = title(st, { name: 'the fuzz on an old tv', line: 'turn it off, then touch the glass', enter: 'come closer', behind: 0.94 })
// Only shot.ts asks for a quality by hand, and only it may hold the clock.
if (new URLSearchParams(location.search).has('q')) (window as any).__test = {
  air, tv, crt, me, skip, freeze(on: boolean) { held = on },
  begin() { hurry = true; come = 1; me.here = 1; skip(1) },
  where(v: THREE.Vector3) { const at = v.clone().project(camera); return [at.x / 2 + 0.5, 0.5 - at.y / 2] },
}
scene.updateMatrixWorld(true)
await st.ready()
await words.begun
document.body.style.cursor = 'none'
st.canvas.style.cursor = 'none'
from = st.time
me.awake = true
const noise = sound(st, me.feel, crt, air, place.clock)
st.tick((dt, t) => noise.step(dt, t), 96)
// Said once, and only to somebody who has sat in front of the snow for a while without finding the switch.
const hint = st.tick(() => {
  if (crt.power !== 'on') hint()
  else if (st.time - from > 26) { hint(); words.say('the lower knob turns it off', 6) }
})
const off = st.tick(() => { if (hurry) from = Math.min(from, st.time - 4); come = smooth(st.time - from, 0, reducedMotion ? 0.01 : 3.2); me.here = smooth(st.time - from, 0.5, 2.3); if (me.here >= 1) off() })
