/**
 * The rooms server for Cloudflare's free plan. `src/server` is the same thing for a machine; both run the same rooms,
 * store and rules. Everybody meets in one Durable Object, which also keeps what they leave behind.
 *
 * The site itself is plain files and lives elsewhere, so the pages that may talk to this are named in ORIGINS.
 * When this is away, or the day's free requests are used up, every world still works for one.
 */
import manifest from '../hub/manifest.gen.json'
import { makeStore } from '../server/db.ts'
import { openDesk } from '../server/desk.ts'
import { LIMITS } from '../server/limits.ts'
import { weather } from '../server/rain.ts'
import { roomHub, socketData, type Socket, type Wire } from '../server/rooms.ts'
import { follows, room } from '../server/shelves.ts'

// The little of Cloudflare's runtime we touch. Their full types clash with the browser's.
interface Fetcher { fetch(r: Request): Promise<Response> }
interface Env {
  ROOMS: { idFromName(name: string): unknown; get(id: unknown, o?: { locationHint?: string }): Fetcher }
  /** Where the rooms live, one of Cloudflare's location hints. A new value starts empty there. */
  REGION: string
  /** The sites that may use this, with commas. */
  ORIGINS: string
  /** One more world name, to try things out. */
  EXTRA?: string
}
interface State { storage: { sql: { exec(query: string, ...values: unknown[]): { toArray(): any[] }; databaseSize: number } } }
declare const WebSocketPair: new () => { 0: WebSocket; 1: WebSocket & { accept(): void } }

const LIMIT = {
  ...LIMITS, rooms: 300, connections: 600, connectionsPerAddress: 10, extraWorlds: 0, keepMessages: false,
  // One object has 128 MB of memory, and the account's free day is 100,000 requests (20 messages count as one), 5 million
  // rows read and 100,000 written. Everything here stops a good way before that, because other things live on it too.
  valueBytes: 64 * 1024, dbBytes: 1024 * 1024 * 1024, worldDayBytes: 24 * 1024 * 1024,
  addressFrames: 300_000, dayFrames: 1_200_000, dayWrites: 20_000, dayRows: 3_500_000,
}
const SILENT_MS = 60_000

const known = (env: Env, req: Request) => {
  const origin = req.headers.get('Origin')
  return origin !== null && env.ORIGINS.split(',').includes(origin) ? origin : null
}

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    const { pathname } = new URL(req.url)
    if (pathname !== '/ws' && !pathname.startsWith('/api/')) return new Response('The rooms behind https://github.com/jassuwu/rasanai\n')
    const origin = known(env, req)
    if (!origin && pathname !== '/api/health') return Response.json({ error: 'origin' }, { status: 403 })
    const allow = { 'Access-Control-Allow-Origin': origin ?? '*', Vary: 'Origin' }
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: { ...allow, 'Access-Control-Allow-Methods': 'GET, POST', 'Access-Control-Allow-Headers': 'Content-Type', 'Access-Control-Max-Age': '86400' } })
    const res = await env.ROOMS.get(env.ROOMS.idFromName('rooms ' + env.REGION), { locationHint: env.REGION }).fetch(req)
    if (pathname === '/ws') return res
    const out = new Response(res.body, res)
    for (const [k, v] of Object.entries(allow)) out.headers.set(k, v)
    return out
  },
}

/** Keeps its data for good, and sleeps when nobody is connected. */
export class Rooms {
  private topics = new Map<string, Set<Wire>>()
  private lines = new Map<Wire, number>()
  private heart: ReturnType<typeof setInterval> | null = null
  private hub
  private desk

  constructor(state: State, env: Env) {
    const { sql } = state.storage
    const worlds = new Set([...Object.keys(manifest.worlds), ...(env.EXTRA ? [env.EXTRA] : [])])
    const store = makeStore({ all: (query, ...values) => sql.exec(query, ...values).toArray(), bytes: () => sql.databaseSize, close() {} }, { limits: LIMIT, worlds: [...worlds] })
    this.hub = roomHub(store, LIMIT, 15, (world) => worlds.has(world))
    this.hub.attach((topic, text) => this.publish(topic, text))
    this.desk = openDesk({ store, limits: LIMIT, rain: weather((url, init) => fetch(url, init)), counts: this.hub.counts, welcome: (req) => !!known(env, req), room: (world, op, name) => (world === env.EXTRA && op !== 'put' ? LIMIT.valueBytes : room(world, op, name)), follows })
  }

  fetch(req: Request): Response | Promise<Response> {
    // Written by Cloudflare, whatever the caller claims.
    const address = req.headers.get('CF-Connecting-IP') ?? ''
    if (new URL(req.url).pathname !== '/ws') return this.desk.api(req, address)
    if (req.headers.get('Upgrade')?.toLowerCase() !== 'websocket') return this.desk.refuse(400, 'websocket only')
    const entry = this.desk.enter(address, this.lines.size)
    if (!entry) return this.desk.refuse(503, 'busy')
    const { 0: theirs, 1: ours } = new WebSocketPair()
    this.connect(ours, socketData(entry))
    return new Response(null, { status: 101, webSocket: theirs } as ResponseInit)
  }

  private publish(topic: string, text: string, not?: Wire) {
    for (const wire of this.topics.get(topic) ?? []) if (wire !== not) wire.send(text)
  }

  private connect(ws: WebSocket & { accept(): void }, data: Socket) {
    const mine = new Set<string>()
    const gone = () => {
      if (!this.lines.delete(wire)) return
      for (const topic of mine) wire.unsubscribe(topic)
      data.left()
      this.hub.close(wire)
      try { ws.close(1000) } catch { /* already closed */ }
      if (this.lines.size) return
      this.hub.stop()
      if (this.heart) clearInterval(this.heart)
      this.heart = null
    }
    const wire: Wire = {
      data,
      send(text) { try { ws.send(text) } catch { queueMicrotask(gone) } },
      close(code, reason) {
        try { ws.close(code, reason) } catch { /* already closed */ }
        // Later, because the hub may still be in the middle of a sentence about this one.
        queueMicrotask(gone)
      },
      subscribe: (topic) => {
        mine.add(topic)
        let all = this.topics.get(topic)
        if (!all) this.topics.set(topic, (all = new Set()))
        all.add(wire)
      },
      unsubscribe: (topic) => {
        mine.delete(topic)
        const all = this.topics.get(topic)
        if (all?.delete(wire) && !all.size) this.topics.delete(topic)
      },
      publish: (topic, text) => this.publish(topic, text, wire),
    }
    ws.accept()
    this.lines.set(wire, Date.now())
    ws.addEventListener('message', (e) => {
      if (!this.lines.has(wire)) return
      this.lines.set(wire, Date.now())
      if (typeof e.data !== 'string' || e.data.length > LIMIT.frameBytes) return wire.close(1009, 'too large')
      try { this.hub.message(wire, e.data) } catch { wire.close(1011, 'error') }
    })
    ws.addEventListener('close', gone)
    ws.addEventListener('error', gone)
    this.hub.open(wire)
    // Laptops that closed their lid never say goodbye. Everybody else asks for the time every ten seconds.
    this.heart ??= setInterval(() => {
      const now = Date.now()
      for (const [other, heard] of this.lines) if (now - heard > SILENT_MS) other.close(1001, 'silent')
      this.desk.sweep()
    }, 15_000)
  }
}
