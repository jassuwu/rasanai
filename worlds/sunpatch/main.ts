import * as THREE from 'three/webgpu'
import { cameraPosition, normalWorld, positionGeometry, positionWorld, uniform } from 'three/tsl'
import { hdri } from '@core/assets'
import { clamp, damp, lerp, smooth, story } from '@core/feel'
import { hand } from '@core/hand'
import { pointer } from '@core/pointer'
import { coarse, reducedMotion, stage } from '@core/stage'
import { title } from '@core/title'
import './ways.css'
import { beam } from './beam.ts'
import { body } from './body.ts'
import { visitor } from './cat/cat.ts'
import { dust } from './dust.ts'
import { overhead, wipe } from './floor.ts'
import { leaves } from './leaves.ts'
import { lids } from './lids.ts'
import { room } from './room.ts'
import { moment, place, read, vigil, type Vigil } from './sky.ts'
import { sounds } from './sound.ts'
import { jumper } from './sleeve.ts'
import { light, sunlight, throughCpu } from './sun.ts'

// The lids are part of how the picture is made, so they exist before the stage does, on a clock of their own.
const clock = uniform(0)
const lid = lids(clock)
const st = await stage({
  slug: 'sunpatch', fov: 40, near: 0.012, far: 60, dof: true, gi: { intensity: 5, radius: 4, thickness: 0.3 },
  look: { exposure: 1, focus: 3.4, focusRange: 3, bokeh: 1, contrast: 1.12, bloom: 0.1, bloomRadius: 0.6, bloomThreshold: 1.3, grain: 0.026, vignette: 0.32 },
  hdr: lid.hdr,
})

const here = place()
let at = moment(here)
let { sky, facing } = read(at, here, null)
const tree = leaves(st)
const sun = sunlight(st, sky)
const air = beam(st, sun)
const motes = dust(st)
const p = pointer(st)
const me = body(st, p)
const [set, cat, arm, env] = await Promise.all([room(st), visitor(st), hand({ side: 'right', skin: 'brown', sleeve: 'sweater', pose: 'rest' }), hdri('lythwood_room')])
st.scene.environment = env
st.scene.environmentIntensity = 0.03
st.scene.add(arm.root)
const sleeve = jumper(arm)
st.scene.add(sleeve.mesh)
// What is inside the sleeve is never seen, so it is not there.
arm.material.maskNode = positionGeometry.z.lessThan(0.055)
// What the boards and the window give back to a hand that is not in the sun itself.
const back = { boards: uniform(new THREE.Color(0, 0, 0)), from: uniform(new THREE.Vector3(0, 0, -1)), pane: uniform(new THREE.Color(0, 0, 0)) }
for (const m of [arm.material, arm.nails]) {
  const n = normalWorld as any, away = cameraPosition.sub(positionWorld).normalize().dot(n).max(0).oneMinus()
  const warm = (back.boards as any).mul(n.dot(back.from).mul(0.62).add(0.38).max(0))
  const rim = (back.pane as any).mul(away.pow(3)).mul(n.z.negate().mul(0.5).add(0.5).add(n.y.mul(0.3)).max(0))
  m.emissiveNode = (m.colorNode as any).mul(m.aoNode as any).mul(warm.add(rim))
  // Asked a little nearer to the sun, or a finger turning out of the light shows the grid of the shadow picture.
  m.receivedShadowPositionNode = positionWorld.add(n.mul(0.0015)).add((light.L as any).mul(0.007))
}
const down = arm.root.getObjectByName('hair') as THREE.Mesh | undefined
if (down) {
  // Most of them grow under the sleeve. Those were the dearest thing on this arm, and nobody has ever seen one.
  const g = down.geometry, at = g.attributes.position, all = g.index!.array, out: number[] = []
  for (let i = 0; i < all.length; i += 3) if (at.getZ(all[i]) < 0.02) out.push(all[i], all[i + 1], all[i + 2])
  g.setIndex(out)
}

// --- the light, whenever the clock moves
let exposure = 1, density = 0.05
function shine() {
  sun.apply(sky)
  tree.stand()
  air.shape()
  set.clock(sky.hour)
  set.disc.position.copy(sky.toLight).multiplyScalar(18)
  set.disc.lookAt(0, 0, 0)
  set.disc.scale.setScalar(18 * sky.spread)
  set.outside.tint.value.copy(sky.outside)
  set.outside.pale.value = sky.pale
  density = lerp(0.034, 0.055, smooth(sky.sunAlt, 6, 16)) * (1 - sky.night) + 0.05 * sky.night + sky.mist + 0.06 * smooth(sky.sunAlt, 16, 42) + sky.silver * lerp(-0.027, -0.014, smooth(sky.toLight.y, 0.3, 0.72))
  exposure = sky.exposure
  motes.amount.value = 1 - sky.silver * 0.55
}
shine()

const V = () => new THREE.Vector3()
const face = V(), lie = V(), look = V(), reach = V(), normal = V(), palm = V(), palmWas = V(), wake = V(), tmp = V(), airNormal = V(), elbow = V(), flat = new THREE.Vector3(0, 1, 0), mouth = V(), rest = V(), fore = V(), side = V(), turned = V(), outward = V()
const near = new THREE.Vector2(), aimed = new THREE.Vector2(), probe = new THREE.Raycaster()

