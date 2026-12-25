// The person you are: where you look, what your boots do to the snow, what that does to your head, and what it sounds like.
import * as THREE from 'three/webgpu'
import { clamp, damp, drift, smooth, spring } from '@core/feel'
import { coarse, reducedMotion, type Stage } from '@core/stage'
import type { Pointer } from '@core/pointer'
import { Kind, mark, type Field, type Mark } from './field.ts'
import { gait, type Foot } from './gait.ts'
import { figure } from './body.ts'
import { surface } from './land.ts'
import type { Light } from './light.ts'
import type { Powder } from './powder.ts'
import type { Sound } from './sound.ts'

export interface WalkHooks {
  /** A finished print, for the record. */
  printed(m: Mark): void
  /** Held while looking at the snow by the feet. */
  kneel(at: THREE.Vector3): void
  /** Held while looking up. */
  fall(): void
}

/** Where the pointer puts your eyes. Straight down is a little above the bottom edge, so nobody has to aim at the edge. */
export const neckFor = (x: number) => -x * 0.42
export const pitchFor = (y: number) => (y > 0 ? Math.pow(y, 1.35) * 1.15 : -Math.pow(Math.min(1, -y / 0.8), 1.12) * 1.5)

export type Walk = Awaited<ReturnType<typeof walk>>

