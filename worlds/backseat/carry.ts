import * as THREE from 'three/webgpu'
import { drift, lerp, smooth, spring, spring3, story } from '@core/feel'
import { reducedMotion, type Stage } from '@core/stage'
import type { Eyelids } from './lids.ts'
import type { Family } from './family.ts'
import type { Gaze } from './gaze.ts'
import { bulbs, PLAN, type Home } from './home.ts'
import type { Beam } from './light.ts'
import type { HomeSounds } from './sound-home.ts'

const WARM = new THREE.Color('#ffb066'), HALL = new THREE.Color('#ffc685')
const R = Math.PI / 180, HIP = 0.95

/** A lamp in a house, on the same three shadow casting lights the street used. */
export function indoor(b: Beam, at: THREE.Vector3, aim: THREE.Vector3, angle: number, candela: number, color: THREE.Color, near = 0.08, far = 9) {
  b.light.position.copy(at); b.light.target.position.copy(aim); b.at.value.copy(at)
  b.light.angle = angle; b.light.intensity = candela; b.light.color.copy(color); b.light.penumbra = 0.6
  b.light.shadow.camera.near = near; b.light.shadow.camera.far = far
}

/**
 * Being carried. He walks along -x with your cheek on his left shoulder, so you face back the way you came.
 * There is no animation: there is a list of footfalls. Each one lifts, swings and lands a heavy body, and you hang on that body
 * by two soft springs, one for where your head is and one for how it lolls.
 */
