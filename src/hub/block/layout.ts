import { random } from '@core/feel'

/** The kinds of hole in the wall. Everything about a window follows from which one it is. */
export type Kind = 'wide' | 'single' | 'tall' | 'balcony' | 'vent' | 'shop' | 'door' | 'landing'
export type Drape = 'none' | 'pair' | 'left' | 'right' | 'sheer' | 'lace' | 'cafe' | 'drawn' | 'blind' | 'wall'

export interface Opening {
  i: number
  slug: string | null
  kind: Kind
  /** Middle of the hole, and the wall surface it is cut into. */
  x: number; y: number; z: number
  w: number; h: number
  drape: Drape
  cloth: string
  frame: string
  grille: 'none' | 'bars' | 'box' | 'rail' | 'diamond'
  hood: 'slab' | 'long' | 'tin' | 'cloth' | 'none'
  aircon: 'none' | 'left' | 'right' | 'below'
  plant: boolean
  washing: boolean
  /** A light behind drawn curtains that belongs to nobody's world. */
  dim: number
  /** Dark until somebody has been watching for a while. */
  guest: boolean
  /** Which way a sash has been pushed open, if any. */
  ajar: -1 | 0 | 1
}

export interface Layout {
  tall: boolean
  openings: Opening[]
  left: number; right: number; roof: number
  tower: { x: number; w: number; z: number } | null
  pipes: number[]
  lampX: number
  /** The part of the wall that has to be reachable. */
  span: number
}

const GROUND = 3.3
const FLOOR = 2.78
const SIZE: Record<Kind, { w: number; h: number; sill: number }> = {
  wide: { w: 2.25, h: 1.55, sill: 0.82 }, single: { w: 1.3, h: 1.55, sill: 0.82 }, tall: { w: 1.55, h: 2.12, sill: 0.22 },
  balcony: { w: 2.35, h: 2.12, sill: 0.12 }, vent: { w: 1.15, h: 0.95, sill: 1.35 }, shop: { w: 2.7, h: 2.3, sill: 0.16 },
  door: { w: 1.75, h: 2.4, sill: 0.1 }, landing: { w: 1.35, h: 1.7, sill: 0.7 },
}
const FRAMES = ['#3f5a4c', '#6b4a33', '#8d8a80', '#4c6577', '#574034', '#7b8f86']
const CLOTHS = ['#b9875a', '#7d3f3a', '#c9bda3', '#5d7480', '#8a8f5c', '#a7606a', '#c79a4b', '#4e5f59']

type Spec = [x: number, kind: Kind, slug?: string | null, o?: Partial<Opening>]