/** Sun on a face lying at x, z: the window and the cloth, then the leaves. */
const windowAt = (x: number, z: number, widen = 0.012) => throughCpu(x, 0.09, z, sky.toLight, sky.spread, widen)
function sunOn(x: number, z: number) {
  const l = sky.toLight
  const w = (windowAt(x - 0.028, z) + windowAt(x + 0.028, z)) / 2
  if (w < 0.01) return 0
  const t = z / -l.z
  return w * Math.min(1, tree.shade(x + l.x * t, 0.09 + l.y * t, 0.03) * 1.25)
}
/** Lie down next to the light, not in it. Finding the edge is the whole game. */
function besideTheLight() {
  sun.land(0.64, 1.18, lie)
  lie.z = clamp(lie.z, 1.25, 2.6)
  const step = 0.02
  lie.x = clamp(0.64 + lie.z * (sky.toLight.x / sky.toLight.z) + 0.4, -1.6, 1.95)
  for (let i = 0; i < 60 && windowAt(lie.x - 0.19, lie.z) < 0.25; i++) lie.x -= step
  look.set(lie.x * 0.25 - 0.42, 0.3, 0.15)
  return lie
}
besideTheLight()
me.keepOut = [{ x: -1.38, z: 0.55, r: 0.42 }, { x: 1.62, z: 0.72, r: 0.42 }, { x: 0.02, z: 1.62, r: 0.24 }]

