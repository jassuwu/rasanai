// Where the sun and the moon really are, from a clock and the main town of a time zone.
import { Color, Vector3 } from 'three/webgpu'
import { clamp, lerp, smooth } from '@core/feel'
import { zones } from './zones.gen.ts'

const RAD = Math.PI / 180
const HOUR = 3600e3
const query = new URLSearchParams(location.search)

export interface Place { zone: string; lat: number; lon: number }

export function place(): Place {
  const zone = query.get('tz') ?? Intl.DateTimeFormat().resolvedOptions().timeZone ?? 'UTC'
  const hit = zones.split('|').find((z) => z.startsWith(zone + ' '))
  if (hit) {
    const [, lat, lon] = hit.split(' ')
    return { zone, lat: Number(lat), lon: Number(lon) }
  }
  // An unnamed zone still says how far east it is.
  return { zone, lat: 35, lon: -new Date().getTimezoneOffset() / 4 }
}

/** Minutes east of Greenwich in that zone at that moment, summer time included. Clocks only change on the quarter hour. */
let known = { zone: '', quarter: NaN, minutes: 0 }
function offset(zone: string, at: number): number {
  const quarter = Math.floor(at / 900e3)
  if (known.zone !== zone || known.quarter !== quarter) known = { zone, quarter, minutes: ask(zone, at) }
  return known.minutes
}
function ask(zone: string, at: number): number {
  try {
    const parts = new Intl.DateTimeFormat('en-US', { timeZone: zone, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric' }).formatToParts(at)
    const n = (t: string) => Number(parts.find((p) => p.type === t)!.value)
    return Math.round((Date.UTC(n('year'), n('month') - 1, n('day'), n('hour'), n('minute'), n('second')) - at) / 60e3)
  } catch { return -new Date(at).getTimezoneOffset() }
}

/** The moment the visit starts. `?hour=16.5` and `?date=2026-06-21` are for testing. */
export function moment(p: Place): number {
  let at = Date.now()
  const date = query.get('date')
  if (date) at = Date.parse(date + 'T12:00:00Z')
  const hour = query.get('hour')
  if (hour !== null) {
    const shift = offset(p.zone, at) * 60e3
    const midnight = Math.floor((at + shift) / (24 * HOUR)) * 24 * HOUR
    at = midnight + Number(hour) * HOUR - shift
  }
  return at
}

export const localHour = (p: Place, at: number) => (((at / HOUR + offset(p.zone, at) / 60) % 24) + 24) % 24

interface Seen { az: number; alt: number }
const days = (at: number) => at / 864e5 - 10957.5

function toHorizon(ra: number, dec: number, d: number, p: Place): Seen {
  const sidereal = (280.46062 + 360.98564737 * d + p.lon) * RAD
  const h = sidereal - ra
  const lat = p.lat * RAD
  const alt = Math.asin(Math.sin(lat) * Math.sin(dec) + Math.cos(lat) * Math.cos(dec) * Math.cos(h))
  const az = Math.atan2(-Math.cos(dec) * Math.sin(h), Math.sin(dec) * Math.cos(lat) - Math.cos(dec) * Math.sin(lat) * Math.cos(h))
  return { alt, az: (az + Math.PI * 2) % (Math.PI * 2) }
}

function sunCoords(d: number) {
  const g = (357.529 + 0.98560028 * d) * RAD
  const l = (280.459 + 0.98564736 * d + 1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g)) * RAD
  const e = 23.439 * RAD
  return { ra: Math.atan2(Math.cos(e) * Math.sin(l), Math.cos(l)), dec: Math.asin(Math.sin(e) * Math.sin(l)), l }
}

function moonCoords(d: number) {
  const L = (218.316 + 13.176396 * d) * RAD
  const M = (134.963 + 13.064993 * d) * RAD
  const F = (93.272 + 13.22935 * d) * RAD
  const l = L + 6.289 * RAD * Math.sin(M)
  const b = 5.128 * RAD * Math.sin(F)
  const e = 23.439 * RAD
  return {
    ra: Math.atan2(Math.sin(l) * Math.cos(e) - Math.tan(b) * Math.sin(e), Math.cos(l)),
    dec: Math.asin(Math.sin(b) * Math.cos(e) + Math.cos(b) * Math.sin(e) * Math.sin(l)), l,
  }
}

export const sunAt = (at: number, p: Place): Seen => { const d = days(at); const c = sunCoords(d); return toHorizon(c.ra, c.dec, d, p) }
export function moonAt(at: number, p: Place): Seen & { lit: number } {
  const d = days(at)
  const c = moonCoords(d)
  return { ...toHorizon(c.ra, c.dec, d, p), lit: (1 - Math.cos(c.l - sunCoords(d).l)) / 2 }
}

export type Source = 'sun' | 'moon' | 'lamp'

/** Everything the room needs to know about the light outside. Colours are linear. */
export interface Sky {
  source: Source
  /** Degrees above the horizon of the real sun. */
  sunAlt: number
  /** Unit vector from the room toward the light. The window is at -z. */
  toLight: Vector3
  /** Tangent of the light's angular radius: what makes edges soft. */
  spread: number
  beam: Color
  /** What the open sky through the window looks like. */
  sky: Color
  /** Fill inside the room, per unit of `sky`. */
  exposure: number
  /** 0 noon white .. 1 last light. */
  gold: number
  /** 1 while the morning is still new. */
  /** 1 while nothing but the moon or a lamp is out there. */
  night: number
  /** 1 under the moon: too dim for the eye to see colour. */
  silver: number
  /** The garden, as seen through the glass. */
  outside: Color
  /** How little colour there is left in it. */
  pale: number
  /** Thickness of the air on top of the usual: the first low sun shows all of it. */
  mist: number
  /** 1 while somebody has left the light on in the hall. */
  hall: number
  hour: number
}

/** The room is turned at the start of a visit, and again only when the light would leave the window for good. */
export interface Facing { az: number; source: Source }

const LOW = 13 * RAD
const HIGH = 56 * RAD
// Mornings come nearly straight in. Afternoons rake across the boards.
const MORNING = -5 * RAD, START = -19 * RAD
const EDGE = 40 * RAD
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a))

