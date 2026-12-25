import { clamp, damp, drift, random, smooth } from '@core/feel'

export type Kind = 'motorway' | 'country' | 'town' | 'street'
/** How each road is lit and how fast it goes by. Distances in metres, speeds in metres a second. */
export const ROADS: Record<Kind, { cell: number; speed: number; from: number }> = {
  motorway: { cell: 46, speed: 24, from: 0 },
  /** No lamps at all. Half a minute of it. */
  country: { cell: 40, speed: 14, from: 0.33 },
  town: { cell: 32, speed: 10.5, from: 0.43 },
  street: { cell: 36, speed: 6.8, from: 0.68 },
}
/** How often each lamp at the crossing comes on, a second. */
export const BEAT = 0.92
/** Seconds after the car has stopped at the crossing: the train comes, its last carriage is past, they may go. */
export const TRAIN = { from: 3.2, to: 12.6, gone: 14.8, speed: 13, long: 5 * 21 }
export const roadAt = (way: number): Kind => (way < ROADS.country.from ? 'motorway' : way < ROADS.town.from ? 'country' : way < ROADS.street.from ? 'town' : 'street')
/** How much of the way goes by in a second with your eyes open. */
export const PACE = 1 / 430

/**
 * The journey as numbers: how far along the night we are (`way`, 0 to 1), how fast, how the body of the car moves.
 * Eyes open, the way home takes about seven minutes. Eyes shut, it goes by like it did.
 */
