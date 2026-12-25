// Walking in deep snow. Two feet, one weight. Nothing here is an animation: the sole meets a crust that holds for a
// moment, the crust gives, the powder under it packs until it can carry you, and everything else follows from that.
import { Vector2, Vector3 } from 'three/webgpu'
import { clamp, damp, random, smooth, spring } from '@core/feel'
import { ground, pondness, pushOut, snowAt, stopAt, tread, type Snow } from './land.ts'

export interface Foot {
  side: -1 | 1
  /** The sole, middle of the boot. y is world height. */
  at: Vector3
  yaw: number
  /** Toe up is positive. */
  pitch: number
  /** Where it stands, or stood last. */
  hold: Vector2
  /** Metres below the untouched surface. */
  sunk: number
  /** Sinking speed, metres per second. */
  speed: number
  /** 0..1 of the body's weight. */
  load: number
  /** The crust under this foot is still whole. */
  crust: boolean
  down: boolean
  /** Deepest so far in this print, and seconds since it landed. */
  deepest: number
  since: number
  snow: Snow
  seed: number
  /** Its print is still being made. */
  open: boolean
  /** 0..1 while it is being drawn up out of its hole. */
  pull: number
  /** The step of the morning: the first boot in snow nobody has touched. */
  first: boolean
  from: Vector3; fromYaw: number; fromPitch: number
}

export interface GaitEvents {
  /** First touch of the sole. */
  touch(f: Foot): void
  /** The crust gives way. */
  crack(f: Foot, force: number): void
  /** Every frame while a boot is below the surface and moving. */
  press(f: Foot, dt: number): void
  /** The boot leaves its print, which is now finished. */
  leave(f: Foot, stride: number): void
}

const HIP = 0.093
const EYE = 1.6
/** How much of a step's depth the head feels. */
const CLIMB = 0.52
/** Seconds the crust carries you on the very first step, before it lets go. */
const HOLD = 0.3

export type Gait = ReturnType<typeof gait>