function pick(at: number, p: Place): { source: Source; seen: Seen; lit: number } {
  const sun = sunAt(at, p)
  if (sun.alt > -0.9 * RAD) return { source: 'sun', seen: sun, lit: 1 }
  const moon = moonAt(at, p)
  if (moon.alt > 7 * RAD && moon.lit > 0.18 && sun.alt < -8 * RAD) return { source: 'moon', seen: moon, lit: moon.lit }
  // The lamp stands where it stands. It only seems to move because the room has turned.
  return { source: 'lamp', seen: { az: 0, alt: 31 * RAD }, lit: 1 }
}

/** The first sun comes in this far from the side, so that it finds a wall you can see. */
const FIRST = 54 * RAD
const c = new Color()

/** Sunlight after its way through the air, for a sun this many degrees up. */
function sunbeam(alt: number, out: Color) {
  // Real light is white by mid morning. This room is about how it feels, so it stays honey all day.
  const s = Math.max(alt > 14 ? 14 + (alt - 14) * 0.1 : alt, 0.6)
  const mass = 1 / (Math.sin(s * RAD) + 0.50572 * Math.pow(s + 6.07995, -1.6364))
  out.setRGB(Math.exp(-0.06 * mass), Math.exp(-0.125 * mass) * lerp(0.76, 0.86, smooth(alt, 6, 24)), Math.exp(-0.27 * mass) * 0.5)
  const lum = out.r * 0.3 + out.g * 0.6 + out.b * 0.1
  return out.multiplyScalar(lerp(1, Math.sqrt(lum) / lum, 0.75) * 8.5)
}

export function read(at: number, p: Place, facing: Facing | null): { sky: Sky; facing: Facing } {
  const { source, seen, lit } = pick(at, p)
  const sunAlt = sunAt(at, p).alt / RAD
  if (!facing || facing.source !== source || Math.abs(wrap(seen.az - facing.az)) > EDGE) facing = { az: seen.az - (source === 'sun' && localHour(p, at) < 11.5 ? MORNING : START), source }
  const side = wrap(seen.az - facing.az)
  // The patch has to reach the boards and stay in the room, so the last few degrees at either end are bent a little.
  const alt = clamp(seen.alt, LOW, HIGH)
  const toLight = new Vector3(Math.sin(side) * Math.cos(alt), Math.sin(alt), -Math.cos(side) * Math.cos(alt))

  const beam = new Color()
  const sky = new Color()
  let spread = 0.00465 * 1.45
  let exposure = 1
  const day = smooth(sunAlt, -7, 12)
  const gold = source === 'sun' ? 1 - smooth(sunAlt, 6, 38) * 0.5 : 0
  sky.setRGB(0.50, 0.75, 0.93).lerp(c.setRGB(0.80, 0.76, 0.58), source === 'sun' ? (1 - smooth(sunAlt, 5, 20)) * 0.55 : 0).multiplyScalar(lerp(0.012, 1.15, day))
  const hour = localHour(p, at)
  if (source === 'sun') {
    sunbeam(seen.alt / RAD, beam)
    sky.multiplyScalar(1.2)
    exposure = lerp(1.85, 1.6, smooth(sunAlt, 6, 24))
  } else if (source === 'moon') {
    beam.setRGB(1, 0.82, 0.47).multiplyScalar(7.4 * lerp(0.65, 1, lit) * lerp(0.6, 0.78, smooth(alt / RAD, 18, 44)))
    sky.setRGB(0.13, 0.17, 0.25).multiplyScalar(1 + day * 0.54)
    exposure = 2.35
  } else {
    beam.setRGB(1, 0.55, 0.21).multiplyScalar(4)
    sky.setRGB(0.12, 0.19, 0.34).multiplyScalar(0.8 + day * 0.8)
    spread = 0.0125
    exposure = 1.75
  }
  const night = source === 'sun' ? 0 : 1
  return { facing, sky: { source, sunAlt, toLight, spread, beam, sky, exposure, gold, night, silver: source === 'moon' ? 1 : 0, outside: night ? sky.clone().multiplyScalar(0.13) : sky.clone().multiply(c.setRGB(0.52, 0.74, 1.15)), pale: night * 0.62, mist: 0, hall: night, hour } }
}

