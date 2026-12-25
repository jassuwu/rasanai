// The clock of South India, and where the sun stands over it. Everybody sees the same hour.
import { Vector3 } from 'three/webgpu'
import { smooth } from '@core/feel'

const DAY = 86400_000
const IST = 5.5 * 3600_000
/** The old kolam is washed away and the new day's dots are laid. */
export const WASH = 4 + 50 / 60
/** Thanjavur. */
const LAT = 10.79 * (Math.PI / 180)
const LON = 79.14

export interface Clock {
  /** whole days, turning over at the wash */
  day: number
  /** 0..24, India */
  hour: number
  /** hours since the wash, 0..24 */
  since: number
  /** milliseconds of real or pretended server time */
  ms: number
}

export function at(ms: number): Clock {
  const local = ms + IST
  const turned = local - WASH * 3600_000
  const day = Math.floor(turned / DAY)
  const hour = (((local % DAY) + DAY) % DAY) / 3600_000
  return { day, hour, since: (turned - day * DAY) / 3600_000, ms }
}

/** Unit vector to the sun. The street runs due east: x is south, -z is east. */
export function sun(ms: number, out = new Vector3()) {
  const n = ms / DAY - 10957.5 // days since J2000
  const g = (357.529 + 0.98560028 * n) * (Math.PI / 180)
  const q = 280.459 + 0.98564736 * n
  const l = (q + 1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g)) * (Math.PI / 180)
  const e = 23.439 * (Math.PI / 180)
  const ra = Math.atan2(Math.cos(e) * Math.sin(l), Math.cos(l))
  const dec = Math.asin(Math.sin(e) * Math.sin(l))
  const gmst = 280.46061837 + 360.98564736629 * n
  const ha = (gmst + LON) * (Math.PI / 180) - ra
  const up = Math.sin(LAT) * Math.sin(dec) + Math.cos(LAT) * Math.cos(dec) * Math.cos(ha)
  const east = -Math.cos(dec) * Math.sin(ha)
  const north = Math.cos(LAT) * Math.sin(dec) - Math.sin(LAT) * Math.cos(dec) * Math.cos(ha)
  return out.set(-north, up, -east)
}

/** Margazhi (mid December to mid January) and Fridays get the larger kolam. */
export function special(day: number) {
  const d = new Date(day * DAY + 12 * 3600_000)
  const m = d.getUTCMonth() + 1, t = d.getUTCDate()
  return { margazhi: (m === 12 && t >= 16) || (m === 1 && t <= 13), friday: d.getUTCDay() === 5 }
}

/** How wet the swept ground still is: soaked until the sun is on it, dry by breakfast. */
export const damp = (since: number) => Math.max(1 - smooth(since, 2.3, 4) * 0.96, smooth(since, 23.35, 23.85))
