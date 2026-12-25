import { LIMITS, type Limits } from './limits.ts'
import type { Entry } from './protocol.ts'

export class Refused extends Error {
  constructor(public status: number, message: string) { super(message) }
}

const LOG = '@log:'

/** SQLite, wherever it lives: a file under Bun (sqlite.ts) or a Durable Object (../cloud/worker.ts). */
export interface Sql {
  all(query: string, ...values: (string | number)[]): any[]
  /** How much is stored. */
  bytes(): number
  close(): void
}
export interface StoreOptions { limits?: Partial<Limits>; worlds?: string[] }

/** Durable storage. Values arrive already validated and are kept as JSON text. */
export function makeStore(db: Sql, opts: StoreOptions = {}) {
  const limits = { ...LIMITS, ...opts.limits }
  const known = new Set(opts.worlds)
  db.all('CREATE TABLE IF NOT EXISTS kv (world TEXT, k TEXT, v TEXT NOT NULL, owner TEXT, PRIMARY KEY (world, k)) WITHOUT ROWID')
  db.all('CREATE TABLE IF NOT EXISTS items (id INTEGER PRIMARY KEY AUTOINCREMENT, world TEXT, list TEXT, at INTEGER, src TEXT, v TEXT NOT NULL)')
  db.all('CREATE INDEX IF NOT EXISTS items_list ON items (world, list, id)')

  const row = (query: string, ...values: (string | number)[]) => db.all(query, ...values)[0]
  const held = (world: string, k: string): { v: string; owner: string | null } | undefined => row('SELECT v, owner FROM kv WHERE world = ? AND k = ?', world, k)

  const keyCount = new Map<string, number>()
  const lists = new Map<string, Set<string>>()
  const worlds = new Set<string>()
  let logLists = 0
  // One step from each name to the next, instead of reading every row to find them.
  for (let at = { world: '', list: '' }; ; ) {
    const next = row('SELECT world, list FROM items WHERE (world, list) > (?, ?) ORDER BY world, list LIMIT 1', at.world, at.list) as typeof at | undefined
    if (!next) break
    let set = lists.get(next.world)
    if (!set) lists.set(next.world, (set = new Set()))
    set.add(next.list)
    if (next.list.startsWith(LOG)) logLists++
    worlds.add(next.world)
    at = next
  }
  for (let at = ''; ; ) {
    const next = row('SELECT world FROM kv WHERE world > ? ORDER BY world LIMIT 1', at)
    if (!next) break
    worlds.add((at = next.world))
  }

  // Junk world names must not crowd out the real ones, or fill the disk.
  function admit(world: string) {
    if (db.bytes() > limits.dbBytes) throw new Refused(507, 'storage is full')
    if (worlds.has(world)) return
    if (!known.has(world) && [...worlds].filter((w) => !known.has(w)).length >= limits.extraWorlds) throw new Refused(507, 'too many worlds')
    worlds.add(world)
  }

  function roomForKey(world: string, key: string): boolean {
    if (held(world, key)) return false
    const n = keyCount.get(world) ?? (row('SELECT count(*) n FROM kv WHERE world = ?', world).n as number)
    if (n >= limits.storeKeys) throw new Refused(507, 'too many keys')
    keyCount.set(world, n)
    return true
  }

  function insert(world: string, list: string, value: string, from: string, max: number): number {
    admit(world)
    let set = lists.get(world)
    if (!set) lists.set(world, (set = new Set()))
    if (!set.has(list)) {
      if (list.startsWith(LOG)) {
        if (logLists >= limits.logLists) {
          const old = row(`SELECT world, list FROM items WHERE list LIKE '${LOG}%' GROUP BY world, list ORDER BY max(id) LIMIT 1`)
          if (old) { db.all('DELETE FROM items WHERE world = ? AND list = ?', old.world, old.list); lists.get(old.world)?.delete(old.list); logLists-- }
        }
        logLists++
      } else {
        let n = 0
        for (const l of set) if (!l.startsWith(LOG)) n++
        if (n >= limits.storeLists) throw new Refused(507, 'too many lists')
      }
      set.add(list)
    }
    const { id } = row('INSERT INTO items (world, list, at, src, v) VALUES (?, ?, ?, ?, ?) RETURNING id', world, list, Date.now(), from, value)
    // Finding the oldest one to keep reads the whole list, so a long list is trimmed now and then and may run a little over.
    if (id % Math.min(64, Math.ceil(max / 8)) === 0) db.all('DELETE FROM items WHERE world = ? AND list = ? AND id <= (SELECT id FROM items WHERE world = ? AND list = ? ORDER BY id DESC LIMIT 1 OFFSET ?)', world, list, world, list, max)
    return id
  }

  function read(world: string, list: string, o: { limit?: number; since?: number; before?: number }) {
    const forward = o.since !== undefined
    const wanted = o.limit ?? 200
    let since = o.since ?? 0
    let before = o.before ?? Number.MAX_SAFE_INTEGER
    const out: any[] = []
    let bytes = 0
    // A few at a time, because a thousand large ones would not fit in memory.
    for (;;) {
      const page = db.all(`SELECT id, at, src, v FROM items WHERE world = ? AND list = ? AND id > ? AND id < ? ORDER BY id ${forward ? 'ASC' : 'DESC'} LIMIT ?`, world, list, since, before, Math.min(50, wanted - out.length))
      for (const r of page) {
        bytes += r.v.length
        if (bytes > limits.replyBytes && out.length) return forward ? out : out.reverse()
        out.push(r)
      }
      if (page.length < 50 || out.length >= wanted) return forward ? out : out.reverse()
      if (forward) since = page.at(-1).id
      else before = page.at(-1).id
    }
  }

  return {
    get(world: string, key: string): any {
      const was = held(world, key)
      return was ? JSON.parse(was.v) : null
    },
    /** A claimed key can only be rewritten by whoever claimed it. */
    put(world: string, key: string, value: string, from: string): void {
      admit(world)
      const was = held(world, key)
      if (was?.owner && was.owner !== from) throw new Refused(403, 'claimed by someone else')
      const fresh = roomForKey(world, key)
      db.all('INSERT INTO kv (world, k, v) VALUES (?, ?, ?) ON CONFLICT DO UPDATE SET v = excluded.v', world, key, value)
      if (fresh) keyCount.set(world, keyCount.get(world)! + 1)
    },
    claim(world: string, key: string, value: string, from: string): { won: boolean; value: any } {
      admit(world)
      const fresh = roomForKey(world, key)
      const won = fresh && !!row('INSERT INTO kv (world, k, v, owner) VALUES (?, ?, ?, ?) ON CONFLICT DO NOTHING RETURNING k', world, key, value, from)
      if (won) keyCount.set(world, keyCount.get(world)! + 1)
      return { won, value: JSON.parse(won ? value : held(world, key)!.v) }
    },
    append: (world: string, list: string, value: string, from: string): number => insert(world, list, value, from, limits.listLength),
    list: (world: string, list: string, o: { limit?: number; since?: number; before?: number } = {}): Entry[] =>
      read(world, list, o).map((r) => ({ id: r.id, at: r.at, from: r.src, value: JSON.parse(r.v) })),
    log: (world: string, room: string, msg: string, from: string): number => insert(world, LOG + room, msg, from, limits.logLength),
    readLog: (world: string, room: string, o: { limit?: number; since?: number } = {}) =>
      read(world, LOG + room, o).map((r) => ({ id: r.id as number, at: r.at as number, from: r.src as string, msg: JSON.parse(r.v) })),
    close: () => db.close(),
  }
}
export type Store = ReturnType<typeof makeStore>
