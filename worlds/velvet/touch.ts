import * as THREE from 'three/webgpu'
import { hand, type Hand } from '@core/hand'
import { clamp, damp, smooth, spring } from '@core/feel'
import type { Pointer } from '@core/pointer'
import type { Stage } from '@core/stage'
import { arm } from './arm'
import type { Pillow } from './crochet'
import { doodle } from './leaf'
import type { Nap } from './nap'
import type { Frame, Hit, Sheet, sofa } from './sofa'

export type Mode = 'pad' | 'palm' | 'nail'
type Couch = ReturnType<typeof sofa>

const frame = (): Frame => ({ p: new THREE.Vector3(), n: new THREE.Vector3(), s: new THREE.Vector3(), t: new THREE.Vector3() })

/** The hand on the cloth: where it presses, how hard, with what, and the trail it leaves. */
export async function touching(st: Stage, p: Pointer, couch: Couch, pile: Nap, pillow: Pillow) {
  const h: Hand = await hand({ side: 'right', skin: 'brown', sleeve: 'sweater', sleeveColor: '#230c10' })
  st.scene.add(h.root)
  const limb = arm(h, st.camera)
  h.pose(POINT, 0)

  const want = {} as Hit; want.point = new THREE.Vector3()
  const under = {} as Hit; under.point = new THREE.Vector3()
  const goal = new THREE.Vector3(-0.3, 0.52, 0), normal = new THREE.Vector3(0, 1, 0), tip = new THREE.Vector3(), dir = new THREE.Vector3()
  const below = new THREE.Raycaster()
  /** Where the hand is on the crochet, when it is. */
  const wool = new THREE.Vector3(), woolN = new THREE.Vector3(), was = new THREE.Vector3()
  const f = frame()
  const weight = spring(0, 6.5, 0.12)
  const lift = spring(0.05, 3.2, 0.1)
  /** The spot on the cloth the finger is over, with the weight of an arm behind it. The hand is told to be exactly here. */
  const spot = new THREE.Vector3(), spotV = new THREE.Vector3(), home = new THREE.Vector3(), ahead = new THREE.Vector3()
  let out = 0, palmed = 0, placed = false, arriving = false, downX = 0, downY = 0

  let mode: Mode = 'pad'
  let sheet: Sheet | null = null
  // the last two places it was, so that a fast curve is drawn as a curve
  let s0 = 0, t0 = 0, s1 = 0, t1 = 0, seen = 0
  let still = 0, moved = 0, lain = 0, tapped = -9, landed = false
  let speed = 0, grain = 0, press = 0, away = 0, onWool = false, decided = false, patting = false, turning = 0
  let posed: unknown = POINT

  const touch = {
    hand: h, get mode() { return mode },
    /** Everything the sound needs, from the same numbers that move the pile. */
    on: false, speed: 0, grain: 0, press: 0, weight: 0, point: new THREE.Vector3(), landed: 0, pressed: 0, lifted: 0, wasPalm: false, strokes: 0,
    /** Seconds since the hand last did anything. */
    idle: 99,
    /** False until you have sat down. */
    awake: false,
  }

  // One hand, one finger: a second one resting on the glass would drag the first about.
  for (const n of ['pointerdown', 'pointermove', 'pointerup', 'pointercancel'] as const) addEventListener(n, (e: PointerEvent) => { if (!e.isPrimary) e.stopPropagation() }, true)
  function put(as: Mode) {
    mode = as
    still = 0; moved = 0; seen = 0; landed = false; palmed = 0; fresh = true; decided = false
    touch.landed++
  }
  function raise() { touch.lifted++; touch.wasPalm = mode === 'palm'; palmed = 0; upAt = st.time }
  p.on('down', () => {
    downX = p.raw.x; downY = p.raw.y
    put(p.keys.has('ShiftLeft') || p.keys.has('ShiftRight') || p.type === 'pen' || st.time - tapped < 0.42 ? 'nail' : 'pad')
  })
  p.on('up', raise)

  // ---------- nobody at the pointer
  // Left alone on an untouched seat, the hand starts on a leaf. The first move is yours again, and it never does it twice.
  let alone = 0, own: ReturnType<typeof doodle> | null = null, ownDown = false, meddled = false
  function idly(dt: number) {
    alone = touch.awake && p.still > 0.1 ? alone + dt : 0
    if (!own && !meddled && alone > 9 && !touch.strokes && !pile.count) { own = doodle(); meddled = true }
    if (!own) return
    const now = alone ? own.step(dt).down : false
    if (now && !ownDown) put('pad'); else if (!now && ownDown) raise()
    ownDown = now
    if (!alone || own.at.done) own = null
  }

  // ---------- the way still to go
  // A thumb is quicker than an arm. The hand sets off when the thumb lands, and draws what the thumb did once it is there.
  const LONG = 256, way = new Float32Array(LONG * 3), begins = new Uint8Array(LONG), aim = new THREE.Vector3(), next = new THREE.Vector3(), last = new THREE.Vector3()
  let read = 0, write = 0, fresh = false, live = true, upAt = -9
  function follow(dt: number, hit: boolean, down: boolean) {
    // The cloth slides by under a thumb held still while you are sitting down, and that is not a stroke.
    // The eye of the pointer trails the thumb a little, so it still has some of the stroke to give after the thumb is gone
    if (touch.awake && hit && (down || (p.type === 'touch' && st.time - upAt < 0.1 && read < write)) && write - read < LONG && (fresh || ((own || p.speed > 0.006) && goal.distanceTo(last) > 0.0003))) {
      const i = write++ % LONG
      goal.toArray(way, i * 3); begins[i] = fresh ? 1 : 0; fresh = false
    }
    const quick = goal.distanceTo(last); last.copy(goal)
    if (live) { if (read < write && begins[(write - 1) % LONG]) { live = false; arriving = true; read = write - 1 } else { read = write; aim.copy(goal); return } }
    if (read === write) { live = true; aim.copy(goal); return }
    if (begins[read % LONG]) arriving = true
    if (arriving) {
      aim.fromArray(way, (read % LONG) * 3)
      if (spot.distanceTo(aim) > 0.007) return
      arriving = false; begins[read % LONG] = 0
    }
    let left = 0
    next.copy(aim)
    for (let i = read; i < write && !begins[i % LONG]; i++) { const k = (i % LONG) * 3, d = Math.hypot(way[k] - next.x, way[k + 1] - next.y, way[k + 2] - next.z); left += d; next.fromArray(way, k) }
    let go = quick + dt * Math.max(0.7, left * 11)
    while (read < write && !begins[read % LONG]) {
      next.fromArray(way, (read % LONG) * 3)
      const d = aim.distanceTo(next)
      if (d > go) { aim.lerp(next, go / d); break }
      aim.copy(next); go -= d; read++
    }
  }
  p.on('tap', () => { tapped = st.time })

  function mark(s: Sheet, as: number, at: number, bs: number, bt: number, k: number, keep = true) {
    if (mode === 'palm') {
      f.n.set(0, 0, 0); s.frame(bs, bt, f)
      // fingers point where the arm sends them
      dir.set(0, 0, -1).applyQuaternion(h.root.quaternion)
      const head = Math.atan2(-dir.dot(f.s), dir.dot(f.t))
      pile.stroke(s, as, at, bs, bt, 1, 0.72 * k, 0.55, 'palm', head, keep)
    } else if (mode === 'nail') pile.stroke(s, as, at, bs, bt, 0.00125 * (0.7 + 0.3 * k), 0.97 * k, 0.72, 'nail', 0, keep)
    else {
      // a finger that hurries skims: a little narrower, and it misses some of the pile
      const quick = smooth(speed, 0.35, 1.5)
      pile.stroke(s, as, at, bs, bt, (0.0052 + 0.0027 * Math.sqrt(k)) * (1 - quick * 0.16), (0.97 - quick * 0.2) * smooth(k, 0.05, 0.6), 0.63 - quick * 0.06, 'pad', 0, keep)
    }
  }

  st.tick((dt) => {
    // ---------- where the visitor points
    idly(dt)
    const ray = p.ray(st.camera), down = p.down || ownDown, moving = own || p.speed > 0.006
    let hit = couch.pick(ray, want)
    if (own) { hit = want; want.sheet = couch.sheets[0]; want.s = own.at.s; want.t = own.at.t; want.distance = 0 }
    const knit = pillow.pick(ray, wool, woolN) < (hit ? hit.distance : Infinity)
    if (knit) {
      goal.copy(wool).addScaledVector(woolN, 0.003); normal.lerp(woolN, 1 - Math.exp(-dt * 14)).normalize()
      away = damp(away, 0, 14, dt)
    } else if (hit) {
      hit.sheet.frame(hit.s, hit.t, f)
      goal.copy(f.p); normal.lerp(f.n, 1 - Math.exp(-dt * 22)).normalize()
      away = damp(away, 0, 14, dt)
    } else {
      // off the cloth the hand just waits in the air above where it left
      dir.copy(ray.ray.direction).multiplyScalar(Math.min(1.25, goal.distanceTo(st.camera.position))).add(st.camera.position)
      dir.y = Math.max(dir.y, 0.5)
      goal.lerp(dir, 1 - Math.exp(-dt * 7)); normal.lerp(UP, 1 - Math.exp(-dt * 6)).normalize()
      away = damp(away, 1, 5, dt)
    }
    // nobody pats a cushion with one finger
    if (down && !decided) { decided = true; patting = knit; if (knit) mode = 'palm' }
    // and off the cushion, on the velvet, it is a finger again: it takes the hand a moment to turn
    turning = Math.max(0, turning - dt)
    if (patting && !knit && hit && mode === 'palm') { mode = 'pad'; patting = false; still = 0; moved = 1; seen = 0; turning = 0.34 }
    follow(dt, knit || !!hit, down)
    const pressing = touch.awake && ((down && (knit || !!hit)) || read < write)
    weight.target = pressing ? 1 : 0
    weight.hz = pressing ? 6.5 : 5
    if (pressing && weight.value < 0.3) weight.value = 0.3
    const w = clamp(weight.step(dt), 0, 1.15)

    if (pressing && p.down) {
      still = p.speed < 0.045 ? still + dt : 0
      moved = Math.max(moved, Math.hypot(p.raw.x - downX, p.raw.y - downY))
      if (mode === 'pad' && still > 0.6 && moved < 0.05) {
        mode = 'palm'; landed = false; seen = 0
      }
    } else if (w < 0.05 && !pressing && mode !== 'pad' && !down) mode = 'pad'
    const flat = mode === 'palm' || (knit && !down && !pressing), pose = flat ? PALM : mode === 'nail' ? NAIL : POINT
    if (pose !== posed) { h.pose(pose, flat ? 0.3 : down ? 0.12 : 0.5); posed = pose; if (flat) palmed = 0 }

    // ---------- the hand
    const resist = grain < 0 ? -grain : 0
    lift.target = pressing ? 0 : 0.016 + away * 0.05
    const hover = Math.max(0, lift.step(dt))
    const deep = onWool ? (mode === 'palm' ? 0.02 : 0.016) : mode === 'palm' ? 0.013 : mode === 'nail' ? 0.0012 : 0.0062 + 0.004 * smooth(p.held, 0.1, 1.2)
    press = damp(press, w * deep * (1 - 0.45 * smooth(speed, 0.2, 1.4)), flat ? 9 : 24, dt)
    // with nothing to do the hand goes back to your lap, out of the way of looking
    const busy = touch.awake && (down || !!own || touch.idle < 5)
    out = damp(out, busy ? 1 : 0, busy ? 60 : 2, dt)
    st.camera.getWorldDirection(ahead); ahead.y = 0; ahead.normalize()
    home.copy(st.camera.position).addScaledVector(ahead, 0.2); home.x -= ahead.z * 0.15; home.z += ahead.x * 0.15; home.y -= 0.56
    if (!placed) { spot.copy(home); placed = true }
    limb.bend(dt)
    const lag = pressing ? 0.021 + resist * 0.016 + Math.min(0.05, spot.distanceTo(aim) * 0.12) : busy ? 0.05 : 0.3
    swing(spot, spotV, busy ? aim : home, 2 / lag, dt)
    h.root.visible = busy || spot.distanceTo(home) > 0.03
    tip.copy(spot).addScaledVector(normal, hover - press)
    if (flat) {
      // the fingers stay where the fingertip was; the palm comes down behind them
      dir.set(0, 0, -1).applyQuaternion(h.root.quaternion); dir.addScaledVector(normal, -dir.dot(normal)).normalize()
      tip.addScaledVector(dir, -0.055)
    }
    palmed += dt
    reach.tip = flat ? 'palm' : 'index'
    // changing what touches takes the hand a moment; after that it is simply where it is
    reach.lag = flat ? 0.07 - 0.05 * smooth(palmed, 0.1, 0.5) : palmed < 0.35 && !pressing ? 0.05 : 0.004 + 0.05 * smooth(turning, 0, 0.34)
    reach.pitch = mode === 'nail' ? 14 : flat ? 0 : TILT.pad
    // pushed fast and straight away from the arm, the hand would turn round to follow itself
    h.life = 1 / (1 + spotV.length() * 2.4)
    h.reach(tip, normal, reach)
    h.update(dt)
    limb.follow()

    // ---------- what it does to the cloth, taken from where the finger really is
    if (flat) h.tip('palm', tip); else tip.copy(spot)
    below.ray.origin.copy(tip).addScaledVector(normal, 0.05)
    below.ray.direction.copy(normal).negate()
    const close = w > 0.06 && hover < 0.012
    let c = close ? couch.pick(below, under) : null
    onWool = pillow.pick(below, wool, woolN) < (flat ? 0.08 : 0.065)
    const held = onWool && close && !arriving
    pillow.step(dt, held ? w : 0, tip)
    if (onWool) c = null
    // nothing is drawn on the way down
    if (arriving || turning > 0.16) c = null
    if (c && Math.abs(c.distance - 0.05) > (mode === 'palm' ? 0.022 : 0.009)) c = null
    touch.on = !!c || held
    if (c) {
      if (c.sheet !== sheet) { sheet = c.sheet; seen = 0 }
      if (!seen) {
        s0 = s1 = c.s; t0 = t1 = c.t; seen = 1
        if (mode === 'palm' && !landed) {
          landed = true; touch.pressed++
          c.sheet.frame(c.s, c.t, f); dir.set(0, 0, -1).applyQuaternion(h.root.quaternion)
          pile.stroke(c.sheet, c.s, c.t, c.s + 1e-5, c.t, 1, 0.5, 0.5, 'print', Math.atan2(-dir.dot(f.s), dir.dot(f.t)))
        }
      }
      const ds = c.s - s1, dt1 = c.t - t1, step = Math.hypot(ds, dt1)
      if (step > (mode === 'palm' ? 0.0012 : 0.0005)) {
        const v = step / Math.max(dt, 1e-3)
        speed = damp(speed, v, 24, dt)
        grain = damp(grain, pile.grainAt(c.sheet, c.s, c.t, ds, dt1), 26, dt)
        // from the middle of the last step to the middle of this one, bending through the point between
        const ax = (s0 + s1) / 2, ay = (t0 + t1) / 2, bx = (s1 + c.s) / 2, by = (t1 + c.t) / 2
        const n = clamp(Math.ceil(step / 0.006), 1, 12)
        let px = ax, py = ay
        for (let i = 1; i <= n; i++) {
          const k = i / n, a = (1 - k) * (1 - k), b = 2 * k * (1 - k), e = k * k
          const qx = a * ax + b * s1 + e * bx, qy = a * ay + b * t1 + e * by
          // a finger held still is still, even if your head moves
          if (moving || !live) mark(c.sheet, px, py, qx, qy, w, !own)
          px = qx; py = qy
        }
        // the curve is always half a step behind; this last bit reaches the finger, and the next curve covers it
        if ((moving || !live) && mode !== 'palm') mark(c.sheet, bx, by, c.s, c.t, w, false)
        s0 = s1; t0 = t1; s1 = c.s; t1 = c.t
        touch.strokes++
      } else { speed = damp(speed, 0, 16, dt); grain = damp(grain, 0, 8, dt) }
      if (mode === 'palm') {
        pile.dentAt(c.sheet, c.s, c.t, 0.044, press)
        c.sheet.frame(c.s, c.t, f); dir.set(0, 0, -1).applyQuaternion(h.root.quaternion)
        const a = dir.dot(f.s), b = dir.dot(f.t)
        lain = speed < 0.12 ? lain + dt : 0
        if (lain > 0.12) pile.lay(c.sheet, c.s, c.t, 0.0058 * smooth(lain, 0, 1.4), Math.atan2(-a, b))
        pile.dentAt(c.sheet, c.s + a * 0.085, c.t + b * 0.085, 0.034, press * 0.75)
      } else pile.dentAt(c.sheet, c.s, c.t, 0.0165, press)
      touch.point.copy(tip)
    } else {
      seen = 0
      // wool on a fingertip: always a little against you
      speed = damp(speed, held ? spot.distanceTo(was) / Math.max(dt, 1e-3) : 0, 14, dt); grain = damp(grain, held ? -0.35 : 0, 8, dt)
      if (held) touch.point.copy(tip)
    }
    was.copy(spot)

    touch.speed = speed; touch.grain = grain; touch.press = press; touch.weight = touch.on ? w : 0
    touch.idle = touch.awake && ((p.touched && p.still < 0.1) || pressing) ? 0 : touch.idle + dt
  }, 91)
  return touch
}

