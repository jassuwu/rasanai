import { clamp } from '@core/feel'
import { DOOR } from './plan'

export const WIDTH = DOOR.x1 - DOOR.x0
/** As far as it goes before it meets the coat hooks. */
export const WIDE = 1.72

export interface DoorEvents {
  /** The tongue rides up on the plate. */
  touch(v: number): void
  /** The tongue falls into its hole. `v` is how hard, 0..1. */
  click(v: number): void
  release(): void
  bump(v: number): void
  bolt(closed: boolean): void
}

/**
 * A light wooden door, hung a little out of true so that it always wants to be shut. Everything that is heard and seen of
 * it comes from these few numbers.
 */
export function makeDoor(on: DoorEvents) {
  const I = 3.4 // kg m2
  let rest = 0
  let u = 0
  let acc = 0
  const d = {
    angle: 0, speed: 0,
    /** 0 up .. 1 pressed */
    handle: 0, handleV: 0,
    latched: false,
    /** 0 back .. 1 shot home */
    bolt: 0, boltTo: 0,
    held: false,
    /** Keeps a wide door open, once there is a reason to walk through it. */
    stay: false,
    /** Metres of air between the leaf and the frame. */
    get gap() { return Math.max(0, Math.sin(Math.min(d.angle, 1.57)) * WIDTH) },
    get open() { return clamp(d.angle / 1.35) },
    grab() {
      d.held = true
      d.boltTo = 0
      u = Math.pow(clamp(d.angle / WIDE), 1 / 1.7)
    },
    /** Screen heights moved, toward you or toward the hinge. */
    pull(amount: number) { u = clamp(u + amount * 0.95, -0.04, 1.02) },
    get wanted() { return u },
    drop() { d.held = false },
    /** Knuckles on the other side. It stays shut, but nothing on it stays still. */
    knock(v: number) { if (!d.latched) return; d.speed += 0.27 * v; d.handleV += 6.5 * v; d.rattle = v },
    /** 1 just after a knock, dying away. */
    rattle: 0, ringing: 0,
    set(angle: number) { d.angle = angle; d.speed = 0; d.latched = angle <= 0.001; u = 0 },
    lock() { d.boltTo = 1 },
    step(dt: number) {
      acc += Math.min(dt, 0.05); d.ringing += dt; d.rattle *= Math.exp(-8 * dt)
      const h = 1 / 480
      while (acc >= h) { acc -= h; sub(h) }
    },
  }

  function sub(h: number) {
    const target = WIDE * Math.pow(clamp(u), 1.7)
    // hand on the lever: it goes down while you pull, and springs back when you let go
    const wantHandle = d.held && (d.latched || d.angle < 0.12 || d.handle > 0.5) && (target > 0.0004 || d.angle > 0.02) && u > -0.01 ? 1 : d.held ? 0.25 : 0
    d.handleV += ((wantHandle - d.handle) * (d.held ? 420 : 900) - d.handleV * (d.held ? 34 : 38)) * h
    d.handle += d.handleV * h
    if (d.handle < 0) { d.handle = 0; if (d.handleV < 0) d.handleV *= -0.32 }
    if (d.handle > 1) { d.handle = 1; if (d.handleV > 0) d.handleV *= -0.15 }

    const before = d.bolt
    d.bolt += clamp(d.boltTo - d.bolt, -9 * h, 9 * h)
    if (before < 1 && d.bolt >= 1) on.bolt(true)
    if (before > 0.96 && d.bolt <= 0.96) on.bolt(false)

    const s = Math.sin(Math.min(d.angle, 1.57)) * WIDTH
    let torque = -(3.7 + 1.2 * Math.sin(Math.min(d.angle, 1.4))) // the hang
    if (d.stay && !d.held && d.angle > 0.5) torque = (1.6 - d.angle) * 9 + 1
    torque -= d.speed * 0.95
    // a tiled room is a bottle: the last hand's width of air has to get out past the edge
    const squeeze = 1 / (1 + Math.pow(s / 0.055, 2))
    torque -= d.speed * squeeze * (d.speed < 0 ? 7.5 : 3.2)
    if (d.held) torque += clamp((target - d.angle) * 1500 - d.speed * 105, -120, 120)

    if (d.latched) {
      if (d.handle > 0.62 && d.bolt < 0.4 && d.held) { d.latched = false; rest = 0; on.release() } else {
        // closed is not solid: there is a millimetre of play, and the bass uses it
        torque = clamp(d.held ? (target - d.angle) * 700 : 0, -20, 30) - d.angle * 9000 - d.speed * 60
        d.speed += (torque / I) * h
        d.angle = Math.max(0, d.angle + d.speed * h)
        return
      }
    }
    const tongue = 1 - clamp(d.handle * 1.5)
    if (s < 0.013 && tongue > 0.15 && d.speed <= 0.02) {
      if (rest === 0) on.touch(clamp(-d.speed / 1.2))
      rest += h
      const slip = clamp(1 - (rest - 0.05) / 0.42)
      torque += (13 * slip * slip + 1.2) * tongue * WIDTH - d.speed * 26 * slip
    } else if (s > 0.02) rest = 0

    d.speed += (torque / I) * h
    d.angle += d.speed * h
    if (d.angle > WIDE) { if (d.speed > 0.35) on.bump(clamp(d.speed / 5)); d.angle = WIDE; d.speed *= -0.22 }
    if (d.angle <= 0) {
      const v = clamp(-d.speed / 2.4)
      d.angle = 0
      if (d.handle < 0.55) { d.latched = true; rest = 0; d.speed = v * 0.12; on.click(v) } else { if (d.speed < -0.25) on.touch(v); d.speed *= -0.2 }
    }
  }
  return d
}
export type DoorState = ReturnType<typeof makeDoor>
