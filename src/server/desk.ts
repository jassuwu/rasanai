import { BAD, Bucket, clean, household, int, isKey, isName, isObject, isSecret, publicId } from './clean.ts'
import { Refused, type Store } from './db.ts'
import type { Limits } from './limits.ts'
import type { StoreRequest } from './protocol.ts'
import type { Weather } from './rain.ts'

export interface DeskOptions {
  store: Store
  limits: Limits
  rain: Weather
  counts: () => unknown
  /** May the page this request comes from use the store? */
  welcome: (req: Request) => boolean
  /** The most that may be written under this name, in bytes. Zero when nothing may. Without it, anything goes. */
  room?: (world: string, op: string, name: string) => number
  /** May this value come after the last one in its list? When not, it is quietly left out. */
  follows?: (world: string, list: string, value: unknown, last: () => { at: number; value: any } | undefined) => boolean
  /** Addresses that are never slowed down. */
  exempt?: (address: string) => boolean
}

/** What all sockets of one address share, so that opening more of them does not help. */
export interface Pace { frames: Bucket; bytes: Bucket; msgs: Bucket; day: Bucket; everybody: Bucket }

interface Address { sockets: number; joins: Bucket; pace: Pace; reads: Bucket; writes: Bucket; bytes: Bucket; rain: Bucket; day: { writes: Bucket; bytes: Bucket; rows: Bucket } }

/** The body as text, or null when it is longer than it may be. It need not say so itself. */
async function read(req: Request, most: number): Promise<string | null> {
  const reader = req.body?.getReader()
  if (!reader) return ''
  const words = new TextDecoder()
  let text = ''
  let n = 0
  for (;;) {
    const { done, value } = await reader.read()
    if (done) return text + words.decode()
    if ((n += value.length) > most) {
      reader.cancel().catch(() => {})
      return null
    }
    text += words.decode(value, { stream: true })
  }
}

