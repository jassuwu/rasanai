// Other people, shared memory and server time. See docs/ROOMS.md.
// Everything works alone when the server is away: nothing here throws or logs because of the network.
import type { ClientFrame, Entry, LogEntry, PeerData, ServerFrame } from '../server/protocol.ts'

export type { Entry, LogEntry }
export type Peer<P = any> = { id: string; state: P; joined: number }
type Events<P, M> = {
  join: (peer: Peer<P>) => void
  leave: (peer: Peer<P>) => void
  state: (peer: Peer<P>, patch: Partial<P>) => void
  msg: (msg: M, from: string, info: { at: number }) => void
  online: (online: boolean) => void
}
export interface Room<P = any, M = any> {
  id: string
  me: string
  online: boolean
  now(): number
  peers: ReadonlyMap<string, Peer<P>>
  set(state: Partial<P>): void
  send(msg: M, o?: { keep?: boolean }): void
  on<E extends keyof Events<P, M>>(ev: E, f: Events<P, M>[E]): () => void
  log(o?: { since?: number; limit?: number }): Promise<{ id: number; at: number; from: string; msg: M }[]>
  leave(): void
}

const MAX_FRAME = 32 * 1024 - 64
const AWAY_AFTER = 120_000
// The server keeps 4 KB of presence; this keeps an oversized world from being cut off for trying.
const MAX_STATE = 8000
const hasDocument = typeof document !== 'undefined'

// ---------- this browser ----------

let override: { url?: string; secret?: string } = {}
/** For tools and tests that run outside a page. */
export function configure(o: { url?: string; secret?: string }): void {
  override = o
  secretCache = idCache = ''
  downUntil = 0
}

const memory = new Map<string, string>()
function read(k: string): string | null {
  const held = memory.get(k)
  if (held !== undefined) return held
  try { return localStorage.getItem('tawft:' + k) } catch { return null }
}
function write(k: string, v: string): void {
  try {
    localStorage.setItem('tawft:' + k, v)
    memory.delete(k)
  } catch {
    memory.set(k, v)
  }
}
function readJson<T>(k: string, fallback: T): T {
  try { return JSON.parse(read(k) ?? '') as T } catch { return fallback }
}

let secretCache = ''
let idCache = ''
/** Never leaves for anyone but our server. The public id is derived from it, so ids can be shown freely. */
function secret(): string {
  if (override.secret) return override.secret
  if (secretCache) return secretCache
  let s = read('secret')
  if (!s || !/^[0-9a-f]{32}$/.test(s)) {
    s = Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, '0')).join('')
    write('secret', s)
  }
  return (secretCache = s)
}
function myId(): string {
  return (idCache ||= sha256Hex(secret()).slice(0, 16))
}

/** Synchronous (crypto.subtle is not) and ASCII only, which the secret always is. */
function sha256Hex(text: string): string {
  const K: number[] = []
  const H: number[] = []
  for (let n = 2; K.length < 64; n++) {
    let prime = true
    for (let d = 2; d * d <= n; d++) if (n % d === 0) { prime = false; break }
    if (!prime) continue
    if (H.length < 8) H.push((Math.sqrt(n) * 2 ** 32) | 0)
    K.push((Math.cbrt(n) * 2 ** 32) | 0)
  }
  const words = new Array<number>((((text.length + 8) >> 6) + 1) * 16).fill(0)
  for (let i = 0; i < text.length; i++) words[i >> 2] |= text.charCodeAt(i) << (24 - (i % 4) * 8)
  words[text.length >> 2] |= 0x80 << (24 - (text.length % 4) * 8)
  words[words.length - 1] = text.length * 8
  const rot = (x: number, n: number) => (x >>> n) | (x << (32 - n))
  const w = new Array<number>(64)
  for (let at = 0; at < words.length; at += 16) {
    let [a, b, c, d, e, f, g, h] = H
    for (let i = 0; i < 64; i++) {
      w[i] = i < 16 ? words[at + i] : (w[i - 16] + (rot(w[i - 15], 7) ^ rot(w[i - 15], 18) ^ (w[i - 15] >>> 3)) + w[i - 7] + (rot(w[i - 2], 17) ^ rot(w[i - 2], 19) ^ (w[i - 2] >>> 10))) | 0
      const t1 = (h + (rot(e, 6) ^ rot(e, 11) ^ rot(e, 25)) + ((e & f) ^ (~e & g)) + K[i] + w[i]) | 0
      const t2 = ((rot(a, 2) ^ rot(a, 13) ^ rot(a, 22)) + ((a & b) ^ (a & c) ^ (b & c))) | 0
      h = g; g = f; f = e; e = (d + t1) | 0; d = c; c = b; b = a; a = (t1 + t2) | 0
    }
    ;[a, b, c, d, e, f, g, h].forEach((v, i) => (H[i] = (H[i] + v) | 0))
  }
  return H.map((v) => (v >>> 0).toString(16).padStart(8, '0')).join('')
}

