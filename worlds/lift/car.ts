/** The one set of measurements everything agrees on. The car never moves in world space; the building does. */
export const CAR = {
  w: 2.0, d: 1.75, h: 2.36,
  /** half width and height of the doorway */
  gap: 0.6, door: 2.08,
  /** planes, from the car outwards: door faces, sill, landing doors, landing wall */
  doorZ: -0.045, sillZ: -0.1, landingDoorZ: -0.215, landingZ: -0.32,
} as const
export const STOREY = 3.4
export const EYE = 1.62
/** x, z of the panel on the right of the doors, and the height of its middle */
export const PANEL = { x: 0.8, y: 1.18, z: 0.012, w: 0.2, h: 0.74 } as const

export interface Floor { label: string; place: Place }
export type Place = 'carpark' | 'lobby' | 'office' | 'corridor' | 'works' | 'party' | 'beach'
/** Bottom to top. The last button has had its label rubbed off. */
export const FLOORS: Floor[] = [
  { label: 'B', place: 'carpark' },
  { label: 'G', place: 'lobby' },
  { label: '1', place: 'office' },
  { label: '2', place: 'corridor' },
  { label: '3', place: 'works' },
  { label: '4', place: 'office' },
  { label: '5', place: 'corridor' },
  { label: '6', place: 'party' },
  { label: '7', place: 'office' },
  { label: '', place: 'beach' },
]
/** Floors where somebody may be standing with a reason to go up or down. */
export const LANDINGS = [2, 3, 5, 6, 8]