const WIDE: Spec[][] = [
  [ // street
    [-13.0, 'shop', null, { drape: 'none' }], [-9.35, 'shop', 'rice', { hood: 'tin' }], [-5.95, 'shop', null], [-2.2, 'shop', 'penpad', { hood: 'long' }],
    [1.7, 'door', 'lift', { hood: 'slab' }], [5.0, 'shop', 'awning', { hood: 'cloth' }], [8.05, 'door', 'kolam', { hood: 'none' }], [11.0, 'shop', 'chai', { hood: 'tin' }], [14.0, 'door', null],
  ],
  [
    [-13.0, 'wide', null, { aircon: 'below' }], [-9.9, 'balcony', 'backseat', { drape: 'pair', cloth: '#7d3f3a', plant: true }], [-6.75, 'wide', null, { grille: 'bars' }], [-4.05, 'single', null, { dim: 0.34, drape: 'drawn', cloth: '#b0743c' }],
    [-1.4, 'balcony', null, { washing: true }], [4.75, 'wide', 'glue', { drape: 'cafe', cloth: '#c9bda3', grille: 'bars', ajar: 1 }], [7.5, 'vent', null], [10.05, 'balcony', null, { dim: 0.2, drape: 'drawn', cloth: '#6f7f8c' }], [13.1, 'wide', 'cement', { drape: 'left', cloth: '#8a8f5c', plant: true }],
  ],
  [
    [-13.0, 'wide', 'train', { drape: 'right', cloth: '#a7606a', ajar: -1 }], [-9.9, 'balcony', null, { plant: true, guest: true, dim: 1.15, drape: 'wall', cloth: '#e0c79a' }], [-6.75, 'wide', 'powercut', { drape: 'pair', cloth: '#5d7480', grille: 'box' }], [-4.05, 'single', null, { aircon: 'below' }],
    [-1.4, 'balcony', 'tadka', { drape: 'none', plant: true, washing: true }], [4.75, 'wide', null, { aircon: 'below', drape: 'blind' }], [7.5, 'vent', 'party', { drape: 'none' }], [10.05, 'balcony', 'sneeze', { drape: 'left', cloth: '#4e5f59' }], [13.1, 'wide', null, { grille: 'box' }],
  ],
  [
    [-13.0, 'wide', null, { grille: 'box', plant: true }], [-9.9, 'balcony', 'velvet', { drape: 'lace', cloth: '#d8ceb8', plant: true }], [-6.75, 'wide', null, { aircon: 'below', drape: 'blind' }], [-4.05, 'single', 'match', { drape: 'none', grille: 'none' }],
    [-1.4, 'balcony', null, { dim: 0.12, drape: 'drawn', cloth: '#7d3f3a' }], [4.75, 'wide', 'fan', { drape: 'pair', cloth: '#d8d2bd', ajar: 1 }], [7.5, 'vent', null, { aircon: 'below' }], [10.05, 'balcony', null, { washing: true }], [13.1, 'wide', 'shoulder', { drape: 'pair', cloth: '#c79a4b' }],
  ],
  [
    [-13.0, 'wide', null, {}], [-9.9, 'balcony', null, { washing: true }], [-6.75, 'wide', 'snow', { drape: 'pair', cloth: '#a9a08e', plant: true }], [-4.05, 'single', null, { drape: 'blind' }],
    [-1.4, 'balcony', 'sunpatch', { drape: 'sheer', cloth: '#efe3c4', plant: true }], [4.75, 'wide', null, { drape: 'pair', aircon: 'below' }], [7.5, 'vent', null], [10.05, 'balcony', 'static', { drape: 'right', cloth: '#574f6b', grille: 'none' }], [13.1, 'wide', null, { aircon: 'below' }],
  ],
]