/** A critically damped step: no overshoot, whatever dt is. */
function swing(x: THREE.Vector3, v: THREE.Vector3, to: THREE.Vector3, w: number, dt: number) {
  const e = Math.exp(-w * dt)
  for (const k of AXES) { const d = x[k] - to[k], t = (v[k] + w * d) * dt; v[k] = (v[k] - w * t) * e; x[k] = to[k] + (d + t) * e }
}
const AXES = ['x', 'y', 'z'] as const
const reach = { tip: 'index' as 'index' | 'palm', lag: 0.05, pitch: 0 }
const UP = new THREE.Vector3(0, 1, 0)
/** A finger that means it, a little bent, with the thumb along the side of the next one. */
export const TILT = { pad: 11 }
export const POINT = { thumb: { out: 28, drop: 16, roll: 57, mcp: 5, ip: 9 }, index: { mcp: 18, pip: 16, dip: 0, spread: 1 }, middle: { mcp: 40, pip: 60, dip: 32, spread: 0 }, ring: { mcp: 52, pip: 76, dip: 40, spread: -4 }, pinky: { mcp: 62, pip: 76, dip: 42, spread: -8 }, cup: 0.35, wrist: 6 }
const PALM = { thumb: { out: 38, drop: 8, roll: 26, mcp: 4, ip: 2 }, index: { mcp: -1, pip: 3, dip: 2, spread: 4 }, middle: { mcp: -1, pip: 3, dip: 2, spread: 0 }, ring: { mcp: -1, pip: 4, dip: 2, spread: -4 }, pinky: { mcp: -1, pip: 5, dip: 2, spread: -9 }, cup: 0.05, wrist: 0 }
const NAIL = { thumb: { out: 26, drop: 36, roll: 56, mcp: 26, ip: 34 }, index: { mcp: 26, pip: 34, dip: 24, spread: 1 }, middle: { mcp: 54, pip: 78, dip: 42 }, ring: { mcp: 62, pip: 84, dip: 46 }, pinky: { mcp: 62, pip: 78, dip: 44 }, cup: 0.5, wrist: 10 }
