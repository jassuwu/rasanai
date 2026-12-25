// Two hands and what they can do. The right one picks and drops, the left one owns the pan.
import * as THREE from 'three/webgpu'
import { mix, normalWorld, positionWorld, uniform, vec3 } from 'three/tsl'
import { hand, type Hand, type PoseName } from '@core/hand'
import { clamp, damp, random, smooth, spring3 } from '@core/feel'
import type { Pointer } from '@core/pointer'
import type { Stage } from '@core/stage'
import type { Source, Take } from './dabba'
import { COUNTER, DEPTH, pan, PAN_REST, POT, POT_H, POT_R, R, STOVE, TALL } from './dims'
import { carryTo, letGo, spawn, totals, type Body, type Kind } from './food'
import { oil } from './oil'
import { perlin, smoothstep } from './optics'
import { GRIP, HANDLE } from './panview'
import { longer } from './arm'

const V = THREE.Vector3
const rnd = random('hands')

export interface PlayEvents {
  /** Fingers in a heap: how fast they move in it, 0..1. */
  rustle: number
  /** Iron on iron, 0..1. */
  scrape: number
  dipped: Take | null
  clank: number
  gripped: number
  flinched: number
  lidHit: number
  knob: number
  powder: { take: 'haldi' | 'lalmirch'; at: THREE.Vector3; n: number } | null
  canPour: number
  /** The gas lighter clicked in the hand. */
  lighter: number
}
export const did: PlayEvents = { rustle: 0, scrape: 0, dipped: null, clank: 0, gripped: 0, flinched: 0, lidHit: 0, knob: 0, powder: null, canPour: 0, lighter: 0 }

/** On the way to the pot the handle swings round toward the body, so that the oil leaves to the left and can be seen leaving. */
const SWING = Math.atan2(-HANDLE.x, HANDLE.z) + 0.12
/** Toward the pot, across the handle: the side the oil leaves over. */
const LIP = new V(-HANDLE.z, 0, HANDLE.x).normalize().applyAxisAngle(new V(0, 1, 0), SWING)
const POUR = new V(POT.x, 0.243, POT.z).addScaledVector(LIP, -0.083)
const POUR_DIR = new V(POUR.x - PAN_REST.x, 0, POUR.z - PAN_REST.z)
const POUR_DIST = POUR_DIR.length()
POUR_DIR.normalize()

const MOST: Record<Take, [number, number]> = { rai: [9, 46], jeera: [6, 26], urad: [4, 20], patta: [5, 5], mirch: [1, 1], lasun: [3, 3], haldi: [18, 60], lalmirch: [18, 60] }

export interface Things {
  sources: Source[]
  lid: THREE.Object3D
  lidRest: THREE.Vector3
  can: THREE.Object3D
  canRest: THREE.Vector3
  canSpout: THREE.Vector3
  knob: THREE.Object3D
  knobAt: THREE.Vector3
  lighterAt: THREE.Vector3
}
export interface Play {
  right: Hand
  left: Hand
  /** What the eyes should do, each 0..1. */
  readonly attention: { pan: number; box: number; pot: number }
  readonly carrying: Take | null
  readonly pouring: number
  readonly tilt: number
  lidOn: boolean
  flame: number
  /** Metres the pan is off the trivet. */
  readonly lifted: number
  readonly swirl: number
  /** What the hand is above right now. */
  readonly over: Take | null
  /** 1 while the hand hangs over the tin or the plate. */
  readonly overTin: number
  update(dt: number, t: number): void
  flinch(from: THREE.Vector3, power: number): void
  touchedAnything: boolean
}

type Job = 'idle' | 'dip' | 'lid' | 'can' | 'knob' | 'feel' | 'lighter'

