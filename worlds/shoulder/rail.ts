import { clamp, damp, drift, random, smooth, spring } from '@core/feel'

export type Place = 'city' | 'bridge' | 'tunnel' | 'suburb' | 'station'
/** `pull` leans everyone sideways, `curve` pushes them forward or back in their seats. Metres per second squared. */
interface Leg { place: Place; seconds: number; speed: number; curve?: number; jolts?: number }

const CAR = 18
/** Where the wheels meet a joint, in metres after the first axle: two bogies that belong to neighbouring cars. */
const AXLES = [0, 2.3, 5.4, 7.7]

export interface Rail {
  speed: number
  travel: number
  /** Felt sideways, along the car. */
  pull: number
  /** Felt front to back. */
  curve: number
  /** Metres the floor is off its springs. */
  bounce: number
  shiver: number
  place: Place
  /** 0..1 of each place, eased, for the light, the window and the sound. */
  mix: Record<Place, number>
  /** 0..1, how open the doors are. */
  doors: number
  /** Seconds until the doors open, or negative while standing. Infinity when no stop is near. */
  stopIn: number
  /** 1 with current, 0 in the dead stretch of wire over the river, and slowly up again as the tubes strike one by one. */
  power: number
  elapsed: number
  on(ev: 'clack' | 'jolt' | 'doors' | 'close' | 'brake' | 'leave' | 'enter' | 'dark' | 'light', f: (k: number) => void): void
  jolt(k: number): void
  goto(place: Place, seconds?: number): void
  step(dt: number): void
}

