import * as THREE from 'three/webgpu'
import { clamp, damp, drift, lerp, smooth, spring } from '@core/feel'
import type { Hand, HandPose } from '@core/hand'
import type { Pointer } from '@core/pointer'
import type { Stage } from '@core/stage'
import type { Collider } from './sim/grains'
import { D, MOUTH, MAX_SITES, RIM } from './sim/units'
import { across } from './light'

export type Mode = 'away' | 'over' | 'in' | 'rising' | 'scoop' | 'carry' | 'pour' | 'grab' | 'show' | 'drop'

const HAND = 0.183
const DEEPEST = 0.262
const UP = new THREE.Vector3(0, 1, 0)

export interface Arm {
  mode: Mode
  /** Metres the fingertips are under the rice, negative above it. */
  depth: number
  /** Metres per second along the way in. */
  sink: number
  /** 0..1 how much the hand is being wriggled. */
  stir: number
  /** 0..1 how hard it is pushing against what will not give. */
  strain: number
  /** Metres per second sideways. */
  slideSpeed: number
  slip: number
  broke: number
  /** Where the fingertips are, seen from above. */
  tipX: number
  tipZ: number
  dives: number
  /** Seconds spent in the present mode. */
  since: number
  wrist: THREE.Vector3
  palm: THREE.Vector3
  elbow: THREE.Vector3
  shoulder: THREE.Vector3
  colliders: Collider[]
  lo: THREE.Vector3
  hi: THREE.Vector3
  moving: boolean
  /** True for one frame, when a handful should be buried around the hand. */
  wantFill: false | 'back' | 'cup'
  thing: { depth: number; ready: boolean; touched: boolean }
  open: number
  /** The collider of the forearm, where nothing should come to rest when the palm is up. -1 when it may. */
  slick: number
  enter(): void
  update(dt: number, t: number): void
  sites(into: Float32Array, kind: 'back' | 'cup'): number
}