export async function play(st: Stage, p: Pointer, things: Things): Promise<Play> {
  const [right, left] = await Promise.all([hand({ side: 'right', skin: 'brown' }), hand({ side: 'left', skin: 'brown' })])
  longer(right); longer(left)
  st.scene.add(right.root, left.root)
  // What the powders leave stays where the fingers touched them: round the tips of the index and the thumb, thinning out down to the first joint.
  const uIndex: any = uniform(new V(0, -9, 0)), uThumb: any = uniform(new V(0, -9, 0)), uStain: any = uniform(0), uDye: any = uniform(new THREE.Color('#e0940c'))
  for (const h of [right, left]) h.root.traverse((o) => {
    o.castShadow = o.receiveShadow = true; o.frustumCulled = false
    // The cool window comes back off the tiles to a hand that stands in its own shadow. Without it, it would be a brown cut-out.
    for (const m of [(o as THREE.Mesh).material].flat() as THREE.MeshPhysicalNodeMaterial[]) if (m?.colorNode) {
      if (h === right) {
        const near = positionWorld.distance(uIndex).min(positionWorld.distance(uThumb)).add(perlin(positionWorld.mul(260)).mul(0.004))
        m.colorNode = mix(m.colorNode as any, uDye, smoothstep(0.031, 0.006, near).mul(uStain))
      }
      const wrap = normalWorld.dot(vec3(-0.6, 0.76, 0.24)).mul(0.5).add(0.5).toVar()
      m.emissiveNode = (m.colorNode as any).mul(vec3(0.62, 0.72, 0.88).mul(wrap.mul(wrap)).mul(h === left ? 0.22 : 0.4).add(vec3(0.07, 0.068, 0.065))).mul(m.aoNode ?? 1)
    }
  })
  right.skin.glow.value = left.skin.glow.value = 0.22
  left.skin.flush.value = -0.4
  right.elbow = new V(0.36, 0.06, 0.56)
  left.elbow = new V(-0.42, 0.05, 0.62)
  p.smoothing = 28

  const REST_R = TALL ? new V(0.33, 0.02, 0.4) : new V(0.2, 0.03, 0.2), REST_L = new V(-0.36, -0.06, 0.46)
  const aim = new V(), up = new V(0, 1, 0), hit = new V(), a = new V(), b = new V(), c = new V(), d = new V(), q = new THREE.Quaternion(), q2 = new THREE.Quaternion(), m4 = new THREE.Matrix4(), e3 = new THREE.Euler()
  const plane = new THREE.Plane(up.clone(), 0)
  const pinch = new V(), pinchV = new V(), pinchWas = new V()
  const recoil = spring3(new V(), 3.2, 0.12)
  let job: Job = 'idle', source: Source | null = null, over: Source | null = null
  let dip = 0, dipFor = 0, dipped = false, wantLift = false
  let carry: { take: Take; bodies: { b: Body; o: THREE.Vector3 }[]; powder: number; total: number } | null = null
  let letting = 0, pressedOverPan = false, trickle = 0, fromDrag = false, owed = 0
  /** Thrown toward the pan and let go: the hand finishes the way by itself and opens when it is there. */
  let toss = false
  const pressedAt = new THREE.Vector2()
  let hoverY = 0.1, scared = 0, feel = 0, still = 0
  /** The left hand does the pointing on its own side. The right arm would have to lie across the whole stove. */
  let leftward = false, leftK = 0
  let stain = 0
  // Asking for a pose starts the move again, so ask once.
  const posed = new Map<Hand, PoseName>()
  const pose = (h: Hand, name: PoseName, s = 0.25) => { if (posed.get(h) !== name) { posed.set(h, name); h.pose(name, s) } }

  // --- pan
  /** `near`: how much of the way to the pot the hand has come. */
  const grab = { on: false, from: new V(), k: 0, near: 0, start: new THREE.Vector2(), way: new THREE.Vector2(), length: 1 }
  /** The view as it was when the hand closed. Everything the arm does is measured in it, so a camera that moves never moves the pan. */
  const frozen = new THREE.PerspectiveCamera()
  let served = 0, wary = 0
  /** Seconds left of a pour that the finger has already let go of. */
  let finish = 0, tipped = 0
  const offset = spring3(new V(), 2.7, 0.24), panV = new V(), panVWas = new V(), panAcc = new V()
  let tilt = 0, tiltV = 0, lift = 0, liftV = 0, swirl = 0, wasLift = 0, gripT = 0
  const lean = new V()

  // --- lid, can, knob
  const lidPos = spring3(things.lidRest, 3, 0.1)
  const lidQ = things.lid.quaternion.clone(), lidRestQ = lidQ.clone()
  const canPos = spring3(things.canRest, 2.6, 0.15)
  let canTilt = 0, lidHeld = false, lidOn = false, lidRattle = 0, canHeld = false, lidFlies = false, lidFrom = false, lidAway = 0
  let knobFrom = 0, knobLevel = 1, flameLevel = 1

  const attention = { pan: 0, box: 0, pot: 0 }
  let pouring = 0

  // --- where the hand points
  // The mouse moves it and nothing else does. When the view slides, the point slides with the kitchen, so a bowl never runs
  // away from under the hand. What a stroke itself makes the view slide is kept whole until the stroke is over, or it would miss.
  // Only what was left from before (`slip`) melts while the mouse moves, where nobody sees it.
  const point = new THREE.Vector2(), slip = new THREE.Vector2(), slid = new THREE.Vector2(), lastAt = new THREE.Vector2(), under = new V(), caster = new THREE.Raycaster()
  let anchored = false, rested = 0
  const ray = () => caster.ray
  const onHeight = (y: number, out: THREE.Vector3) => { plane.constant = -y; return caster.ray.intersectPlane(plane, out) }
  /** Through the view that was frozen when the hand closed on the pan. */
  const inFrozen = (y: number, out: THREE.Vector3) => { plane.constant = -y; return p.ray(frozen).ray.intersectPlane(plane, out) }
  function aimPoint() {
    // At the edge of the window the mouse cannot go further, so there the point has to be where the pointer is.
    const kx = 1 - smooth(Math.abs(p.at.x), 0.95, 1), ky = 1 - smooth(Math.abs(p.at.y), 0.95, 1)
    point.set(clamp(p.at.x + (slip.x + slid.x) * kx, -0.93, 0.93), clamp(p.at.y + (slip.y + slid.y) * ky, -0.9, 0.92))
    caster.setFromCamera(point, st.camera)
  }
  function steady(dt: number) {
    const moved = Math.hypot(p.at.x - lastAt.x, p.at.y - lastAt.y)
    lastAt.copy(p.at)
    if (anchored) {
      a.copy(under).project(st.camera)
      if (a.z < 1 && Math.abs(a.x) < 2 && Math.abs(a.y) < 2) { slid.x += a.x - point.x; slid.y += a.y - point.y }
      const melt = Math.exp(-moved * 4 - (p.type === 'touch' ? dt * 3 : 0))
      slip.multiplyScalar(melt)
      rested = p.speed < 0.06 ? rested + dt : 0
      if (rested > 0.12 || p.type === 'touch') { slip.add(slid).clampLength(0, 0.9); slid.set(0, 0) }
    }
    aimPoint()
    anchored = !!(onHeight(0.03, under) && (under.x < STOVE.x1 || onHeight(COUNTER + 0.03, under)))
  }
  function closeHand() {
    grab.on = true
    frozen.copy(st.camera as THREE.PerspectiveCamera, false)
    inFrozen(0.1, grab.from)
    a.copy(POT).setY(POT.y + POT_H).project(frozen)
    // The pot may be half out of the picture. The pull toward it must still fit on the table.
    grab.start.copy(p.at)
    grab.way.set(clamp(a.x, -0.78, 0.78) - point.x, clamp(a.y, -0.78, 0.78) - point.y)
    grab.way.x *= frozen.aspect
    // A thumb reaches less far than a wrist.
    grab.length = Math.max(0.35, grab.way.length() * (p.type === 'touch' ? 0.65 : 1))
    grab.way.normalize()
    gripT = 0
  }
  /** Something within reach of the pointer draws the idle hand to itself and tells it how to open. */
  let reach3 = 0, opens: PoseName = 'open'
  const near3 = (at: THREE.Vector3, r: number, how: PoseName) => {
    const k = 1 - smooth(caster.ray.distanceToPoint(at), r * 0.45, r)
    if (k <= 0) return
    aim.lerp(at, k * 0.8)
    if (k > reach3) { reach3 = k; opens = how }
  }
  const inPicture = (at: THREE.Vector3) => {
    a.copy(at).project(st.camera)
    if (Math.abs(a.x) > 0.88 || a.y > 0.9 || a.y < -0.86) at.copy(a.set(clamp(a.x, -0.88, 0.88), clamp(a.y, -0.86, 0.9), a.z).unproject(st.camera))
  }
  /** Nothing in the hand goes through the wall or off the table. */
  const inKitchen = (v: THREE.Vector3) => v.set(clamp(v.x, -0.42, 0.44), v.y, clamp(v.z, -0.24, TALL ? 0.42 : 0.31))
  const flat = (x: THREE.Vector3, y: THREE.Vector3) => Math.hypot(x.x - y.x, x.z - y.z)

  const overPan = () => onHeight(pan.pos.y + DEPTH * 0.55, hit) && Math.hypot(hit.x - pan.pos.x, hit.z - pan.pos.z) < R * 1.12
  const overHandle = () => {
    a.copy(HANDLE).multiplyScalar(0.095).applyQuaternion(pan.q).add(pan.pos); a.y += DEPTH * 0.75
    b.copy(HANDLE).multiplyScalar(0.33).applyQuaternion(pan.q).add(pan.pos); b.y += DEPTH * 0.75
    return ray().distanceSqToSegment(a, b) < 0.021 ** 2
  }
  const overThing = (at: THREE.Vector3, r: number) => ray().distanceToPoint(at) < r
  /** Did this stroke go toward the pan? A thumb rarely travels the whole way. */
  const swiped = () => {
    a.copy(pan.pos).setY(pan.pos.y + DEPTH * 0.5).project(st.camera)
    const k = innerWidth / innerHeight, wx = (a.x - pressedAt.x) * k, wy = a.y - pressedAt.y, x = (p.raw.x - pressedAt.x) * k, y = p.raw.y - pressedAt.y, l = wx * wx + wy * wy
    return (x * wx + y * wy) / l > 0.3 && Math.abs(x * wy - y * wx) / l < 0.5
  }
  const pull = () => {
    const mx = (p.at.x - grab.start.x) * frozen.aspect, my = p.at.y - grab.start.y
    const along = (mx * grab.way.x + my * grab.way.y) / grab.length, aside = Math.abs(mx * grab.way.y - my * grab.way.x) / grab.length
    return clamp(along) * (1 - smooth(aside, 0.5, 0.95))
  }

  function findSource(): Source | null {
    // The one it is over already keeps a little of its hold.
    let best: Source | null = null, near = 1.35
    for (const s of things.sources) {
      if (!s.take || !onHeight(s.at.y, hit)) continue
      const k = flat(hit, s.at) / s.radius - (s === over ? 0.12 : 0)
      if (k < near) { near = k; best = s }
    }
    return best
  }

  p.on('down', () => {
    api.touchedAnything = true
    // A quick hand presses before the smoothed pointer has caught up. The press counts where it was made.
    p.at.copy(p.raw)
    if (p.type === 'touch') { slip.set(0, 0); slid.set(0, 0) }
    steady(0)
    scared = Math.min(scared, 0.35)
    pressedAt.copy(p.raw)
    toss = false
    if (finish > 0) { finish = 0; grab.on = false }
    if (carry && !findSource()) {
      pressedOverPan = true; fromDrag = false; trickle = 0
      return
    }
    if (overHandle()) {
      served = 0
      closeHand()
      return
    }
    if (overThing(b.copy(things.lid.position).setY(things.lid.position.y + (lidOn ? 0.02 : 0)), lidOn ? 0.08 : 0.095)) { job = 'lid'; lidHeld = true; lidFlies = false; lidFrom = lidOn; lidOn = false; api.lidOn = false; return }
    if (overThing(b.copy(things.can.position).setY(things.can.position.y + 0.06), 0.052)) { job = 'can'; canHeld = true; served = 0; return }
    if (overThing(things.knobAt, 0.034)) { job = 'knob'; knobFrom = p.raw.x; knobLevel = flameLevel; return }
    if (overThing(things.lighterAt, LIGHTER)) { job = 'lighter'; did.lighter = 1
      // Somebody who turned the gas off by accident reaches for this.
      if (flameLevel < 0.03) { flameLevel = 1; did.knob = 1 }
      return
    }
    const s = findSource()
    if (s) {
      if (carry && carry.take !== s.take) drop(true)
      served = 0
      job = 'dip'; source = s; dip = 0; dipFor = 0; dipped = false; wantLift = false; fromDrag = true
      return
    }
    if (overPan()) { job = 'feel'; feel = 0 }
  })
  p.on('up', () => {
    // Where the finger left the glass counts, not where the wrist had got to.
    p.at.copy(p.raw)
    aimPoint()
    const thumb = p.type === 'touch'
    if (grab.on) { if (Math.max(pull(), grab.near) > (thumb ? 0.45 : 0.62)) finish = Math.max(0.35, 2.7 - tipped); else grab.on = false }
    if (job === 'dip') { wantLift = true; toss = overPan() || swiped() }
    else if (job === 'lid') {
      lidHeld = false
      // It has two places, on the pot and against the wall. Let go, it finds the nearer one.
      lidFlies = !!onHeight(POT.y + POT_H, hit) && flat(inKitchen(hit), POT) < flat(hit, things.lidRest) * (lidFrom ? 0.8 : 1.15)
      job = 'idle'
    } else if (job === 'can') { canHeld = false; job = 'idle' } else if (job === 'knob') {
      if (Math.abs(p.raw.x - knobFrom) < 0.012) { flameLevel = flameLevel > 0.02 ? 0 : 1; did.knob = 1 }
      job = 'idle'
    } else if (job === 'feel' || job === 'lighter') job = 'idle'
    if (carry && job === 'idle' && (fromDrag || pressedOverPan)) {
      // A quick tap lets everything go. Holding rubs a little out at a time and keeps the rest.
      if (fromDrag ? !findSource() : p.held < 0.28) { if (overPan() || (fromDrag && swiped())) toss = true; else letting = 1 }
      pressedOverPan = false
      fromDrag = false
    }
  })

  function take(s: Source, more: boolean) {
    const kind = s.take!
    const [least, most] = MOST[kind]
    if (!carry || carry.take !== kind) carry = { take: kind, bodies: [], powder: 0, total: 0 }
    const want = more ? Math.min(most, least + Math.floor(dipFor * 46)) : least
    if (kind === 'haldi' || kind === 'lalmirch') { carry.powder = Math.max(carry.powder, want); carry.total = carry.powder; stain = 0.8; uDye.value.set(kind === 'haldi' ? '#e0940c' : '#b03416'); return }
    while (carry.bodies.length < want) {
      const body = spawn(kind, pinch, a.set(0, 0, 0), st.time, true)
      if (!body) break
      const k = kind === 'patta' ? 0.012 : kind === 'mirch' ? 0.002 : kind === 'lasun' ? 0.004 : 0.0042
      const o = new V(rnd.normal() * k, -Math.abs(rnd.normal()) * k * 0.9 - (kind === 'patta' ? 0.007 : 0.001), rnd.normal() * k)
      carry.bodies.push({ b: body, o })
    }
    carry.total = carry.bodies.length
  }

  function release(n: number, all: boolean) {
    if (!carry) return
    if (carry.powder > 0) {
      const k = Math.min(carry.powder, n)
      carry.powder -= k
      did.powder = { take: carry.take as any, at: pinch.clone(), n: k }
      if (carry.powder <= 0) carry = null
      return
    }
    for (let i = 0; i < n && carry.bodies.length; i++) {
      const { b: body } = carry.bodies.pop()!
      const s = all ? 0.1 : 0.05
      c.set(pinchV.x * 0.4 + rnd.normal() * s, Math.min(0, pinchV.y * 0.4) - 0.1 - rnd() * 0.12, pinchV.z * 0.4 + rnd.normal() * s)
      letGo(body, c)
    }
    if (!carry.bodies.length) carry = null
  }
  function drop(all: boolean) { release(99, all) }

  const api: Play = {
    right, left, attention, lidOn: false, flame: 1, touchedAnything: false,
    get carrying() { return carry?.take ?? null },
    get pouring() { return pouring },
    get tilt() { return tilt },
    get lifted() { return Math.max(0, pan.pos.y - PAN_REST.y) },
    get swirl() { return swirl },
    get over() { return over?.take ?? null },
    get overTin() { return over ? 1 : 0 },
    flinch(from, power) {
      // Only a hand that is really there gets stung.
      right.tip('middle', a)
      const near = 1 - smooth(a.distanceTo(from), 0.07, 0.24)
      if (near <= 0.02) return
      const k = power * near
      d.copy(a).sub(from).setY(0.08).normalize()
      recoil.velocity.addScaledVector(d, 1.5 * k)
      recoil.velocity.y += 0.9 * k; recoil.velocity.z += 1.2 * k; recoil.velocity.x += 0.7 * k
      if (k > 0.22 && scared < 0.4) { scared = 1; wary = 1; did.flinched = Math.max(did.flinched, k) }
    },
    update(dt, t) {
      did.rustle = did.scrape = did.clank = did.gripped = did.lidHit = 0
      did.canPour = 0
      const active = api.touchedAnything || p.touched
      steady(dt)
      over = job === 'idle' && !grab.on ? findSource() : null
      const panNear = overPan()
      const handleNear = job === 'idle' && !grab.on && overHandle()
      still = p.speed < 0.06 ? still + dt : 0
      leftward = job === 'lid' || active && job === 'idle' && !grab.on && !carry && !panNear && !handleNear && (under.x < (leftward ? -0.08 : -0.11) || overThing(things.lid.position, 0.09))
      leftK = damp(leftK, leftward ? 1 : 0, leftward ? 9 : 5, dt)

      // --- the pan
      const drag = d.set(0, 0, 0)
      if (grab.on && inFrozen(0.1, hit)) {
        drag.copy(hit).sub(grab.from).setY(0).multiplyScalar(1.4)
        // Once the view has turned, pointing at the pot with the pan in your hand means pour.
        const there = attention.pot > 0.6 && onHeight(POT.y + POT_H, hit) && flat(hit, POT) < POT_R * 0.9 ? 1 : 0
        const want = Math.max(pull(), there)
        grab.near = finish > 0 ? damp(grab.near, 1, 7, dt) : want > grab.near ? want : damp(grab.near, want, 9, dt)
      } else grab.near = 0
      if (finish > 0 && (finish -= dt) <= 0) grab.on = false
      const far = drag.length()
      const toPot = smooth(grab.near, 0.3, 0.72)
      if (far > 0) {
        // On the trivet the pan slides a little and no further; past that you are carrying it.
        const loose = 0.042
        const soft = far > loose ? loose + (far - loose) * 0.25 : far
        a.copy(drag).multiplyScalar(soft / far)
        drag.lerp(a, 1 - smooth(far, 0.07, 0.15) * 0.6)
        drag.lerp(b.copy(POUR).setY(0).sub(a.set(PAN_REST.x, 0, PAN_REST.z)), toPot)
      }
      offset.target.copy(drag)
      offset.hz = grab.on ? 2.7 : 2.1
      offset.step(dt)
      const want = grab.on ? Math.max(toPot * (POUR.y - PAN_REST.y), smooth(far, 0.045, 0.15) * 0.075, 0.0035 * smooth(far, 0.004, 0.03)) : Math.max(0, smooth(Math.hypot(offset.value.x, offset.value.z), 0.012, 0.09) * 0.19)
      liftV += (((want - lift) * 120 - liftV * 17) - (grab.on ? 0 : 3)) * dt
      lift += liftV * dt
      if (lift < 0) {
        const speed = -liftV
        if (wasLift > 0.0015 && speed > 0.03) did.clank = clamp(speed * 2.4 + 0.12)
        lift = 0; liftV = speed > 0.12 ? speed * 0.22 : 0
      }
      wasLift = lift
      const reachPot = clamp((offset.value.dot(POUR_DIR) / POUR_DIST - 0.76) / 0.26)
      // Half way over it only leans. The last bit of the way is the decision.
      const wantTilt = grab.on ? (smooth(reachPot, 0, 1) * 0.42 + smooth(grab.near, 0.78, 0.98) * 1.02) * smooth(lift, 0.08, 0.17) : 0
      tiltV += ((wantTilt - tilt) * 34 - tiltV * 10.5) * dt
      tilt += tiltV * dt
      pouring = tilt > 0.5 ? smooth(tilt, 0.5, 1.15) : 0
      tipped = pouring > 0.5 ? tipped + dt : grab.on ? tipped : 0
      if (pouring > 0.5) served = 16
      else if (!grab.on) served = Math.max(0, served - dt)

      a.copy(pan.pos)
      pan.pos.set(PAN_REST.x + offset.value.x, PAN_REST.y + lift, PAN_REST.z + offset.value.z)
      panV.copy(pan.pos).sub(a).divideScalar(Math.max(dt, 1e-3))
      panAcc.copy(panV).sub(panVWas).divideScalar(Math.max(dt, 1e-3))
      panVWas.copy(panV)
      pan.vel.copy(panV)
      pan.acc.lerp(panAcc.clampLength(0, 14), 1 - Math.exp(-dt * 26))
      lean.lerp(a.copy(pan.acc).multiplyScalar(-0.012 * (grab.on ? 1 : 0.2)), 1 - Math.exp(-dt * 9))
      pan.q.setFromAxisAngle(b.set(HANDLE.x, 0, HANDLE.z).normalize(), tilt).premultiply(q.setFromAxisAngle(up, SWING * smooth(offset.value.dot(POUR_DIR) / POUR_DIST, 0.3, 0.95))).premultiply(q.setFromEuler(e3.set(clamp(lean.z, -0.14, 0.14), 0, clamp(-lean.x, -0.14, 0.14))))
      swirl = damp(swirl, clamp(Math.hypot(panV.x, panV.z) * 3.2), 9, dt)
      did.scrape = lift < 0.006 ? clamp(Math.hypot(panV.x, panV.z) * 4.2) : 0

      // --- left hand lives on the handle
      gripT += dt
      const near = handleNear ? 1 : 0
      grab.k = damp(grab.k, grab.on ? 1 : near * 0.62, grab.on ? 16 : near ? 11 : 6, dt)
      if (grab.on && gripT - dt < 0.09 && gripT >= 0.09) did.gripped = 1
      a.copy(HANDLE).multiplyScalar(R + GRIP - 0.028).setY(0).addScaledVector(HANDLE, 0)
      a.y = DEPTH * 0.72 + HANDLE.y * (GRIP - 0.03) + 0.012
      a.applyQuaternion(pan.q).add(pan.pos)
      // Across the palm lies the handle, thumb toward the pan. The forearm comes from the body, wherever the handle points,
      // and the wrist gives a little when the pan turns over.
      const x = b.copy(HANDLE).applyQuaternion(pan.q).negate(), z = c.set(0.25, -0.25, 0.93)
      z.addScaledVector(x, -z.dot(x)).normalize().applyAxisAngle(x, 0.42 - tilt * 0.35)
      m4.makeBasis(x, d.crossVectors(z, x), z)
      q.setFromRotationMatrix(m4)
      d.set(-0.004, -0.031, -0.076).applyQuaternion(q)
      aim.copy(a).sub(d)
      aim.lerp(REST_L, 1 - grab.k)
      aim.y += (1 - grab.k) * grab.k * 0.12
      q2.setFromEuler(e3.set(-0.2, -0.5, 0.25))
      if (leftward || (leftK > 0.5 && !handleNear && !grab.on)) {
        reach3 = 0
        if (job === 'lid') { aim.copy(things.lid.position).y += 0.046; reach3 = 1; opens = 'pinch' } else {
          onHeight(0.045, hit)
          aim.set(clamp(hit.x, -0.42, 0.1), 0.045, clamp(hit.z, -0.24, 0.31))
          // Pointing at the pot means its mouth, not the wall behind it.
          if (onHeight(POT.y + POT_H + 0.03, hit)) {
            const k = 1 - smooth(flat(hit, POT), POT_R, POT_R + 0.06)
            aim.lerp(hit, k)
            // And like at the pan, the hand waits beside the rim and leaves the dal to be looked at.
            if (!lidOn) aim.lerp(a.set(POT.x - 0.085 - 0.05 * smooth(still, 0.9, 2.4) + clamp(hit.x - POT.x, -0.1, 0.1) * 0.2, 0, POT.z + 0.085 + clamp(hit.z - POT.z, -0.1, 0.1) * 0.2), k)
          }
          aim.y = Math.max(aim.y, lerpY(POT.y + POT_H + 0.03, 0, smooth(flat(aim, POT), POT_R + 0.01, POT_R + 0.07)))
          near3(b.copy(things.lid.position).add(a.set(0.02, lidOn ? 0.07 : 0.06, 0.05)), 0.085, 'open')
          inPicture(aim)
        }
        left.reach(aim, up, { tip: 'index', lag: job === 'lid' ? 0.03 : 0.05 })
        pose(left, reach3 > 0.35 ? opens : 'rest', job === 'lid' ? 0.14 : 0.35)
      } else {
        left.place(aim, q2.slerp(q, smooth(grab.k, 0.1, 0.75)), grab.on && grab.k > 0.85 ? 0.022 : 0.075)
        if (grab.on && grab.k > 0.62) pose(left, 'holdHandle', 0.16); else if (!grab.on) pose(left, grab.k > 0.3 ? 'open' : 'rest', 0.35)
      }
      left.update(dt)
      // Out of sight, and only drawn at first so that it is ready when it is wanted.
      left.root.visible = grab.k > 0.003 || leftK > 0.003 || t < 1.5

      // --- lid
      // Nobody pours onto a lid: the free hand takes it off as the pan comes.
      if ((lidOn || lidFlies) && grab.on && grab.near > 0.22) { lidOn = lidFlies = api.lidOn = false; lidAway = 1 }
      lidAway = Math.max(0, lidAway - dt)
      if (lidHeld) {
        onHeight(lidPos.value.y + 0.02, hit); inKitchen(hit)
        const close = 1 - smooth(flat(hit, POT), 0.075, 0.18)
        b.copy(hit).lerp(a.set(POT.x, 0, POT.z), close * 0.85)
        b.y = lerpY(0.12, POT.y + POT_H + 0.055, 1 - smooth(flat(hit, POT), 0.1, 0.26))
        lidPos.target.copy(b); lidPos.hz = 3.2; lidPos.bounce = 0.15
        lidQ.slerp(q.identity(), 1 - Math.exp(-dt * 9))
      } else {
        if (lidFlies) { lidPos.target.set(POT.x, POT.y + POT_H + 0.055, POT.z); lidPos.hz = 2.8; lidPos.bounce = 0.05; lidQ.slerp(q.identity(), 1 - Math.exp(-dt * 9)) }
        if (lidFlies && !lidOn && flat(lidPos.value, POT) < 0.02 && lidPos.value.y > POT.y + POT_H) { lidOn = true; lidRattle = 1; lidFlies = false }
        if (lidOn) { lidPos.target.set(POT.x, POT.y + POT_H + 0.0035, POT.z); lidPos.hz = 4.2; lidPos.bounce = 0 } else if (!lidFlies) { lidPos.target.copy(things.lidRest); if (lidAway > 0.55) lidPos.target.set(POT.x + 0.02, POT.y + POT_H + 0.15, POT.z - 0.04); lidPos.hz = lidAway > 0.55 ? 3.4 : 2; lidPos.bounce = 0.1; lidQ.slerp(lidRestQ, 1 - Math.exp(-dt * 5)) }
      }
      const lidWas = lidPos.value.y
      lidPos.step(dt)
      if (lidOn && !api.lidOn && lidPos.value.y < POT.y + POT_H + 0.007) { api.lidOn = true; did.lidHit = clamp(((lidWas - lidPos.value.y) / Math.max(dt, 1e-3)) * 2.2 + 0.35) }
      things.lid.position.copy(lidPos.value)
      lidRattle *= Math.exp(-dt * 4.5)
      things.lid.quaternion.copy(lidQ)
      if (lidOn && api.lidOn) things.lid.quaternion.multiply(q.setFromEuler(e3.set(Math.sin(t * 46) * 0.028 * lidRattle, 0, Math.cos(t * 41) * 0.028 * lidRattle)))

      // --- the oil can
      if (canHeld) {
        // Pointing into the pan means the pan, although the can hangs well above it.
        const aimed = onHeight(pan.pos.y + DEPTH * 0.6, hit) ? 1 - smooth(flat(hit, pan.pos), 0.075, 0.14) : 0
        onHeight(0.16, hit); inKitchen(hit)
        const close = Math.max(aimed, 1 - smooth(flat(hit, pan.pos), 0.07, 0.17))
        b.copy(hit).lerp(a.set(pan.pos.x - things.canSpout.x * 0.4 + 0.075, 0, pan.pos.z - 0.03), close * 0.8)
        b.y = 0.1 + close * 0.035
        canPos.target.copy(b)
        canTilt = damp(canTilt, close > 0.6 ? 1.12 : 0.1, 5, dt)
        did.canPour = smooth(canTilt, 0.72, 1.05)
      } else { canPos.target.copy(things.canRest); canTilt = damp(canTilt, 0, 7, dt) }
      canPos.step(dt)
      things.can.position.copy(canPos.value)
      things.can.rotation.set(0, 0, canTilt)

      // --- the knob
      if (job === 'knob') {
        const v0 = clamp(knobLevel + (p.raw.x - knobFrom) * 3.2, 0, 1)
        if (Math.abs(v0 - flameLevel) > 0.001) { if ((v0 < 0.03) !== (flameLevel < 0.03)) did.knob = 1; flameLevel = v0 < 0.03 ? 0 : v0 }
      }
      api.flame = flameLevel
      things.knob.rotation.y = damp(things.knob.rotation.y, -flameLevel * 1.75, 16, dt)

      // --- right hand
      scared = Math.max(0, scared - dt * (scared > 0.35 ? 1.5 : 0.5))
      recoil.target.set(0, 0, 0)
      if (scared > 0.3) recoil.target.set(0.055, 0.05, 0.085).multiplyScalar(smooth(scared, 0.3, 0.8))
      recoil.step(dt)
      let pitch = 0, lag = 0.055, tip: 'index' | 'palm' = 'index'
      let normal = up
      hoverY = damp(hoverY, carry ? 0.062 : 0.075, 6, dt)
      const goal = aim
      reach3 = 0

      if (job === 'dip' && source) {
        dip = Math.min(1, dip + dt * 7.5)
        onHeight(source.at.y, hit)
        c.copy(hit).sub(source.at).setY(0).clampLength(0, source.radius * 0.45)
        const deep = source.take === 'patta' || source.take === 'mirch' || source.take === 'lasun' ? 0.001 : 0.0075
        goal.copy(source.at).add(c)
        const top = source.height(goal.x, goal.z)
        goal.y = top + 0.03 * (1 - smooth(dip, 0, 1)) - deep * smooth(dip, 0.7, 1) + (dip >= 1 ? Math.sin(t * 21) * 0.0008 : 0)
        lag = 0.035
        right.tip('index', a)
        const arrived = a.distanceTo(goal) < 0.012
        if (arrived && !dipped) {
          dipped = true
          did.dipped = source.take
          source.dent(goal.x, goal.z, 0.0042)
          did.rustle = 1
          pose(right, 'pinch', 0.16)
        }
        if (!dipped) pose(right, 'cup', 0.12)
        if (dipped) {
          dipFor += dt
          did.rustle = Math.max(did.rustle, clamp(p.speed * 1.6 + 0.12))
          // Rummaging fills the fingers and digs the hole.
          if (dipFor > 0.09) { const before = carry?.total ?? 0; take(source, true); if (carry && carry.total > before + 6 && carry.total % 12 < 3) source.dent(goal.x, goal.z, 0.0012) }
        }
        if (dipped && dipFor > 0.13 && (wantLift || flat(hit, source.at) > source.radius * 1.9)) {
          take(source, true)
          job = 'idle'
          fromDrag = p.down
          if (wantLift && !p.down) fromDrag = false
        }
      } else if (lidAway > 0 && !carry) {
        goal.copy(things.lid.position).y += 0.046; pitch = -8; lag = 0.03
        pose(right, 'pinch', 0.14)
      } else if (job === 'can') {
        goal.copy(things.can.position).add(a.set(0.02, 0.085, 0.022).applyQuaternion(things.can.quaternion)); lag = 0.03
        pose(right, 'grip', 0.16)
        tip = 'palm'; normal = c.set(0.75, 0.55, 0.35).normalize()
      } else if (job === 'knob') {
        goal.copy(things.knobAt).y += 0.012; lag = 0.03
        pose(right, 'pinch', 0.14)
      } else if (job === 'lighter') {
        goal.copy(things.lighterAt).y += 0.004; lag = 0.03
        pose(right, 'pinch', 0.1)
      } else if (job === 'feel') {
        // The oldest thermometer: an open palm over the oil.
        feel += dt
        onHeight(pan.pos.y + DEPTH + 0.052, hit)
        c.copy(hit).sub(pan.pos).setY(0).clampLength(0, 0.055)
        goal.copy(pan.pos).add(c); goal.y = pan.pos.y + DEPTH + 0.05 + (oil.t > 150 ? 0.012 * Math.sin(t * 3) : 0)
        tip = 'palm'; lag = 0.09
        pose(right, 'flat', 0.3)
        if (oil.t > 140 && feel > 2.6 - smooth(oil.t, 140, 230) * 1.7) { scared = 0.9; job = 'idle'; did.flinched = Math.max(did.flinched, 0.12) }
      } else if (carry && toss) {
        goal.copy(pan.pos).add(c.set(0.008, DEPTH + 0.045, 0.006)); lag = 0.045; pitch = 6
        if (letting <= 0) pose(right, 'pinch', 0.2)
        if (flat(pinch, pan.pos) < 0.034) { letting = 1; toss = false }
      } else if (carry && (panNear || p.down || !over)) {
        onHeight((panNear ? pan.pos.y + DEPTH : 0.03) + hoverY - 0.02, hit)
        inKitchen(goal.copy(hit))
        if (panNear || flat(goal, pan.pos) < R * 1.5) {
          // The seeds should land in the oil, not next to it.
          c.copy(goal).sub(pan.pos).setY(0)
          c.clampLength(0, 0.04); goal.x = pan.pos.x + c.x; goal.z = pan.pos.z + c.z
        }
        pitch = 6
        if (letting <= 0) pose(right, 'pinch', 0.2)
      } else if (over) {
        goal.copy(over.at)
        onHeight(over.at.y, hit)
        c.copy(hit).sub(over.at).setY(0).clampLength(0, over.radius * 0.6)
        goal.add(c); goal.y = over.at.y + 0.034; lag = 0.045
        pose(right, 'cup', 0.2)
      } else {
        // Nothing to do. The hand is the pointer: it goes wherever you point, and it opens for whatever is there.
        // Only over the pan it keeps out of the way, at the rim, so that you can look in.
        onHeight(0.045, hit)
        goal.copy(REST_R)
        let shape: PoseName = 'rest'
        const beside = active && panNear && !served
        if (beside) {
          goal.copy(pan.pos).add(c.set(0.1 + clamp(hit.x, -0.1, 0.1) * 0.25 + wary * 0.07, DEPTH + 0.052 + wary * 0.045, 0.062 + clamp(hit.z, -0.1, 0.1) * 0.25 + wary * 0.07))
          // And while you only watch, it draws back from the heat.
          if (TALL) goal.addScaledVector(c.set(0.055, -0.012, 0.062), smooth(still, 0.9, 2.4)); else goal.lerp(REST_R, smooth(still, 0.9, 2.4))
          inPicture(goal)
          lag = 0.085 + 0.12 * smooth(still, 0.7, 1); shape = 'cup'
        } else if (active && !handleNear && !leftward) {
          lag = 0.05
          const down = smooth(hit.x, STOVE.x1 - 0.03, STOVE.x1 + 0.03)
          if (down > 0) onHeight(lerpY(0.045, COUNTER + 0.05, down), hit)
          goal.set(clamp(hit.x, -0.42, 0.44), lerpY(0.045, COUNTER + 0.05, down), clamp(hit.z, -0.24, 0.31))
          // Over the rim of the pot and the pan, never through them.
          goal.y = Math.max(goal.y, lerpY(POT.y + POT_H + 0.045, 0, smooth(flat(goal, POT), POT_R + 0.01, POT_R + 0.07)), lerpY(pan.pos.y + DEPTH + 0.04, 0, smooth(flat(goal, pan.pos), R + 0.01, R + 0.06)))
          near3(b.copy(things.can.position).add(a.set(0.052, 0.062, 0.012)), 0.062, 'open')
          near3(b.copy(things.knobAt).setY(things.knobAt.y + 0.02), 0.052, 'pinch')
          near3(b.copy(things.lighterAt).setY(things.lighterAt.y + 0.018), 0.045, 'pinch')
          near3(b.copy(things.lid.position).add(a.set(0.02, lidOn ? 0.07 : 0.06, 0.05)), 0.085, 'open')
          if (reach3 > 0.35) shape = opens
          // It stays in the picture, whatever it has to climb over.
          inPicture(goal)
        } else if (active && !TALL) inPicture(goal)
        pose(right, shape, 0.35)
      }
      wary = Math.max(0, wary - dt * 0.16)
      // Reaching across the stove, the elbow drops so the arm does not lie across the picture.
      const across = smooth(-goal.x, -0.06, 0.24)
      if (TALL) right.elbow!.set(0.62, 0.06, 0.44); else right.elbow!.set(0.36 - across * 0.14, 0.06 - across * 0.24, 0.56 - across * 0.04)
      if (grab.on && !carry && lidAway <= 0) { goal.copy(REST_R).add(c.set(0.05, -0.05, 0.08)); lag = 0.16 }
      const floorY = goal.x < STOVE.x1 ? 0.012 : COUNTER + 0.012
      goal.y = Math.max(goal.y, job === 'dip' ? -1 : floorY)
      goal.add(recoil.value)
      right.reach(goal, normal, { tip: tip === 'palm' ? 'palm' : 'index', lag: scared > 0.35 ? 0.03 : lag, pitch })
      if (scared > 0.45) pose(right, 'spread', 0.07)
      right.skin.flush.value = damp(right.skin.flush.value, -0.4 + clamp(feel * 0.4 * smooth(oil.t, 60, 200) + wary * 0.5), 3, dt)
      // Turmeric stays on the fingers for the rest of the evening.
      uStain.value = damp(uStain.value, stain, 5, dt)
      stain = Math.max(stain - dt * 0.03, Math.min(stain, 0.34))
      if (job !== 'feel') feel = Math.max(0, feel - dt)
      right.update(dt)

      // --- what the fingers hold
      right.tip('index', a); right.tip('thumb', b)
      uIndex.value.copy(a); uThumb.value.copy(b)
      pinch.copy(a).add(b).multiplyScalar(0.5); pinch.y -= 0.003
      pinchV.lerp(c.copy(pinch).sub(pinchWas).divideScalar(Math.max(dt, 1e-3)), 1 - Math.exp(-dt * 24))
      pinchWas.copy(pinch)
      if (carry) {
        right.root.getWorldQuaternion(q)
        for (const it of carry.bodies) {
          c.copy(it.o); if (carry.take === 'patta' || carry.take === 'mirch') c.applyQuaternion(q)
          carryTo(it.b, c.add(pinch), carry.take === 'mirch' ? q2.copy(q).multiply(FLAT) : undefined)
        }
        if (letting > 0 || scared > 0.7) {
          pose(right, 'open', 0.13)
          letting += dt
          owed += dt * Math.max(60, carry.total * 5.5)
          const n = Math.floor(owed); owed -= n
          if (n) release(n, true)
          if (!carry) { letting = 0; owed = 0 }
        } else if (pressedOverPan && p.down && p.held > 0.24) {
          trickle += dt * (carry.take === 'patta' || carry.take === 'lasun' ? 3 : carry.take === 'mirch' ? 2 : 15 + p.speed * 26)
          const n = Math.floor(trickle); trickle -= n
          right.curl('index', 0.46 + Math.sin(t * 17) * 0.05)
          if (n) release(n, false)
        } else {
          right.curl('index', null)
          // Shake a full pinch and a few get away. They stay where they fall.
          if (carry && carry.bodies.length > 6 && pinchV.length() > 0.62 && rnd() < dt * 9) release(1, true)
        }
      } else { letting = 0; right.curl('index', null) }

      // The view waits while the hand is on its way somewhere. A view that starts to turn during a reach makes the reach miss.
      const calm = 1 - smooth(p.speed, 0.12, 0.5) * 0.92
      const away = !!over || (active && !panNear && point.x > 0.3 && under.x > STOVE.x1 - 0.02)
      const looking = panNear || carry || grab.on || job === 'feel' ? 1 : away ? 0 : totals.popsWaiting > 0 ? 0.9 : attention.pan * 0.6
      attention.pan = damp(attention.pan, looking, (looking > attention.pan ? 1.1 : 0.8) * calm, dt)
      // Only a press leans toward the tin. Hovering never does.
      attention.box = damp(attention.box, job === 'dip' ? 1 : 0, 2.5 * (job === 'dip' ? 1 : calm), dt)
      // The eyes start for the pot as soon as the pan does, get there first, and stay a while afterwards.
      if (served > 0 && !grab.on && p.touched && point.x > 0.86) served = Math.min(served, 0.6)
      const pot = Math.max(grab.on ? 0.24 + 0.76 * smooth(grab.near, 0.08, 0.45) : 0, job === 'lid' ? 0.9 : 0, smooth(served, 0, 3) * (lidOn ? 0.7 : 0.88))
      if (api.lidOn) served = Math.min(served, 5)
      attention.pot = damp(attention.pot, pot, pot > attention.pot ? (grab.on ? 5 : 2.2) : 1.3, dt)
    },
  }
  right.place(REST_R); right.reach(REST_R, up); left.place(REST_L)
  right.snap(); left.snap()
  return api
}
/** How near the pointer has to come to the red handle. */
const LIGHTER = 0.02
const FLAT = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, Math.PI / 2 + 0.25, 0.1))
const lerpY = (a: number, b: number, k: number) => a + (b - a) * k
export type { Kind }