/** Where the rooms server is: named when the site is built (VITE_ROOMS), or else wherever this page came from. */
export function base(): string {
  if (override.url) return override.url
  const elsewhere = import.meta.env?.VITE_ROOMS
  if (elsewhere) return elsewhere
  return typeof location !== 'undefined' && location.protocol.startsWith('http') ? location.origin : ''
}

let downUntil = 0

// ---------- server time ----------

const samples: { rtt: number; offset: number }[] = []
let target = 0
let offset = 0
let slewedAt = 0
const local = () => performance.timeOrigin + performance.now()

function sampleClock(serverNow: number, sentAt: number): void {
  const now = local()
  const rtt = now - sentAt
  samples.push({ rtt, offset: serverNow + rtt / 2 - now })
  if (samples.length > 8) samples.shift()
  target = samples.reduce((a, b) => (b.rtt < a.rtt ? b : a)).offset
  if (samples.length === 1 || Math.abs(target - offset) > 500) offset = target
}

/** Server time in ms. Drifts toward the newest estimate so animations never jump. */
function serverNow(): number {
  const t = performance.now()
  const step = (t - slewedAt) * 0.05
  slewedAt = t
  offset += Math.max(-step, Math.min(step, target - offset))
  return performance.timeOrigin + t + offset
}

// ---------- rooms ----------

const joined = new Map<string, Room<any, any>>()

