// What the electricity is doing at any second of the evening. All of it is worked out from the clock, so waking up
// in the middle of a cut looks the same as having sat through it.
import { clamp, random, smooth } from '@core/feel'
import { LIT } from './clock.ts'
import type { Window } from './street.ts'

/** Radians per second of a fan on four. */
export const FULL = 26
const DRAG = 9, RUB = 0.35

/** When the starter gets the tube to catch: three tries, never closer than 0.4 s. */
export const TRIES = [0.62, 1.12, 1.66]
export const CATCH = 2.2
export const FRIDGE_OFF = 0.3
export const FRIDGE_ON = 1.45
export const TV_ON = 0.35

export interface Mains {
  tube: number; ends: number; after: number
  tv: number; fridge: number; shudder: number
  fan: number; fanOn: number
  lamps: number; signs: number; far: number
  /** Everything the street throws at us, 0..1. */
  street: number
}

const m: Mains = { tube: 0, ends: 0, after: 0, tv: 0, fridge: 0, shudder: 0, fan: 0, fanOn: 0, lamps: 0, signs: 0, far: 0, street: 0 }

export function mains(t: number, calm: boolean): Mains {
  if (t >= 0) {
    m.tube = 0; m.ends = 0
    m.after = Math.exp(-t / 2.1)
    m.tv = 0
    const f = clamp((t - FRIDGE_OFF) / 0.5)
    m.fridge = 1 - f
    m.shudder = f > 0 && f < 1 ? 0.5 + f * 1.2 : t > 0.8 ? Math.exp(-(t - 0.8) * 9) : 0
    m.fanOn = 0
    m.fan = Math.max(0, (FULL + RUB * DRAG) * Math.exp(-t / DRAG) - RUB * DRAG)
    m.lamps = t < 0.62 ? 1 : 0
    m.signs = t < 0.5 ? 1 : 0
    m.far = smooth(t, 1.1, 3.0)
    m.street = 1 - smooth(t, 0.35, 1.2) * 0.985 - smooth(t, 1.2, 3) * 0.015
    return m
  }
  const back = t + LIT
  // a tired line: two dips before it lets go
  const dip = 1 - 0.2 * pulse(t, -1.7, 0.28) - 0.12 * pulse(t, -0.55, 0.2)
  if (calm) m.tube = smooth(back, 0.8, 3.0) * dip
  else if (back < CATCH) {
    m.tube = 0
    for (const s of TRIES) if (back >= s) m.tube = Math.max(m.tube, 0.75 * Math.exp(-(back - s) / 0.045))
  } else m.tube = dip * (0.72 + 0.28 * smooth(back, CATCH, CATCH + 9))
  m.ends = back < CATCH && !calm ? smooth(back, 0.1, 0.4) * (0.7 + 0.3 * m.tube) : 0
  m.after = back < CATCH ? 0.4 * Math.exp(-((back - 0.6) % 0.52) / 0.5) * (back > 0.6 ? 1 : 0) : 0
  m.tv = smooth(back, TV_ON + 0.9, TV_ON + 2.6) * (0.75 + 0.25 * dip)
  m.fridge = back < FRIDGE_ON ? 0 : 1
  m.shudder = back > FRIDGE_ON ? 1.6 * Math.exp(-(back - FRIDGE_ON) * 5) + 0.05 : 0
  m.fanOn = 1
  m.fan = FULL * (1 - Math.exp(-Math.max(0, back - 0.2) / 3.4)) * (0.92 + 0.08 * dip)
  // sodium wakes up pink and takes half a minute over it
  m.lamps = back < 0.8 ? 0 : 0.12 + 0.88 * smooth(back, 2, 30)
  m.signs = back > 0.9 ? 1 : 0
  m.far = 1 - smooth(back, 0.0, 1.1)
  m.street = smooth(back, 0.1, 1.1) * 0.42 + 0.58 * smooth(back, 2, 30)
  return m
}
const pulse = (t: number, at: number, w: number) => { const k = (t - at) / w; return k <= 0 || k >= 1 ? 0 : Math.sin(k * Math.PI) }

/** Fills in who is home and whose light is on. Flames belong to visitors and are never touched here. */
export function windowsOf(windows: Window[]) {
  const r = random('who is home')
  const home = windows.map((w) => (w.good ? r.chance(0.8) : r.chance(0.72)))
  const bulb = windows.map(() => r.chance(0.35))
  const catches = windows.map(() => r.range(0.25, 1.1))
  return (state: Float32Array, t: number, calm: boolean) => {
    for (let i = 0; i < windows.length; i++) {
      const w = windows[i]
      let v = 0
      if (home[i]) {
        if (t >= 0) v = t < w.dies ? 1 : Math.exp(-(t - w.dies) / (bulb[i] ? 0.09 : 0.02))
        else {
          const back = t + LIT - w.wakes
          if (bulb[i] || calm) v = smooth(back, 0, 0.18)
          else if (back > 0) v = back < catches[i] ? 0.8 * Math.exp(-back / 0.05) : 1
        }
      }
      state[i * 4] = v < 0.002 ? 0 : v
    }
  }
}