// Whoever comes at night has a choice: what there is, or what was promised.
const night = sky.night ? vigil(at, here) : null
const NUMBER = ['', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen', 'twenty']
const until = (hours: number) => {
  const n = Math.round(hours)
  return n < 1 ? 'the sun is almost up' : n > 30 ? `the sun is ${Math.round(n / 24)} days away` : `the sun is about ${NUMBER[n] ?? n} hour${n > 1 ? 's' : ''} away`
}
const say = title(st, { name: 'lying in a patch of sun', line: night ? until(night.hours) : 'the floor is warm', enter: night ? 'wait for the sun' : 'lie down', behind: innerWidth < innerHeight ? 0.8 : 0.95 })
let impatient = false
if (night) {
  const first = say.root.querySelector<HTMLButtonElement>('.enter')!, now = document.createElement('button'), ways = document.createElement('div')
  // It lets go of the keyboard, or it would keep the space bar that closes your eyes.
  const go = () => { impatient = !say.root.classList.contains('begun') || impatient; now.blur(); first.click() }
  ways.className = 'ways'
  now.className = 'now'
  now.type = 'button'
  now.textContent = 'lie down now'
  now.onclick = go
  // Anywhere else these two keys mean the big button.
  now.onkeydown = (e) => { if (!say.root.classList.contains('begun') && (e.code === 'Enter' || e.code === 'Space')) { e.preventDefault(); e.stopPropagation(); go() } }
  first.replaceWith(ways)
  ways.append(first, now)
}
const snd = sounds(st)
snd.sky(sky)
const s = story(st)

me.on.land = (w) => { snd.land(w); if (w !== 'knee') { tmp.copy(me.head).setY(0.02).addScaledVector(me.ahead, 0.2); motes.push(tmp, wake.set(0, 0.22, 0).addScaledVector(me.ahead, 0.3), 0.3) } }
me.on.hitch = (k) => { snd.hitch(k); tmp.copy(me.head).setY(0.02).addScaledVector(me.ahead, 0.14); motes.push(tmp, wake.copy(me.ahead).multiplyScalar(0.10 * k).setY(0.09 * k), 0.17) }
me.on.breath = (out, depth) => { if (!me.lying && !say.root.classList.contains('begun')) return; snd.breath(out, depth); exhale = out ? depth : 0 }
me.on.close = () => lid.imprint(st.camera, clamp(0.25 + lightNow) * (sky.night ? 0.35 : 1))
me.on.open = (seconds) => {
  // After a while in the red the room comes back too bright and too blue.
  const k = smooth(seconds, 0.6, 9)
  dazzle = Math.max(dazzle, k * (0.35 + lightNow))
  blue = Math.max(blue, k * (0.3 + lightNow * 0.7))
}
cat.onFlick = () => snd.flick(cat.root.position)

let exhale = 0, puffs = 0, lightNow = 0, dazzle = 0, blue = 0, heat = 0, focus = 3.4, handOut = 0, handIdle = 9, handSpeed = 0, wakeAt = 0, onFloor = false, lax = false, slack = 1, berth = 0, shaded = 1, shade = 1
let second = -1, handOutTo = 0, over = 0
let adapted = 0, hall = sky.night, company = 0
const mood = { exposure: 1, warmth: 0, bloom: 0.1, saturation: 1.08, contrast: 1.12, focus: 3.4, focusRange: 3, shadows: '#808080', highlights: '#808080' }
const nightly = { flat: 0.04, grey: 0.2, lids: 0.6 }
// Shade is a little blue and light is honey, by the moon as well. A step at a time on the way there and back.
const TINT = 16, hex = (c: number[]) => '#' + c.map((x) => Math.round(x).toString(16).padStart(2, '0')).join('')
const blend = (a: number[], b: number[], k: number) => a.map((x, i) => lerp(x, b[i], k))
const DAY = [0x7d, 0x84, 0x89], LAMP = [0x7c, 0x84, 0x90], MOON = [0x7a, 0x87, 0x8f], HONEY = [0x88, 0x7e, 0x66], WAX = [0x86, 0x7f, 0x6c]
const lows = Array.from({ length: (TINT + 1) ** 2 }, (_, i) => hex(blend(DAY, blend(LAMP, MOON, (i % (TINT + 1)) / TINT), Math.floor(i / (TINT + 1)) / TINT)))
const highs = Array.from({ length: TINT + 1 }, (_, i) => hex(blend(HONEY, WAX, i / TINT)))
let waiting = false

let held = 'rest', primed = false
// A hand that has been put down and forgotten about.
const NONE: never[] = []
const LAX = { thumb: { out: 36, drop: 10, roll: 24, mcp: 10, ip: 18 }, index: { mcp: 20, pip: 38, dip: 20, spread: -1 }, middle: { mcp: 28, pip: 42, dip: 22, spread: -1 }, ring: { mcp: 34, pip: 46, dip: 24, spread: 0 }, pinky: { mcp: 38, pip: 48, dip: 26, spread: 1 }, cup: 0.35, wrist: -2 }
// It lies on its back, half open, the way hands do when nobody is minding them.
const REST = { flat: -1.05, tilt: 0.2, ahead: 0.37, right: 0.13, y: 0.0495, turn: -0.7, roll: 2.1, glow: 0.62 }
// Weight on the boards bends the knuckles just enough for the tips to touch.
const FLAT = { thumb: { out: 52, drop: 1, roll: 24, mcp: 4, ip: 0 }, index: { mcp: 18, pip: 8, dip: 3, spread: 10 }, middle: { mcp: 12, pip: 8, dip: 3, spread: 1 }, ring: { mcp: 9, pip: 8, dip: 3, spread: -9 }, pinky: { mcp: 7, pip: 9, dip: 3, spread: -20 }, cup: 0, wrist: 0 }
// Laid on something that breathes: long, soft, and round only where that is round.
const STROKE = { off: 0.016, pose: { thumb: { out: 20, drop: 14, roll: 30, mcp: 10, ip: 8 }, index: { mcp: 12, pip: 15, dip: 8, spread: 3 }, middle: { mcp: 13, pip: 16, dip: 8, spread: 0 }, ring: { mcp: 14, pip: 17, dip: 8, spread: -2 }, pinky: { mcp: 15, pip: 18, dip: 9, spread: -5 }, cup: 0.35, wrist: 2 } }
const POSE = { lax: LAX, flat: FLAT, stroke: STROKE.pose, rest: 'rest', open: 'open' } as const
const hold = (name: keyof typeof POSE, seconds: number) => { if (name !== held) { held = name; arm.pose(POSE[name], seconds) } }
let seekIn = 0, seeking = 0, found = false
const spot = new THREE.Vector2(), warmest = new THREE.Vector2(), SPECS = { x: 0.24, z: 1.36 }
/** The nearest place your fingers could lie in the sun: how much further ahead and to the side than usual. */
function seek() {
  let best = 0.4
  found = false
  const c = me.head, tx = me.ahead.x + me.right.x * REST.turn, tz = me.ahead.z + me.right.z * REST.turn, tl = 0.1 / Math.hypot(tx, tz)
  for (let f = -0.04; f <= 0.16; f += 0.04) for (let r = 0.09; r >= -0.27; r -= 0.03) {
    const x = c.x + me.ahead.x * (REST.ahead + f) + me.right.x * (REST.right + r), z = c.z + me.ahead.z * (REST.ahead + f) + me.right.z * (REST.right + r)
    if (throughCpu(x + tx * tl, 0.05, z + tz * tl, sky.toLight, sky.spread, 0.02) < 0.7 || throughCpu(x + tx * tl * 0.4, 0.05, z + tz * tl * 0.4, sky.toLight, sky.spread, 0.02) < 0.5) continue
    const ex = x + tx * tl, ez = z + tz * tl
    if (Math.hypot(ex - SPECS.x, ez - SPECS.z) < 0.09) continue
    // Not under a leaf, if there is a choice.
    const up = ez / -sky.toLight.z, far = Math.hypot(f, r) + 0.12 * (1 - tree.shade(ex + sky.toLight.x * up, 0.05 + sky.toLight.y * up, 0.05))
    if (far < best) { best = far; found = true; spot.set(f, r) }
  }
}

st.tick((dt, t) => {
  // --- where the light is on you
  const open = me.lying ? sunOn(me.head.x, me.head.z) : 0
  shaded = damp(shaded, shade, 5, dt)
  lightNow = open * shaded
  heat = damp(heat, me.lying ? clamp(lightNow * (sky.night ? 0.45 : 1.15)) : 0, lightNow > heat ? 0.085 : 0.12, dt)
  me.heat = heat
  dazzle = damp(dazzle, 0, 1.15, dt)
  blue = damp(blue, 0, 0.45, dt)
  lid.shut = me.shut
  clock.value = t
  face.set(me.head.x, 0.09, me.head.z)
  lid.update({ dt, t, camera: st.camera, head: face, sun: lightNow, heat, dim: shaded * (1 + (sky.night - sky.silver) * 0.1 + sky.silver * (nightly.lids - 1)), look: me.looking })

  // --- eyes get used to the dark: slowly while you lie there, quickly behind closed lids
  adapted = damp(adapted, me.lying ? 1 : 0, me.shut > 0.9 ? 0.4 : 0.06, dt)
  hall = damp(hall, sky.hall, waiting ? 11 : 0.7, dt)
  light.hall.value.setRGB(1, 0.46, 0.15).multiplyScalar(hall * (0.96 + sky.silver * 0.36))
  company = damp(company, cat.pose ? 1 : 0, 0.8, dt)
  air.density.value = density * (1 - company * 0.36)

  // --- heat is only ever a feeling: the picture opens up a little and the edges go
  const warm = me.lying ? heat * (1 - sky.night * 0.35) : 0
  mood.exposure = exposure * (1 + dazzle * 0.95 + warm * 0.06 + sky.night * (me.lying ? adapted * 0.2 : 0.45))
  mood.warmth = warm * 0.10 - blue * 0.75
  mood.bloom = 0.075 + warm * 0.035 + dazzle * 0.17
  mood.saturation = 1.08 - blue * 0.22 - sky.silver * 0.02 - (sky.night - sky.silver) * 0.06
  mood.highlights = highs[Math.round(sky.night * TINT)]
  mood.shadows = lows[Math.round(sky.night * TINT) * (TINT + 1) + Math.round(sky.silver * TINT)]
  mood.contrast = lerp(1.27, 1.22, sky.night) - dazzle * 0.14 - nightly.flat * sky.night

  // --- focus goes where attention goes
  const want = !me.lying ? 3.2 : me.onCat ? st.camera.position.distanceTo(reach) : handOut > 0.5 && handIdle < 2.5 ? st.camera.position.distanceTo(palm) + 0.02 : cat.pose ? st.camera.position.distanceTo(cat.root.position) - 0.12 : lerp(0.46, 1.5, clamp(me.looking.y))
  focus = damp(focus, want, 2.4, dt)
  mood.focus = focus
  mood.focusRange = focus * (me.lying ? 0.85 : 1.1)
  st.look(mood)
  motes.focus.value = focus
  motes.centre.copy(st.camera.position).addScaledVector(me.ahead, 0.5)
  motes.centre.y = Math.max(0.3, st.camera.position.y + 0.18)

  // --- breath, and what it does to the dust in front of your nose
  puffs -= dt
  if (exhale > 0 && me.lying && puffs < 0) {
    puffs = 0.32
    mouth.copy(st.camera.position).addScaledVector(me.ahead, 0.10).setY(0.05)
    motes.push(mouth, wake.copy(me.ahead).multiplyScalar(0.12 * exhale).setY(0.035), 0.085)
    exhale *= 0.8
  }

  // --- the hand
  const moved = p.speed > 0.02 || (p.down && me.shut < 0.5)
  handIdle = moved ? 0 : handIdle + dt
  me.onCat = false
  if (me.lying) {
    const cam = st.camera
    const ray = p.ray(cam)
    const d = ray.ray.direction
    let hit = me.shut < 0.6 || p.down ? cat.hit(ray) : null
    if (!hit && cat.pose && me.shut < 0.6) {
      // A hand that comes near it ends up on it. Nobody misses a cat.
      tmp.copy(cat.root.position); tmp.y += cat.pose === 'curled' ? 0.10 : 0.22
      if (tmp.distanceTo(cam.position) < 1) {
        tmp.project(cam)
        near.set(tmp.x - p.at.x, tmp.y - p.at.y)
        if (Math.hypot(near.x * cam.aspect, near.y) < 0.95) for (let k = 0.25; k <= 1 && !hit; k += 0.25) { probe.setFromCamera(aimed.set(p.at.x + near.x * k, p.at.y + near.y * k), cam); hit = cat.hit(probe) }
      }
    }
    const wanted = me.shut < 0.5 && st.steer > 0.25 && (p.touched || coarse) && (!coarse || p.down || handIdle < 2)
    handOutTo = wanted ? 1 : 0.35
    handOut = damp(handOut, handOutTo, wanted ? 6 : 1.6, dt)
    // Letting go takes its time: down flat first, and then it rolls over.
    slack = primed ? damp(slack, lax ? 1 : 0, lax ? 1.7 : 8, dt) : 1
    onFloor = lax = false
    const down = d.y < -0.01 ? -ray.ray.origin.y / d.y : 99
    // On a narrow screen it lies further in, or only the fingertips would be there.
    const narrow = Math.min(1, cam.aspect / 1.1)
    rest.copy(cam.position).addScaledVector(me.ahead, lerp(REST.ahead + 0.07, REST.ahead, narrow)).addScaledVector(me.right, REST.right * narrow)
    // If that place is taken it lies beside it, back toward its own shoulder.
    tmp.copy(me.ahead).addScaledVector(me.right, REST.turn).normalize()
    outward.copy(me.right).multiplyScalar(0.8).addScaledVector(me.ahead, -0.6)
    let room = 0
    for (; cat.pose && room < 0.45; room += 0.01) {
      const x = rest.x + outward.x * room, z = rest.z + outward.z * room
      if (!cat.covers(x, z, 0.045) && !cat.covers(x + tmp.x * 0.11, z + tmp.z * 0.11, 0.02)) break
    }
    berth = primed ? damp(berth, room, 3, dt) : room
    // In the shade the hand goes and finds the light by itself, as far as it reaches without getting up.
    // Asleep it has done so already, and then you see the light go off your fingers.
    const asleep = passed > 0 && me.shut > 0.93
    if (crept >= 1 || asleep) {
      if ((seekIn -= dt) < 0) { seekIn = 0.2; seek() }
      seeking = damp(seeking, !cat.pose && lightNow < 0.2 && (asleep || awake > 1.6) && found ? 1 : 0, 1.1, dt)
    } else if (cat.pose) seeking = damp(seeking, 0, 1.1, dt)
    warmest.x = damp(warmest.x, spot.x, 2.5, dt); warmest.y = damp(warmest.y, spot.y, 2.5, dt)
    rest.addScaledVector(me.ahead, warmest.x * seeking).addScaledVector(me.right, warmest.y * seeking)
    rest.addScaledVector(outward, berth).setY(lerp(0.004, REST.y, smooth(slack, 0, 0.45)))
    let tip: 'palm' | 'index' = 'palm'
    if (hit && cam.position.distanceTo(hit.point) < 0.95 && (handIdle < 6 || p.down)) {
      me.onCat = true
      reach.copy(hit.point); normal.copy(hit.normal)
      reach.addScaledVector(normal, STROKE.off - p.pressure * 0.004)
      hold('stroke', 0.35)
    } else if (wanted && handIdle < (seeking > 0 || (passed > 0 && lightNow < 0.1) ? 1.3 : 5)) {
      if (down < 0.72) { reach.copy(ray.ray.origin).addScaledVector(d, Math.max(down, 0.37)).setY(0.004); normal.copy(flat).addScaledVector(me.ahead, -REST.tilt).normalize(); onFloor = true; hold('flat', 0.4) } else {
        reach.copy(ray.ray.origin).addScaledVector(d, 0.50)
        reach.y = Math.max(0.05, reach.y)
        airNormal.copy(d).multiplyScalar(-0.75).addScaledVector(flat, 0.45).addScaledVector(me.right, 0.15).normalize()
        normal.copy(airNormal)
        hold(p.speed > 0.5 ? 'rest' : 'open', 0.5)
      }
    } else { reach.copy(rest); normal.copy(flat); onFloor = lax = true; hold('lax', 1.3) }
    // The arm comes out from under the shoulder and in from the side, wherever the head has rolled to.
    cam.getWorldDirection(fore).setY(0).normalize(); side.set(-fore.z, 0, fore.x)
    // Over something warm it comes down from above instead, so that it does not hide what it is touching.
    over = damp(over, me.onCat ? 1 : 0, me.onCat ? 5 : 3, dt)
    elbow.copy(cam.position).addScaledVector(side, lerp(0.44, 0.40, over)).addScaledVector(fore, lerp(0.17, 0.30, over)).setY(lerp(0.035, 0.37, over))
    arm.elbow = elbow
    tmp.copy(me.ahead).addScaledVector(me.right, lerp(REST.flat, REST.turn, slack))
    const turning = slack > 0.002
    if (turning) {
      // Between its back and its palm it rolls about the line of the arm, and turns before it travels.
      if (lax) turned.copy(me.right)
      else {
        reach.lerp(rest, smooth(slack, 0.08, 0.7))
        if (!onFloor) tmp.copy(reach).sub(elbow)
        turned.copy(tmp).cross(normal).normalize()
      }
      normal.multiplyScalar(Math.cos(REST.roll * slack)).addScaledVector(turned, Math.sin(REST.roll * slack))
    }
    arm.reach(reach, normal, { tip, lag: me.onCat ? 0.06 : onFloor ? 0.08 : 0.075, forward: onFloor || turning ? tmp : undefined })
    if (!primed) { primed = true; arm.snap() }
  } else { arm.elbow = null; arm.root.position.set(0, -2, 0) }
  // Seen once below the floor while the title is up, so that its shaders exist before it does.
  arm.root.visible = me.lying || st.frame < 12
  arm.update(dt)
  arm.tip('palm', palm)
  if (me.lying) sleeve.follow(tmp.copy(st.camera.position).addScaledVector(side, lerp(0.36, 0.42, over)).addScaledVector(fore, lerp(-0.06, 0.02, over)).setY(lerp(0.03, 0.44, over)))
  sleeve.mesh.visible = arm.root.visible
  sleeve.shed.value = Math.max(sleeve.shed.value, cat.content)
  if (me.lying && palmWas.y > -1) {
    wake.copy(palm).sub(palmWas).divideScalar(Math.max(dt, 1e-3))
    handSpeed = damp(handSpeed, wake.length(), 18, dt)
    wakeAt -= dt
    if (handSpeed > 0.05 && wakeAt < 0) { wakeAt = 0.07; motes.push(palm, tmp.copy(wake).multiplyScalar(0.55).clampLength(0, 0.7), 0.09) }
    if (onFloor && handIdle < 1) smear(palm.x, palm.z, 0.034, dt * 9)
  } else wake.set(0, 0, 0)
  palmWas.copy(palm)
  if (!me.lying) palmWas.y = -2
  const onHand = me.lying ? throughCpu(palm.x, palm.y, palm.z, sky.toLight, sky.spread) : 0
  if (me.lying) {
    // From the nearest of the lit boards, and less of it the further off they are.
    tmp.copy(sun.patch).setY(0).sub(palm); tmp.x -= clamp(tmp.x, -0.45, 0.45); tmp.z -= clamp(tmp.z, -0.7, 0.7); tmp.y = -0.02
    const far = tmp.length()
    back.from.value.copy(tmp).setY(tmp.y - 0.12).normalize()
    // Lit fur is right under it, and gives back more than the boards do.
    back.from.value.addScaledVector(me.ahead, -0.9 * over).setY(back.from.value.y - 0.4 * over).normalize()
    back.boards.value.copy(sun.boards).multiplyScalar(shaded * lerp(0.16 / (1 + (far / 0.35) ** 2), 0.17 * (0.25 + cat.sun * 0.75), over))
    back.pane.value.copy(sky.beam).multiplyScalar(0.12).add(sky.sky).multiplyScalar(1.4 + over * 1.4)
  }
  arm.skin.glow.value = damp(arm.skin.glow.value, onHand * REST.glow, 12, dt)
  air.hand.value.set(palm.x, palm.y, palm.z, me.lying ? 0.052 : 0)
  arm.joint('wrist').getWorldPosition(tmp); air.reach.value.set(tmp.x, tmp.y, tmp.z, me.lying ? 0.036 : 0)
  // The boards darken where something is about to touch them.
  overhead[0].a.value.set(palm.x, palm.y, palm.z, 0.034); overhead[0].b.value.copy(tmp)
  overhead[1].a.value.set(palm.x, palm.y, palm.z, 0.03); arm.tip('middle', overhead[1].b.value)
  overhead[2].a.value.set(tmp.x, tmp.y, tmp.z, 0.034); overhead[2].b.value.copy(me.lying ? elbow : tmp)
  cat.sun = cat.pose ? throughCpu(cat.root.position.x, 0.16, cat.root.position.z, sky.toLight, sky.spread, 0.04) * (1 - sky.night * 0.6) : 0
  cat.feel(me.onCat ? arm.capsules() : NONE, wake)
  if (me.lying) smear(me.head.x, me.head.z, 0.085, dt * 5)

  const sec = Math.floor(t)
  if (sec !== second) { second = sec; if (say.root.classList.contains('begun')) snd.tick(sec) }
  snd.update({ dt, t, gust: tree.gust, shut: me.shut, sun: lightNow, heat, effort: me.effort, stroke: cat.stroke, content: cat.content, handSpeed, onFloor, onCat: me.onCat, lying: me.lying })
}, 20)

// --- marks in the dust
let dirty = false
function smear(x: number, z: number, r: number, k: number) {
  const N = wipe.size, s2 = N / wipe.w
  const cx = (x - wipe.x0) * s2, cz = (z - wipe.z0) * s2, R = r * s2
  for (let j = Math.max(0, Math.floor(cz - R)); j <= Math.min(N - 1, cz + R); j++) for (let i = Math.max(0, Math.floor(cx - R)); i <= Math.min(N - 1, cx + R); i++) {
    const d = 1 - Math.hypot(i - cx, j - cz) / R
    if (d <= 0) continue
    const o = (j * N + i) * 4
    const v = wipe.data[o]
    if (v > 3) { wipe.data[o] = Math.max(0, v - 255 * d * k); dirty = true }
  }
}
st.tick(() => { if (dirty && st.frame % 3 === 0) { wipe.texture.needsUpdate = true; dirty = false } }, 45)

// --- what happens while nobody is looking
const HOUR = 3600e3
let woken = true, lit = 0, shutFor = 0, passing = false, passed = 0, awake = 0, inLight = 0
const catAt = V()

/** The brightest floor near you that a cat would call its own. */
function sunSpot(out: THREE.Vector3, near: number, far: number) {
  let best = -1e9
  for (let f = near; f <= far; f += 0.05) for (let r = -0.45; r <= 0.36; r += 0.05) {
    const x = me.head.x + me.ahead.x * f + me.right.x * r, z = me.head.z + me.ahead.z * f + me.right.z * r
    if (z < 0.4 || Math.hypot(x - 0.02, z - 1.62) < 0.36 || Math.hypot(x + 1.38, z - 0.55) < 0.45 || Math.hypot(x - 1.62, z - 0.72) < 0.4 || Math.hypot(x - SPECS.x, z - SPECS.z) < 0.24) continue
    let k = 0
    for (const [a, b] of [[0, 0], [0.14, 0], [-0.14, 0], [0, 0.12], [0, -0.12]]) k += throughCpu(x + a, 0.09, z + b, sky.toLight, sky.spread, 0.05)
    const score = k - Math.abs(f - (near + far) / 2) * 1.6 - Math.abs(r + 0.04) * 2.6
    if (score > best) { best = score; out.set(x, 0, z) }
  }
  return out
}
/** Lie so that it is in front of you, a little to one side if there is room for that. */
const regard = () => { me.toward.copy(cat.root.position).addScaledVector(me.right, st.camera.aspect < 1 ? 0.02 : 0.13) }
const facingMe = (from: THREE.Vector3) => Math.atan2(me.head.x - from.x, me.head.z - from.z)

async function anHour() {
  passing = true
  const x = me.head.x, z = me.head.z
  const from = at
  // As long as it takes the light to leave your face, more or less an hour.
  let minutes = 25
  // The lamp never moves. Under that one you sleep until something else comes in: the moon, or the morning.
  if (sky.source === 'lamp') for (; minutes < 15 * 60; minutes += 10) {
    const next = read(from + minutes * 60e3, here, null).sky
    if (next.source === 'moon' || (next.source === 'sun' && next.sunAlt > 11)) break
  } else for (; minutes < 105; minutes += 5) {
    const next = read(from + minutes * 60e3, here, facing).sky
    if (next.source !== sky.source || throughCpu(x, 0.09, z, next.toLight, next.spread, 0.03) < 0.12) break
  }
  const seconds = 8.5
  snd.hour(seconds)
  // If the sun goes down on the way, or gets round to the other side of the house, a cloud covers the change.
  let cloud = 9
  for (let i = 1, f = facing, was = sky.source; i <= 24; i++) {
    const r = read(from + (minutes * 60e3 * i) / 24, here, f)
    if (r.sky.source !== was || r.facing.az !== f.az) { cloud = i / 24; break }
    f = r.facing; was = r.sky.source
  }
  await s.over(seconds, (k) => {
    at = from + minutes * 60e3 * k
    ;({ sky, facing } = read(at, here, facing))
    shade = 1 - Math.exp(-(((k - cloud) / 0.09) ** 2))
    shine()
  })
  shade = 1
  snd.sky(sky)
  // The rest of the way it goes when you look: that is how you see where.
  if (sky.source !== 'lamp') { const r = read(at + GOES_ON, here, facing); if (r.sky.source === sky.source && r.facing.az === facing.az) { creepFrom = at; crept = 0 } }
  if (cat.pose === 'curled') { sunSpot(catAt, 0.48, 0.9); if (catAt.distanceTo(cat.root.position) > 0.12) { snd.steps(cat.root.position, catAt); cat.settle('curled', catAt, facingMe(catAt) + 0.15); snd.purr(catAt, true) } keepCat() }
  passed++
  passing = woken = false
}
function keepCat() { me.keepOut[3] = { x: cat.root.position.x, z: cat.root.position.z, r: 0.38 }; regard() }

let visiting = 0, met = 0
async function comesIn() {
  visiting = 1
  sunSpot(catAt, 0.95, 1.35)
  const door = new THREE.Vector3(2.2, 0, 3.5)
  snd.hello(door)
  await s.wait(0.7)
  await s.wait(snd.steps(door, catAt) * 0.9)
  await s.until(() => me.shut > 0.94)
  // Side on to the light, so that the sun draws the whole line of it. It has not looked at you yet.
  cat.settle('sitting', catAt, facingMe(catAt), catAt.x > me.head.x + me.ahead.x ? -0.85 : 0.85)
  snd.settle(catAt)
  keepCat()
  met = 0
  visiting = 2
}
async function liesDown() {
  visiting = 3
  const from = cat.root.position.clone()
  sunSpot(catAt, 0.50, 0.74)
  const wait = snd.steps(from, catAt)
  await s.wait(wait * 0.5)
  // For a moment something stands between you and the sun.
  shade = 0.26
  await s.wait(0.85)
  await s.until(() => me.shut > 0.94)
  cat.settle('curled', catAt, facingMe(catAt) + 0.12)
  keepCat()
  snd.settle(catAt)
  snd.purr(catAt, true)
  motes.push(tmp.copy(catAt).setY(0.05), wake.set(0, 0.25, 0), 0.3)
  await s.wait(0.3)
  shade = 1
  await s.wait(1)
  lit = 0
  visiting = 4
}

const GOES_ON = 14 * 60e3
let creepFrom = 0, crept = 1
/** The edge of the light goes on over the boards while you watch, off your sleeve, off your fingers. */
st.tick((dt) => {
  if (crept >= 1 || passing || !me.lying || me.shut > 0.45) return
  crept = Math.min(1, crept + dt / 6.5)
  at = creepFrom + GOES_ON * (1 - (1 - crept) ** 2)
  ;({ sky, facing } = read(at, here, facing))
  shine()
  if (crept >= 1) snd.sky(sky)
}, 15)

const ARROWS = ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'KeyA', 'KeyD', 'KeyW', 'KeyS']
let turnIn = 0, soonAt = 0, soon = sky
const full = (x: number, z: number, s = sky) => throughCpu(x, 0.09, z, s.toLight, s.spread, 0.03) > 0.9
/** Light this near is on your cheek already. The sleeper rolls over into it, to where it will still be in a while. */
function snuggle(dt: number, reach: number) {
  if ((turnIn -= dt) > 0) return
  turnIn = 0.4
  if (soonAt !== at) { soonAt = at; const r = read(at + 25 * 60e3, here, facing); soon = r.sky.source === sky.source && r.facing.az === facing.az ? r.sky : sky }
  const { x, z } = me.head
  let best = 9, bx = 0, bz = 0
  for (let r = 0; r <= reach; r += 0.04) for (let a = 0; a < (r ? 12 : 1); a++) {
    const u = Math.cos(a * 0.5236) * r, v = Math.sin(a * 0.5236) * r
    // Rolling over is easier than shuffling up.
    const far = Math.hypot(u, v * 1.6) + (full(x + u, z + v, soon) ? 0 : 0.3)
    if (far < best && full(x + u - 0.05, z + v) && full(x + u + 0.05, z + v)) { best = far; bx = u; bz = v }
  }
  if (best < 9 && (bx || bz)) me.go(x + bx, z + bz)
}

