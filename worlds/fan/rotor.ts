// The one machine both the sound and the picture obey. It runs inside the AudioWorklet; the picture only reads it.
// Units: revolutions and seconds. No imports, because the worklet loads this file too.

export const BLADES = 3
/** Revolutions per second the motor settles at for keys 0..3. Key 3 sits just under the 100 Hz pulse of the street lamp. */
export const SPEEDS = [0, 9.4, 13.1, 16.62] as const
/** The oscillation crank is geared to the motor shaft, so a slow fan also turns its head slowly. */
const CRANK = 1 / 128
export const SWING = 0.66
const SYNC = 25

export interface RotorState {
  /** Revolutions since the start. Never wrapped: 64-bit floats hold months of this. */
  turn: number
  /** Revolutions per second. */
  speed: number
  /** Radians the head has turned, positive to the viewer's right. */
  yaw: number
  yawSpeed: number
  /** Metres-ish of shake of the head on its neck. Peaks when the speed crosses the neck's own resonance. */
  shake: number
  /** Mains voltage, 1 is normal. */
  mains: number
  /** Motor pull, 0..1: loud hum while it fights up to speed. */
  effort: number
}

export class Rotor {
  turn = 0.11
  speed = 0
  yaw = 0
  yawSpeed = 0
  shake = 0
  mains = 1
  effort = 0
  key = 0
  swinging = false
  /** Set by the owner; eased here, like a loaded street transformer. */
  mainsTarget = 1
  crank = 0
  private engaged = 0
  private sx = 0
  private sv = 0
  private breeze = 0

  /** Advance by dt seconds. The worklet calls it once per 128 samples, the silent fallback once per frame. */
  step(dt: number) {
    this.mains += (this.mainsTarget - this.mains) * (1 - Math.exp(-dt * 2.6))
    const w = this.speed
    const a = Math.abs(w)
    const target = SPEEDS[this.key]
    let torque = 0
    if (target > 0) {
      const need = drag(target)
      const slip = 1 - target / SYNC
      // A capacitor motor is weak from standstill and pulls hardest near two thirds of full speed.
      const curve = (0.55 + 0.45 * smooth(w / 11)) * (1 - w / SYNC)
      torque = (need / slip) * this.mains * this.mains * curve / (0.55 + 0.45 * smooth(target / 11))
      this.effort += (clamp((target - w) / target) - this.effort) * (1 - Math.exp(-dt * 9))
    } else this.effort *= Math.exp(-dt * 30)

    // One blade is a little heavy. Nobody sees it until the last turn, when it swings back.
    const heavy = -0.42 * Math.sin((this.turn - 0.36) * 6.283185)
    let acc = torque - Math.sign(w) * (drag(a) - DRY) + heavy
    acc += this.breeze
    const next = w + acc * dt
    // Dry friction: strong enough to hold it still, not strong enough to stop it early.
    const grip = DRY * dt
    this.speed = Math.abs(next) <= grip && Math.abs(torque + heavy) < DRY * 1.2 ? 0 : next - Math.sign(next) * Math.min(grip, Math.abs(next))
    this.turn += this.speed * dt

    // The knob pulls a dog clutch in: the crank takes a moment to pick up the head.
    this.engaged += ((this.swinging ? 1 : 0) - this.engaged) * (1 - Math.exp(-dt * 5))
    this.crank += this.speed * CRANK * this.engaged * dt
    const before = this.yaw
    const aim = Math.sin(this.crank * 6.283185) * SWING
    this.yaw += (aim - this.yaw) * (1 - Math.exp(-dt * 14))
    this.yawSpeed = (this.yaw - before) / dt

    // Unbalanced mass on a springy neck, resonance at 6.4 turns a second. Integrated finely so it stays true at 60 Hz.
    const n = Math.max(1, Math.ceil(dt / 0.003))
    const h = dt / n
    const k = 6.4 * 6.283185
    for (let i = 0; i < n; i++) {
      const push = this.speed * this.speed * Math.cos((this.turn - (n - i) * this.speed * h) * 6.283185) * 0.021
      this.sv += (push - k * k * this.sx - 2 * 0.055 * k * this.sv) * h
      this.sx += this.sv * h
    }
    this.shake = this.sx
  }

  /** A hand or a gust on the blades. */
  puff(v: number) { this.breeze = v }

  read(out: RotorState) {
    out.turn = this.turn; out.speed = this.speed; out.yaw = this.yaw; out.yawSpeed = this.yawSpeed
    out.shake = this.shake; out.mains = this.mains; out.effort = this.effort
    return out
  }
}

/** What air and bearings take away, in revolutions per second squared. */
const DRY = 0.2
const drag = (w: number) => 0.013 * w * w + 0.12 * w + DRY
const clamp = (x: number) => (x < 0 ? 0 : x > 1 ? 1 : x)
const smooth = (x: number) => { const k = clamp(x); return k * k * (3 - 2 * k) }