export async function walk(st: Stage, p: Pointer, li: Light, f: Field, pw: Powder, so: Sound, o: { x: number; z: number; yaw: number; coat: string; now: () => number; hooks: WalkHooks }) {
  const me = await figure(li, { coat: o.coat, self: true })
  st.scene.add(me.root)
  const cam = st.camera
  const calm = reducedMotion ? 0.35 : 1
  const v = new THREE.Vector3()

  const g = gait({ x: o.x, z: o.z, yaw: o.yaw }, {
    touch(ft) {
      if (ft.first) fissures(ft)
      so.touch(ft.side < 0 ? 0 : 1, 0.5 + 0.5 * Math.min(1, g.effort), ft.snow.board ? 1 : ft.snow.hard ? 0.3 : 0)
    },
    crack(ft, force) {
      const y = surface(ft.hold.x, ft.hold.y)
      if (ft.first) {
        // You feel it go before you hear it.
        late = 0.085; lateSide = ft.side < 0 ? 0 : 1
        pw.stomp(ft.hold.x, y, ft.hold.y, ft.yaw, 1.5, 0, 0)
        pw.puff(ft.hold.x, y + 0.02, ft.hold.y, 0.2, 12, 0.42, 0.4)
        return
      }
      so.crack(ft.side < 0 ? 0 : 1, (0.12 + 0.5 * force) * (0.7 + 0.3 * Math.min(1, g.effort)))
      pw.stomp(ft.hold.x, y, ft.hold.y, ft.yaw, (0.45 + 0.55 * Math.min(1.2, g.effort)) * (ft.snow.hard ? 0.45 : 1), -Math.sin(g.yaw) * g.speed, -Math.cos(g.yaw) * g.speed)
      if (g.run > 0.2 && !ft.snow.board) pw.plough(ft.hold.x, y, ft.hold.y, g.yaw, g.run)
    },
    press(ft, dt) {
      const top = surface(ft.at.x, ft.at.z), deep = top - ft.at.y
      if (deep < 0.004 || ft.snow.board) return
      live.push(mark({
        kind: Kind.Boot, x: ft.at.x, z: ft.at.z, yaw: ft.yaw, depth: deep, a: ft.pitch, b: ft.side, seed: ft.seed,
        // what goes down comes up at the sides
        rim: ft.down ? Math.min(0.004, Math.max(0, ft.speed) * dt * 0.14) : 0,
      }))
    },
    leave(ft, stride) {
      if (ft.snow.board) return
      const m = mark({ kind: Kind.Step, x: ft.hold.x, z: ft.hold.y, yaw: ft.yaw, depth: ft.deepest, rim: 0.016 * clamp(ft.deepest / 0.12, 0, 1.5), b: ft.side, c: clamp(stride / 0.62, 0.15, 1.3), seed: ft.seed, t: o.now() })
      f.keep(m)
      o.hooks.printed(m)
      const r = g.run, sx = -Math.sin(g.yaw), sz = -Math.cos(g.yaw)
      pw.shed(ft.at.x, ft.at.y, ft.at.z, sx * (1.1 + 1.3 * r), sz * (1.1 + 1.3 * r), 7 + Math.round(20 * r))
      if (r < 0.25) return
      pw.puff(ft.at.x + sx * 0.1, ft.at.y + 0.03, ft.at.z + sz * 0.1, 0.07, 5, 0.5, 0.3)
      // In a hurry nobody lifts a boot clean: the toe ploughs out in front, and the heel came in long.
      const askew = Math.sin(ft.seed * 7) * 0.03
      const furrow = (a: number, b: number, w: number, depth: number) => {
        const x = ft.hold.x - sz * askew * a * 4, z = ft.hold.y + sx * askew * a * 4, x1 = ft.hold.x - sz * askew * b * 4, z1 = ft.hold.y + sx * askew * b * 4
        f.add(mark({ kind: Kind.Stroke, x: x + sx * a, z: z + sz * a, a: x1 + sx * b, b: z1 + sz * b, c: w, d: 0.15, depth: depth * r, rim: 0.004, seed: ft.seed + a * 9, t: o.now() }))
      }
      furrow(0.11, 0.19, 0.04, 0.05); furrow(0.18, 0.3, 0.031, 0.03); furrow(0.29, 0.41 + askew, 0.02, 0.014)
      furrow(-0.13, -0.19, 0.034, 0.034); furrow(-0.19, -0.29, 0.022, 0.015)
    },
  })
  const live: Mark[] = []
  let late = 0, lateSide: 0 | 1 = 0
  /** The crust speaks before it gives: hairlines run out from under the sole. */
  function fissures(ft: Foot) {
    for (let i = 0; i < 7; i++) {
      const a = ft.yaw + ((i + 0.5 * Math.sin(ft.seed + i * 5)) / 7) * 6.283, c = Math.cos(a - ft.yaw), n = Math.sin(a - ft.yaw), r = 1 / Math.hypot(c / 0.15, n / 0.062)
      let x = ft.hold.x - Math.sin(a) * r, z = ft.hold.y - Math.cos(a) * r, b = a
      for (let k = 0; k < 5; k++) {
        b += Math.sin(ft.seed * 7 + i * 3.1 + k * 2.3) * 0.85
        const l = 0.014 + 0.013 * Math.abs(Math.sin(ft.seed + i * 2 + k * 4)), x1 = x - Math.sin(b) * l, z1 = z - Math.cos(b) * l
        f.add(mark({ kind: Kind.Stroke, x, z, a: x1, b: z1, c: 0.0045, d: 0, depth: 0.011 - 0.002 * k, rim: 0, seed: ft.seed + i + k, t: o.now() }))
        x = x1; z = z1
      }
    }
  }

  // ---------- looking

  const look = { yaw: spring(o.yaw, 2.3, 0.02), pitch: spring(-0.02, 2.3, 0.02), wantYaw: o.yaw, wantPitch: -0.02 }
  let walking = false // by holding
  let decided = false
  let enabled = false
  /** Still finishing the step the door was opened with. */
  let coast = 0
  /** How much of the first sun there is for your breath to hang in. */
  let gold = 0
  let turnRate = 0, loose = 0, neck = 0, stiff = 0.02
  const parked = new THREE.Vector2()
  let breathAt = 0, exhale = 0, tired = 0, level = -99
  let mode: 'walk' | 'away' = 'walk'
  // A finger that is looking around is not asking for anything else until it comes to rest.
  const rest = new THREE.Vector2()
  let lx = 0, ly = 0, touching = false, quiet = 0, dragged = false
  // Shift hurries. So does tapping once and then holding, for whoever has no shift.
  let downAt = -1e9, upAt = -1e9, hurry = false
  p.on('down', () => {
    const now = performance.now()
    hurry = now - upAt < 380 && upAt - downAt < 260
    downAt = now
    decided = false; walking = false
    touching = p.type === 'touch'
    lx = p.raw.x; ly = p.raw.y
    rest.copy(p.raw); quiet = 0; dragged = false
  })
  p.on('up', () => { walking = hurry = false; decided = true; upAt = performance.now() })
  p.on('move', () => {
    if (!enabled || mode !== 'walk' || p.type !== 'touch' || !p.down) return
    const ax = innerWidth / innerHeight
    look.wantYaw -= (p.raw.x - lx) * 1.05 * Math.min(1.4, ax + 0.4)
    look.wantPitch = clamp(look.wantPitch + (p.raw.y - ly) * 1.15, -1.42, 1.2)
    lx = p.raw.x; ly = p.raw.y
    if (p.raw.distanceTo(rest) > 0.07) { rest.copy(p.raw); quiet = 0; dragged = true }
  })
  const key = (...k: string[]) => k.some((c) => p.keys.has(c))

  function control(dt: number) {
    let want = 0
    const mouse = !coarse && p.type !== 'touch' && !touching
    const x = p.at.x, y = p.at.y
    if (mouse && p.touched) {
      const ax = Math.abs(x), push = Math.max(0, ax - 0.14) / 0.86
      turnRate = damp(turnRate, -Math.sign(x) * Math.pow(push, 1.4) * 2.2, 9, dt)
      // After your head has been put somewhere, it stays there until you mean to move it.
      if (loose === 0 && p.raw.distanceTo(parked) > stiff) loose = 0.001
      if (loose > 0) loose = Math.min(1, loose + dt * 3)
      const w = loose * loose * (3 - 2 * loose)
      look.wantYaw += turnRate * dt * w
      // The neck answers at once, the body comes round after it.
      neck = loose >= 1 ? neckFor(x) : damp(neck, neckFor(x), 9 * w, dt)
      const goal = pitchFor(y)
      look.wantPitch = loose >= 1 ? goal : damp(look.wantPitch, goal, 9 * w, dt)
    }
    const k = (key('KeyA', 'ArrowLeft') ? 1 : 0) - (key('KeyD', 'ArrowRight') ? 1 : 0)
    look.wantYaw += k * 1.5 * dt
    if (key('KeyW', 'ArrowUp')) want = 1
    if (key('KeyS', 'ArrowDown')) want = -0.7
    quiet += dt
    if (p.down && !decided && (touching ? quiet > 0.24 : p.held > 0.12)) {
      decided = true
      const pitch = look.pitch.value
      if (dragged) walking = pitch < 0.62
      else if (pitch < -0.72) { ground(v); o.hooks.kneel(v) } else if (pitch > 0.62) o.hooks.fall()
      else walking = true
    }
    if (key('Space') && !spaced) {
      spaced = true
      if (look.pitch.value > 0.62) o.hooks.fall()
      else { ground(v); o.hooks.kneel(v) }
    } else if (!key('Space')) spaced = false
    if (walking && p.down) want = Math.min(1, 0.62 + p.held * 0.3)
    if (want > 0 && (hurry || key('ShiftLeft', 'ShiftRight'))) want = 1.3
    return want
  }
  let spaced = false

  /** The point on the snow in front of you that you are looking at, never further than an arm and a knee. */
  function ground(out: THREE.Vector3) {
    const pt = clamp(-look.pitch.value, 0.75, 1.3), d = clamp(1.6 / Math.tan(pt), 0.35, 0.95)
    const px = g.body.x - Math.sin(look.yaw.value) * d, pz = g.body.y - Math.cos(look.yaw.value) * d
    return out.set(px, surface(px, pz), pz)
  }

  const eye = new THREE.Vector3(), eul = new THREE.Euler(0, 0, 0, 'YXZ')
  const dirV = new THREE.Vector3(), mouth = new THREE.Vector3()

  /** Runs every frame before the camera is used by anything else. */
  function update(dt: number, t: number) {
    let want = enabled && mode === 'walk' ? control(dt) : 0
    if (coast && g.steps > coast) coast = 0
    if (coast && want >= 0) want = Math.max(want, 1)
    if (late > 0 && (late -= dt) <= 0) so.crack(lateSide, 1.05, true)
    live.length = 0
    g.step(dt, want, look.wantYaw + neck)
    if (live.length) f.press(live)
    look.yaw.target = look.wantYaw + neck
    look.pitch.target = look.wantPitch
    look.yaw.step(dt); look.pitch.step(dt)

    for (const ft of g.feet) {
      const i = ft.side < 0 ? 0 : 1, room = ft.snow.depth * (ft.snow.hard ? 0.86 : 0.6)
      if (ft.down) so.snow(i, clamp(ft.speed, 0, 1.2), ft.load, clamp(ft.sunk / room), ft.snow.hard ? 1 : 0)
      else so.snow(i, ft.snow.board ? 0 : 0.12 * ft.pull, 0.12, 0.1, 0)
    }
    const sw = g.phase < 1 ? Math.sin(g.phase * Math.PI) * Math.min(1, g.speed) : 0
    so.cloth(sw > 0.72 ? (sw - 0.72) * 2.6 : 0, 0)

    // breath: slower when you stand, whiter when you have been climbing
    tired = damp(tired, Math.min(1, g.speed / 1.2) + 0.9 * g.run, g.speed > 0.2 ? 0.12 + 0.22 * g.run : 0.06, dt)
    const over = Math.max(0, tired - 1), rate = 0.23 + 0.2 * tired + 0.12 * over
    breathAt = (breathAt + dt * rate) % 1
    const out = breathAt < 0.42 ? Math.sin((breathAt / 0.42) * Math.PI) : 0, inn = breathAt > 0.52 && breathAt < 0.92 ? Math.sin(((breathAt - 0.52) / 0.4) * Math.PI) : 0
    so.breath(out > 0 ? out : -inn, tired + 1.6 * over)
    exhale += out * dt * (26 + 26 * tired)

    const rise = (out - inn) * 0.0022 * (1 + tired)
    eye.copy(g.eye)
    const s = calm
    // Reduced motion keeps the walk but not the bob.
    if (reducedMotion) eye.y = level = Math.abs(level - eye.y) > 0.6 ? eye.y : damp(level, eye.y, 3, dt)
    eye.y += rise + drift(t * 0.27, 2) * 0.003 * s
    eye.x += drift(t * 0.31, 1) * 0.004 * s
    if (mode === 'walk') {
      // Looking down, the head comes forward over the feet.
      const down = smooth(-look.pitch.value, 0.45, 1.25)
      eye.x -= Math.sin(look.yaw.value) * 0.15 * down; eye.z -= Math.cos(look.yaw.value) * 0.15 * down; eye.y -= 0.06 * down
      cam.position.copy(eye)
      eul.set(
        look.pitch.value + g.nod * s + drift(t * 0.23, 3) * 0.0045 * s, look.yaw.value + drift(t * 0.19, 5) * 0.006 * s - g.roll * 0.5 * s,
        (g.roll + drift(t * 0.17, 7) * 0.003 - turnRate * 0.012) * s,
      )
      cam.quaternion.setFromEuler(eul)
      cam.updateMatrixWorld()
    }
    dirV.set(0, -0.12, -1).applyQuaternion(cam.quaternion)
    mouth.copy(cam.position).addScaledVector(dirV, 0.16); mouth.y -= 0.075
    if (!enabled) exhale = 0
    while (exhale > 1) { exhale -= 1; pw.breath(mouth, dirV, (0.8 + 0.5 * tired) * (1 - 0.62 * smooth(-dirV.y, 0.4, 0.85)), 1 + 0.9 * gold, 0.45 + 1.1 * gold) }
  }

  return {
    gait: g, figure: me, look, update, ground,
    get mode() { return mode }, set mode(m) { mode = m; walking = false; decided = true },
    get enabled() { return enabled }, set enabled(x: boolean) { enabled = x },
    get tired() { return tired },
    set gold(v: number) { gold = v },
    /** Out of the door in mid step. A press that began inside goes on as the walk it was meant to be. */
    carry(x: number, z: number, yaw: number) { g.march(x, z, yaw); coast = g.steps; if (p.down && look.pitch.value > -0.72) decided = walking = true },
    get moving() { return !g.standing },
    /** Stand here, in two prints of your own. */
    plant(x: number, z: number, yaw: number) {
      g.put(x, z, yaw)
      for (const ft of g.feet) {
        const m = mark({ kind: Kind.Step, x: ft.hold.x, z: ft.hold.y, yaw: ft.yaw, depth: ft.deepest, rim: 0.012, b: ft.side, c: 0.3, seed: ft.seed, t: o.now() })
        f.add(m); o.hooks.printed(m)
      }
    },
    /** Walking on from somewhere else: the eyes keep what they had and answer straight away. */
    take(yaw: number, pitch: number, moved: boolean) { neck = moved && !coarse ? neckFor(p.at.x) : 0; parked.copy(p.raw); stiff = 0.02; look.wantYaw = yaw - neck; look.wantPitch = pitch; look.yaw.set(yaw); look.pitch.set(pitch); g.yaw = yaw; loose = moved ? 0.3 : 0 },
    face(yaw: number, pitch: number, now = false) { neck = 0; look.wantYaw = yaw; look.wantPitch = pitch; if (now) { parked.copy(p.raw); loose = 0; stiff = 0.06; look.yaw.set(yaw); look.pitch.set(pitch); g.yaw = yaw } },
    /** Dress: after everything has moved. */
    dress(dt: number, t: number, lean = 0, hips = g.hips, hands?: { l?: THREE.Vector3 | null; r?: THREE.Vector3 | null; shoulder?: THREE.Vector3 | null; shoulderL?: THREE.Vector3 | null }, back = 0) {
      // To see your feet you put your hips back. It also takes the coat out of the way.
      const bow = mode === 'walk' ? smooth(-look.pitch.value, 0.45, 1.25) : 0
      back += 0.1 * bow
      me.update({ feet: g.feet, x: g.body.x + Math.sin(g.yaw) * back, z: g.body.y + Math.cos(g.yaw) * back, hips, yaw: g.yaw, lean: lean + 0.06 * Math.min(1, g.speed) + 0.14 * bow, swing: g.phase * Math.PI + (g.steps % 2) * Math.PI, t, handL: hands?.l, handR: hands?.r, shoulderR: hands?.shoulder, shoulderL: hands?.shoulderL }, dt)
    },
  }
}
export type { Foot }
