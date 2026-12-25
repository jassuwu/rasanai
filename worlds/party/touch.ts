import * as THREE from 'three/webgpu'
import { clamp, damp, smooth } from '@core/feel'
import type { Pointer } from '@core/pointer'
import type { Stage } from '@core/stage'
import type { DoorState } from './door'
import type { Hands } from './hands'
import type { Night } from './night'
import { BATH, DOOR, MIRROR, ROOM } from './plan'
import type { World } from './scene'
import type { Sound } from './sound'
import { toast } from './toast'
import type { Friends } from './friends'
import type { Walker } from './walk'
import type { Water } from './water'

type Kind = 'door' | 'sticker' | 'mirror' | 'hot' | 'cold' | 'bowl' | 'cord' | 'bath' | 'duck' | 'floor' | 'out' | 'in' | 'cup' | 'none'
const CURSOR: Partial<Record<Kind, string>> = { door: 'grab', sticker: 'zoom-in', mirror: 'grab', hot: 'pointer', cold: 'pointer', bowl: 'grab', cord: 'grab', bath: 'pointer', duck: 'pointer', out: 'pointer', in: 'pointer', cup: 'pointer' }
const ghost = new THREE.MeshBasicNodeMaterial(); ghost.visible = false
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z)

/** What a finger or a mouse can do in here. One thing at a time, and the thing under it says which. */
export function touch(st: Stage, p: Pointer, w: World, walk: Walker, d: DoorState, hands: Hands, snd: Sound, water: Water, night: Night, cheer: () => void) {
  const { scene, camera, canvas } = st, W = DOOR.x1 - DOOR.x0
  const pad = (g: THREE.BufferGeometry, name: Kind, x: number, y: number, z: number, to: THREE.Object3D = scene) => { const m = new THREE.Mesh(g, ghost); m.position.set(x, y, z); m.name = name; m.castShadow = false; to.add(m); return m }
  const leaf = pad(new THREE.BoxGeometry(W, DOOR.h, 0.06), 'door', -W / 2, DOOR.h / 2, -0.02, w.door.pivot)
  const bowl = pad(new THREE.SphereGeometry(0.15, 10, 8).scale(1.15, 0.7, 0.8), 'bowl', w.sink.bowl.x, w.sink.bowl.y + 0.08, w.sink.bowl.z)
  const bath = pad(new THREE.BoxGeometry(BATH.x1 - BATH.x0, BATH.h, BATH.z1 - BATH.z0), 'bath', (BATH.x0 + BATH.x1) / 2, BATH.h / 2, (BATH.z0 + BATH.z1) / 2)
  const floor = pad(new THREE.PlaneGeometry(ROOM.x1 - ROOM.x0, ROOM.z1 - ROOM.z0).rotateX(-Math.PI / 2), 'floor', 0, 0, 0)
  const way = pad(new THREE.PlaneGeometry(W, DOOR.h), 'out', (DOOR.x0 + DOOR.x1) / 2, DOOR.h / 2, ROOM.z0 - 0.16); way.material.side = THREE.DoubleSide
  const duck = pad(new THREE.SphereGeometry(0.06, 8, 6), 'duck', w.duck.position.x, w.duck.position.y + 0.04, w.duck.position.z)
  w.glass.glass.name = 'mirror'; w.sink.hot.pad.name = 'hot'; w.sink.cold.pad.name = 'cold'; w.string.pad.name = 'cord'
  const stuck = w.stickers.map((s) => { s.mesh.name = 'sticker'; return s.mesh })
  const inside = [leaf, bowl, bath, floor, duck, w.glass.glass, w.sink.hot.pad, w.sink.cold.pad, w.string.pad, ...stuck], withWay = [...inside, way]
  const cups = toast(st, walk, hands, snd, (g) => pad(g, 'cup', 0, -9, 0), cheer), outside = [way, leaf, ...cups.pads]

  let kind: Kind = 'none', spot: THREE.Intersection | null = null, busy: Kind | 'look' = 'none', moved = 0, hover = 0, over = false, squash = 0
  let tapTurn = 0, tapHold = 0, tapWhich: 'hot' | 'cold' = 'hot', tapFrom = 0, rubbing = 0, nextSplash = 0.3, tug = 0, leaving = 0, entering = 0, boltHold = 0, keyPull = 0, owed = 0, tapDo = false, late = 0, set = false, carry = 0, pulled = false, stood = false
  const at = V(), n = V(), f = V(), plane = new THREE.Plane(), last = new THREE.Vector2(), knob = V(), cast = new THREE.Raycaster(), haul = new THREE.Vector2(), was = new THREE.Vector2()
  // where the finger is, not where the smoothed hand has got to: people are quicker than their own hands
  const what = () => {
    const out = walk.spot === 'out'
    cast.setFromCamera(p.raw, camera); const hits = cast.intersectObjects(out ? outside : d.gap > 0.3 ? withWay : inside, false); spot = hits[0] ?? null
    // the paper on the door is thinner than the pad that catches a hand on it
    if (spot?.object === leaf) spot = hits.find((x) => x.object.name === 'sticker' && x.distance < spot!.distance + 0.09) ?? spot
    const k = (spot?.object.name ?? 'none') as Kind
    return !out ? k : cups.can && (k === 'cup' || cups.near(cast.ray)) ? 'cup' : k !== 'none' && k !== 'cup' ? 'in' : 'none'
  }

  /** Whichever way the first few centimetres go is the way that opens it; back again shuts it. */
  const drag = () => {
    const hx = ((p.raw.x - was.x) * innerWidth) / innerHeight / 2, hy = (p.raw.y - was.y) / 2; was.copy(p.raw)
    if (set) { owed += (hx * haul.x + hy * haul.y) * (p.type === 'touch' ? 1.9 : 1.25); return }
    haul.x += hx; haul.y += hy
    const l = haul.length(); if (l < 0.018) return
    set = true; owed += l; haul.divideScalar(l)
    if (d.angle > 0.25 && haul.x < haul.y) { haul.negate(); owed -= 2 * l }
  }

  /** People wipe a mirror to see their face, so the edge of the hand nearest to it does a little more. */
  const toFace = (u: number, v: number, du: number, dv: number) => {
    const x = camera.position.x - MIRROR.x - (u - 0.5) * MIRROR.w, y = camera.position.y - 0.02 - MIRROR.y - (v - 0.5) * MIRROR.h, far = Math.hypot(x, y); if (far > 0.32) return
    const k = Math.min(1, 0.1 / Math.max(far, 1e-4)); w.glass.wipe(u + (x * k) / MIRROR.w, v + (y * k) / MIRROR.h, 0.084, 0.92, du, dv)
  }

  /** In again, through an open door or by opening it. */
  const back = () => { if (d.angle > 1) walk.go('mid'); else if (!entering) { entering = 1.1; owed = 0 } }

  const t = {
    /** Seconds with hands in water, ever; and whether they are there now. */
    washed: 0, washing: false, wiped: 0,
    /** Nothing answers until the door is locked. */
    awake: false, used: false, cups,
    get busy() { return busy },
    lock() { boltHold = 0.85 },
    step(dt: number, pals: Friends | null) {
      const vx = p.velocity.x, vy = p.velocity.y
      if (p.down) moved += Math.hypot(vx, vy) * dt
      hover -= dt
      if (!p.down && hover <= 0 && p.type !== 'touch') { hover = 0.08; const c = t.awake ? CURSOR[what()] : undefined; over = !!c; canvas.style.cursor = c ?? 'default' }

      // a mouse left at the edge is somebody trying to see round the corner. Whatever they stop on holds still
      const free = t.awake && p.type === 'mouse' && busy === 'none' && (walk.spot === 'mid' || walk.spot === 'bath' || walk.spot === 'out'), px = p.raw.x
      walk.peer(!free ? 0 : over ? null : -Math.sign(px) * smooth(Math.abs(px), 0.74, 0.97) * 0.5)

      // --- keys
      const K = p.keys, left = K.has('ArrowLeft') || K.has('KeyA'), right = K.has('ArrowRight') || K.has('KeyD')
      if (t.awake) {
        if (left || right) walk.look((left ? 1.5 : -1.5) * dt, 0)
        if (K.has('Space') && walk.spot !== 'out') { if (!keyPull) { keyPull = 1; owed = 0; walk.go('door') } owed += dt * 0.62; t.used = true } else keyPull = 0
      }

      // never while wiping: you put your hand on your own face, and it has to stay under it
      walk.nod = walk.spot !== 'sink' ? 0 : busy === 'bowl' ? -0.24 : busy === 'hot' || busy === 'cold' || tapHold > 0 ? -0.14 : 0
      walk.lean = walk.spot === 'out' ? cups.lean : walk.spot !== 'sink' ? 0 : busy === 'mirror' ? 0.15 : w.you.relief >= 0 && w.you.relief < 4.6 && busy === 'none' ? 0.13 : busy === 'hot' || busy === 'cold' || tapHold > 0 ? 0.12 : 0

      // --- door. What you have dragged so far is kept until there is a hand on it
      if (carry > 0) { carry -= dt; if (d.held && owed === 0) carry = Math.min(carry, 0.6) }
      const wants = busy === 'door' || keyPull > 0 || entering > 0 || carry > 0
      if (busy === 'door') {
        drag()
        if (moved > 0.02) { t.used = true; if (walk.spot !== 'door' && walk.spot !== 'out') walk.go('door') }
      }
      if (wants && walk.spot !== 'out') {
        w.door.grip.getWorldPosition(at); f.set(-0.35, -0.12, -1).applyAxisAngle(n.set(0, 1, 0), d.angle * 0.8).normalize(); n.set(0.05, 1, 0.12).normalize(); at.y += 0.011
        hands.right.hold(at, n, f, 'holdHandle')
      }
      if (wants && (hands.right.near > 0.55 || walk.spot === 'out')) { if (!d.held) d.grab(); d.pull(owed); owed = 0 } else if (d.held) d.drop()

      // --- the bolt, slid with two fingers
      if (boltHold > 0) { if (hands.right.near > 0.9) boltHold -= dt; w.door.rod.getWorldPosition(at); at.x += 0.012; at.y += 0.004; at.z += 0.026; hands.right.hold(at, n.set(0.25, 0.25, 1).normalize(), f.set(-0.55, 0.35, -0.6).normalize(), 'pinch', 'index'); if (boltHold < 0.6 && d.boltTo === 0) d.lock() }

      // --- taps
      for (const s of ['hot', 'cold'] as const) { const q = w.sink[s], a = water.want[s] * 2.5 * (s === 'hot' ? 1 : -1); q.head.rotation.y = damp(q.head.rotation.y, a + (s === 'hot' ? -0.2 : 0.6), 9, dt) }
      if (busy === 'hot' || busy === 'cold') { tapTurn += vx * dt; if (moved > 0.02 && hands.right.near > 0.8) { water.want[busy] = clamp(tapFrom + tapTurn * 2.6); tapDo = false } tapHold = Math.max(tapHold, 0.3) }
      if (tapHold > 0) {
        if (hands.right.near > 0.8 || !tapDo) tapHold -= dt
        const q = w.sink[tapWhich], a = q.head.rotation.y * 0.35; at.copy(q.at); at.y += 0.02; hands.right.hold(at, n.set(0, 1, 0), f.set(Math.sin(-a) * 0.7 - 0.2, -0.25, -1).normalize(), 'grip')
        if (tapDo && hands.right.near > 0.8) { tapDo = false; tapHold = 0.5; water.want[tapWhich] = water.want[tapWhich] > 0.05 ? 0 : 0.8; snd.play('tap', { at: q.at, near: 0.6, gain: 0.32, spread: 0.06 }); if (water.want.hot + water.want.cold === 0) snd.play('pipe', { at: q.at, near: 0.9, gain: 0.2, delay: 0.24 }) }
      }

      // --- washing: two hands under the tap, going round each other at whatever speed you go
      t.washing = busy === 'bowl' && walk.spot === 'sink' && hands.right.near > 0.7
      if (busy === 'bowl' && walk.spot === 'sink') {
        const speed = clamp(p.speed * 0.9 + 0.16)
        rubbing += dt * (2.2 + speed * 13); if (t.washing) t.washed += dt
        const cx = w.sink.bowl.x + clamp(p.at.x * 0.05, -0.05, 0.05), wet = water.flow > 0.05 && t.washing, y = w.sink.bowl.y + 0.112, z = w.sink.mouth.z + 0.018
        const a = Math.sin(rubbing) * 0.022, b = Math.cos(rubbing) * 0.013
        n.set(0.32, 0.9, 0.3).normalize(); at.set(cx + 0.006 + b, y + 0.012, z - a); hands.right.hold(at, n, f.set(-0.45, -0.32, -0.8).normalize(), 'cup')
        n.negate(); at.set(cx - 0.006 - b, y - 0.004, z + a); hands.left.hold(at, n, f.set(0.5, -0.3, -0.8).normalize(), 'cup')
        water.cut = wet ? y + 0.03 : 0
        if (wet) { hands.wet(1); water.u.stir.value = Math.min(1, (water.u.stir.value as number) + speed * dt * 2); if (t.washed > 1.2) water.u.soap.value = Math.min(1, (water.u.soap.value as number) + dt * 0.35) }
        snd.rub(t.washing ? speed * (wet ? 1 : 0.6) : 0, wet ? 1 : 0.5)
        nextSplash -= dt * (0.5 + speed * 3); if (nextSplash < 0 && wet) { nextSplash = 0.5 + Math.random() * 0.5; snd.some('splash', 4, { at: w.sink.bowl, near: 0.6, gain: 0.1 + 0.22 * speed, room: 0.5 }); at.set(cx, y, z); water.splash(at, 4 + Math.round(speed * 10), 0.7 + speed) }
      } else { water.cut = 0; if (rubbing) { rubbing = 0; snd.rub(0, 0) } }

      // --- the glass
      if (busy === 'mirror') {
        spot = p.hit(camera, w.glass.glass, false)
        if (spot?.uv) {
          const u = clamp(spot.uv.x, 0.05, 0.95), v = clamp(spot.uv.y, 0.05, 0.95), du = (u - last.x) * MIRROR.w, dv = (v - last.y) * MIRROR.h, dist = Math.hypot(du, dv), on = hands.right.near > 0.85 ? 1 : 0
          at.set(MIRROR.x + (u - 0.5) * MIRROR.w, MIRROR.y + (v - 0.5) * MIRROR.h, w.glass.at.z + 0.001)
          hands.right.hold(at, n.set(0, 0, 1), f.set(-0.25 - (u - 0.5) * 0.7, 1, 0).normalize(), 'flat', 'palm', 0.001)
          if (on) { const steps = Math.min(8, 1 + Math.floor(dist / 0.012)); let took = 0; for (let i = 1; i <= steps; i++) took += w.glass.wipe(last.x + ((u - last.x) * i) / steps, last.y + ((v - last.y) * i) / steps, 0.052, 0.92, du, dv); if (dist > 0) toFace(u, v, du, dv); t.wiped += dist; snd.glass(clamp((dist / Math.max(dt, 1e-4)) * 1.1), clamp(0.35 + took * 0.03)) }
          last.set(u, v)
        } else snd.glass(0, 0)
      }

      // --- the cord
      if (busy === 'cord' || tug > 5) {
        knob.copy(w.string.end)
        if (busy === 'cord') { plane.setFromNormalAndCoplanarPoint(camera.getWorldDirection(n), knob); if (p.onPlane(camera, plane, at)) { w.string.held.on = hands.right.near > 0.8; w.string.held.at.lerp(at, 1 - Math.exp(-16 * dt)); w.string.held.at.x = clamp(w.string.held.at.x, -0.32, 0.2); w.string.held.at.y = clamp(w.string.held.at.y, 1.26, 1.6); w.string.held.at.z = -1.18 } }
        else { if (hands.right.near > 0.8 || late > 2.5) tug -= dt; else late += dt; const k = 1 - (tug - 5) / 0.75; w.string.held.on = hands.right.near > 0.8; w.string.held.at.set(-0.055, 1.41 - 0.07 * Math.sin(Math.PI * clamp((k - 0.4) / 0.6)), -1.18); if (tug <= 5) { tug = 0; w.string.held.on = false } }
        at.copy(knob); at.y -= 0.02; at.z += 0.012; hands.right.hold(at, n.set(0.25, 0, 1).normalize(), f.set(-0.4, 0.55, -0.7).normalize(), 'pinch', 'index')
      }

      // --- the end of it
      cups.step(dt, pals, walk.spot === 'out')

      // --- turning round, and walking about out there
      if (busy === 'look') { const wide = ((camera as THREE.PerspectiveCamera).fov / 50) * (p.type === 'touch' ? 1.7 : 1); walk.look(vx * dt * 1.25 * wide, -vy * dt * 0.85 * wide) }
      if (leaving > 0) { leaving -= dt; if (leaving <= 0 && !t.favourite) d.stay = false }
      if (entering > 0) { entering -= dt; owed += dt * 1.6; if (entering <= 0) { entering = 0; d.stay = true; leaving = 2.6; walk.go('mid') } }
      if (squash > 0) { squash = Math.max(0, squash - dt * 4); const s = Math.sin(squash * Math.PI); w.duck.scale.set(0.32 * (1 + 0.16 * s), 0.32 * (1 - 0.3 * s), 0.32 * (1 + 0.16 * s)) }
    },
    /** The song that makes the door worth leaving open. */
    favourite: false,
  }

  p.on('down', () => {
    if (!t.awake) return
    moved = 0; kind = what(); canvas.style.cursor = CURSOR[kind] === 'grab' ? 'grabbing' : canvas.style.cursor
    const here = walk.spot
    stood = here === 'door'
    if (kind === 'door' || kind === 'sticker') { busy = 'door'; if (carry <= 0) owed = 0; carry = 0; set = false; haul.set(0, 0); was.copy(p.raw); if (here !== 'door' && kind === 'door') walk.go('door') }
    else if (kind === 'mirror' && here === 'sink') { busy = 'mirror'; if (spot?.uv) last.copy(spot.uv) }
    else if (kind === 'hot' || kind === 'cold') { busy = kind; tapWhich = kind; tapFrom = water.want[kind]; tapTurn = 0; if (here !== 'sink') walk.go('sink') }
    else if (kind === 'bowl') { busy = 'bowl'; if (here !== 'sink') walk.go('sink') }
    else if (kind === 'cord') { busy = 'cord'; pulled = false; w.string.held.at.copy(w.string.end); if (here !== 'door' && here !== 'sink') walk.go('sink') }
    else busy = 'look'
  })
  p.on('up', () => {
    if (busy === 'mirror') snd.glass(0, 0)
    // a flick is over before the hand has got there. It still counts
    if (busy === 'door' && !d.held && walk.spot !== 'out') { drag(); if (set && owed > 0) { owed = Math.max(owed, 0.42); carry = 2; t.used = true; if (walk.spot !== 'door') walk.go('door') } }
    // taking hold of the cord and letting go again still pulls it, once
    if (busy === 'cord') { w.string.held.on = false; if (!pulled) { tug = 5.75; late = 0 } }
    busy = 'none'; hover = 0
  })
  p.on('tap', () => {
    if (!t.awake) return
    // a click brings you to the door. It takes a second one, or a pull, to open it, and until then the hint still stands
    if (kind === 'door' && walk.spot !== 'out') { if (stood) { owed = Math.max(owed, 0.42); carry = 2; t.used = true } return }
    if (kind !== 'none' && kind !== 'floor') t.used = true
    if (kind === 'sticker' && spot) { if (walk.spot === 'read') walk.go('door'); else { spot.object.getWorldPosition(at); walk.go('read', at); snd.play('paper', { gain: 0.05 }) } }
    else if (kind === 'mirror') walk.go('sink')
    else if (kind === 'hot' || kind === 'cold') { tapDo = true; tapHold = 0.6 }
    else if (kind === 'bath') { walk.go('bath'); snd.play('sit', { delay: 1.15, gain: 0.32, at: { x: camera.position.x, y: 0.55, z: 0.7 }, near: 1 }) }
    else if (kind === 'duck') { squash = 1; snd.play('duck', { at: w.duck.position, near: 0.8, gain: 0.3, spread: 0.06 }) }
    else if (kind === 'out') { d.stay = true; leaving = 3.2; walk.go('out') }
    else if (kind === 'cup') cups.ask()
    else if (kind === 'in') back()
    else if (kind === 'floor') walk.go('mid')
    else if (walk.spot === 'read') walk.go('door')
    else if (walk.spot === 'out') {
      if (cups.busy) return
      // anywhere near the door will do, if that is the way you are facing
      camera.getWorldDirection(n); at.set((DOOR.x0 + DOOR.x1) / 2, 0, ROOM.z0).sub(camera.position).setY(0).normalize()
      if (n.setY(0).normalize().dot(at) > 0.7) back(); else walk.drift(n.x * 0.9, n.z * 0.9)
    }
  })
  window.addEventListener('keydown', (e) => {
    if (!t.awake || e.repeat) return
    const s = walk.spot, k = e.code
    if (s === 'out' && !cups.mine && cups.can && (k === 'Space' || k === 'Enter' || k === 'ArrowUp' || k === 'KeyW')) { cups.ask(); return }
    if (k === 'ArrowUp' || k === 'KeyW') { t.used = true; if (s === 'out') { if (cups.busy) return; camera.getWorldDirection(n); walk.drift(n.x * 0.9, n.z * 0.9) } else if (s === 'door' && d.gap > 0.35) { d.stay = true; leaving = 3.2; walk.go('out') } else walk.go(s === 'door' ? 'sink' : 'door') }
    if (k === 'ArrowDown' || k === 'KeyS') { t.used = true; if (s === 'out') back(); else walk.go(s === 'mid' ? 'bath' : 'mid') }
  })
  w.string.onPull = () => { pulled = true; night.on = !night.on; snd.some('cord', 3, { at: { x: -0.055, y: ROOM.h, z: -1.18 }, near: 1, gain: 0.5 }) }
  w.string.onRelease = () => snd.some('cord', 3, { at: { x: -0.055, y: ROOM.h, z: -1.18 }, near: 1, gain: 0.16 })
  return t
}
export type Touch = ReturnType<typeof touch>