export function join<P = any, M = any>(world: string, o: { room?: string; cap?: number; hz?: number } = {}): Room<P, M> {
  const cacheKey = `${world}|${o.room ?? ''}`
  const cached = joined.get(cacheKey)
  if (cached) return cached as Room<P, M>

  const interval = 1000 / Math.min(30, Math.max(1, o.hz ?? 12))
  const peers = new Map<string, Peer<any>>()
  const listeners: { [k: string]: Set<(...a: any[]) => void> } = { join: new Set(), leave: new Set(), state: new Set(), msg: new Set(), online: new Set() }
  const mine: Record<string, unknown> = {}
  const changed = new Set<string>()
  const sent = new Map<string, string>()
  const queue: { frame: string; keep: boolean; at: number }[] = []
  const asked = new Map<number, (entries: LogEntry[] | null) => void>()

  let ws: WebSocket | null = null
  let online = false
  let gone = false
  let away = false
  let attempt = 0
  let lastRoom = ''
  let lastSent = 0
  let heard = 0
  let request = 0
  // Client-side pacing that stays just inside the server's limits.
  let msgTokens = 30
  let keepTokens = 30
  let byteTokens = 96 * 1024
  let refilled = performance.now()

  let retryTimer: ReturnType<typeof setTimeout> | undefined
  let stateTimer: ReturnType<typeof setTimeout> | undefined
  let queueTimer: ReturnType<typeof setTimeout> | undefined
  let staleTimer: ReturnType<typeof setTimeout> | undefined
  let awayTimer: ReturnType<typeof setTimeout> | undefined
  let openTimer: ReturnType<typeof setTimeout> | undefined
  let pingTimer: ReturnType<typeof setInterval> | undefined
  const pings: ReturnType<typeof setTimeout>[] = []

  // Resolves at the first welcome or the first failure, so log() knows where to look.
  let settle!: () => void
  const settled = new Promise<void>((r) => (settle = r))

  function emit(ev: string, ...args: unknown[]) {
    for (const f of listeners[ev]) {
      try { f(...args) } catch (e) { console.error(e) }
    }
  }
  function setOnline(v: boolean) {
    if (v === online) return
    online = api.online = v
    emit('online', v)
  }
  const post = (f: ClientFrame) => ws?.readyState === 1 && ws.send(JSON.stringify(f))
  const ping = () => post({ t: 'ping', c: local() })

  // ----- presence of others -----

  function upsert(p: PeerData) {
    if (p.id === api.me) return
    const old = peers.get(p.id)
    if (!old) {
      const peer = { id: p.id, state: p.state, joined: p.joined }
      peers.set(p.id, peer)
      return emit('join', peer)
    }
    old.joined = p.joined
    if (JSON.stringify(old.state) === JSON.stringify(p.state)) return
    Object.assign(old.state, p.state)
    emit('state', old, p.state)
  }
  function drop(id: string) {
    const peer = peers.get(id)
    if (peer && peers.delete(id)) emit('leave', peer)
  }
  function reconcile(list: PeerData[]) {
    const here = new Set(list.map((p) => p.id))
    for (const id of peers.keys()) if (!here.has(id)) drop(id)
    for (const p of list) upsert(p)
  }

  // ----- outgoing -----

  function flushState() {
    stateTimer = undefined
    if (!online) return
    let patch: Record<string, unknown> | null = null
    let size = 0
    for (const k of changed) {
      const json = JSON.stringify(mine[k])
      if (json === undefined || sent.get(k) === json || (size += json.length) > MAX_STATE) continue
      sent.set(k, json)
      ;(patch ??= {})[k] = mine[k]
    }
    changed.clear()
    if (!patch) return
    lastSent = performance.now()
    post({ t: 's', s: patch })
  }
  function drain() {
    queueTimer = undefined
    if (!online || ws?.readyState !== 1) return
    const now = performance.now()
    msgTokens = Math.min(30, msgTokens + ((now - refilled) / 1000) * 16)
    keepTokens = Math.min(30, keepTokens + ((now - refilled) / 1000) * 4)
    byteTokens = Math.min(96 * 1024, byteTokens + (now - refilled) * 32)
    refilled = now
    while (queue.length) {
      const item = queue[0]
      // A wave that could not be sent for a while is no longer a wave.
      if (!item.keep && now - item.at > 5000) { queue.shift(); continue }
      if (msgTokens < 1 || byteTokens < item.frame.length || (item.keep && keepTokens < 1)) {
        queueTimer = setTimeout(drain, 100)
        return
      }
      msgTokens--
      byteTokens -= item.frame.length
      if (item.keep) keepTokens--
      queue.shift()
      ws.send(item.frame)
    }
  }

  // ----- connection -----

  function retry() {
    clearTimeout(retryTimer)
    if (gone || away) return
    const delay = Math.min(30_000, 500 * 2 ** attempt++) * (0.7 + Math.random() * 0.6)
    retryTimer = setTimeout(connect, delay)
  }

  async function connect() {
    clearTimeout(retryTimer)
    if (gone || away || ws) return
    const url = base()
    if (!url) return settle()
    if (attempt > 0) {
      // Ask quietly before opening a socket again: a refused socket is noisier than a refused request.
      try {
        const res = await fetch(url + '/api/health', { signal: AbortSignal.timeout(4000) })
        if (!res.ok || !(await res.json()).ok) return retry()
      } catch {
        return retry()
      }
      if (gone || away || ws) return
    }
    let socket: WebSocket
    try {
      socket = new WebSocket(url.replace(/^http/, 'ws') + '/ws')
    } catch {
      settle()
      return retry()
    }
    ws = socket
    openTimer = setTimeout(() => lost(socket), 6000)
    socket.onopen = () => {
      sent.clear()
      const state: Record<string, unknown> = {}
      let size = 0
      for (const k in mine) {
        const json = JSON.stringify(mine[k])
        if (json === undefined || (size += json.length) > MAX_STATE) continue
        sent.set(k, json)
        state[k] = mine[k]
      }
      changed.clear()
      post({ t: 'hello', world, room: o.room ?? (lastRoom || undefined), auto: !o.room, cap: o.cap, secret: secret(), state })
    }
    socket.onmessage = (e) => {
      if (ws !== socket) return
      heard = performance.now()
      try { receive(JSON.parse(e.data) as ServerFrame) } catch (err) { console.error(err) }
    }
    socket.onclose = () => lost(socket)
    socket.onerror = () => {}
  }

  /** Drop a socket, whether it closed by itself or went silent. */
  function lost(socket: WebSocket) {
    if (ws !== socket) return
    ws = null
    socket.onopen = socket.onmessage = socket.onclose = null
    try { socket.close() } catch { /* already closed */ }
    clearTimeout(openTimer)
    clearInterval(pingTimer)
    pings.splice(0).forEach(clearTimeout)
    for (const done of asked.values()) done(null)
    asked.clear()
    setOnline(false)
    settle()
    // A short blip keeps everyone in place; a real loss stops showing people who may not be there.
    clearTimeout(staleTimer)
    staleTimer = setTimeout(() => reconcile([]), 3000)
    retry()
  }

  function receive(f: ServerFrame) {
    switch (f.t) {
      case 'welcome': {
        clearTimeout(openTimer)
        clearTimeout(staleTimer)
        attempt = 0
        downUntil = 0
        lastRoom = api.id = f.room
        samples.length = 0
        if (!target) target = offset = f.now - local()
        ping()
        pings.push(setTimeout(ping, 200), setTimeout(ping, 700))
        pingTimer = setInterval(() => {
          if (performance.now() - heard > 25_000) lost(ws!)
          else ping()
        }, 10_000)
        // Reconcile first so that on('online') handlers see who is here.
        reconcile(f.peers)
        setOnline(true)
        settle()
        if (hasDocument && document.hidden) post({ t: 'hide', v: true })
        flushState()
        drain()
        return
      }
      case 'sync': return reconcile(f.peers)
      case 'join': return upsert(f.p)
      case 'leave': return drop(f.id)
      case 'd':
        for (const id in f.s) {
          const peer = peers.get(id)
          if (!peer) continue
          Object.assign(peer.state, f.s[id])
          emit('state', peer, f.s[id])
        }
        return
      case 'm': return emit('msg', f.m, f.from, { at: f.at })
      case 'log':
        asked.get(f.r)?.(f.entries)
        asked.delete(f.r)
        return
      case 'pong': return sampleClock(f.now, f.c)
    }
  }

  // ----- tab -----

  function reconnectNow() {
    if (gone || away || ws) return
    attempt = 0
    connect()
  }
  function onVisibility() {
    clearTimeout(awayTimer)
    if (document.hidden) {
      flushState()
      post({ t: 'hide', v: true })
      // Someone who has been elsewhere for a while is not really here.
      awayTimer = setTimeout(() => {
        away = true
        if (ws) lost(ws)
      }, AWAY_AFTER)
    } else if (away) {
      away = false
      reconnectNow()
    } else if (online) post({ t: 'hide', v: false })
    else reconnectNow()
  }
  function onPageHide() {
    away = true
    if (ws) lost(ws)
  }
  function onPageShow() {
    away = false
    reconnectNow()
  }
  if (hasDocument) {
    document.addEventListener('visibilitychange', onVisibility)
    addEventListener('pagehide', onPageHide)
    addEventListener('pageshow', onPageShow)
    addEventListener('online', reconnectNow)
  }

  const logKey = () => `log:${world}:${o.room ?? ''}`

  const api: Room<any, any> = {
    id: o.room ?? '',
    me: myId(),
    online: false,
    now: serverNow,
    peers,
    set(state) {
      for (const k in state) {
        mine[k] = (state as any)[k]
        changed.add(k)
      }
      if (online && stateTimer === undefined) stateTimer = setTimeout(flushState, Math.max(0, lastSent + interval - performance.now()))
    },
    send(msg, opts) {
      const keep = opts?.keep === true
      const json = JSON.stringify(msg) ?? 'null'
      const frame = `{"t":"m","keep":${keep},"m":${json}}`
      if (new TextEncoder().encode(frame).length > MAX_FRAME) return console.warn('net: message over 32 KB was not sent')
      if (keep && !online) {
        const log = readJson<LogEntry[]>(logKey(), [])
        log.push({ id: (log.at(-1)?.id ?? 0) + 1, at: Date.now(), from: api.me, msg: JSON.parse(json) })
        write(logKey(), JSON.stringify(log.slice(-200)))
      }
      queue.push({ frame, keep, at: performance.now() })
      if (queue.length > 200) queue.splice(Math.max(0, queue.findIndex((q) => !q.keep)), 1)
      if (queueTimer === undefined) drain()
    },
    on(ev, f) {
      listeners[ev].add(f as any)
      return () => void listeners[ev].delete(f as any)
    },
    async log(opts = {}) {
      await settled
      if (online) {
        const entries = await new Promise<LogEntry[] | null>((resolve) => {
          const r = ++request
          const timer = setTimeout(() => (asked.delete(r), resolve(null)), 5000)
          asked.set(r, (e) => (clearTimeout(timer), resolve(e)))
          post({ t: 'log', r, since: opts.since, limit: opts.limit })
        })
        if (entries) return entries
      }
      const all = readJson<LogEntry[]>(logKey(), [])
      const limit = opts.limit ?? 100
      return opts.since === undefined ? all.slice(-limit) : all.filter((e) => e.id > opts.since!).slice(0, limit)
    },
    leave() {
      if (gone) return
      flushState()
      gone = true
      joined.delete(cacheKey)
      for (const t of [retryTimer, stateTimer, queueTimer, awayTimer, staleTimer]) clearTimeout(t)
      if (ws) lost(ws)
      clearTimeout(staleTimer)
      peers.clear()
      for (const k in listeners) listeners[k].clear()
      if (hasDocument) {
        document.removeEventListener('visibilitychange', onVisibility)
        removeEventListener('pagehide', onPageHide)
        removeEventListener('pageshow', onPageShow)
        removeEventListener('online', reconnectNow)
      }
      settle()
    },
  }
  joined.set(cacheKey, api)
  connect()
  return api as Room<P, M>
}