export function drive() {
  const r = random('drive'), RAILS = [8.6, 10.1, 11.2, 12.7]
  let rails = 0
  const d = {
    way: 0, s: 0, v: 24, a: 0, rain: 0, wind: 1,
    /** Sideways pull of a bend, -1..1, and the wheel that makes it. */
    bend: 0, bendWant: 0, bendFor: 6,
    /** Bumps through the seat: one number for camera, seat and sound. */
    bump: 0, bumpV: 0, rough: 0,
    /** Something to look at beside the road: nobody drives past it at full speed. Set by the road. */
    slow: 99,
    /** A level crossing: where the car waits, for how long it has, and whether the train is through. Set by the road. */
    gate: null as null | { at: number; waited: number; open: boolean },
    /** Held at a red light, or home. */
    red: 0, stopped: 0, waited: 0, lights: 'none' as 'none' | 'coming' | 'red' | 'green' | 'done',
    indicator: 0 as -1 | 0 | 1, indicatorFor: 0, tick: 0, on: false,
    arriving: false, home: false,
    /** Where the car will have stopped, once that is decided. */
    until: 0,
    plan: null as null | { v: (t: number) => number; n: number; of: number },
    /** From here on somebody has written down how it slows. Returns how far that takes us. */
    follow(v: (t: number) => number, seconds: number) {
      const of = Math.round(seconds * 240)
      let sum = 0
      for (let i = 0; i < of; i++) sum += v(i / 240) / 240
      d.plan = { v, n: 0, of }
      d.arriving = true
      d.until = d.s + sum
      return sum
    },
    again() { d.way = 0; d.v = 24; d.a = 0; d.rain = 0; d.lights = 'none'; d.red = 0; d.indicator = 0; d.on = false; d.arriving = d.home = false; d.plan = null; d.gate = null; d.bend = d.bendWant = 0 },
    speedScale: 1,
    joint: 0,
    hits: [] as { at: 'joint' | 'cat' | 'bump'; k: number }[],
    step(dt: number, shut: number, shutFor: number) {
      const kind = roadAt(d.way)
      // Time runs away once you are really under.
      const under = smooth(shutFor, 1.2, 5)
      const pace = d.arriving ? 0 : (1 + 2.5 * smooth(d.way, 0.7, 0.85)) * PACE + under * (1 / 34)
      const waits = !!d.gate && !d.gate.open && d.gate.waited > 0
      if (d.lights !== 'red' && !(waits && !under)) d.way = Math.min(1, d.way + dt * pace)
      d.rain = damp(d.rain, smooth(d.way, 0.13, 0.22) * (1 - smooth(d.way, 0.55, 0.66)), 0.8, dt)

      // One red light, in town, that somebody sits through.
      if (d.lights === 'none' && d.way > 0.54 && d.way < 0.62 && shut < 0.5) { d.lights = 'coming'; d.waited = 0 }
      if (d.lights === 'coming') { d.waited += dt; if (d.v < 0.12) { d.lights = 'red'; d.waited = 0; d.indicator = 1; d.indicatorFor = 12 } }
      if (d.lights === 'red') { d.waited += dt; if (d.waited > 9 || shutFor > 4) d.lights = 'green' }
      if (d.lights === 'green' && d.way > 0.66) d.lights = 'done'

      let want = ROADS[kind].speed * (1 + 0.07 * drift(d.s * 0.004, 3))
      // The last roads are slower the nearer they get.
      if (kind === 'street') want *= 1 - 0.18 * smooth(d.way, 0.85, 1)
      want = Math.min(want, d.slow)
      if (d.lights === 'coming') want = 0
      if (d.lights === 'red') want = 0
      if (d.arriving) want = 0
      const rate = d.arriving ? 0.42 : want === 0 ? 0.62 : d.lights === 'green' ? 0.35 : 0.3
      const before = d.v
      if (d.plan) {
        const p = d.plan, to = Math.min(p.of, p.n + Math.round(dt * 240))
        for (; p.n < to; p.n++) d.s += p.v(p.n / 240) / 240
        d.v = p.n < p.of ? p.v(p.n / 240) : 0
        if (p.n >= p.of) d.s = d.until
      } else {
        d.v = damp(d.v, want, rate, dt)
        if (want === 0) d.v = Math.max(0, d.v - dt * 0.55)
        if (d.gate && !d.gate.open) {
          const left = d.gate.at - d.s
          d.v = left < 0.03 ? 0 : Math.min(d.v, Math.sqrt(1.5 * left))
          if (d.v < 0.25) d.gate.waited += dt
          if (d.gate.waited > TRAIN.gone || shutFor > 4) d.gate.open = true
        }
        // Two rails, front wheels and back.
        if (d.gate?.open && d.gate.waited > 0 && rails < RAILS.length && d.s - d.gate.at > RAILS[rails]) { const k = 0.75 + 0.25 * r(); d.hits.push({ at: 'bump', k: k * 0.6 }); d.bumpV += 0.36 * k; rails++ }
        if (!d.gate) rails = 0
      }
      d.a = damp(d.a, (d.v - before) / Math.max(dt, 1e-4), 6, dt)
      if (!d.plan) d.s += d.v * dt

      d.bendFor -= dt
      if (d.bendFor < 0) {
        const tight = kind === 'motorway' ? 0.22 : kind === 'country' ? 0.4 : kind === 'town' ? 0.45 : 0.8
        d.bendWant = d.plan || r.chance(0.45) ? 0 : r.range(-tight, tight)
        d.bendFor = kind === 'motorway' ? r.range(7, 16) : r.range(3, 8)
        if (kind !== 'motorway' && Math.abs(d.bendWant) > 0.42 && !d.indicator && d.lights !== 'red') { d.indicator = d.bendWant > 0 ? 1 : -1; d.indicatorFor = r.range(3.2, 5) }
      }
      d.bend = damp(d.bend, d.bendWant * clamp(d.v / 5), 0.9, dt)

      // Blinker: 1.4 a second, like they all are.
      if (d.indicator) {
        d.indicatorFor -= dt
        d.tick += dt * 1.42
        d.on = d.tick % 1 < 0.5
        if (d.indicatorFor < 0 && d.lights !== 'red') { d.indicator = 0; d.on = false; d.tick = 0 }
      }

      // Tar joints on the motorway come in pairs, front wheels then back. In the streets it is patches and covers.
      const every = kind === 'motorway' ? 23 : kind === 'country' ? 27 : kind === 'town' ? 31 : 19
      const n = Math.floor(d.s / every)
      if (n !== d.joint && !d.plan) { d.joint = n; const k = kind === 'motorway' ? r.range(0.35, 0.6) : r.range(0.3, 1.1); d.hits.push({ at: kind === 'motorway' ? 'joint' : 'bump', k }); d.bumpV += k * (kind === 'motorway' ? 0.22 : 0.34) }
      d.rough = clamp(d.v / 24) * (0.75 + 0.25 * drift(d.s * 0.05, 9))
      const w = 9.5
      d.bumpV += (-w * w * d.bump - 2 * w * 0.28 * d.bumpV) * dt
      d.bump += d.bumpV * dt
    },
  }
  return d
}
export type Drive = ReturnType<typeof drive>
