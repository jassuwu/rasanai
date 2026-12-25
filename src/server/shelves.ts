// What the worlds keep for everybody, by name. A public server takes nothing else, so nobody can fill it with names that
// no world reads, write into a day that is over, or use it as storage of their own.

const DAY = 864e5

/** Does this day belong to now? Yesterday still counts for ten minutes, for whoever was in the middle of something. */
const isNow = (day: number, now: number) => day === Math.floor(now / DAY) || day === Math.floor((now - 6e5) / DAY)
const dated = (text: string, now: number) => isNow(Date.parse(text + 'T00:00:00Z') / DAY, now)

interface Shelf {
  op: 'append' | 'claim'
  name: RegExp
  /** The largest thing that belongs here. */
  bytes: number
  /** Gets what the first group of the name matched. */
  when?: (text: string, now: number) => boolean
}

const SHELVES: Record<string, Shelf[]> = {
  cement: [
    { op: 'append', name: /^d(\d{5})$/, bytes: 64 * 1024, when: (d, now) => isNow(Number(d), now) },
    { op: 'claim', name: /^bird-(\d{5})-\d{1,2}$/, bytes: 1024, when: (d, now) => isNow(Number(d), now) },
  ],
  snow: [
    { op: 'append', name: /^day:(\d{4}-\d\d-\d\d)$/, bytes: 8 * 1024, when: dated },
    { op: 'claim', name: /^first:(\d{4}-\d\d-\d\d)$/, bytes: 1024, when: dated },
  ],
  kolam: [{ op: 'append', name: /^strokes$/, bytes: 16 * 1024 }],
  penpad: [
    { op: 'append', name: /^sheet\d{1,3}$/, bytes: 24 * 1024 },
    { op: 'append', name: /^torn$/, bytes: 1024 },
  ],
  train: [{ op: 'append', name: /^waves$/, bytes: 8 * 1024 }],
}

/** How many bytes may be written there now. Zero for a place no world has. */
export function room(world: string, op: string, name: string, now = Date.now()): number {
  if (!Object.hasOwn(SHELVES, world)) return 0
  for (const s of SHELVES[world]) {
    if (s.op !== op) continue
    const m = s.name.exec(name)
    if (m && (!s.when || s.when(m[1], now))) return s.bytes
  }
  return 0
}