const TALL: Spec[][] = [
  [[-2.35, 'shop', 'chai', { hood: 'tin' }], [0.62, 'door', 'kolam', { hood: 'slab' }], [2.95, 'single', null, { grille: 'bars' }]],
  [[-2.5, 'wide', 'awning', { hood: 'cloth', drape: 'none' }], [0.2, 'vent', null], [2.45, 'balcony', 'rice', { plant: true }]],
  [[-2.5, 'balcony', 'penpad', { drape: 'left' }], [0.2, 'single', 'lift', { grille: 'bars' }], [2.45, 'wide', null, { aircon: 'below' }]],
  [[-2.5, 'wide', null, { grille: 'box', plant: true }], [0.2, 'single', 'glue', { drape: 'cafe', cloth: '#c9bda3' }], [2.45, 'balcony', 'backseat', { drape: 'pair', cloth: '#7d3f3a' }]],
  [[-2.5, 'balcony', 'cement', { plant: true, drape: 'left', cloth: '#8a8f5c' }], [0.2, 'vent', null, { aircon: 'below' }], [2.45, 'wide', 'train', { drape: 'right', cloth: '#a7606a', ajar: -1 }]],
  [[-2.5, 'wide', 'tadka', { grille: 'box', plant: true }], [0.2, 'single', 'stair', { hood: 'slab' }], [2.45, 'balcony', null, { washing: true, dim: 0.2, drape: 'drawn', cloth: '#6f7f8c' }]],
  [[-2.5, 'balcony', null, { guest: true, dim: 1.15, drape: 'wall', cloth: '#e0c79a' }], [0.2, 'vent', 'party'], [2.45, 'wide', 'powercut', { drape: 'pair', cloth: '#5d7480', aircon: 'below' }]],
  [[-2.5, 'wide', 'sneeze', { drape: 'left', cloth: '#4e5f59' }], [0.2, 'single', null, { dim: 0.3, drape: 'drawn', cloth: '#b0743c' }], [2.45, 'balcony', 'velvet', { drape: 'lace', cloth: '#d8ceb8', plant: true }]],
  [[-2.5, 'balcony', 'shoulder', { drape: 'pair', cloth: '#c79a4b' }], [0.2, 'single', 'match', { grille: 'none' }], [2.45, 'wide', null, { aircon: 'below', drape: 'blind' }]],
  [[-2.5, 'wide', null, { aircon: 'below' }], [0.2, 'vent', null], [2.45, 'balcony', 'fan', { drape: 'pair', cloth: '#d8d2bd' }]],
  [[-2.5, 'balcony', 'sunpatch', { drape: 'sheer', cloth: '#efe3c4', plant: true }], [0.2, 'single', 'static', { drape: 'right', cloth: '#574f6b' }], [2.45, 'wide', 'snow', { drape: 'pair', cloth: '#a9a08e', plant: true }]],
]

export function layout(tall: boolean): Layout {
  const rng = random(tall ? 'tall block' : 'wide block')
  const rows = tall ? TALL : WIDE
  const openings: Opening[] = []
  const add = (x: number, base: number, kind: Kind, slug: string | null, z: number, o: Partial<Opening>) => {
    const s = SIZE[kind]
    openings.push({
      i: openings.length, slug, kind, x, y: base + s.sill + s.h / 2, z, w: s.w, h: s.h,
      drape: kind === 'shop' || kind === 'door' || kind === 'landing' || kind === 'vent' ? 'none' : rng.pick(['pair', 'left', 'right', 'drawn', 'blind'] as const),
      cloth: rng.pick(CLOTHS), frame: rng.pick(FRAMES),
      grille: kind === 'wide' || kind === 'single' ? rng.pick(['none', 'bars', 'none', 'diamond'] as const) : kind === 'balcony' ? 'rail' : 'none',
      hood: kind === 'shop' ? 'none' : kind === 'balcony' || kind === 'landing' ? 'none' : rng.pick(['slab', 'slab', 'long', 'tin'] as const),
      aircon: 'none', plant: false, washing: false, dim: 0, guest: false, ajar: 0, ...o,
    })
  }
  rows.forEach((row, f) => {
    const base = f === 0 ? 0 : GROUND + (f - 1) * FLOOR
    for (const [x, kind, slug = null, o = {}] of row) add(x, base, kind, slug, 0, o)
  })
  const roof = GROUND + (rows.length - 1) * FLOOR
  const tower = tall ? null : { x: 1.7, w: 2.5, z: 0.55 }
  if (tower) {
    // Stair landings sit half a floor out of step with everything around them.
    for (const o of openings) if (o.slug === 'lift') o.z = tower.z
    for (let f = 0; f < 4; f++) add(tower.x, GROUND + (f - 0.5) * FLOOR + 0.55, 'landing', f === 2 ? 'stair' : null, tower.z, { frame: '#8d8a80', dim: 0 })
  }
  return {
    tall, openings, roof, tower,
    left: tall ? -4.75 : -14.75, right: tall ? 4.6 : 14.95,
    pipes: tall ? [-0.75, 1.15] : [-11.45, -5.35, -2.95, 3.12, 6.45, 11.62],
    lampX: tall ? 3.9 : -8.1,
    span: tall ? 4.1 : 14.6,
  }
}
export { FLOOR, GROUND }