export function carried(st: Stage, g: Gaze, eyes: Eyelids, people: Family, house: Home, coat: THREE.Object3D, beams: { a: Beam; b: Beam; c: Beam }, snd: HomeSounds, pointer: { x: () => number; y: () => number }) {
  const s = story(st)
  const calm = reducedMotion ? 0.35 : 1
  // Him
  const man = { x: -1.62, y: PLAN.yard, z: 0.12, bob: 0, side: 0, roll: 0, pitch: 0, turn: 0, foot: 1, lean: 0 }
  const at = spring3(new THREE.Vector3(), 2.1, 0.28), loll = spring3(new THREE.Vector3(), 1.25, 0.32), knock = spring3(new THREE.Vector3(), 5.2, 0.6)
  const base = new THREE.Vector3(), hop = new THREE.Vector3()
  let heldWas = 0, whole = false
  const palm = new THREE.Vector3(), swing = [spring(0, 1.1, 0.35), spring(0, 1.05, 0.35)]
  const pos = new THREE.Vector3(), e = new THREE.Euler(0, 0, 0, 'YXZ'), q = new THREE.Quaternion()
  const pose = { az: 28, el: 20, tilt: 7, held: 0, at: new THREE.Vector3(-0.43, 0.64, 0.74) }
  const azS = spring(0, 0.7, 0.05), elS = spring(0, 0.7, 0.05)
  const c = {
    active: false, stage: 'no' as 'no' | 'lift' | 'walk' | 'bed' | 'left', man,
    /** How long you have been looking when you should not be. */
    peeking: 0, caught: 0, listening: false,
    /** How far away his face is, while it is his face you are looking at. */
    face: 0,
  }
  st.tick((dt, t) => {
    if (!c.active) return
    const heavy = 1 - 0.0 * t
    // where the shoulder puts your face
    e.set(man.lean * R, -Math.PI / 2 - man.turn, man.roll * R * 0.6, 'YXZ')
    pos.set(0.165 + man.side, 1.53 + man.bob, 0.09).applyEuler(e); pos.x += man.x; pos.y += man.y; pos.z += man.z
    pos.lerp(pose.at, 1 - pose.held)
    // The springs live on him, not on the ground, or his walking would leave your head behind.
    base.set(man.x, man.y, man.z).multiplyScalar(pose.held)
    if (pose.held !== heldWas) { at.value.sub(hop.set(man.x, man.y, man.z).multiplyScalar(pose.held - heldWas)); heldWas = pose.held }
    at.target.copy(pos).sub(base)
    at.step(dt)
    loll.target.set(man.pitch * 0.8, man.roll * 0.5 + man.turn / R * 0, man.roll * 1.25)
    loll.step(dt); knock.step(dt)
    azS.target = pointer.x() * 26; elS.target = pointer.y() * 15; azS.step(dt); elS.step(dt)
    const breath = Math.sin(t * 2.05) // his, against your chest
    g.carry.at.copy(at.value).add(base)
    g.carry.at.y += (breath * 0.0035 * pose.held + knock.value.y) * calm
    g.carry.at.x += knock.value.x * calm
    e.set((pose.el + elS.value + (loll.value.x + breath * 0.35 * pose.held + drift(t * 0.3, 21) * 0.8) * calm) * R,
      -(pose.az + azS.value + (man.turn / R) + (loll.value.y + drift(t * 0.25, 22) * 1.2) * calm) * R,
      (pose.tilt + (loll.value.z * heavy + drift(t * 0.28, 23) * 0.9) * calm) * R)
    g.carry.q.copy(q.setFromEuler(e))
    // The coat and the man in it
    coat.position.set(man.x, man.y + man.bob * 0.9, man.z + man.side * 0.9)
    coat.rotation.set(man.lean * R, -Math.PI / 2 - man.turn, man.roll * R * 0.6, 'YXZ')
    const m = people.him.root
    m.position.copy(coat.position); m.rotation.set(0, -Math.PI / 2 - man.turn, 0)
    // Bending over you he folds at the hips.
    c.face = whole ? people.him.bone('head').getWorldPosition(palm).distanceTo(st.camera.position) - 0.09 : 0
    if (whole) { m.quaternion.setFromEuler(e.set(man.lean * R, -Math.PI / 2 - man.turn, 0, 'YXZ')); m.position.y += HIP; m.position.sub(hop.set(0, HIP, 0).applyQuaternion(m.quaternion)) }
    // Her bags hang from her hands and swing a little behind them.
    if (house.bags[0].visible) for (let i = 0; i < 2; i++) {
      const bag = house.bags[i]
      people.her.bone(i ? 'handR' : 'handL').getWorldPosition(palm)
      house.group.worldToLocal(palm); palm.y -= 0.05
      const v = (palm.x - bag.position.x) / Math.max(dt, 1e-3)
      swing[i].target = Math.max(-0.35, Math.min(0.35, v * -0.12)); swing[i].step(dt)
      bag.position.copy(palm); bag.rotation.set(0, people.her.root.rotation.y - Math.PI / 2, swing[i].value)
    }
    if (c.stage === 'walk' && man.y > PLAN.floor - 0.01) {
      c.peeking = eyes.shut < 0.62 && !eyes.held ? c.peeking + dt : Math.max(0, c.peeking - dt * 2)
    }
  }, 80)

  /** One step. The body goes over a stiff leg like a mast, and drops onto the other foot. */
  async function step(o: { dx?: number; dy?: number; dz?: number; for?: number; ground?: Parameters<HomeSounds['foot']>[0]; hard?: number } = {}) {
    const x0 = man.x, y0 = man.y, z0 = man.z, side = (man.foot = -man.foot), dy = o.dy ?? 0, up = dy > 0.02
    await s.over(o.for ?? 0.6, (k) => {
      if (o.dx !== 0) { man.x = x0 + (o.dx ?? -0.58) * (k - 0.10 * Math.sin(6.283 * k) / 6.283 * 2); man.z = z0 + (o.dz ?? 0) * k }
      // On stairs the lift comes late, from the thigh; on the flat the hips rise over the standing leg.
      man.y = y0 + dy * smooth(k, up ? 0.22 : 0.4, up ? 0.92 : 0.9)
      man.bob = (up ? 0.012 : 0.021) * Math.sin(Math.PI * k) - 0.006
      man.side = side * (up ? 0.034 : 0.024) * Math.sin(Math.PI * k)
      man.roll = side * (up ? 3.4 : 2.3) * Math.sin(Math.PI * Math.min(1, k * 1.08))
      man.pitch = up ? 2.4 * Math.sin(Math.PI * k) : 0.8 * Math.sin(6.283 * k)
      man.lean = lerp(man.lean, up ? 3.5 : 1, 0.05)
    }, (k) => k)
    const hard = (o.hard ?? 1) * (up ? 0.75 : 1)
    knock.velocity.y -= 0.17 * hard; knock.velocity.x += 0.03 * hard; loll.velocity.x -= 16 * hard; loll.velocity.z += side * 12 * hard
    snd.foot(o.ground ?? 'yard', 0.8 * hard + Math.random() * 0.2, side)
    snd.cloth(0.5 + 0.3 * hard)
    await notice()
  }
  /** If you look for too long he knows. He stops. He does not say anything. You had better shut them. */
  async function notice() {
    if (c.peeking < 5 || c.caught >= 2) return
    c.caught++
    c.listening = true
    snd.hum()
    people.him.lookAt(st.camera.position, 0.3)
    const from = st.time
    await s.until(() => eyes.shut > 0.8 || st.time - from > 4.2, 5)
    c.peeking = -4
    await s.wait(0.7)
    people.him.lookAt(null)
    if (c.caught === 1) snd.smile()
    await s.wait(0.5)
    c.listening = false
  }
  const steps = async (n: number, o: Parameters<typeof step>[0] = {}) => { for (let i = 0; i < n; i++) await step({ ...o, for: (o.for ?? 0.6) * (1 + 0.05 * drift(i * 1.7, 5)), hard: (o.hard ?? 1) * (0.85 + Math.random() * 0.3) }) }
  /** Standing, shifting a sleeping weight from one hip to the other. */
  const stand = (seconds: number, sway = 1) => { const f = man.foot; return s.over(seconds, (k) => { man.side = f * 0.02 * sway * Math.sin(k * Math.PI * Math.max(1, Math.round(seconds / 1.8))); man.roll = f * 1.6 * sway * Math.sin(k * Math.PI * Math.max(1, Math.round(seconds / 1.8)) + 0.3) - f * 1.6 * sway * Math.sin(0.3) * (1 - k); man.bob = lerp(man.bob, 0, 0.1); man.pitch *= 0.94 }, (k) => k) }
  /** A hitch upwards, to get a better hold of you. */
  async function hitch() {
    snd.effort()
    await s.over(0.34, (k) => { man.bob = -0.022 * Math.sin(Math.PI * k) })
    knock.velocity.y += 0.52; loll.velocity.x += 38; loll.velocity.z -= 20
    snd.cloth(1)
    await s.over(0.5, (k) => { man.bob = 0.03 * Math.sin(Math.PI * k) })
  }

  const run = async () => {
    const { a, b, c: third } = beams
    const P = PLAN
    c.active = true
    c.stage = 'lift'
    const him = people.him
    man.x = -1.62; man.y = P.yard; man.z = 0.62; man.turn = -Math.PI; man.lean = man.bob = man.side = man.roll = man.pitch = 0; c.caught = c.peeking = 0
    him.root.visible = true; coat.visible = true
    people.wrap(1)
    him.pose('driving', 0); him.play('stand', { fade: 0 }); him.lookAt(null)
    // --- taken up. First a hand behind the back, then the whole world tips.
    pose.at.copy(st.camera.position); at.set(pose.at); pose.held = heldWas = 0
    pose.az = g.az.value + 180; pose.el = g.el.value; pose.tilt = g.tilt.value
    g.carry.at.copy(st.camera.position); g.carry.q.copy(st.camera.quaternion)
    g.carry.on = 1
    const A = pose.at.clone(), az0 = pose.az, el0 = pose.el, ti0 = pose.tilt
    const path = new THREE.CatmullRomCurve3([A, new THREE.Vector3(-0.5, 0.72, 0.68), new THREE.Vector3(-0.84, 0.84, 0.62), new THREE.Vector3(-1.2, 1.0, 0.54), new THREE.Vector3(man.x + 0.09, man.y + 1.515, man.z - 0.16)])
    snd.cloth(1)
    await s.over(1.1, (k) => { path.getPoint(k * 0.2, pose.at); pose.el = lerp(el0, el0 + 9, k); pose.tilt = lerp(ti0, ti0 - 5, k); pose.az = lerp(az0, 178, k * 0.5) })
    snd.effort(); snd.cloth(1)
    await s.over(1.9, (k) => {
      path.getPoint(0.2 + 0.8 * k, pose.at)
      pose.az = lerp(lerp(az0, 178, 0.5), 97, smooth(k, 0.1, 0.95)); pose.el = lerp(el0 + 9, 14, smooth(k, 0.35, 1)) + 24 * Math.sin(Math.PI * k); pose.tilt = lerp(ti0 - 5, 28, smooth(k, 0.25, 1))
      pose.held = smooth(k, 0.75, 1)
    })
    pose.held = 1
    loll.velocity.z -= 60; knock.velocity.y -= 0.16
    snd.cloth(0.9)
    await stand(0.7)
    // He turns round with you, in three small steps, and the whole street goes by over his shoulder.
    c.stage = 'walk'
    const turnTo = async (to: number, dx: number, dz: number, seconds: number) => { const t0 = man.turn, x0 = man.x, z0 = man.z; void s.over(seconds + 0.12, (k) => { man.turn = lerp(t0, to, k); man.x = lerp(x0, x0 + dx, k); man.z = lerp(z0, z0 + dz, k) }); await step({ dx: 0, for: seconds, hard: 0.7 }) }
    await turnTo(-Math.PI * 0.66, -0.12, -0.12, 0.8)
    await turnTo(-Math.PI * 0.3, -0.14, -0.3, 0.78)
    // Your own window comes round last, from the other side, with everything on it that you drew.
    void tween(pose, 'el', 5, 1.6)
    await turnTo(0, -0.16, -0.36, 0.8)
    snd.carDoor()
    await stand(1.9, 0.7)

    // --- the yard. Sky over a shoulder.
    void tween(pose, 'el', 24, 3.4)
    await steps(6, { dx: -0.515, dz: 0.046, for: 0.64, ground: 'yard' })
    void tween(pose, 'el', 12, 2.6)
    await step({ dx: -0.36, dy: 0.2, for: 0.72, ground: 'step' }); await step({ dx: -0.34, dy: 0.2, for: 0.74, ground: 'step' })
    man.x = Math.max(man.x, P.front + 0.42)

    // --- keys, one handed
    snd.keys(0)
    void hitch()
    await stand(1.7, 1.3)
    snd.keys(1)
    await stand(1.2, 0.8)
    snd.lock()
    await stand(0.7, 0.5)
    snd.door('front', 1)
    await s.over(1.25, (k) => { house.frontDoor.rotation.y = -1.62 * k }, (k) => 1 - (1 - k) ** 2)

    // --- the hall. Dark, then not.
    indoor(third, new THREE.Vector3(bulbs.hall.at.value.x, 2.42, 0), new THREE.Vector3(-8.0, 0, 0.05), 1.32, 0, HALL)
    snd.room('hall')
    void tween(pose, 'el', 15, 2)
    await steps(2, { dx: -0.5, for: 0.66, ground: 'hall' })
    snd.click()
    let on = 0
    void s.over(0.22, (k) => { on = k * (0.9 + 0.1 * Math.sin(k * 40)); third.light.intensity = 5 * on; bulbs.hall.color.value.copy(HALL).multiplyScalar(1.25 * on) })
    await stand(0.5)
    // She comes in behind with the bags and shuts the door with her heel.
    const her = people.her
    for (const m of Object.values(her.parts)) if (m) m.visible = true
    for (const b of house.bags) b.visible = true
    her.root.visible = true; her.root.position.set(-3.6, P.yard, 0.05); her.root.rotation.set(0, -Math.PI / 2, 0)
    her.pose('seated', 0); her.play('walk', { speed: 0.95 }); her.lookAt(st.camera.position, 0.85); her.face({ jawOpen: 0, smile: 0.6 })
    void (async () => {
      await s.over(3.6, (k) => { her.root.position.x = lerp(-3.6, P.front - 0.75, k); her.root.position.y = lerp(P.yard, P.floor, smooth(k, 0.5, 0.78)) }, (k) => k)
      her.play('standB', { fade: 0.5 })
      await s.over(1.5, (k) => { house.frontDoor.rotation.y = -1.62 * (1 - k) }, (k) => k * k)
      snd.door('front', 0)
    })()
    void tween(pose, 'el', 19, 4)
    await steps(5, { dx: -0.54, for: 0.66, ground: 'hall' })
    // --- stairs
    snd.room('stairs')
    void tween(pose, 'el', 2, 5); void tween(pose, 'tilt', 22, 4)
    bulbs.stairs.color.value.setRGB(0, 0, 0); void s.over(1, (k) => { bulbs.spill.color.value.copy(HALL).multiplyScalar(1.1 * k) })
    indoor(b, new THREE.Vector3(bulbs.stairs.at.value.x, 4.8, 0.2), new THREE.Vector3(P.landing + 1.7, P.floor + 1.6, 0), 1.2, 0, WARM, 0.08, 12)
    const lift = { dx: -P.run, dy: P.rise, ground: 'stair' as const }
    man.x = P.stairs + 0.16
    await step({ ...lift, for: 0.8 }); await steps(6, { ...lift, for: 0.74 })
    await stand(0.5, 0.6)
    snd.heavy()
    await hitch()
    await stand(1.1, 0.8)
    snd.click()
    void s.over(0.2, (k) => { b.light.intensity = 4.6 * k; bulbs.stairs.color.value.copy(WARM).multiplyScalar(k); bulbs.spill.color.value.copy(HALL).multiplyScalar(1.1 - 0.7 * k) })
    void tween(pose, 'el', 9, 5)
    await steps(7, { ...lift, for: 0.8 })
    await steps(2, { dx: -0.5, for: 0.7, ground: 'landing', hard: 0.7 })
    // --- your door gives when he leans on it
    snd.door('room', 1)
    void s.over(1.5, (k) => { house.roomDoor.rotation.y = -1.75 * k }, (k) => 1 - (1 - k) ** 3)
    void tween(pose, 'el', 20, 3)
    snd.room('bedroom')
    house.stars.value = 1
    await steps(3, { dx: -0.52, for: 0.74, ground: 'landing', hard: 0.6 })
    indoor(third, new THREE.Vector3(-14.7, 4.85, 0.35), new THREE.Vector3(-18.4, 3.3, 0.35), 0.72, 8, WARM, 0.2, 9)
    bulbs.crack.color.value.copy(WARM).multiplyScalar(0.13)
    await steps(3, { dx: -0.52, dz: 0.2, for: 0.78, ground: 'landing', hard: 0.5 })

    // --- put down. He bends, and the bed comes up cold against your back.
    c.stage = 'bed'
    const bed = new THREE.Vector3(P.bed.x - 0.43, P.bed.y + 0.64, P.bed.z + 0.74)
    const from = g.carry.at.clone(), azA = pose.az, elA = pose.el, tiA = pose.tilt
    snd.effort()
    pose.at.copy(from)
    const mx = man.x, mz = man.z
    // The landing comes back off the wall beside you, and that is what you see him by: one side of his face, and a point of light in each eye.
    indoor(a, new THREE.Vector3(-20.15, 4.2, 0.35), new THREE.Vector3(-18.6, 3.85, 0.95), 0.4, 0, HALL, 0.3, 6)
    const lamp = (k: number) => { a.light.intensity = 2.3 * k; bulbs.pillow.color.value.setRGB(0.085, 0.051, 0.028).multiplyScalar(k) }
    house.cover(0)
    // You blink on the way down, and then there is all of him, and not only a shoulder.
    const hands = { L: bed.clone().add(hop.set(0.68, -0.24, -0.18)), R: bed.clone().add(hop.set(0.52, -0.24, -0.5)) }
    void s.wait(0.75).then(async () => { eyes.blink(0.3); await s.until(() => eyes.shut > 0.9, 0.6); whole = true; void s.over(1.5, (k) => { bulbs.crack.color.value.copy(WARM).multiplyScalar(0.13 + 0.25 * k); lamp(k) }); coat.visible = false; people.wrap(2); people.hands = hands; him.lookAt(st.camera.position, 1); him.face({ jawOpen: 0, smile: 0.14 }) })
    await s.over(2.9, (k) => {
      pose.held = 1 - smooth(k, 0, 0.12)
      pose.at.lerpVectors(from, bed, smooth(k, 0.05, 1)); pose.at.y = lerp(from.y, bed.y, smooth(k, 0.12, 0.9)) + 0.10 * Math.sin(Math.PI * k)
      pose.az = lerp(azA, 69, k); pose.el = lerp(elA, 26, k) + 14 * Math.sin(Math.PI * k); pose.tilt = lerp(tiA, 8, smooth(k, 0.2, 1))
      // He goes down on one knee by the bed, so that his face is where yours is.
      man.lean = 40 * smooth(k, 0.1, 0.9); man.x = mx - 0.16 * k; man.z = mz + 0.22 * k; man.y = PLAN.upper - 0.36 * smooth(k, 0.3, 1)
    })
    snd.pillow(); knock.velocity.y -= 0.1; loll.velocity.x -= 20
    g.rest = { at: bed.clone(), az: 76, el: 13, tilt: 8, left: 74, right: 34, up: 40, down: 20, fov: 46 }
    void tween(pose, 'el', 21, 2.4)
    { const most = eyes.most; void s.over(2.4, (k) => { eyes.most = lerp(most, 0.2, k) }) }
    await s.wait(0.9)
    // Up to the chin, with both hands, the way it is done every night.
    snd.blanket()
    const l = hands.L.clone(), r = hands.R.clone()
    await s.over(2.3, (k) => { const up = 0.06 * k + 0.07 * Math.sin(Math.PI * k); hands.L.set(l.x - 0.22 * k, l.y + up, l.z + 0.1 * k); hands.R.set(r.x - 0.2 * k, r.y + up, r.z + 0.12 * k); house.cover(k); pose.at.y = bed.y - 0.01 * Math.sin(Math.PI * k); man.lean = 40 + 4 * smooth(k, 0.2, 1) })
    // And then nothing. He looks at you, a second longer than he needs to.
    void s.over(2.2, (k) => him.face({ jawOpen: 0, smile: 0.14 + 0.21 * k }))
    await s.wait(3.6)
    l.copy(hands.L); r.copy(hands.R)
    g.rest.fov = 54
    await s.over(1.9, (k) => { hands.L.set(l.x + 0.3 * k, l.y + 0.12 * k, l.z); hands.R.set(r.x + 0.3 * k, r.y + 0.12 * k, r.z); man.lean = lerp(44, 11, smooth(k, 0.1, 1)); man.y = PLAN.upper - 0.36 * (1 - smooth(k, 0.25, 1)); pose.az = lerp(69, 72, k); pose.el = lerp(21, 25, k) })
    g.cut()
    // Your eyes fall shut for a moment. When they open again he is only a shape.
    eyes.most = 0.98
    await s.over(0.6, (k) => { g.carry.on = 1 - k })
    coat.visible = false; people.wrap(0); people.hands = null; whole = false; house.hung.visible = true
    eyes.most = 0.4
    c.active = false
    c.stage = 'left'

    // --- he goes. You hear him go, and then you hear him stop.
    const m = people.him
    m.lookAt(null)
    man.lean = 0
    const walkTo = async (x: number, z: number, n: number, pace: number) => { const x0 = man.x, z0 = man.z; for (let i = 0; i < n; i++) { await s.over(pace, (k) => { const u = (i + k) / n; man.x = lerp(x0, x, u); man.z = lerp(z0, z, u); man.bob = 0.015 * Math.sin(Math.PI * k); place(1) }, (k) => k); snd.foot('landing', 0.35, i % 2 ? 1 : -1, man.x) } }
    const place = (face: number) => { coat.position.set(man.x, man.y + man.bob, man.z); coat.rotation.set(0, face > 0 ? Math.PI / 2 : -Math.PI / 2, 0, 'YXZ'); m.root.position.copy(coat.position); m.root.rotation.set(0, coat.rotation.y, 0) }
    man.y = P.upper; man.side = 0
    void s.over(4, (k) => { bulbs.crack.color.value.copy(WARM).multiplyScalar(0.38 - 0.25 * k); lamp(1 - k) })
    m.play('walk', { speed: 0.8, fade: 0.4 })
    await walkTo(P.room + 0.45, 0.06, 6, 0.72)
    m.play('stand', { fade: 0.4 })
    // Half turned, one hand on the door.
    await s.over(0.9, (k) => { const y = lerp(Math.PI / 2, -Math.PI / 2 + 0.5, k); coat.rotation.y = y; m.root.rotation.y = y })
    m.lookAt(st.camera.position, 0.7)
    await s.wait(2.6)
    snd.door('room', 0)
    await s.over(2.8, (k) => { house.roomDoor.rotation.y = -1.75 + (1.75 - 0.17) * k })
    // Never quite shut. That was the arrangement.
    m.lookAt(null)
    await s.wait(0.5)
    coat.visible = false; m.root.visible = false
    snd.leaving()
  }
  function tween<K extends 'el' | 'az' | 'tilt'>(o: typeof pose, k: K, to: number, seconds: number) { const from = o[k]; return s.over(seconds, (u) => { o[k] = lerp(from, to, u) }) }
  return { run, state: c, pose }
}
export type Carried = ReturnType<typeof carried>