let told = 0, dragged = 0, yawn = 14
st.tick((dt, t) => {
  if (!me.lying) return
  const shut = me.shut > 0.93
  shutFor = shut ? shutFor + dt : 0
  awake = shut ? 0 : awake + dt
  if (awake > 0.8) woken = true
  if (lightNow > 0.16) inLight += dt
  lit = shut && lightNow > 0.12 ? lit + dt : shut ? lit : Math.max(0, lit - dt * 0.4)
  if (!passing && visiting !== 1 && visiting !== 3 && visiting !== 2 && lit > (passed ? 30 : 3.4)) { lit = 0; anHour() }
  // With your eyes shut you turn your face into it, the way everybody does.
  // Not in the same sleep twice: you have to have seen where it went.
  if (shut && shutFor > 0.35 && woken && !passing && visiting < 1 && p.speed < 0.03 && !ARROWS.some((k) => p.keys.has(k))) snuggle(dt, passed ? 0.24 : 0.5)
  // It waits until you have followed the sun once, and it only moves when it is not being watched.
  if (!passing && passed > 0 && woken && shut && lightNow > 0.12) {
    if (visiting === 0 && shutFor > 2.6 && inLight > 4) comesIn()
    else if (visiting === 2 && ((met > 1.6 && shutFor > 2.4) || shutFor > 16)) liesDown()
  }
  if (visiting === 2 && me.shut < 0.4) { met += dt; if (met > 1.1 && !cat.regard) { cat.regard = 1; cat.blinkSoon(2.6) } }
  // Somebody who will not close their eyes in the sun has them closed for them.
  if (passed > 0 && visiting < 4 && !passing && lightNow > 0.2 && awake > 38 && !p.down) { awake = 12; me.droop(1, 4.2) }
  if (shut && passed > 0 && visiting === 0) lit = Math.min(lit, 10)
  if (told === 0 && awake > 3.2 && me.dark === 0) { told = 1; say.say('hold to close your eyes', 5) }
  if (told === 1 && shutFor > 0.5) told = 2
  // Said when nothing else has worked: by now the light has gone somewhere, and so has your hand.
  if (me.effort > 0.2 && !shut) dragged += dt
  if (told === 2 && ((inLight < 0.5 && shutFor > 5) || (dragged < 0.4 && awake > (passed ? 11 : 6) && lightNow < 0.1))) { told = 3; say.say('drag toward the light', 5) }
  // Warm enough, and the lids start to have ideas of their own.
  yawn -= dt * heat
  if (yawn < 0 && awake > 6 && !p.down && !me.onCat) { yawn = 9 + Math.random() * 9; me.droop(0.62 + Math.random() * 0.3, 0.7 + heat * 0.7) }
}, 25)

