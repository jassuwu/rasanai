import { drift } from '@core/feel'

/** The place in numbers. The visitor stands at the origin; the train runs along +x, on the far side of the fence. */
export const EYE = 1.6
export const TRACK_Z = -10.6
export const RAIL_Y = 0.62
export const GAUGE = 1.676
export const FENCE_Z = -1.05

/** ICF broad-gauge stock. Heights are above the rail. */
export const COACH = {
  body: 21.34, pitch: 22.3, half: 1.62, floor: 1.28, cant: 3.3, roof: 3.98,
  door: 9.66, doorWide: 0.82, doorTop: 3.2,
  bays: 9, bay: 1.78, win: 0.62, winLow: 2.02, winHigh: 2.72,
}
export const COACHES = 20
export const LOCO = 19.4
/** The driver's open window, from the nose of the engine. */
export const CAB = { x: -2.14, floor: 1.57, low: 2.58, high: 3.27, wide: 0.7, side: 1.677 }
export const LENGTH = LOCO + 0.5 + COACHES * COACH.pitch

export const SPEED = 21
/** Seconds between trains. The nose passes the visitor when the shared clock is a multiple of this. */
export const PERIOD = 84
export const coachX = (i: number) => -(LOCO + 0.5 + COACH.pitch * (i + 0.5))
/** Window centres along a coach, in coach coordinates. */
export const windows: number[] = []
for (let b = 0; b < COACH.bays; b++) for (const s of [-1, 1]) windows.push((b - (COACH.bays - 1) / 2) * COACH.bay + s * COACH.bay / 4)

const lift = (x: number, a: number, b: number) => { const k = Math.min(1, Math.max(0, (x - a) / (b - a))); return k * k * (3 - 2 * k) }

/** Height of the ground. Everything that stands on it asks here. */
export function ground(x: number, z: number) {
  const d = Math.abs(z - TRACK_Z)
  const field = drift(x * 0.09, 3) * 0.1 * lift(Math.hypot(x, z), 2, 9) + drift(z * 0.13 + x * 0.05, 5) * 0.07 + drift(x * 0.021 + 4, 8) * 0.22 * lift(Math.abs(x), 12, 60)
  const bank = 0.17 * (1 - lift(d, 3.5, 6.2)) - 0.16 * lift(d, 5, 6.4) * (1 - lift(d, 6.8, 8.6))
  const bed = RAIL_Y - 0.235 - bank
  const ballast = d < 1.72 ? bed : bed * (1 - lift(d, 1.7, 3.35))
  return field * lift(d, 3, 7) + bank + Math.max(0, ballast)
}