/** What a window goes through before the sun is up, by the sun's height: ink, grey, rose, gold. */
const DAWN: [alt: number, r: number, g: number, b: number][] = [
  [-12, 0.020, 0.030, 0.052], [-8, 0.065, 0.082, 0.125], [-5.4, 0.24, 0.24, 0.33], [-3, 0.92, 0.42, 0.56], [-0.5, 2.0, 0.72, 0.56], [3, 2.7, 1.25, 0.44], [8, 2.0, 1.34, 0.80],
]
function dawn(alt: number, out: Color) {
  let i = 0
  while (i < DAWN.length - 2 && alt > DAWN[i + 1][0]) i++
  const a = DAWN[i], b = DAWN[i + 1], k = clamp((alt - a[0]) / (b[0] - a[0]))
  // The eye counts light in doublings, so the steps between colours are even ones there.
  return out.setRGB(a[1] * (b[1] / a[1]) ** k, a[2] * (b[2] / a[2]) ** k, a[3] * (b[3] / a[3]) ** k)
}

/** The rest of a night and the first of a morning, for somebody who stands there until the sun comes. */
export interface Vigil {
  /** How long it takes to watch. */
  seconds: number
  /** Real hours until the sun is up. */
  hours: number
  /** The moment it ends, and the way the room is turned by then. */
  end: number
  facing: Facing
  /** 0 now .. 1 the sun on the boards. `lap` is how far the first sun has come from the wall. */
  at(u: number): Sky & { lap: number }
}