export function makeArm(st: Stage, p: Pointer, h: Hand, heightAt: (x: number, z: number) => number, carried: () => number, gap: () => number): Arm {
  let raise = 0
  const spot = new THREE.Vector3(0.03, 0, 0.03)
  const aim = new THREE.Vector3()
  const held = new THREE.Vector3(0.03, 0, 0.03)
  const heldV = new THREE.Vector3()
  const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -0.02)
  const pitch = spring(0.42, 2.4, 0.18), yaw = spring(0.2, 2, 0.15), roll = spring(0, 1.7, 0.12)
  const q = new THREE.Quaternion(), qa = new THREE.Quaternion(), wrist = new THREE.Vector3(), back = new THREE.Vector3(), elbow = new THREE.Vector3()
  const shoulder = new THREE.Vector3(), dir = new THREE.Vector3()
  const X = new THREE.Vector3(1, 0, 0), Z = new THREE.Vector3(0, 0, 1)
  const lift = spring(0.09, 1.6, 0.2)
  let vd = 0
  let push = 0
  let crust = 1
  let modeTime = 0
  let entered = false
  let away = 1
  let climb = 0
  // A press can be over before the next frame looks at the button.
  let tap = false
  p.on('down', () => { tap = true })
  let low = 0
  let sunward = 0
  let yielded = 0
  let lag = 0.07
  let pose = ''
  const setPose = (name: string, to: any, s: number) => { if (pose !== name) { pose = name; h.pose(to, s) } }

  const limbs = h.capsules().map((c) => c.finger as string)
  const colliders: Collider[] = []
  const extra: [XRHandJoint, XRHandJoint, number, number][] = [
    // the web of the thumb, and the fingers' own webbing, which the capsules leave open
    ['thumb-metacarpal', 'index-finger-metacarpal', 0.013, 0.013],
    ['thumb-phalanx-proximal', 'index-finger-metacarpal', 0.0085, 0.012],
    ['wrist', 'middle-finger-metacarpal', 0.021, 0.016],
    ['index-finger-phalanx-proximal', 'middle-finger-phalanx-proximal', 0.0115, 0.0115],
    ['middle-finger-phalanx-proximal', 'ring-finger-phalanx-proximal', 0.011, 0.011],
    ['ring-finger-phalanx-proximal', 'pinky-finger-phalanx-proximal', 0.01, 0.009],
  ]
  // Fingers held together leave no gap. They part when the hand lets go.
  const webs: [XRHandJoint, XRHandJoint, number, number][] = [
    ['index-finger-phalanx-intermediate', 'middle-finger-phalanx-intermediate', 0.008, 0.008],
    ['middle-finger-phalanx-intermediate', 'ring-finger-phalanx-intermediate', 0.008, 0.008],
    ['ring-finger-phalanx-intermediate', 'pinky-finger-phalanx-intermediate', 0.0078, 0.0075],
    ['index-finger-phalanx-distal', 'middle-finger-phalanx-distal', 0.007, 0.007],
    ['middle-finger-phalanx-distal', 'ring-finger-phalanx-distal', 0.007, 0.007],
    ['ring-finger-phalanx-distal', 'pinky-finger-phalanx-distal', 0.007, 0.0065],
    ['thumb-phalanx-distal', 'index-finger-phalanx-proximal', 0.007, 0.009],
  ]
  const total = 2 + limbs.length + extra.length + webs.length
  // What can carry a handful: the palm and the fingers, but not the thumb or the arm.
  const carries = [false, ...limbs.map((f) => f !== 'arm' && f !== 'thumb'), false, false, true, true, true, true, ...webs.map((_, i) => i < 6), false]
  for (let i = 0; i < total; i++) colliders.push({ a: new THREE.Vector3(), b: new THREE.Vector3(), ra: 0.01, rb: 0.01, q: new THREE.Quaternion() })

  function gather() {
    const caps = h.capsules()
    let n = 0
    // number 0 is a frame, not a shape: the palm, which handfuls ride on
    const palm = colliders[n++]
    h.joint('middle-finger-metacarpal').getWorldPosition(palm.a); palm.b.copy(palm.a); palm.ra = palm.rb = 0.008
    h.root.getWorldQuaternion(palm.q)
    for (const c of caps) {
      const k = colliders[n++]
      k.a.copy(c.a); k.b.copy(c.b)
      const arm = c.finger === 'arm'
      k.ra = arm ? 0.0245 : c.r; k.rb = arm ? 0.037 : c.r
      h.joint(c.joint as XRHandJoint).getWorldQuaternion(k.q)
    }
    for (const [a, b, ra, rb] of extra) {
      const k = colliders[n++]
      h.joint(a).getWorldPosition(k.a); h.joint(b).getWorldPosition(k.b); k.ra = ra; k.rb = rb; h.joint(a).getWorldQuaternion(k.q)
    }
    api.palm.copy(palm.a)
    const shut = 1 - api.open
    for (const [a, b, ra, rb] of webs) {
      const k = colliders[n++]
      h.joint(a).getWorldPosition(k.a); h.joint(b).getWorldPosition(k.b)
      k.ra = Math.max(0.001, ra * shut); k.rb = Math.max(0.001, rb * shut); h.joint(a).getWorldQuaternion(k.q)
    }
    api.lo.setScalar(9); api.hi.setScalar(-9)
    for (let i = 0; i < colliders.length - 1; i++) for (const v of [colliders[i].a, colliders[i].b]) {
      const c = colliders[i]
      const r = Math.max(c.ra, c.rb) + 0.006
      api.lo.x = Math.min(api.lo.x, v.x - r); api.lo.y = Math.min(api.lo.y, v.y - r); api.lo.z = Math.min(api.lo.z, v.z - r)
      api.hi.x = Math.max(api.hi.x, v.x + r); api.hi.y = Math.max(api.hi.y, v.y + r); api.hi.z = Math.max(api.hi.z, v.z + r)
    }
  }

  const go = (m: Mode) => { api.mode = m; modeTime = 0; if (m === 'in') api.dives++ }

  const CUP: HandPose = { thumb: { out: 24, drop: 30, roll: 46, mcp: 16, ip: 18 }, index: { mcp: 30, pip: 30, dip: 16, spread: -2 }, middle: { mcp: 33, pip: 31, dip: 17, spread: 0 }, ring: { mcp: 38, pip: 32, dip: 18, spread: 2 }, pinky: { mcp: 46, pip: 36, dip: 20, spread: 5 }, cup: 1, wrist: 10 }
  const LOOSE: HandPose = { thumb: { out: 38, drop: 20, roll: 36, mcp: 8, ip: 8 }, index: { mcp: 20, pip: 18, dip: 9, spread: 7 }, middle: { mcp: 22, pip: 19, dip: 9, spread: 1 }, ring: { mcp: 25, pip: 20, dip: 10, spread: -6 }, pinky: { mcp: 28, pip: 22, dip: 12, spread: -13 }, cup: 0.5, wrist: 6 }

  const OFFER: HandPose = { thumb: { out: 40, drop: 16, roll: 34, mcp: 6, ip: 8 }, index: { mcp: 14, pip: 14, dip: 7, spread: 5 }, middle: { mcp: 17, pip: 16, dip: 8, spread: 0 }, ring: { mcp: 21, pip: 19, dip: 9, spread: -3 }, pinky: { mcp: 26, pip: 23, dip: 11, spread: -8 }, cup: 0.7, wrist: 4 }
  const FEEL: HandPose = { thumb: { out: 28, drop: 32, roll: 50, mcp: 18, ip: 20 }, index: { mcp: 24, pip: 34, dip: 18, spread: 0 }, middle: { mcp: 22, pip: 30, dip: 16, spread: 0 }, ring: { mcp: 18, pip: 20, dip: 10, spread: 0 }, pinky: { mcp: 16, pip: 14, dip: 8, spread: 0 }, cup: 0.6, wrist: 4 }
  const FLOAT: HandPose = { thumb: { out: 36, drop: 20, roll: 36, mcp: 10, ip: 12 }, index: { mcp: 12, pip: 16, dip: 8, spread: 4 }, middle: { mcp: 15, pip: 19, dip: 9, spread: 0 }, ring: { mcp: 18, pip: 21, dip: 10, spread: -4 }, pinky: { mcp: 20, pip: 21, dip: 11, spread: -10 }, cup: 0.2, wrist: 14 }
  const api: Arm = {
    mode: 'away', depth: -0.09, sink: 0, stir: 0, strain: 0, slideSpeed: 0, slip: 0, broke: 0, tipX: 0, tipZ: 0, dives: 0, since: 0, wrist, palm: new THREE.Vector3(), elbow, shoulder, colliders,
    lo: new THREE.Vector3(), hi: new THREE.Vector3(), moving: true, wantFill: false, thing: { depth: 0.225, ready: false, touched: false }, open: 0, slick: -1,
    enter() { if (api.mode === 'away') { go('over'); entered = true } },
    update(dt, t) {
      modeTime += dt
      api.since = modeTime
      api.wantFill = false
      away = damp(away, entered ? 0 : 1, 2.6, dt)

      // --- where the visitor points
      p.onPlane(st.camera, plane, aim)
      if (!p.touched && entered) aim.set(0.02 + drift(t * 0.2, 3) * 0.03, 0.02, 0.02 + drift(t * 0.17, 4) * 0.02)
      const deep = clamp(api.depth / DEEPEST)
      const reach = lerp(MOUTH - 0.05, MOUTH - 0.088, smooth(deep, 0, 0.5))
      const shift = 0.012 * deep
      const r = Math.hypot(aim.x, aim.z)
      if (r > reach) { aim.x *= reach / r; aim.z *= reach / r }
      aim.z -= shift
      const buried = clamp((api.depth + 0.005) / 0.06)
      // Rice holds the hand: it follows late, and only as far as it is pulled.
      const pull = lerp(16, 3.2, smooth(buried) * (1 - api.stir * 0.45))
      spot.x = damp(spot.x, aim.x, 22, dt); spot.z = damp(spot.z, aim.z, 22, dt)
      heldV.set(spot.x - held.x, 0, spot.z - held.z)
      const want = heldV.length() * pull
      const most = lerp(3, 0.42, buried)
      const go1 = Math.min(want, most) * dt / Math.max(heldV.length(), 1e-5)
      held.x += heldV.x * go1; held.z += heldV.z * go1
      const slide = Math.min(want, most)
      const wriggle = clamp((p.speed - 0.12) * 1.3) * (buried > 0.05 ? 1 : 0)
      api.stir = damp(api.stir, wriggle, wriggle > api.stir ? 9 : 2.2, dt)

      const ground = heightAt(held.x, held.z) + D * 3.2

      // The palm hangs over one spot and the fingers over others, which may be higher.
      if (api.mode === 'over') raise = clamp(raise + clamp(D * 3.6 - gap(), -0.004, 0.012) * 2.5 * dt, 0, 0.03)

      // --- what the hand is doing
      const m = api.mode, tapped = tap
      tap = false
      if (m === 'over' && (p.down || tapped)) { go('in'); push = 0; crust = 1; vd = 0; lift.set(-api.depth) }
      if (m === 'in') {
        // Once started it goes through the crust, however short the press: a tap is a dip of the fingers.
        if (!p.down && api.depth > 0.012) {
          if (api.thing.touched) { go('grab') }
          else { go('rising'); if (api.depth > 0.05) api.wantFill = 'back' }
        }
      } else if (m === 'rising') {
        if (p.down && modeTime > 0.06) {
          if (api.depth > 0.035) go('scoop')
          else if (api.depth < 0.0) { go('in'); push = 0; crust = 0.6; vd = 0 }
        } else if (api.depth < -0.04) go('over')
      } else if (m === 'carry' && !p.down) go('pour')
      else if (m === 'pour') {
        // A press closes the hand again while there is something to keep, and is a new dive once there is not.
        if (p.down) go(carried() > 900 ? 'carry' : 'over')
        else if ((carried() < 160 && modeTime > 0.7) || modeTime > 9) go('over')
      } else if (m === 'show') { if (p.down && modeTime > 1.6) go('drop') }
      else if (m === 'drop' && modeTime > 1.35) { go('over'); api.thing.touched = false; api.thing.ready = false }

      // --- how deep
      const before = api.depth
      api.broke = damp(api.broke, 0, 5, dt)
      if (api.mode === 'in') {
        push = damp(push, p.down ? 0.35 + p.pressure * 0.75 + Math.min(modeTime, 5) * 0.05 : 0.9, 9, dt)
        const d = Math.max(0, api.depth)
        const easy = 1 - 0.62 * api.stir
        // A thin crust holds for a moment. Past it there is almost nothing, and then more and more.
        const surface = crust * 0.5 * Math.exp(-((d / 0.007) ** 2))
        yielded = damp(yielded, 0, 3.5, dt)
        const grip = drift(t * 2.3, 9) * 0.12 + 0.02
        const body = (0.10 + 6.4 * d ** 1.02 + (d > 0.15 ? (d - 0.15) * 3.2 : 0)) * easy * (1 + grip)
        const spare = push - (api.depth > -0.003 ? surface + body : 0)
        if (api.depth > 0.006 && crust > 0) { crust = 0; api.broke = 1; vd = Math.max(vd, 0.34) }
        const wantV = spare > 0 ? spare * (api.depth < 0 ? 0.9 : 0.66 / (1 + (d / 0.055) ** 1.25)) + 0.003 : 0.0035 * Math.min(1, modeTime * 0.5)
        // The crust stops the hand dead for a tenth of a second. That is what makes the giving way worth having.
        vd = damp(vd, wantV, crust > 0 && api.depth > -0.003 ? 34 : spare > 0 ? 11 : 20, dt)
        api.strain = damp(api.strain, clamp(1 - spare * 4) * clamp(d * 12), 6, dt)
        api.depth = Math.min(api.depth + vd * dt, DEEPEST)
        if (api.thing.ready && api.depth > api.thing.depth) {
          api.depth = api.thing.depth; vd = 0
          if (!api.thing.touched) { api.thing.touched = true; api.slip = 1 }
        }
      } else if (api.mode === 'rising' || api.mode === 'grab') {
        if (api.mode === 'grab' && modeTime >= 0.5 && modeTime - dt < 0.5) api.wantFill = 'back'
        const d = Math.max(0, api.depth)
        const v = -(0.16 + 0.42 * Math.exp(-d * 9)) * smooth(modeTime, api.mode === 'grab' ? 0.55 : 0.02, api.mode === 'grab' ? 1.2 : 0.35)
        vd = damp(vd, v, 7, dt)
        api.depth += vd * dt
        api.strain = damp(api.strain, 0, 5, dt)
        lift.value = -api.depth; lift.velocity = -vd
        if (api.mode === 'grab' && api.depth < -0.09) go('show')
      } else if (api.mode === 'scoop') {
        // Turn the hand over down there, where nobody can see how, and only then bring it up.
        const turned = smooth(modeTime, 0.0, 0.42)
        const target = Math.max(0.12, Math.min(api.depth, 0.16))
        if (modeTime < 0.5) { vd = damp(vd, (target - api.depth) * 7, 10, dt); if (modeTime >= 0.5 - dt) api.wantFill = 'cup' }
        else vd = damp(vd, -0.3 * smooth(modeTime, 0.5, 0.95), 6, dt)
        void turned
        api.depth += vd * dt
        lift.value = -api.depth; lift.velocity = -vd
        if (api.depth < -0.1) go('carry')
      } else {
        const high = api.mode === 'carry' || api.mode === 'pour' ? 0.135 : api.mode === 'show' || api.mode === 'drop' ? 0.19 : 0.032 + Math.min(0.026, slide * 0.045) - 0.009 * smooth(p.still, 0.5, 1.6) + raise
        lift.hz = api.mode === 'over' ? 1.7 : 1.25
        lift.target = high + away * 0.25
        lift.step(dt)
        vd = -lift.velocity
        api.depth = -lift.value
        api.strain = damp(api.strain, 0, 5, dt)
      }
      api.sink = (api.depth - before) / Math.max(dt, 1e-4)
      api.slideSpeed = damp(api.slideSpeed, slide, 14, dt)
      api.slip = damp(api.slip, 0, 6, dt)

      // --- how it is turned
      const palmUp = api.mode === 'scoop' || api.mode === 'carry' || api.mode === 'pour' || api.mode === 'grab' || api.mode === 'show' || api.mode === 'drop'
      api.slick = palmUp ? 1 + limbs.indexOf('arm') : -1
      if (palmUp) {
        const pouring = api.mode === 'pour' ? smooth(modeTime, 0.1, 2.6) : 0
        const showing = api.mode === 'show' ? smooth(modeTime, 0.9, 1.7) : 0
        const tipping = api.mode === 'drop' ? smooth(modeTime, 0.05, 0.6) : 0
        // Down there the wrist stays higher than the palm, or the arm would lie buried to the elbow.
        pitch.target = 0.02 + 0.5 * smooth(api.depth, 0.02, 0.1) + pouring * 0.42 - showing * (0.05 + p.at.y * 0.22) + tipping * 0.75
        yaw.target = 0.5 + showing * 0.1; roll.target = -2.75 + pouring * 0.5 - showing * (0.16 - p.at.x * 0.5) + tipping * 0.35
        if (api.mode === 'pour') { setPose('loose', LOOSE, 0.9); api.open = damp(api.open, 1, 2.4, dt) }
        else if (api.mode === 'drop' || (api.mode === 'show' && modeTime >= 0.8)) { setPose('offer', OFFER, 0.9); api.open = damp(api.open, 1, 3, dt) }
        else if (api.mode === 'grab' || (api.mode === 'show' && modeTime < 0.8)) { setPose('grip', 'grip', 0.5); api.open = damp(api.open, 0, 10, dt) }
        else { setPose('cup', CUP, 0.4); api.open = damp(api.open, 0, 8, dt) }
      } else {
        const near = clamp((api.depth + 0.05) / 0.05)
        pitch.target = api.mode === 'in' || api.mode === 'rising' ? lerp(0.5, lerp(0.86, 1.14, smooth(api.depth, 0, 0.11)), smooth(near)) : 0.3
        yaw.target = (api.mode === 'in' || api.mode === 'rising' ? 0.44 : 0.3) - held.x * 0.9
        roll.target = 0
        api.open = damp(api.open, api.mode === 'over' ? 0.6 : 0.15, 6, dt)
        if (api.thing.touched && api.mode === 'in') setPose('feel', FEEL, 0.5)
        else if (api.mode === 'in' || api.mode === 'rising') setPose('plunge', 'plunge', 0.28)
        else setPose('float', FLOAT, 0.6)
      }
      pitch.hz = roll.hz = palmUp ? 2.2 : 2.6
      pitch.step(dt); yaw.step(dt); roll.step(dt)
      q.setFromAxisAngle(UP, yaw.value)
      q.multiply(qa.setFromAxisAngle(X, -pitch.value + api.strain * drift(t * 9, 5) * 0.012))
      q.multiply(qa.setFromAxisAngle(Z, roll.value))

      // --- the wrist hangs behind the fingertips
      const tipY = ground - api.depth
      api.tipX = held.x; api.tipZ = held.z
      const len = palmUp ? 0.085 : HAND
      back.set(0, 0, len).applyQuaternion(q)
      wrist.set(held.x, tipY, held.z).add(back)
      if (palmUp) { wrist.x += 0.02 }
      // You hold what you have found up to the light.
      const lit = api.mode === 'show' || api.mode === 'drop' ? 1 : 0
      sunward = damp(sunward, lit * clamp(sunward - across(api.palm.x, api.palm.z) * 0.9, -0.16, 0.16), 3, dt)
      wrist.x += sunward
      wrist.x += away * 0.2; wrist.z += away * 0.4
      // Your own shoulder: under your eyes, to the right, and it stays there whatever the hand does. With something in
      // the palm the elbow hangs low at your side.
      low = damp(low, palmUp && api.depth < 0.02 ? 1 : 0, 5, dt)
      shoulder.set(0.21 + held.x * 0.3, 0.31, 0.68)
      dir.copy(shoulder).sub(wrist); dir.y -= low * 0.2
      const flat = Math.hypot(dir.x, dir.z)
      dir.x /= flat; dir.z /= flat; dir.y /= flat
      // The only thing that lifts the forearm is the rim it has to get over.
      const over = wrist.x * dir.x + wrist.z * dir.z, rimAt = MOUTH + RIM * 0.85
      const far = Math.max(0.03, -over + Math.sqrt(Math.max(0, over * over + rimAt * rimAt - wrist.x * wrist.x - wrist.z * wrist.z)))
      const need = (lerp(0.064, 0.082, smooth(far, 0.17, 0.25)) - wrist.y) / far
      climb = damp(climb, clamp(Math.max(0, need - dir.y), 0, 1.6), 14, dt)
      dir.y += climb
      dir.normalize()
      elbow.copy(wrist).addScaledVector(dir, 0.27)
      if (!h.elbow) h.elbow = elbow.clone(); else h.elbow.copy(elbow)
      lag = damp(lag, api.depth > 0 ? 0.035 : 0.06, 8, dt)
      h.place(wrist, q, lag)
      h.life = 1 - 0.7 * clamp(api.depth * 10)
      h.update(dt)
      gather()
      api.moving = true
    },
    sites(into, kind) {
      // Places above upward-facing skin, in the frame of the palm, for grains to ride up on.
      const inv = colliders[0].q.clone().invert()
      const at = new THREE.Vector3(), ba = new THREE.Vector3(), pa = new THREE.Vector3()
      const s = D * 1.0
      let n = 0
      const lo = api.lo, hi = api.hi
      const cup = kind === 'cup'
      const tall = cup ? 0.05 : 0.013
      const from = colliders[0].a
      // A handful is a small heap standing in the hollow of the palm.
      const mid = h.joint('middle-finger-phalanx-proximal').getWorldPosition(new THREE.Vector3()).lerp(from, 0.42)
      const out: number[][] = []
      for (let y = lo.y, row = 0; y < hi.y + tall; y += s * 0.82, row++) for (let z = lo.z, col = 0; z < hi.z; z += s * 0.87, col++) for (let x = lo.x + ((row + col) & 1) * s * 0.5; x < hi.x; x += s) {
        if (cup && y > mid.y + 0.047 - 0.62 * Math.hypot(x - mid.x, z - mid.z)) continue
        if (y > heightAt(x, z)) continue
        let best = 9, under = false
        for (let i = 1; i < colliders.length - 1; i++) {
          const c = colliders[i]
          at.set(x, y, z)
          ba.subVectors(c.b, c.a); pa.subVectors(at, c.a)
          const u = clamp(pa.dot(ba) / Math.max(ba.lengthSq(), 1e-9))
          const r = lerp(c.ra, c.rb, u)
          const dx = pa.x - ba.x * u, dy = pa.y - ba.y * u, dz = pa.z - ba.z * u
          const gap = Math.sqrt(dx * dx + dy * dy + dz * dz) - r
          if (gap < best) best = gap
          if (best < D * 0.45) break
          // straight above this limb
          const side = Math.hypot(dx, dz)
          if ((!cup || carries[i]) && dy > 0 && side < r * (cup ? 1.15 : 0.9) && dy - r < tall * (cup ? 1 : 1 - side / (r * 1.6))) under = true
        }
        if (under && best >= D * 0.45) out.push([x, y, z])
      }
      // Lowest first, so a shortage takes grains off the top of the heap.
      out.sort((a, b) => a[1] - b[1])
      for (const o of out) {
        if (n >= MAX_SITES) break
        // Off the lattice a little, or the ones that end up on a finger lie there like a comb.
        at.set(o[0] + (Math.random() - 0.5) * s * 0.5, o[1], o[2] + (Math.random() - 0.5) * s * 0.5).sub(from).applyQuaternion(inv)
        into[n * 4] = at.x; into[n * 4 + 1] = at.y; into[n * 4 + 2] = at.z; into[n * 4 + 3] = 0
        n++
      }
      return n
    },
  }
  return api
}
