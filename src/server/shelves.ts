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
  /** May this follow what was kept last? */
  after?: (value: any, last: { at: number; value: any } | undefined, now: number) => boolean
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
    { op: 'append', name: /^sheet(\d|[1-9]\d|[1-3]\d\d)$/, bytes: 24 * 1024 },
    // Sheets come off one after another, and nobody fills one in twenty seconds. A few may be missing: not everybody who tears stays to tell.
    { op: 'append', name: /^torn$/, bytes: 64, after: (v, last, now) => { const was = last?.value.n ?? -1; return Number.isInteger(v?.n) && v.n > was && v.n <= was + 8 && (!last || now - last.at > 20_000) } },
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

/** Whether this value may come after the last one in its list. */
export function follows(world: string, name: string, value: unknown, last: () => { at: number; value: any } | undefined, now = Date.now()): boolean {
  const s = Object.hasOwn(SHELVES, world) ? SHELVES[world].find((x) => x.op === 'append' && x.name.test(name)) : undefined
  return !s?.after || s.after(value, last(), now)
}
