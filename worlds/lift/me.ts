import * as THREE from 'three/webgpu'
import { hand, type Hand, type PoseName, type SkinTone, type Sleeve } from '@core/hand'
import { clamp, damp, drift, smooth, spring } from '@core/feel'
import type { PersonId } from '@core/people'
import type { Pointer } from '@core/pointer'
import { reducedMotion, type Stage } from '@core/stage'
import { CAR, EYE, PANEL } from './car.ts'
import type { Body, World } from './folk.ts'
import { phone } from './kit.ts'
import { LAYER, layer } from './mirror.ts'
import { clasp, GRIP, tinted, wrist } from './own.ts'
import { SCREEN, type Button } from './panel.ts'
import { steel } from './steel.ts'

export interface Regard { kind: 'who' | 'numbers' | 'certificate' | 'button' | 'doorway' | 'floor' | 'self' | 'nothing'; id: string; via: 0 | 1; button: Button | null; for: number }

const FOV = 44
/** How quickly a head comes round after the eyes, turns a second. */
const HEAD = 1.45
/** And while there are buttons under the pointer: a view that follows it would carry them off. */
const CALM = 0.35
/** From the eye to a finger at full stretch. */
const ARM = 0.78
/** The nearest an eye comes to the middle of another head. */
const ROOM = 0.36
const calm = reducedMotion ? 0.3 : 1
const ray = new THREE.Vector3(), o = new THREE.Vector3(), h = new THREE.Vector3(), r = new THREE.Vector3(), d = new THREE.Vector3(), t = new THREE.Vector3()

/**
 * You: a head on a body that goes where the etiquette puts it. The pointer is where you look, so it is also what
 * everyone else sees you looking at.
 */