export function rail(): Rail {
  const rnd = random('last train')
  const on: Record<string, ((k: number) => void)[]> = {}
  const say = (ev: string, k = 1) => { const l = on[ev]; if (l) for (let i = 0; i < l.length; i++) l[i](k) }
  const bounce = spring(0, 1.5, 0.72)
  const shiver = spring(0, 9, 0.8)
  const line: Leg[] = [
    { place: 'city', seconds: 40, speed: 17, jolts: 1 },
    { place: 'city', seconds: 30, speed: 15, curve: 0.55 },
    { place: 'station', seconds: 17, speed: 0 },
    { place: 'city', seconds: 22, speed: 16, jolts: 1 },
    { place: 'bridge', seconds: 34, speed: 18 },
    { place: 'city', seconds: 26, speed: 15, curve: -0.5, jolts: 1 },
    { place: 'tunnel', seconds: 30, speed: 19, jolts: 1 },
    { place: 'station', seconds: 15, speed: 0 },
    { place: 'suburb', seconds: 75, speed: 21, jolts: 2, curve: 0.35 },
  ]
  let leg = 0
  let left = line[0].seconds
  let joltsLeft: number[] = [18]
  let braking = false
  let accel = 0
  const r: Rail = {
    speed: 17, travel: 0, pull: 0, curve: 0, bounce: 0, shiver: 0, place: 'city', doors: 0, stopIn: Infinity, power: 1, elapsed: 0,
    mix: { city: 1, bridge: 0, tunnel: 0, suburb: 0, station: 0 },
    on(ev, f) { (on[ev] ??= []).push(f) },
    jolt(k) { bounce.kick(-0.055 * k); shiver.kick(0.16 * k); r.pull += 0.9 * k * (rnd() < 0.5 ? -1 : 1); say('jolt', k) },
    goto(place, seconds) {
      const i = line.findIndex((l) => l.place === place)
      enter(i)
      if (seconds) left = seconds
      if (place === 'station') { r.speed = 5 }
    },
    step(dt) {
      r.elapsed += dt
      const l = line[leg]
      const next = line[(leg + 1) % line.length]
      // --- speed: long soft approaches, and the last metre of a stop that always comes a little too fast
      const brakeFor = next.place === 'station' ? 13 : 0
      const stopping = brakeFor > 0 && left < brakeFor
      if (stopping && !braking) { braking = true; say('brake') }
      const standing = l.place === 'station'
      let want: number
      if (standing) want = left > 3.2 ? 0 : 0
      else if (stopping) want = Math.max(0, l.speed * smooth(left / brakeFor, 0.02, 1.25))
      else want = l.speed * (1 + drift(r.elapsed * 0.07, 4) * 0.06)
      const was = r.speed
      const limit = standing ? 3 : stopping ? 2.4 : 0.85
      r.speed += clamp(want - r.speed, -limit * dt, limit * dt)
      if (standing && r.speed < 0.02) r.speed = 0
      const a = (r.speed - was) / dt
      accel = damp(accel, a, was > 0 && r.speed === 0 ? 40 : 5, dt)
      // The train goes toward -x: braking throws you that way.
      const sway = drift(r.elapsed * 0.42, 1) * 0.16 * (r.speed / 17)
      r.pull = damp(r.pull, accel * 1.0 + sway, 9, dt)
      const bend = (l.curve ?? 0) * smooth(Math.sin(clamp(1 - left / l.seconds) * Math.PI), 0, 0.6) * (r.speed / 17)
      r.curve = damp(r.curve, bend + drift(r.elapsed * 0.36, 2) * 0.12 * (r.speed / 17), 4, dt)

      // --- wheels over joints: the sound and the bump are the same event
      const from = r.travel
      r.travel += r.speed * dt
      for (let i = 0; i < AXLES.length; i++) {
        if (Math.floor((r.travel - AXLES[i]) / CAR) !== Math.floor((from - AXLES[i]) / CAR)) {
          const k = clamp(r.speed / 17) * (i % 2 ? 0.8 : 1) * (0.8 + rnd() * 0.4)
          bounce.kick(-0.0065 * k)
          shiver.kick(0.012 * k)
          say('clack', k)
        }
      }
      r.bounce = bounce.step(dt)
      r.shiver = shiver.step(dt) + drift(r.elapsed * 13, 6) * 0.0003 * (r.speed / 17)

      // --- where we are on the line
      left -= dt
      if (joltsLeft.length && l.seconds - left > joltsLeft[0] && r.speed > 8) { joltsLeft.shift(); r.jolt(0.65 + rnd() * 0.45) }
      if (standing) {
        const since = l.seconds - left
        const open = since > 1.6 && left > 4.2
        if (open && r.doors === 0) say('doors')
        if (!open && r.doors > 0.98) say('close')
        r.doors = clamp(r.doors + (open ? dt / 0.9 : -dt / 0.8))
      } else r.doors = 0
      r.stopIn = stopping ? left : standing ? -1 : Infinity
      // Halfway over the river there is no wire for a hundred metres. The car goes dark and rolls on.
      const over = l.seconds - left, dead = l.place === 'bridge' && over > 9 && over < 16.5
      if (dead && r.power === 1) say('dark')
      if (!dead && r.power === 0) say('light')
      r.power = clamp(r.power + (dead ? -dt / 0.22 : dt / 2.6))
      if (left <= 0) enter((leg + 1) % line.length)
      for (const k of Object.keys(r.mix) as Place[]) {
        // A platform slides in at the speed of the train, a tunnel mouth is a door.
        const here = k === l.place || (k === 'station' && stopping && left < 5.5) ? 1 : 0
        const rate = k === 'tunnel' ? 3.2 : k === 'station' ? 0.9 : 0.55
        r.mix[k] = damp(r.mix[k], here, rate, dt)
      }
    },
  }
  function enter(i: number) {
    const was = line[leg].place
    leg = i
    const l = line[leg]
    left = l.seconds * (l.place === 'station' ? 1 : 0.85 + rnd() * 0.3)
    joltsLeft = Array.from({ length: l.jolts ?? 0 }, () => 6 + rnd() * (left - 20)).sort((a, b) => a - b)
    braking = false
    r.place = l.place
    if (was === 'station') say('leave')
    say('enter')
  }
  return r
}
