// Which staircase comes next, and what its floor does. Nobody gets to learn the count.
import { random } from '@core/feel'
import type { Place } from './place.ts'
import { cellar, stuff as cellarStuff } from './places/cellar.ts'
import { cinema, stuff as cinemaStuff } from './places/cinema.ts'
import { home, stuff as homeStuff } from './places/home.ts'
import { stuff as kitchenStuff } from './places/kitchen.ts'
import { stairwell, stuff as stairwellStuff } from './places/stairwell.ts'
import { temple, stuff as templeStuff } from './places/temple.ts'

export type Name = 'home' | 'stairwell' | 'temple' | 'cinema' | 'cellar' | 'last'
export interface Night { name: Name; trick: Place['trick'] }

const FIRST: Night[] = [
  { name: 'home', trick: 'extra' }, { name: 'stairwell', trick: 'early' }, { name: 'temple', trick: 'extra' },
  { name: 'cinema', trick: 'early' }, { name: 'cellar', trick: 'extra' }, { name: 'last', trick: 'none' },
]

export function nights(seed: number) {
  const r = random(seed)
  const queue: Night[] = [...FIRST]
  const more = () => {
    // Afterwards the dark deals them again. Now and then a staircase is only a staircase.
    const pack = (['stairwell', 'temple', 'cinema', 'cellar'] as Name[]).map((name) => ({ name, k: r() })).sort((a, b) => a.k - b.k)
    for (const p of pack.slice(0, r.int(2, 4))) queue.push({ name: p.name, trick: r() < 0.3 ? 'none' : p.name === 'temple' ? 'extra' : p.name === 'cellar' ? r.pick(['early', 'extra'] as const) : 'early' })
    queue.push({ name: 'last', trick: 'none' })
  }
  return {
    get current() { return queue[0] },
    get after() { return queue[1] },
    next() { queue.shift(); if (queue.length < 2) more(); return queue[0] },
    build(n: Night): Promise<Place> {
      const s = r.int(1, 1e6)
      if (n.name === 'home') return home(s)
      if (n.name === 'last') return home(s, { last: true })
      return { stairwell, temple, cinema, cellar }[n.name](s, n.trick)
    },
    /** Fetches what the place after the next one is made of while this one is being walked. */
    async prepare() {
      const n = queue[2]
      if (!n) return
      await { home: homeStuff, stairwell: stairwellStuff, temple: templeStuff, cinema: cinemaStuff, cellar: cellarStuff, last: kitchenStuff }[n.name]()
    },
  }
}