/** Stand there and let the night go by. Any click brings the morning at once. */
const wallward = V()
async function untilMorning(night: Vigil) {
  waiting = true
  const show = (u: number) => {
    const alt = sky.sunAlt, now = night.at(u)
    sky = now
    shine()
    snd.dawn(now.sunAlt > alt ? now.sunAlt : -90, now.hall)
    // The eye goes to the first of it, on the wall, and comes down with it.
    const far = Math.min((0.1 + 2.55) / Math.max(sky.toLight.x, 0.02), 1.42 / Math.max(sky.toLight.y, 0.02))
    if (now.lap > 0) wallward.set(0.1, 1.42, 0).addScaledVector(sky.toLight, -far); else wallward.set(-2.55, 1.4, 1.92)
    const turn = smooth(now.sunAlt, -4, 5) * (1 - smooth(now.lap, 0.45, 1))
    me.glance(wallward, turn * (st.camera.aspect < 1 ? 0.78 : 0.42))
  }
  if (reducedMotion) {
    st.look({ fade: 1 }, 1.8)
    await s.wait(2)
    show(1)
    snd.sky(sky)
    st.look({ fade: 0 }, 3)
    await s.wait(2.4)
  } else {
    snd.hour(night.seconds)
    let u = 0, from = 0, since = -1
    const began = st.time
    const hurry = (e: Event) => {
      if (since >= 0 || st.time - began < 0.6 || (e.target as HTMLElement).closest?.('.back, .sound') || (e instanceof KeyboardEvent && e.code !== 'Enter' && e.code !== 'Space')) return
      from = u; since = st.time
    }
    window.addEventListener('pointerdown', hurry)
    window.addEventListener('keydown', hurry)
    await new Promise<void>((done) => {
      const off = st.tick((dt, t) => {
        u = since < 0 ? Math.min(1, u + dt / night.seconds) : lerp(1, from, (1 - Math.min(1, (t - since) / 1.1)) ** 3)
        show(u)
        if (u >= 1) { off(); done() }
      }, -50)
    })
    window.removeEventListener('pointerdown', hurry)
    window.removeEventListener('keydown', hurry)
    snd.sky(sky)
  }
  at = night.end
  facing = night.facing
  waiting = false
}

