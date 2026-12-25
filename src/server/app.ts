import { readdirSync } from 'node:fs'
import { resolve } from 'node:path'
import type { Server } from 'bun'
import type { Store } from './db.ts'
import { openDesk } from './desk.ts'
import { LIMITS, type Limits } from './limits.ts'
import { weather } from './rain.ts'
import { roomHub, socketData, type Socket } from './rooms.ts'
import * as shelves from './shelves.ts'
import { openStore } from './sqlite.ts'
import { serveStatic } from './static.ts'

const ROOT = resolve(import.meta.dirname, '../..')

export interface Options {
  port?: number
  host?: string
  db?: string
  dist?: string
  production?: boolean
  origins?: string[]
  trustProxy?: boolean
  /** Skip per-address limits for this machine (the dev setup, where everyone is 127.0.0.1). */
  exemptLoopback?: boolean
  tickHz?: number
  limits?: Partial<Limits>
  fetcher?: Parameters<typeof weather>[0]
}

export function start(o: Options = {}) {
  const limits = { ...LIMITS, ...o.limits }
  const dist = o.dist ?? resolve(ROOT, 'dist')
  const exemptLoopback = o.exemptLoopback ?? !o.trustProxy
  let worlds: string[] = []
  for (const dir of [resolve(ROOT, 'worlds'), resolve(dist, 'worlds')]) {
    try { worlds = worlds.concat(readdirSync(dir)) } catch { /* not built yet */ }
  }
  const store: Store = openStore(o.db ?? resolve(ROOT, '.data/rooms.sqlite'), { limits, worlds })
  const hub = roomHub(store, limits, o.tickHz ?? 15)

  const welcome = (req: Request): boolean => {
    if (!o.production) return true
    const origin = req.headers.get('origin')
    if (!origin) return false
    if (o.origins?.length) return o.origins.includes(origin)
    try { return new URL(origin).host === req.headers.get('host') } catch { return false }
  }
  const exempt = (address: string) => exemptLoopback && /^(127\.|::1$|::ffff:127\.)/.test(address)
  const desk = openDesk({ store, limits, rain: weather(o.fetcher), counts: hub.counts, welcome, exempt, room: o.production ? shelves.room : undefined, follows: o.production ? shelves.follows : undefined })
  const sweep = setInterval(desk.sweep, 60_000)

  function addressOf(req: Request, server: Server<Socket>): string {
    const forwarded = o.trustProxy ? req.headers.get('x-forwarded-for')?.split(',').pop()?.trim() : undefined
    return forwarded || server.requestIP(req)?.address || ''
  }

  const server = Bun.serve<Socket>({
    port: o.port ?? 5223,
    hostname: o.host ?? '127.0.0.1',
    maxRequestBodySize: limits.valueBytes + 32 * 1024,
    development: false,
    async fetch(req, server) {
      const path = new URL(req.url).pathname
      if (path === '/ws') {
        if (!welcome(req)) return desk.refuse(403, 'origin')
        const entry = desk.enter(addressOf(req, server), server.pendingWebSockets)
        if (!entry) return desk.refuse(503, 'busy')
        if (server.upgrade(req, { data: socketData(entry) })) return undefined
        entry.left()
        return desk.refuse(400, 'websocket only')
      }
      return path.startsWith('/api/') ? desk.api(req, addressOf(req, server)) : serveStatic(dist, req, path)
    },
    // Nothing about a request is logged: queries can carry a location.
    error: () => new Response('something went wrong', { status: 500 }),
    websocket: {
      maxPayloadLength: limits.frameBytes,
      idleTimeout: 40,
      sendPings: true,
      backpressureLimit: 4 * 1024 * 1024,
      closeOnBackpressureLimit: true,
      open: (ws) => hub.open(ws),
      message: (ws, raw) => {
        try { hub.message(ws, raw) } catch { ws.close(1011, 'error') }
      },
      close: (ws) => {
        ws.data.left()
        hub.close(ws)
      },
    },
  })
  hub.attach((topic, text) => server.publish(topic, text))

  let stopped = false
  return {
    server,
    port: server.port!,
    url: `http://${server.hostname}:${server.port}`,
    counts: hub.counts,
    async stop() {
      if (stopped) return
      stopped = true
      hub.stop()
      clearInterval(sweep)
      // Closing forcibly tells every client to come back, which they do with jitter.
      await Promise.race([server.stop(true), Bun.sleep(1000)])
      store.close()
    },
  }
}
