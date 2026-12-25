import { STOREY } from './car.ts'

/**
 * How the car moves. A trip is planned as a motor would run it, then the car hangs from that plan on a rope: the lag
 * at the start, the shiver, the overshoot and the settling all come from the rope, not from curves. A trip is a pure
 * function of its record, so everyone who has the record and the server's clock feels the same lurch.
 */
export interface Leg { a: number; b: number; t: number; s?: [at: number, seconds: number] }

const RATE = 120
const TOP = 1.9
const RISE = 1.9
const FALL = 1.8
const CREEP = 0.15
const CREEPING = 0.6
const BRAKE = 0.08
const ROPE_HZ = 1.2
const ROPE_DAMP = 0.17
const SETTLE = 3.2

export interface Trip {
  /** seconds until the brake holds it at the floor */
  arrive: number
  seconds: number
  y: Float32Array
  v: Float32Array
  a: Float32Array
  motor: Float32Array
}
export interface Feel { y: number; v: number; a: number; motor: number; arrived: boolean; seconds: number; stalled: number }

const s01 = (u: number) => (u <= 0 ? 0 : u >= 1 ? 1 : u * u * (3 - 2 * u))

/** Motor speed over a distance, always the same shape: lean in, run, ease off, creep, clamp. */
function plan(distance: number) {
  const tail = CREEP * CREEPING + CREEP * BRAKE * 0.5
  const free = distance - tail - CREEP * FALL * 0.5
  const top = Math.min(TOP, free / (RISE * 0.5 + FALL * 0.5))
  const cruise = Math.max(0, (free - top * (RISE + FALL) * 0.5) / top)
  const t1 = RISE, t2 = t1 + cruise, t3 = t2 + FALL, t4 = t3 + CREEPING, t5 = t4 + BRAKE
  return {
    end: t5,
    at(t: number) {
      if (t < t1) return top * s01(t / RISE)
      if (t < t2) return top
      if (t < t3) return CREEP + (top - CREEP) * (1 - s01((t - t2) / FALL))
      if (t < t4) return CREEP
      return t < t5 ? CREEP * (1 - (t - t4) / BRAKE) : 0
    },
  }
}

const trips = new Map<string, Trip>()

export function trip(leg: Leg): Trip {
  const key = `${leg.a}|${leg.b}|${leg.s?.[0] ?? ''}|${leg.s?.[1] ?? ''}`
  let hit = trips.get(key)
  if (!hit) trips.set(key, (hit = run(leg)))
  if (trips.size > 24) trips.delete(trips.keys().next().value!)
  return hit
}

function run(leg: Leg): Trip {
  const from = leg.a * STOREY
  const distance = Math.abs(leg.b - leg.a) * STOREY
  const dir = Math.sign(leg.b - leg.a)
  if (!dir) {
    const zero = new Float32Array(2)
    return { arrive: 0, seconds: 0, y: Float32Array.of(from, from), v: zero, a: zero, motor: zero }
  }
  const speeds: number[] = []
  let gone = 0
  const push = (f: (t: number) => number, seconds: number) => {
    const n = Math.round(seconds * RATE)
    for (let i = 0; i < n; i++) { const v = f((i + 0.5) / RATE); speeds.push(v); gone += v / RATE }
  }
  const first = plan(distance)
  if (leg.s) {
    const [at, hold] = leg.s
    push(first.at, at)
    const v = first.at(at)
    // the emergency brake: a third of a second, no manners
    push((t) => v * (1 - t / 0.34), 0.34)
    push(() => 0, hold)
    const rest = plan(distance - gone)
    push(rest.at, rest.end)
  } else push(first.at, first.end)
  // rounding to whole steps leaves a hair's breadth; the last creep absorbs it
  const fix = (distance - gone) / (CREEPING * RATE)
  const from2 = speeds.length - Math.round((CREEPING + BRAKE) * RATE)
  for (let i = 0; i < Math.round(CREEPING * RATE); i++) speeds[from2 + i] += fix
  const arrive = speeds.length / RATE
  const n = speeds.length + Math.round(SETTLE * RATE)
  const y = new Float32Array(n), v = new Float32Array(n), a = new Float32Array(n), motor = new Float32Array(n)
  const w = ROPE_HZ * Math.PI * 2
  let plannedY = 0, carY = 0, carV = 0
  const sub = 4, h = 1 / RATE / sub
  for (let i = 0; i < n; i++) {
    const m = speeds[i] ?? 0
    let acc = 0
    for (let k = 0; k < sub; k++) {
      plannedY += m * h
      acc = w * w * (plannedY - carY) + 2 * ROPE_DAMP * w * (m - carV)
      carV += acc * h
      carY += carV * h
    }
    y[i] = from + carY * dir
    v[i] = carV * dir
    a[i] = acc * dir
    motor[i] = m
  }
  // hide the last fraction of a millimetre
  const off = leg.b * STOREY - y[n - 1]
  const tail = Math.round(SETTLE * RATE)
  for (let i = 0; i < tail; i++) y[n - tail + i] += off * s01(i / tail)
  return { arrive, seconds: n / RATE, y, v, a, motor }
}

export function feel(leg: Leg, now: number, out: Feel): Feel {
  const p = trip(leg)
  const t = Math.max(0, (now - leg.t) / 1000)
  const x = Math.min(t * RATE, p.y.length - 1.001)
  const i = Math.floor(x), k = x - i
  out.y = p.y[i] + (p.y[i + 1] - p.y[i]) * k
  const over = t * RATE >= p.y.length - 1
  out.v = over ? 0 : p.v[i] + (p.v[i + 1] - p.v[i]) * k
  out.a = over ? 0 : p.a[i] + (p.a[i + 1] - p.a[i]) * k
  out.motor = over ? 0 : p.motor[i] + (p.motor[i + 1] - p.motor[i]) * k
  out.arrived = t >= p.arrive
  out.seconds = t
  out.stalled = leg.s && t > leg.s[0] && t < leg.s[0] + leg.s[1] + 0.34 ? t - leg.s[0] : 0
  return out
}

/**
 * Doors: a command, and where the leaves will be when it takes over. 0 shut, 1 open. A command is given a moment before it
 * counts, so that everybody has heard it by then; until it does they carry on with what they were doing, `w`.
 */
export interface Door { t: number; from: number; to: number; w?: Omit<Door, 'w'> }
export const NOTICE = 220
export function command(d: Door, now: number, to: number, notice = NOTICE): Door {
  const t = Math.round(now + notice)
  return { t, from: doorAt(d, t), to, w: { t: d.t, from: d.from, to: d.to } }
}
const OPENING = 1.55
const CLOSING = 2.5

export function doorAt(d: Door, now: number): number {
  if (now < d.t && d.w) return doorAt(d.w, now)
  const span = Math.abs(d.to - d.from)
  if (span < 1e-3) return d.to
  const seconds = (d.to > d.from ? OPENING : CLOSING) * (0.35 + 0.65 * span)
  const u = Math.max(0, Math.min(1, (now - d.t) / 1000 / seconds))
  // they gather speed, run, and crawl the last hand's width
  const e = u < 0.3 ? (u * u) / 0.6 : u < 0.62 ? 0.15 + (u - 0.3) : 0.47 + 0.53 * (1 - ((1 - u) / 0.38) ** 1.9)
  const smooth = u < 0.62 ? e : 0.47 + 0.53 * s01((u - 0.62) / 0.38) * 0.35 + 0.53 * 0.65 * (1 - ((1 - u) / 0.38) ** 1.9)
  return d.from + (d.to - d.from) * Math.min(1, u < 0.62 ? e : smooth)
}