export function me(st: Stage, p: Pointer) {
  const cam = st.camera
  const yaw = spring(0, HEAD, 0.02), pitch = spring(0.03, HEAD, 0.02)
  const dip = spring(0, 1.7, 0.62)
  const lean = spring(0, 1.1, 0.12), fwd = spring(0, 1.5, 0.05)
  const fov = spring(FOV, 0.55)
  const roll = spring(0, 0.9, 0.1)
  const rest = spring(0, 0.5)
  let heading = Math.PI
  let bob = 0
  /** what the pointer asks for and does not get, because the body has just turned round under it */
  let carry = 0
  const eye = new THREE.Vector3(0, EYE, -1.5)
  const dir = new THREE.Vector3(0, 0, -1)
  const hit = new THREE.Vector3()
  const regard: Regard = { kind: 'nothing', id: '', via: 0, button: null, for: 0 }
  // somebody's eyes, found: the head settles on them whatever the hand was doing
  /** a hand's breadth to one side, when the join in the doors would run down the face you are looking at */
  const aside = spring(0, 1.3, 0)
  /** what the hand is going for stays where it was in the picture, however far the feet have to go to get there */
  const aim = spring(0, 1.8, 0), spot = new THREE.Vector3()
  let spotX = 0, spotY = 0, aimBy = 1
  let onButton: Button | null = null, onButtonAt = -9
  let around = 0
  const pull = spring(0, 1.5, 0)
  const face = new THREE.Vector3()
  let locked = false, lockMoved = 0, lockFor = 0, facing: Body | null = null, facingVia: 0 | 1 = 1

  // a thumb takes hold of the picture and drags it, and keeps what it has turned to; a mouse points
  /** whoever there is to look at while you walk in */
  let host: Body | null = null
  const thumb = { yaw: 0, pitch: 0.066, x: 0, y: 0, down: false }

  let right: Hand | null = null
  let task: { at: THREE.Vector3; live: THREE.Vector3 | null; normal: THREE.Vector3; since: number; until: number; touch: () => void; done: boolean; pose: 'point' | 'flat'; press: number } | null = null
  let handUp = 0, atPanel = false
  const slab = phone()
  slab.root.visible = false
  let phoneOut = false
  const phoneUp = spring(0, 1.3, 0.1)
  /** Asking for a pose again starts it again, so it is asked for once. */
  let posed = ''
  const shape = (n: PoseName | 'phone', seconds: number) => { if (right && posed !== n) { posed = n; right.pose(n === 'phone' ? GRIP.pose : n, seconds) } }

  const api = {
    eye, dir, regard, hit,
    /** how much lower the view sits while you stand on a floor */
    tip: 0,
    get yaw() { return cam.rotation.y },
    /** The button under the pointer, or the one it slid off a moment ago: the view is often still on its way when the hand decides. */
    get button() { return regard.button ?? (p.type === 'mouse' && !locked && st.time - onButtonAt < 0.28 ? onButton : null) },
    get phone() { return phoneOut },
    set phone(v: boolean) { phoneOut = v; if (p.type !== 'mouse') thumb.pitch = v ? -0.44 : 0.04 },
    get busy() { return !!task },
    /** 1 or -1 when somebody is looking as far round to one side as a neck goes. */
    get edge() { const x = p.type === 'mouse' ? (p.touched ? -p.at.x * st.steer / 0.93 : 0) : p.down ? thumb.yaw / 1.12 : 0; return Math.abs(x) >= 1 ? Math.sign(x) : 0 },
    /** The body has turned: whatever way the pointer leans, that is straight ahead until it has come back to the middle. */
    centre() { if (p.type === 'mouse') carry = 9; else thumb.yaw = 0 },
    async load(id: PersonId, as?: { skin?: SkinTone; sleeve?: Sleeve }) {
      const own = wrist(id)
      right = await hand({ side: 'right', ...own, ...as })
      if (!as?.skin) tinted(right, own.tint, own.gloss)
      layer(right.root, LAYER.direct)
      right.root.traverse((x) => { x.castShadow = false })
      right.root.visible = false
      st.scene.add(right.root)
      layer(slab.root, LAYER.direct)
      st.scene.add(slab.root)
    },
    /** Reach out and touch something in the world; `touch` runs when the finger gets there. */
    reach(at: THREE.Vector3, normal: THREE.Vector3, pose: 'point' | 'flat', touch: () => void, seconds = 0.5, moves = false, unasked = false) {
      task = { at: at.clone(), live: moves ? at : null, normal: normal.clone(), since: st.time, until: st.time + 4, touch, done: false, pose, press: seconds }
      const finger = pose === 'point' && p.touched && !unasked
      spot.copy(at)
      spotX = finger ? clamp(p.at.x, -0.7, 0.7) : 0
      spotY = finger ? clamp(p.at.y, -0.6, 0.6) : 0
      aimBy = finger ? 1 : pose === 'flat' ? 0.72 : 0.5
      if (right) { right.root.visible = true; posed = ''; shape(pose, 0.22); if (handUp < 0.05) { api.rest(); right.snap() } }
    },
    let() { if (task) task.until = Math.min(task.until, st.time + 0.15) },
    stay() { if (task) task.until = st.time + 0.5 },
    shift(way: number) { lean.kick(way * 0.34); roll.kick(way * 0.05) },
    nod(v: number) { pitch.kick(v) },
    /** At your side, palm down, whatever it held before. */
    rest() { if (right) { right.release(); right.root.position.set(0.22, -0.42, -0.2).applyQuaternion(cam.quaternion).add(cam.position); right.root.quaternion.copy(cam.quaternion) } },

    update(dt: number, w: World, body: Body, all: readonly Body[], buttons: readonly Button[]) {
      const now = w.now
      // ---------- body to head ----------
      let dh = body.heading - heading
      dh = Math.atan2(Math.sin(dh), Math.cos(dh))
      heading += dh * (1 - Math.exp(-dt * 5.5))
      const going = body.v.length()
      bob += going * dt * 4.6
      dip.target = -w.a * 0.0125 * calm * (body.inside ? 1 : 0)
      dip.step(dt)
      lean.target = (p.keys.has('KeyD') || p.keys.has('ArrowRight') ? 0.07 : 0) - (p.keys.has('KeyA') || p.keys.has('ArrowLeft') ? 0.07 : 0)
      lean.step(dt)
      roll.target = -lean.value * 0.24 + clamp(-body.v.x * Math.cos(heading) * 0.012, -0.02, 0.02)
      roll.step(dt)

      // ---------- where the pointer sends the eyes ----------
      const own = p.type === 'mouse' ? st.steer : 1
      const px = p.touched ? p.at.x * own : 0, py = p.touched ? p.at.y * own : 0
      // gently in the middle, so that going to a thing brings it nearer instead of throwing it past; far at the edges
      let wantYaw = -px * (0.45 + 0.67 * Math.abs(px) ** 3), wantPitch = 0.066 + py * (py > 0 ? 0.3 + 0.16 * py ** 3 : 0.34 - 0.44 * py ** 3)
      const touch = p.type !== 'mouse'
      if (touch) {
        if (p.down && thumb.down && !locked) {
          const up = (cam.fov * Math.PI) / 360
          thumb.yaw = clamp(thumb.yaw + (p.at.x - thumb.x) * Math.atan(Math.tan(up) * cam.aspect) * 1.5, -1.15, 1.15)
          thumb.pitch = clamp(thumb.pitch - (p.at.y - thumb.y) * up * 1.25, -0.8, 0.5)
        }
        thumb.down = p.down
        thumb.x = p.at.x; thumb.y = p.at.y
        wantYaw = thumb.yaw; wantPitch = thumb.pitch
      } else if (carry) { carry = Math.min(Math.abs(wantYaw), carry); wantYaw -= Math.sign(wantYaw) * carry }
      yaw.hz = pitch.hz = touch ? (p.down ? 2.6 : HEAD) : atPanel ? CALM : HEAD
      if (!touch && phoneOut && py < 0.55) wantPitch = Math.min(wantPitch, -0.42 + py * 0.16)
      // from a corner, straight ahead is a wall: you stand square and look across, towards the middle of the doors
      // and on the way in the back of the car is a wall too: you look at whoever is standing there, as one does
      host = Math.cos(body.heading) < -0.4 && body.rider.s === 1 && w.open > 0.3 ? greet(host, body, all) : null
      // somebody you have held the door for is thanking you
      for (const b of all) if (b.glad > 0 && b.look.kind === 'who' && b.look.id === body.id && !b.look.via && Math.abs(wrap(Math.atan2(eye.x - b.head.x, eye.z - b.head.z) - heading)) < 1.1) host = b
      // and once the doors are shut they find you in the steel: the picture drifts their way, so that you find them too
      let thanks: Body | null = null
      for (const b of all) if (b.glad > 0.9 && b.look.kind === 'who' && b.look.id === body.id && b.look.via && body.settled) thanks = b
      rest.hz = host || thanks ? 0.8 : 0.5
      rest.target = host ? wrap(Math.atan2(eye.x - host.head.x, eye.z - host.head.z) - heading) * 0.72 : thanks ? wrap(Math.atan2(eye.x - thanks.head.x, eye.z + thanks.head.z - 2 * CAR.doorZ) - heading) : body.inside && body.settled ? wrap(Math.atan2(eye.x - 0.04, eye.z + 0.1) * 0.82 - heading) : 0
      rest.step(dt)
      yaw.target = wantYaw + rest.value
      pitch.target = wantPitch - (body.about ? api.tip : 0)
      yaw.step(dt)
      pitch.step(dt)
      const s = calm
      pull.hz = locked ? 1.5 : 0.62
      pull.target = locked ? (reducedMotion ? 0.35 : 1) : 0
      pull.step(dt)
      aside.hz = locked ? 1.3 : 0.55
      aside.target = locked ? around : 0
      aside.step(dt)
      if (facing) { t.copy(facing.head); t.y -= 0.045; if (facingVia) t.z = 2 * CAR.doorZ - t.z; if (locked || pull.value > 0.5) face.lerp(t, 1 - Math.exp(-dt * 9)) }
      if (task?.live) { task.at.copy(task.live); spot.copy(task.live) }
      const holds = !!task && task.pose === 'flat'
      aim.hz = task && !task.done ? (holds ? 1.1 : 1.8) : 0.45
      aim.target = !task || task.done && !holds ? 0 : holds && host ? 0.15 : task.done ? 0.42 : aimBy
      aim.step(dt)
      let y = yaw.value + drift(st.time * 0.19, 5) * 0.006 * s
      let x = pitch.value + drift(st.time * 0.23, 3) * 0.0045 * s + dip.velocity * 0.05 + Math.sin(bob * 2) * 0.004 * Math.min(1, going)
      if (aim.value > 1e-3) {
        const k = clamp(aim.value), up = Math.tan((cam.fov * Math.PI) / 360)
        d.subVectors(spot, eye)
        y += wrap(Math.atan2(-d.x, -d.z) + Math.atan(spotX * up * cam.aspect) - heading - y) * k
        x += (Math.atan2(d.y, Math.hypot(d.x, d.z)) - Math.atan(spotY * up) - x) * k
      }
      // where that face is, from here
      d.subVectors(face, eye)
      const g = facing ? smooth(clamp(pull.value)) : 0
      const fy = y + wrap(Math.atan2(-d.x, -d.z) - heading - y) * g, fx = x + (Math.atan2(d.y, Math.hypot(d.x, d.z)) - x) * g
      cam.rotation.set(clamp(fx, -1.15, 0.8), heading + fy, (roll.value + drift(st.time * 0.17, 7) * 0.003 * s) * (1 - g * 0.7), 'YXZ')

      const breath = Math.sin(st.time * 1.45) * 0.0016 * s
      fwd.target = task && !task.done ? 1 : 0
      fwd.step(dt)
      const nose = 0.085 + Math.max(0, -x) * 0.05
      const sn = Math.sin(heading), cs = Math.cos(heading)
      const side = lean.value + drift(st.time * 0.31, 1) * 0.004 * s
      eye.set(
        body.at.x - sn * nose + cs * side + Math.sin(bob) * 0.012 * Math.min(1, going),
        body.root.position.y * 0 + EYE + dip.value + breath - Math.abs(lean.value) * 0.09 - Math.abs(Math.sin(bob)) * 0.022 * Math.min(1, going) - fwd.value * 0.05,
        body.at.y - cs * nose - sn * side,
      )
      // leaning in to reach: the shoulder goes, the head follows, the feet stay
      if (task) { t.subVectors(task.at, eye); t.y = 0; const reach = Math.max(0, t.length() - 0.56); t.setLength(Math.min(0.42, reach) * smooth(fwd.value)); eye.add(t) }
      // however close it gets in here, nobody's eyes go inside anybody else
      for (const b of all) {
        if (b === body || !b.ready || !b.root.visible) continue
        const ex = eye.x - b.head.x, ez = eye.z - b.head.z, e = Math.hypot(ex, ez)
        if (e < ROOM && e > 1e-4) { eye.x += (ex / e) * (ROOM - e); eye.z += (ez / e) * (ROOM - e) }
      }
      eye.x += aside.value
      if (body.at.y > 0.1) { eye.x = clamp(eye.x, 0.08 - CAR.w / 2, CAR.w / 2 - 0.08); eye.z = clamp(eye.z, 0.08, CAR.d - 0.08) }
      cam.position.copy(eye)

      // ---------- what that turns out to be ----------
      point()
      const before = regard.kind + regard.id
      if (locked && facing) {
        // the hand has to mean it to get away
        lockFor += dt
        if (p.velocity.length() > 0.02 && lockFor > 0.3) lockMoved += p.speed * dt
        ray.subVectors(face, cam.position)
        hit.copy(cam.position).addScaledVector(ray, facingVia ? (CAR.doorZ - cam.position.z) / ray.z : 1)
        if (lockMoved > 0.4) { regard.kind = 'nothing'; regard.id = '' }
      } else find(w, body, all, buttons)
      regard.for = regard.kind + regard.id === before ? regard.for + dt : 0

      // paying attention brings things a little closer and a little clearer
      const care = regard.kind === 'certificate' ? 0.72 : regard.kind === 'who' ? 0.9 : regard.kind === 'numbers' ? 0.86 : 1
      const settle = regard.for > 0.45 && p.still > 0.25
      // a phone held upright sees a tall slice of this, so it takes a wider look
      const wide = cam.aspect < 1 ? 1.55 : cam.aspect < 1.3 ? 1.18 : 1
      // near enough to read a face: about a metre of world from the top of the picture to the bottom
      const close = clamp((Math.atan(0.56 / Math.max(0.4, d.subVectors(face, eye).length())) * 360) / Math.PI, 25, FOV * 0.86)
      fov.target = locked && !reducedMotion ? close * Math.min(wide, 1.3) : FOV * wide * (settle ? care : 1)
      fov.hz = locked ? 1.35 : settle ? 0.32 : 0.6
      fov.step(dt)
      if (Math.abs(cam.fov - fov.value) > 1e-3) { cam.fov = fov.value; cam.updateProjectionMatrix() }
      const look = steel.attention.value
      const want = locked ? 1.7 : regard.via === 1 && regard.kind === 'who' ? 1 : hit.z < 0.03 ? 0.45 : 0
      look.z = damp(look.z, want, locked ? 14 : want > look.z ? 3.2 : 6, dt)
      look.x = damp(look.x, hit.x, 12, dt)
      look.y = damp(look.y, hit.y, 12, dt)
      steel.hush.value = damp(steel.hush.value, locked ? 1 : 0, locked ? 7 : 3, dt)
      hands(dt, w, body)
    },
    /** A finger lands somewhere new without having travelled there, so what is under it has to be asked again. */
    land(w: World, body: Body, all: readonly Body[], buttons: readonly Button[]) { if (locked) return; point(); find(w, body, all, buttons) },
    /** A tap means: that, there. */
    turnTo() { if (p.type === 'mouse' || locked) return; thumb.yaw = clamp(wrap(Math.atan2(-dir.x, -dir.z) - heading - rest.value), -1.15, 1.15); thumb.pitch = clamp(Math.asin(dir.y), -0.8, 0.5) },
    /** Whether somebody's face in the steel can be seen from here, past everybody's real heads. */
    clear(b: Body, all: readonly Body[], step = 0) {
      o.copy(eye).setX(eye.x + step)
      h.subVectors(b.head, o).setZ(2 * CAR.doorZ - b.head.z - o.z)
      for (const x of all) {
        if (!x.ready || !x.root.visible || x.eye) continue
        r.subVectors(x.head, o)
        if (r.z < -0.05 && r.angleTo(h) < 0.115 / Math.max(0.25, r.length())) return false
      }
      return true
    },
    /** The jolt itself: the world narrows to two eyes for a moment. */
    meet(b: Body, all: readonly Body[]) { around = regard.via && !reducedMotion ? round(b, all) : 0; locked = true; lockMoved = lockFor = 0; if (facing !== b || pull.value < 0.05) { face.copy(b.head); face.y -= 0.045; if (regard.via) face.z = 2 * CAR.doorZ - face.z } facing = b; facingVia = regard.via },
    part() { locked = false; keep() },
  }

  /** On a phone the view stays where something else has taken it. */
  function keep() {
    if (p.type === 'mouse') return
    thumb.yaw = clamp(wrap(cam.rotation.y - heading - rest.value), -1.15, 1.15); thumb.pitch = clamp(cam.rotation.x, -0.8, 0.5)
    yaw.value = thumb.yaw + rest.value; pitch.value = thumb.pitch
    aim.value = aim.velocity = 0
  }

  /** How far to lean so that no join in the steel cuts this face in half. */
  function round(b: Body, all: readonly Body[]) {
    const f = (eye.z - CAR.doorZ) / (eye.z + b.head.z - 2 * CAR.doorZ)
    const at = eye.x + (b.head.x - eye.x) * f
    for (const join of JOINS) {
      const off = at - join
      if (Math.abs(off) > 0.062) continue
      for (const way of off < 0 ? LEFT_FIRST : RIGHT_FIRST) {
        const step = (way * 0.068 - off) / (1 - f)
        if (Math.abs(step) < 0.24 && Math.abs(eye.x + step) < CAR.w / 2 - 0.1 && api.clear(b, all, step)) return step
      }
    }
    return 0
  }
  /** Somebody ahead who is neither at your elbow nor out of sight, and the same one for as long as that lasts. */
  function greet(was: Body | null, body: Body, all: readonly Body[]) {
    let best: Body | null = null, least = 1.05
    for (const b of all) {
      if (b === body || !b.ready || !b.inside || !b.root.visible) continue
      const x = eye.x - b.head.x, z = eye.z - b.head.z, off = Math.abs(wrap(Math.atan2(x, z) - heading))
      if (Math.hypot(x, z) < 0.75 || off > 1.05) continue
      const cost = off + b.at.y * -0.25 + (b === was ? -0.5 : 0)
      if (cost < least) { least = cost; best = b }
    }
    return best
  }
  /** From the eye through the finger. */
  function point() {
    const at = p.touched && (p.type === 'mouse' || p.down)
    // a pointer that has not moved since the title is not pointing at anything yet; one that has means what it is on
    const own = p.type === 'mouse' ? clamp((st.steer - 0.2) / 0.3) : 1
    ray.set(at ? p.at.x * own : 0, at ? p.at.y * own : p.touched ? 0.04 : -0.02, 0.5)
    cam.updateMatrixWorld()
    dir.copy(ray.unproject(cam).sub(cam.position).normalize())
  }
  function find(w: World, body: Body, all: readonly Body[], buttons: readonly Button[]) {
    const held = regard.kind === 'who' ? regard.id : ''
    regard.button = null
    regard.via = 0
    regard.id = ''
    regard.kind = 'nothing'
    atPanel = false
    hit.set(0, 1.5, 9)
    let best = 0.075
    for (const b of all) {
      if (b === body || !b.ready || !b.root.visible) continue
      const a = angle(cam.position, b.head)
      if (a < best && d.length() < 3.5) { best = a; regard.kind = 'who'; regard.id = b.id; hit.copy(b.head) }
    }
    if (regard.kind === 'who') return
    if (body.at.y < 0 || dir.z > -0.05) { if (dir.y < -0.3) regard.kind = 'floor'; return }
    // onto the front wall
    const far = (0 - cam.position.z) / dir.z
    h.copy(cam.position).addScaledVector(dir, far)
    hit.copy(h)
    if (Math.abs(h.x) > CAR.w / 2 || h.y > CAR.h || h.y < 0) { hit.z = 9; if (dir.y < -0.45) regard.kind = 'floor'; return }
    atPanel = Math.abs(h.x - PANEL.x) < 0.3 && Math.abs(h.y - PANEL.y) < 0.44
    // from the far corner a button is only a few pixels wide
    let near = p.type === 'mouse' ? 0.034 + clamp(d.subVectors(h, cam.position).length() - 1) * 0.013 : 0.05
    for (const b of buttons) { const q = Math.hypot(b.at.x - h.x, b.at.y - h.y); if (q < near) { near = q; regard.kind = 'button'; regard.button = b; regard.id = String(b.id) } }
    if (regard.button) { onButton = regard.button; onButtonAt = st.time; return }
    if (Math.abs(h.x) < SCREEN.w * 0.75 && Math.abs(h.y - SCREEN.y) < 0.09) { regard.kind = 'numbers'; return }
    if (Math.abs(h.x + 0.8) < 0.12 && Math.abs(h.y - 1.6) < 0.16) { regard.kind = 'certificate'; return }
    if (Math.abs(h.x) < CAR.gap * w.open - 0.02 && h.y < CAR.door) { regard.kind = 'doorway'; return }
    // and off it again: the steel sends the look back to somebody
    r.set(dir.x, dir.y, -dir.z)
    o.copy(cam.position).addScaledVector(dir, (CAR.doorZ - cam.position.z) / dir.z)
    best = 0.062
    for (const b of all) {
      if (!b.ready || !b.inside) continue
      d.subVectors(b.head, o)
      // eyes that are on you are easy to find, those of somebody who is grateful most of all, and once found they hold
      const a = d.angleTo(r) * (d.length() / (d.length() + 1.1)) * (b.look.kind === 'who' && b.look.id === body.id ? (b.glad > 0.9 ? 0.3 : 0.6) : 1) * (b.id === held ? 0.75 : 1)
      if (a < best) { best = a; regard.kind = b === body ? 'self' : 'who'; regard.id = b.id; regard.via = 1 }
    }
    if (regard.kind === 'nothing' && dir.y < -0.4) regard.kind = 'floor'
  }
  function angle(from: THREE.Vector3, to: THREE.Vector3) { d.subVectors(to, from); return d.angleTo(dir) }

  function hands(dt: number, w: World, body: Body) {
    // one hand: it comes back from what it was doing before it brings out the phone
    phoneUp.target = phoneOut && !task && handUp < 0.12 ? 1 : 0
    phoneUp.step(dt)
    const show = phoneUp.value > 0.02
    slab.root.visible = show
    slab.scroll.value += dt * (Math.sin(st.time * 0.7) > 0.2 ? 0.9 : 0.05)
    const q = cam.quaternion
    if (show) {
      // held low, the way people do when they want to be seen holding one, and a little higher once they really read it
      slab.root.position.set(0.045, -0.155 + smooth(-cam.rotation.x, 0.1, 0.36) * 0.06 - (1 - phoneUp.value) * 0.3, -0.36).applyQuaternion(q).add(cam.position)
      slab.root.lookAt(cam.position)
    }
    if (!right) return
    right.elbow = (right.elbow ?? new THREE.Vector3()).set(0.3, -0.52, 0.02).applyQuaternion(ONLYYAW.setFromAxisAngle(UPV, cam.rotation.y)).add(cam.position)
    if (task) {
      const age = st.time - task.since
      const press = task.done ? 0 : smooth(age, task.press * 0.55, task.press)
      t.copy(task.at).addScaledVector(task.normal, 0.035 * (1 - press) - 0.0015 * press)
      // an arm is only so long: until the feet have done their part the hand goes no further, and nobody sees where it ends
      const far = d.subVectors(t, cam.position).length()
      if (far > ARM) t.copy(cam.position).addScaledVector(d, ARM / far)
      right.reach(t, task.normal, { tip: task.pose === 'point' ? 'index' : 'palm', lag: 0.055 } as any)
      if (!task.done && age >= task.press && (far < ARM + 0.08 || age > task.press + 0.8)) { task.done = true; keep(); task.touch(); if (task.pose === 'point') task.until = st.time + 0.2 }
      // walked away from it: nobody keeps a hand out behind them
      if (st.time > task.until || task.done && far > 1.25) task = null
      handUp = 1
      body.reachUntil = w.now + 260
    } else {
      handUp = damp(handUp, 0, 5, dt)
      if (show) {
        right.release()
        clasp(right.root, slab.root)
        shape('phone', 0.25)
        if (!right.root.visible) { right.root.visible = true; right.snap() }
      } else {
        t.set(0.3, -0.62, -0.28).applyQuaternion(q).add(cam.position)
        right.place(t, undefined, 0.1)
        if (handUp < 0.03) { right.root.visible = false; right.release() }
      }
    }
    if (right.root.visible) right.update(dt)
  }
  return api
}
const JOINS = [0, -CAR.gap, CAR.gap]
const LEFT_FIRST = [-1, 1], RIGHT_FIRST = [1, -1]
const UPV = new THREE.Vector3(0, 1, 0)
const ONLYYAW = new THREE.Quaternion()
const wrap = (x: number) => Math.atan2(Math.sin(x), Math.cos(x))
export type Me = ReturnType<typeof me>
