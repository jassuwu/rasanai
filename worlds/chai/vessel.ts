import { clamp } from '@core/feel'

/** A cup as physics sees it: a cone cut short, with some tea in it, that can be tipped. */
export interface Shape { bottom: number; top: number; height: number }

const SLICES = 28
const ANGLES = 56
const MOST = 1.95

/** Area of a disc of radius r on the side x > cut. */
function segment(r: number, cut: number) {
  const k = cut / r
  if (k <= -1) return Math.PI * r * r
  if (k >= 1) return 0
  return r * r * (Math.acos(k) - k * Math.sqrt(1 - k * k))
}

export interface Vessel {
  shape: Shape
  capacity: number
  /** Volume under a level plane, `c` metres above the middle of the base along true up, at this tilt. */
  under(tilt: number, c: number): number
  /** The most it can hold when tipped this far. */
  holds(tilt: number): number
  /** How far it must be tipped before this much starts to leave. */
  onset(volume: number): number
  /** Height of the surface above the middle of the base, along true up. */
  level(tilt: number, volume: number): number
}

export function vessel(shape: Shape): Vessel {
  const { bottom, top, height } = shape
  const dz = height / SLICES
  const under = (tilt: number, c: number) => {
    const s = Math.sin(tilt)
    const k = Math.cos(tilt)
    let v = 0
    for (let i = 0; i < SLICES; i++) {
      const z = (i + 0.5) * dz
      const r = bottom + ((top - bottom) * z) / height
      if (s < 1e-3) { v += Math.PI * r * r * clamp((c - i * dz * k) / (dz * k)); continue }
      v += segment(r, (z * k - c) / s)
    }
    return s < 1e-3 ? v * dz : v * dz
  }
  const lip = (tilt: number) => height * Math.cos(tilt) - top * Math.sin(tilt)
  const table = new Float32Array(ANGLES)
  for (let i = 0; i < ANGLES; i++) { const t = (i / (ANGLES - 1)) * MOST; table[i] = under(t, lip(t)) }
  const capacity = table[0]
  const holds = (tilt: number) => {
    const x = clamp(tilt / MOST) * (ANGLES - 1)
    const i = Math.min(ANGLES - 2, Math.floor(x))
    return table[i] + (table[i + 1] - table[i]) * (x - i)
  }
  return {
    shape, capacity, under, holds,
    onset(volume) {
      let a = 0
      let b = MOST
      for (let i = 0; i < 14; i++) { const m = (a + b) / 2; if (holds(m) > volume) a = m; else b = m }
      return b
    },
    level(tilt, volume) {
      const reach = height + top
      let a = -reach
      let b = reach
      for (let i = 0; i < 16; i++) { const m = (a + b) / 2; if (under(tilt, m) < volume) a = m; else b = m }
      return b
    },
  }
}