/** Everything under /api, and who may open one more socket. The same for a machine (app.ts) and a Worker (../cloud/worker.ts). */
export function openDesk({ store, limits, rain, counts, welcome, room, follows, exempt }: DeskOptions) {
  const started = Date.now()
  // Held in memory only, to slow down one noisy source. Never written anywhere.
  const addresses = new Map<string, Address>()
  const everybody = { writes: Bucket.daily(limits.dayWrites), rows: Bucket.daily(limits.dayRows), frames: Bucket.daily(limits.dayFrames) }
  const growth = new Map<string, Bucket>()

  function limitFor(address: string): Address | null {
    if (exempt?.(address)) return null
    address = household(address)
    let a = addresses.get(address)
    if (!a) {
      a = {
        sockets: 0, joins: new Bucket(0.5, 30),
        pace: { frames: new Bucket(150, 400), bytes: new Bucket(160 * 1024, 512 * 1024), msgs: new Bucket(50, 100), day: Bucket.daily(limits.addressFrames), everybody: everybody.frames },
        reads: new Bucket(40, 120), writes: new Bucket(3, 60), bytes: new Bucket(8 * 1024, 512 * 1024),
        // Slower than the whole server may ask, so that no single visitor can use up the weather for the others.
        rain: new Bucket(1 / 60, 10),
        day: { writes: Bucket.daily(limits.addressWrites), bytes: Bucket.daily(limits.addressBytes), rows: Bucket.daily(limits.addressRows) },
      }
      if (addresses.size >= 20_000) addresses.delete(addresses.keys().next().value!)
      addresses.set(address, a)
    }
    return a
  }

  const json = (body: unknown, status = 200) => Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } })
  const refuse = (status: number, error: string) => json({ error }, status)

  async function storeRequest(req: Request, limit: Address | null): Promise<Response> {
    if (!welcome(req)) return refuse(403, 'origin')
    if (!req.headers.get('content-type')?.startsWith('application/json')) return refuse(415, 'json only')
    const most = limits.valueBytes + 32 * 1024
    if (Number(req.headers.get('content-length') ?? 0) > most) return refuse(413, 'too large')
    if (limit && !limit.reads.take()) return refuse(429, 'slow down')
    const text = await read(req, most)
    if (text === null) return refuse(413, 'too large')
    let body: StoreRequest
    try { body = JSON.parse(text) } catch { return refuse(400, 'bad json') }
    if (!isObject(body) || !isName(body.world) || !isSecret(body.secret)) return refuse(400, 'bad request')
    const { world, op } = body
    const reading = op === 'get' || op === 'list'
    if (limit && !(reading ? limit.day.rows.take(0) : limit.writes.take() && limit.bytes.take(text.length) && limit.day.writes.take() && limit.day.bytes.take(text.length))) return refuse(429, 'slow down')
    if (!(reading ? everybody.rows.take(0) : everybody.writes.take())) return refuse(503, 'that was all for today')
    const from = publicId(body.secret)
    const value = (name: string) => {
      const most = room ? Math.min(limits.valueBytes, room(world, op, name)) : limits.valueBytes
      if (!most) throw new Refused(403, 'not here')
      const safe = clean(body.value, most)
      const out = safe === BAD ? undefined : JSON.stringify(safe)
      if (out === undefined) throw new Refused(400, 'bad value')
      const size = new TextEncoder().encode(out).length
      if (size > most) throw new Refused(413, 'value too large')
      let grown = growth.get(world)
      if (!grown) growth.set(world, (grown = Bucket.daily(limits.worldDayBytes)))
      if (!grown.take(size)) throw new Refused(507, 'full for today')
      return out
    }
    const key = () => {
      if (!isKey(body.key)) throw new Refused(400, 'bad key')
      return body.key
    }
    const list = () => {
      if (!isKey(body.list, 64) || body.list.startsWith('@')) throw new Refused(400, 'bad list')
      return body.list
    }
    const cursor = (v: unknown) => (typeof v === 'number' ? int(v, 0, Number.MAX_SAFE_INTEGER, 0) : undefined)
    try {
      if (op === 'get') return json({ value: store.get(world, key()) })
      if (op === 'put') return store.put(world, key(), value(key()), from), json({ ok: true })
      if (op === 'claim') return json(store.claim(world, key(), value(key()), from))
      if (op === 'append') {
        const name = list(), text = value(name)
        if (follows && !follows(world, name, JSON.parse(text), () => store.list(world, name, { limit: 1 })[0])) return json({ id: 0 })
        return json({ id: store.append(world, name, text, from) })
      }
      if (op === 'list') {
        const entries = store.list(world, list(), { limit: int(body.limit, 1, 1000, 200), since: cursor(body.since), before: cursor(body.before) })
        limit?.day.rows.spend(entries.length + 1)
        everybody.rows.spend(entries.length + 1)
        return json({ entries })
      }
      return refuse(400, 'bad op')
    } catch (e) {
      if (e instanceof Refused) return refuse(e.status, e.message)
      throw e
    }
  }

  return {
    refuse,
    /** Counts one more socket from here. Null when there are too many; otherwise call `left` when it closes. */
    enter(address: string, open: number): { left: () => void; pace?: Pace } | null {
      const limit = limitFor(address)
      if (open >= limits.connections || (limit && limit.sockets >= limits.connectionsPerAddress) || !everybody.frames.take(0)) return null
      if (limit && !(limit.joins.take() && limit.pace.day.take(0))) return null
      if (limit) limit.sockets++
      let here = true
      return { left: () => { if (here && limit) limit.sockets--; here = false }, pace: limit?.pace }
    },
    async api(req: Request, address: string): Promise<Response> {
      const url = new URL(req.url)
      const path = url.pathname
      if (path === '/api/health') return json({ ok: true, uptime: Math.floor((Date.now() - started) / 1000), now: Date.now() })
      if (path === '/api/rooms') return json(counts())
      const limit = limitFor(address)
      if (path === '/api/store' && req.method === 'POST') return storeRequest(req, limit)
      if (path === '/api/rain' || path === '/api/rain/somewhere') {
        const somewhere = path.endsWith('/somewhere')
        if (limit && !(somewhere ? limit.reads : limit.rain).take()) return refuse(429, 'slow down')
        try {
          if (somewhere) return json(await rain.somewhere())
          const lat = Number(url.searchParams.get('lat') || NaN)
          const lon = Number(url.searchParams.get('lon') || NaN)
          if (!(Math.abs(lat) <= 90 && Math.abs(lon) <= 180)) return refuse(400, 'bad coordinates')
          return json(await rain.at(lat, lon))
        } catch {
          return refuse(503, 'weather unavailable')
        }
      }
      return refuse(404, 'not found')
    },
    /** Forget the quiet ones. Call now and then. */
    sweep() {
      for (const [k, a] of addresses) if (!a.sockets && [a.joins, a.reads, a.writes, a.bytes, a.rain, a.pace.day, a.day.writes, a.day.bytes, a.day.rows].every((b) => b.idle)) addresses.delete(k)
    },
  }
}