let crossing = 0
st.tick((dt) => {
  // The half second: out of the shade and into it, blind. The breath goes in by itself.
  const before = crossing
  crossing = damp(crossing, lightNow, 3, dt)
  if (me.shut > 0.8 && before < 0.24 && crossing >= 0.24) me.gasp()
}, 26)

if (import.meta.env.DEV) (window as any).__test = {
  REST, back, nightly, night, letGo: () => { handIdle = 9 }, dawnAt: (u: number) => { sky = night!.at(u); shine(); return JSON.stringify([sky.sunAlt, sky.hour, (sky as any).lap]) },
  mood, set, light, sleeve, sunny: () => sky,  st, me, cat, sky: () => sky, motes, sun, tree, arm, shine, heat: (v: number) => { heat = v },
  lie: () => { besideTheLight(); return me.lieDown(lie, look) },
  /** Any hour of today, with the room turned for it. */
  clockTo: (hour: number) => { at += (hour - sky.hour) * 3600e3; ({ sky, facing } = read(at, here, null)); shine() },
  /** Put the head somewhere: metres ahead and right of where it lies. */
  nudge: (ahead: number, right: number) => me.go(me.head.x + me.ahead.x * ahead + me.right.x * right, me.head.z + me.ahead.z * ahead + me.right.z * right),
  /** Follow the light, wherever it has gone. */
  lie2: () => { besideTheLight(); me.go(lie.x - 0.24, lie.z) },
  where: () => { tmp.copy(cat.root.position).setY(0.12).project(st.camera); return JSON.stringify([tmp.x / 2 + 0.5, 0.5 - tmp.y / 2]) },
  hour: () => anHour(), comes: () => comesIn(), settles: () => liesDown(),
  catNow: (pose: 'curled' | 'sitting' | null) => { sunSpot(catAt, pose === 'curled' ? 0.5 : 0.95, pose === 'curled' ? 0.74 : 1.35); cat.settle(pose, catAt, facingMe(catAt) + (pose === 'curled' ? 0.12 : 0), pose === 'sitting' ? 0.85 : 0); keepCat(); if (pose === 'curled') { snd.purr(catAt, true); visiting = 4 } else visiting = 2 },
  state: () => ({ passing, light: lightNow, heat, shut: me.shut, passed, visiting, lit, x: me.head.x, z: me.head.z, source: sky.source, alt: sky.sunAlt, hour: sky.hour, cat: cat.pose, stroke: cat.stroke, content: cat.content }),
}

// Build the visitor's pipelines behind the title, or its first arrival would drop frames.
cat.settle('sitting', new THREE.Vector3(0, -3, 0)); cat.root.children.forEach((c) => { c.visible = true })
const hidden = st.tick(() => { if (st.frame > 6) { cat.settle(null); hidden() } }, -99)
await st.ready()
await say.begun
if (night && !impatient) await untilMorning(night)
await me.lieDown(besideTheLight(), look)
