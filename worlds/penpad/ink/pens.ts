import type { Kind } from './size'

export interface PenSpec {
  id: string
  kind: Kind
  /** Absorbance of one good pass, red green blue. Paper is what is left. */
  ink: [number, number, number]
  /** Seconds a line stays wet. */
  wet: number
  /** How deep it presses into the pad at full pressure. */
  dent: number
  /** Longest piece a line is cut into, mm. */
  step: number
  /** kg-ish: how far the hand trails and how much it overshoots. */
  heft: number
  /** Degrees from the page the pen likes to be held at. */
  lean: number
  /** Barrel radius at the grip and length, metres. */
  grip: number
  length: number
  /** Metres from the point to where the fingers hold it. */
  hold: number
}

const p = (s: PenSpec) => s

/** The order is what goes over the wire: add at the end, never move. */
export const PENS: PenSpec[] = [
  p({ id: 'ball-blue', kind: 'ball', ink: [2.75, 1.95, 0.3], wet: 5, dent: 1, step: 1.5, heft: 0.55, lean: 50, grip: 0.0040, length: 0.148, hold: 0.0445 }),
  p({ id: 'gel-black', kind: 'gel', ink: [2.9, 3.0, 2.85], wet: 13, dent: 0.34, step: 1.3, heft: 0.7, lean: 49, grip: 0.0051, length: 0.150, hold: 0.0445 }),
  p({ id: 'felt-green', kind: 'felt', ink: [3.0, 0.42, 1.55], wet: 5, dent: 0.05, step: 1.8, heft: 0.6, lean: 49, grip: 0.0052, length: 0.142, hold: 0.0450 }),
  p({ id: 'marker-yellow', kind: 'marker', ink: [0.0, 0.06, 1.75], wet: 5, dent: 0.03, step: 1, heft: 0.9, lean: 47, grip: 0.0085, length: 0.132, hold: 0.0458 }),
  p({ id: 'nib-blue', kind: 'nib', ink: [2.5, 1.62, 0.62], wet: 9, dent: 0.26, step: 1.3, heft: 1.1, lean: 46, grip: 0.0056, length: 0.138, hold: 0.0450 }),
  p({ id: 'lead', kind: 'lead', ink: [0, 0, 0], wet: 0, dent: 0.42, step: 1.4, heft: 0.4, lean: 50, grip: 0.0037, length: 0.152, hold: 0.0448 }),
  p({ id: 'glitter', kind: 'glitter', ink: [0.5, 0.42, 0.3], wet: 14, dent: 0.34, step: 1.3, heft: 0.7, lean: 49, grip: 0.0051, length: 0.150, hold: 0.0445 }),
  p({ id: 'ball-red', kind: 'ball', ink: [0.22, 2.5, 2.0], wet: 5, dent: 1, step: 1.5, heft: 0.55, lean: 50, grip: 0.0040, length: 0.148, hold: 0.0445 }),
  p({ id: 'felt-orange', kind: 'felt', ink: [0.06, 1.02, 3.0], wet: 5, dent: 0.05, step: 1.8, heft: 0.6, lean: 49, grip: 0.0052, length: 0.142, hold: 0.0450 }),
  p({ id: 'marker-pink', kind: 'marker', ink: [0.02, 1.15, 0.36], wet: 5, dent: 0.03, step: 1, heft: 0.9, lean: 47, grip: 0.0085, length: 0.132, hold: 0.0458 }),
]
export const penIndex = (id: string) => PENS.findIndex((x) => x.id === id)