export function gait(start: { x: number; z: number; yaw: number }, on: GaitEvents) {
  const rnd = random('gait' + start.x)
  const make = (side: -1 | 1): Foot => {
    const x = start.x + Math.cos(start.yaw) * HIP * side, z = start.z - Math.sin(start.yaw) * HIP * side
    const snow = snowAt(x, z), sunk = snow.depth * 0.5
    return {
      side, at: new Vector3(x, tread(x, z) - sunk, z), yaw: start.yaw - side * 0.12, pitch: 0, hold: new Vector2(x, z), sunk, speed: 0, load: 0.5, crust: false,
      down: true, deepest: sunk, since: 9, snow, seed: rnd() * 60, open: false, pull: 0, first: false, from: new Vector3(), fromYaw: 0, fromPitch: 0,
    }
  }
  const left = make(-1), right = make(1)
  const feet = [left, right] as const
  let stance = left, swing = right
  let phase = 1 // of the current step, 1 is standing
  let T = 0.7
  let stride = 0.6
  const body = new Vector2(start.x, start.z)
  const from = new Vector2(), to = new Vector2(), land = new Vector2(), dir = new Vector2(), v2 = new Vector2()
  let yaw = start.yaw
  let effort = 0 // how much the walker means it, 0..1.3
  /** 0..1 past a walk: in snow this deep, running is climbing out of one hole into the next. */
  let run = 0
  let wait = 0
  let back = 1
  let steps = 0
  let broken = false
  const drop = spring(0, 3.3, 0.16) // the body follows the foot down, late
  const sway = spring(0, 1.15, 0.05)
  const nod = spring(0, 1.8, 0.22)
  const roll = spring(0, 1.2, 0.1)
  const surge = spring(0, 1.6, 0.12)
  let base = (left.at.y + right.at.y) / 2
  drop.set(base)
  const eye = new Vector3(start.x, base + EYE, start.z)
  const speed = { value: 0 }

  function plan() {
    // Where the weight wants to be at the end of this step, and where the other boot must be to catch it.
    const cx = Math.cos(yaw), sx = Math.sin(yaw)
    dir.set(-sx, -cx)
    const L = stride * back * (back < 0 ? 0.7 : 1)
    const lateral = HIP * swing.side
    v2.set(stance.hold.x - cx * HIP * stance.side, stance.hold.y + sx * HIP * stance.side) // stance, seen from the middle line
    to.copy(v2).addScaledVector(dir, L / 2)
    land.copy(to).addScaledVector(dir, L / 2)
    land.x += cx * lateral; land.y -= sx * lateral
    stopAt(body, pushOut(to, 0.24), 0.32)
    stopAt(body, pushOut(land, 0.1), 0.2)
  }

  function begin(first: boolean) {
    const last = swing
    phase = 0
    steps++
    from.copy(body)
    stride = (0.6 + 0.12 * (effort - 0.8) + 0.17 * run) * (1 + (rnd() - 0.5) * 0.08) * (first ? 0.62 : 1)
    // Uphill is slower and shorter.
    const ahead = ground(body.x - Math.sin(yaw) * 0.8, body.y - Math.cos(yaw) * 0.8) - ground(body.x, body.y)
    stride *= 1 - clamp(ahead * 0.55, -0.08, 0.3)
    T = (0.78 - 0.13 * (effort - 0.8) - 0.2 * run) * (1 + (rnd() - 0.5) * 0.06) * (1 + clamp(ahead * 0.5, -0.05, 0.3))
    last.from.copy(last.at); last.fromYaw = last.yaw; last.fromPitch = last.pitch
    last.down = false
  }

  /** `want` 0..1.3 is how fast, `heading` where to. */
  function step(dt: number, want: number, heading: number) {
    back = want < 0 ? -1 : want > 0 ? 1 : back
    want = Math.abs(want)
    effort = damp(effort, want, want > effort ? 5 : 7, dt)
    run = clamp((effort - 1) / 0.29)
    // The body turns as a whole and cannot spin on the spot while a foot is stuck in the snow.
    const turn = Math.atan2(Math.sin(heading - yaw), Math.cos(heading - yaw))
    const rate = phase < 1 ? 2.6 : 1.4
    yaw += clamp(turn * (1 - Math.exp(-4 * dt)), -rate * dt, rate * dt)

    if (phase >= 1) {
      wait += dt
      const feetOff = Math.hypot(stance.hold.x - swing.hold.x, stance.hold.y - swing.hold.y)
      const twist = Math.abs(Math.atan2(Math.sin(yaw - (left.yaw + right.yaw) / 2), Math.cos(yaw - (left.yaw + right.yaw) / 2)))
      if (want > 0.05 && wait > 0.02) begin(true)
      else if (feetOff > HIP * 2 + 0.16 || twist > 0.75) { effort = 0; begin(false); stride = 0 }
    }
    if (phase < 1) {
      // On the first step you stop breathing: the body waits on the crust, drops, and has to find its balance again.
      const s0 = stance, pace = !s0.first ? 1 : s0.crust ? 0.3 : s0.since < HOLD + 0.5 ? 0.55 : 1
      phase = Math.min(1, phase + (dt * pace) / T)
      const stopping = want < 0.05 && phase < 0.62
      if (stopping) stride = damp(stride, 0, 9, dt)
      if (phase < 0.72) plan()
      // Down into the step, over it, and out: the weight never moves evenly.
      const p = phase, e = p - (0.3 / 6.283) * (Math.sin(6.283 * (p - 0.06)) + Math.sin(6.283 * 0.06))
      const bx = from.x + (to.x - from.x) * e, bz = from.y + (to.y - from.y) * e
      stopAt(body, v2.set(bx, bz), 0.25)
      speed.value = damp(speed.value, Math.hypot(v2.x - body.x, v2.y - body.y) / dt, 14, dt)
      body.copy(v2)

      // The free boot: pulled straight up out of its hole first, then through, heel ready.
      const f = swing
      const up = smooth(p, 0, 0.36), over = smooth(p, 0.14, 0.93), low = smooth(p, 0.72, 1)
      const x = f.from.x + (land.x - f.from.x) * over, z = f.from.z + (land.y - f.from.z) * over
      const top = tread(x, z)
      const small = clamp(Math.hypot(land.x - f.from.x, land.y - f.from.z) / 0.8, 0.45, 1)
      const lift = (0.115 + 0.03 * effort + 0.15 * run) * small * (1 - low) + 0.012 * low
      const hole = f.from.y - tread(f.from.x, f.from.z)
      f.at.set(x, top + hole * (1 - up) + lift * Math.sin(Math.min(1, up) * Math.PI * 0.5), z)
      f.yaw = f.fromYaw + Math.atan2(Math.sin(yaw - f.side * 0.13 - f.fromYaw), Math.cos(yaw - f.side * 0.13 - f.fromYaw)) * over
      f.pitch = -(0.62 + 0.2 * run) * small * Math.sin(smooth(p, 0, 0.42) * Math.PI) * (1 - smooth(p, 0.3, 0.6)) + 0.2 * small * smooth(p, 0.55, 0.9)
      f.sunk = Math.max(0, top - f.at.y)
      f.speed = 0
      f.pull = clamp(-hole * (1 - up) * 14) * smooth(p, 0, 0.08)
      f.load = damp(f.load, 0, 26, dt)
      if (hole * (1 - up) < -0.004) on.press(f, dt)
      else if (f.open) { f.open = false; on.leave(f, stride) }

      if (phase >= 1) {
        if (f.open) on.leave(f, stride)
        f.hold.set(x, z)
        f.down = true; f.crust = true; f.pull = 0; f.sunk = 0; f.speed = 0; f.deepest = 0; f.since = 0; f.load = 0; f.open = true
        f.snow = snowAt(x, z); f.seed = rnd() * 60; f.first = false
        if (!broken && !f.snow.board && !f.snow.hard) { broken = f.first = true; f.snow = { depth: f.snow.depth * 1.22, crust: 1, hard: false } }
        on.touch(f)
        const s = stance; stance = swing; swing = s
        wait = 0
        if (want > 0.05) begin(false)
      }
    } else {
      speed.value = damp(speed.value, 0, 6, dt)
      // Standing, the weight drifts from one leg to the other, as it does.
      const mx = (left.hold.x + right.hold.x) / 2, mz = (left.hold.y + right.hold.y) / 2
      body.x = damp(body.x, mx, 1.6, dt); body.y = damp(body.y, mz, 1.6, dt)
    }

    // ---------- weight on snow
    for (const f of feet) {
      if (!f.down) continue
      f.since += dt
      const alone = phase < 1 && swing !== f && !swing.down
      const w = alone ? 1.06 : phase < 1 ? 0.2 : 0.5
      // The heel takes it at once, the rest arrives as the body comes over.
      f.load = damp(f.load, w * smooth(f.since, -0.03, 0.26), 22, dt)
      const n = 4, h = dt / n
      for (let i = 0; i < n; i++) {
        const strong = f.snow.crust
        if (f.crust) {
          // It bends a few millimetres, creaks, and lets go all at once.
          const bend = 0.011 * (0.4 + strong)
          f.speed = (bend * f.load * 1.6 - f.sunk) * 30
          if (f.first ? f.since > HOLD : f.sunk > bend * 0.8 || f.since > 0.05 + 0.055 * strong) { f.crust = false; f.speed = f.snow.board ? 0 : f.first ? 1.15 : 0.5 + 0.35 * strong; if (!f.snow.board) on.crack(f, clamp(0.4 + strong * 0.6)) }
        } else {
          // Powder pushes back harder the more it is packed.
          const room = f.snow.depth * (f.snow.hard ? 0.86 : 0.6), k = f.sunk / room
          const back = 0.1 * k + 0.95 * k * k * k * k
          f.speed += ((f.load - back) * 11.5 - f.speed * (5 + 15 * k)) * h
          if (f.speed < 0) f.speed = 0
        }
        f.sunk += f.speed * h
      }
      f.deepest = Math.max(f.deepest, f.sunk)
      const standing = f === stance || phase >= 1
      // Rolling off: heel comes up while the toe still digs.
      const off = !standing ? 0 : phase < 1 ? smooth(phase, 0.62, 1) : 0
      f.pitch = damp(f.pitch, -0.2 * off * (stride / 0.6), f.since < 0.2 ? 13 : 9, dt)
      f.at.set(f.hold.x, tread(f.hold.x, f.hold.y) - f.sunk, f.hold.y)
      if (f.speed > 0.004) on.press(f, dt)
    }

    // ---------- the head on top of all this
    const s = stance
    // You climb onto each step, it holds you for an instant, and then it lets you down.
    const room = s.snow.depth * (s.snow.hard ? 0.86 : 0.6), soft = clamp(room / 0.13)
    const climb = s.first ? 0.3 : CLIMB + 0.12 * run
    const level = swing.down ? (s.at.y + swing.at.y) / 2 : s.at.y - climb * Math.max(0, room - s.sunk) + climb * s.sunk * smooth(phase, 0.46, 1)
    base += (level - base) * (1 - Math.exp(-dt * (swing.down ? 7 : 26)))
    const mid = phase < 1 ? Math.sin(phase * Math.PI) : 0
    const arc = phase < 1 ? (mid * 0.022 - 0.026 * (stride / 0.6) * (1 - mid)) * (1 - soft * 0.8) + run * 0.05 * (Math.sin((phase - 0.12) * 6.283) - 0.2) : 0
    drop.target = base + arc
    drop.step(dt)
    sway.target = phase < 1 ? -swing.side * (0.026 + 0.016 * run) * Math.sin(phase * Math.PI) : 0
    sway.step(dt)
    nod.target = -clamp(s.speed, 0, 1) * (s.first ? 0.095 : 0.05 + 0.05 * run) * (phase < 1 ? 1 : 0.4)
    nod.step(dt)
    roll.target = phase < 1 ? swing.side * (0.011 + 0.013 * run) * Math.sin(phase * Math.PI) : 0
    roll.step(dt)
    surge.target = phase < 1 ? 0.03 * Math.sin((phase - 0.2) * 6.283) * effort : 0
    surge.step(dt)
    eye.set(
      body.x + Math.cos(yaw) * sway.value - Math.sin(yaw) * (0.07 + surge.value),
      drop.value + EYE,
      body.y - Math.sin(yaw) * sway.value - Math.cos(yaw) * (0.07 + surge.value),
    )
  }

  function put(x: number, z: number, y: number) {
    for (const f of feet) if (f.open) { f.open = false; on.leave(f, 0.4) }
    yaw = y; body.set(x, z); phase = 1; effort = 0
    for (const f of feet) set(f, x, z, y, 0)
    base = (left.at.y + right.at.y) / 2
    drop.set(base); sway.set(0); surge.set(0)
    eye.set(x - Math.sin(y) * 0.07, base + EYE, z - Math.cos(y) * 0.07)
  }
  function set(f: Foot, x: number, z: number, y: number, ahead: number) {
    f.hold.set(x + Math.cos(y) * HIP * f.side - Math.sin(y) * ahead, z - Math.sin(y) * HIP * f.side - Math.cos(y) * ahead)
    f.snow = snowAt(f.hold.x, f.hold.y); f.sunk = f.deepest = f.snow.depth * 0.5; f.down = true; f.crust = f.first = false; f.speed = 0; f.since = 99; f.pitch = 0; f.open = false
    f.yaw = y - f.side * 0.12
    f.at.set(f.hold.x, tread(f.hold.x, f.hold.y) - f.sunk, f.hold.y)
  }

  return {
    feet, left, right, body, eye, step, put,
    get yaw() { return yaw }, set yaw(v: number) { yaw = v },
    get phase() { return phase }, get steps() { return steps }, get speed() { return speed.value }, get effort() { return effort }, get run() { return run },
    get nod() { return nod.value }, get roll() { return roll.value }, get standing() { return phase >= 1 }, get hips() { return drop.value + 0.9 },
    get onIce() { return pondness(body.x, body.y) < 1 },
    /** Be here in the middle of walking: one boot has just come down in front, the other is about to leave. */
    march(x: number, z: number, y: number) {
      put(x, z, y)
      effort = 1
      stance = left; swing = right
      set(stance, x, z, y, 0.31); set(swing, x, z, y, -0.31)
      drop.set(base - 0.015); speed.value = 0.8
      begin(false)
    },
  }
}