// ---------- smoothing ----------

/** A stranger may jump from one end of all numbers to the other, and that must not stay with us as a NaN. */
const ease = (from: unknown, to: number, a: number) => { const v = typeof from === 'number' ? from + (to - from) * a : to; return Number.isFinite(v) ? v : to }
const smoothed = new WeakMap<Peer, any>()

/** A peer's state with numbers and number arrays eased toward the latest values. Call once per frame. */
export function smooth<P = any>(peer: Peer<P>, dt: number, rate = 12): P {
  const state = peer.state as any
  let out = smoothed.get(peer)
  if (!out) smoothed.set(peer, (out = {}))
  const a = 1 - Math.exp(-rate * dt)
  for (const k in state) {
    const to = state[k]
    const from = out[k]
    if (typeof to === 'number') out[k] = ease(from, to, a)
    else if (Array.isArray(to) && to.length && to.every((v) => typeof v === 'number')) {
      if (!Array.isArray(from) || from.length !== to.length) out[k] = to.slice()
      else for (let i = 0; i < to.length; i++) from[i] = ease(from[i], to[i], a)
    } else out[k] = to
  }
  return out
}

// ---------- durable store ----------

export function store(world: string) {
  const kvKey = (key: string) => `kv:${world}:${key}`
  const listKey = (list: string) => `list:${world}:${list}`

  /** Ask the server; `alone` answers when it cannot be reached, `refused` when it says no. */
  async function call<T>(body: Record<string, unknown>, take: (r: any) => T, alone: () => T, refused: T): Promise<T> {
    const url = base()
    if (!url || Date.now() < downUntil) return alone()
    const payload = JSON.stringify({ world, secret: secret(), ...body })
    let busy = false
    for (let attempt = 0; attempt < 4; attempt++) {
      try {
        const res = await fetch(url + '/api/store', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: payload, signal: AbortSignal.timeout(6000) })
        if (res.ok) return take(await res.json())
        busy = res.status === 429
        if (busy) {
          await new Promise((r) => setTimeout(r, 500 * (attempt + 1)))
          continue
        }
        if (res.status === 507) return alone()
        if (res.status === 404 || res.status === 405 || res.status >= 500) break
        console.warn(`net: store ${body.op} was refused (${res.status})`)
        return refused
      } catch {
        break
      }
    }
    // A busy server is still there, so a claim must not be decided here.
    if (busy) return body.op === 'claim' ? refused : alone()
    downUntil = Date.now() + 5000
    return alone()
  }

  const keep = (key: string, value: unknown) => (write(kvKey(key), JSON.stringify(value)), value)
  const entries = (list: string) => readJson<Entry[]>(listKey(list), [])

  return {
    get(key: string): Promise<any> {
      return call({ op: 'get', key }, (r) => (r.value === null ? null : keep(key, r.value)), () => readJson(kvKey(key), null), null)
    },
    put(key: string, value: unknown): Promise<void> {
      const v = value ?? null
      return call({ op: 'put', key, value: v }, () => void keep(key, v), () => void keep(key, v), undefined)
    },
    append(list: string, value: unknown): Promise<number> {
      const v = value ?? null
      return call(
        { op: 'append', list, value: v },
        (r) => r.id as number,
        () => {
          const all = entries(list)
          const id = (all.at(-1)?.id ?? 0) + 1
          all.push({ id, at: Date.now(), from: myId(), value: v })
          write(listKey(list), JSON.stringify(all.slice(-500)))
          return id
        },
        0,
      )
    },
    /** Oldest first. The newest `limit` entries, or with `since` the next `limit` after that id. */
    list(list: string, o: { limit?: number; before?: number; since?: number } = {}): Promise<Entry[]> {
      return call(
        { op: 'list', list, limit: o.limit, before: o.before, since: o.since },
        (r) => r.entries as Entry[],
        () => {
          const all = entries(list).filter((e) => e.id > (o.since ?? 0) && e.id < (o.before ?? Infinity))
          const limit = o.limit ?? 200
          return o.since === undefined ? all.slice(-limit) : all.slice(0, limit)
        },
        [],
      )
    },
    claim(key: string, value: unknown): Promise<{ won: boolean; value: any }> {
      const v = value ?? null
      return call(
        { op: 'claim', key, value: v },
        (r) => (keep(key, r.value), r as { won: boolean; value: any }),
        () => {
          const held = read(kvKey(key))
          return held === null ? { won: true, value: keep(key, v) } : { won: false, value: readJson(kvKey(key), null) }
        },
        { won: false, value: null },
      )
    },
  }
}