const STEP = 5 * 60e3
export function vigil(from: number, p: Place): Vigil {
  const alt = (t: number) => sunAt(t, p).alt / RAD
  let up = from
  // In the far north that can be weeks.
  let top = -9
  for (const never = from + 200 * 24 * HOUR; up < never; up += STEP) {
    if (alt(up) > -0.6 || alt(up + STEP) <= -0.6) continue
    top = -9
    for (let t = up; t < up + 12 * HOUR; t += STEP) top = Math.max(top, alt(t))
    // Its first few days back it only looks over the edge.
    if (top > 3) break
  }
  const enough = Math.min(27, top * 0.93)
  let end = up
  while (alt(end) < enough && end < up + 12 * HOUR) end += STEP / 5
  let dark = up
  while (dark - STEP > from && alt(dark) > -11 && alt(dark - STEP) < alt(dark)) dark -= STEP
  const idle = Math.floor((dark - from) / (24 * HOUR)) * 24 * HOUR
  const { sky: first, facing: turned } = read(from, p, null)
  const { sky: last, facing } = read(end, p, null)
  const endSide = Math.atan2(last.toLight.x, -last.toLight.z), bend = Math.max(0, LOW - enough * RAD)

  const long = clamp(((dark - from - idle) / HOUR) * 0.6, 0.8, 2.2), seconds = long + 5.8
  // Hours in the dark, minutes at dawn, and then slower and slower: one line through four moments, without a corner in it.
  const U = [0, long / seconds, (long + 1.9) / seconds, 1], T = [from + idle, dark, up + STEP, end]
  const slope = [0, 0, 0, 0], run = (i: number) => (T[i + 1] - T[i]) / (U[i + 1] - U[i])
  for (const i of [1, 2]) { const a = run(i - 1), b = run(i); slope[i] = a > 0 && b > 0 ? (2 * a * b) / (a + b) : 0 }
  const when = (u: number) => {
    let i = 0
    while (i < 2 && u > U[i + 1]) i++
    const h = U[i + 1] - U[i], k = clamp((u - U[i]) / h), k2 = k * k, k3 = k2 * k
    return T[i] * (2 * k3 - 3 * k2 + 1) + slope[i] * h * (k3 - 2 * k2 + k) + T[i + 1] * (3 * k2 - 2 * k3) + slope[i + 1] * h * (k3 - k2)
  }
  // The moon goes as far as it would really get before it leaves the window or the dark is over, and takes all of the first part to do it.
  const begin = Math.atan2(first.toLight.x, -first.toLight.z), high = Math.asin(first.toLight.y)
  let leaves = from, goes = begin
  for (; first.source === 'moon' && leaves < dark - idle; leaves += STEP) {
    const m = moonAt(leaves, p), side = wrap(m.az - turned.az)
    if (Math.abs(side) > 50 * RAD || m.alt < 8 * RAD) break
    goes = side
  }
  goes = goes < begin ? Math.min(goes, begin - 0.4) : Math.max(goes, begin + 0.4)
  const sinks = clamp(Math.min(moonAt(leaves, p).alt, high - 0.26), LOW, HIGH)
  const now: Sky & { lap: number } = { ...first, toLight: first.toLight.clone(), beam: first.beam.clone(), sky: first.sky.clone(), outside: first.outside.clone(), lap: 0 }
  const low = new Color()
  return {
    seconds, hours: (up - from) / HOUR, end, facing,
    at(u) {
      if (u >= 1) return { ...last, lap: 1 }
      const t = when(u), a = alt(t)
      now.hour = localHour(p, t)
      now.sunAlt = a
      const dusk = smooth(u, 0, U[1]), lap = clamp((a + 0.3) / (enough + 0.3))
      now.night = 1 - smooth(a, -10, -2.5) * smooth(u, 0, U[1] * 1.2)
      now.silver = first.silver * now.night
      now.exposure = first.exposure * (last.exposure / first.exposure) ** (smooth(a, -9, Math.min(16, enough)) * dusk)
      now.hall = a > -3.4 && u > U[1] ? 0 : 1
      // --- the colour of the air: what tonight is like, then dawn, then the day it turns into
      const morning = smooth(lap, 0.12, 0.85)
      dawn(a, low)
      const lifted = smooth(a, -11, -6) * dusk
      now.outside.copy(first.outside).lerp(low, lifted).lerp(last.outside, morning)
      now.sky.copy(first.sky).multiplyScalar(1 - 0.45 * dusk).lerp(low.lerp(c.setRGB(1, 1, 1).multiplyScalar(low.g * 1.15), 0.3), lifted).lerp(last.sky, morning)
      now.pale = lerp(lerp(first.pale, 0.86, lifted), 0, smooth(lap, 0.04, 0.6))
      now.mist = smooth(a, -1, 4) * (1 - smooth(lap, 0.4, 1)) * 0.12
      now.gold = last.gold * morning
      now.source = a > -0.3 ? 'sun' : first.source
      if (now.source !== 'sun') {
        // The old light goes on round the house, over the boards and off them.
        if (first.source === 'moon') {
          const k = clamp(u / (U[1] * 1.1)), way = k * k * (1.6 - 0.6 * k), side = lerp(begin, goes, way), up = lerp(high, sinks, way)
          now.toLight.set(Math.sin(side) * Math.cos(up), Math.sin(up), -Math.cos(side) * Math.cos(up))
        }
        now.beam.copy(first.beam).multiplyScalar(1 - smooth(u, U[1] * 0.5, U[1] * 1.08))
        now.spread = first.spread
        now.lap = 0
        return now
      }
      // --- and the new one starts on the wall, and comes down it
      const side = lerp(FIRST, endSide, smooth(lap, 0.42, 1)), height = Math.max(0.4 * RAD, a * RAD + bend * lap + Math.sin(Math.PI * lap) * 0.26 * enough * RAD)
      now.toLight.set(Math.sin(side) * Math.cos(height), Math.sin(height), -Math.cos(side) * Math.cos(height))
      sunbeam(a, now.beam)
      now.beam.multiplyScalar(smooth(a, -0.3, Math.min(5, enough)) * (1 + 0.5 * Math.sin(Math.PI * Math.min(1, lap * 1.4)) ** 2))
      now.spread = last.spread
      now.lap = lap
      return now
    },
  }
}
