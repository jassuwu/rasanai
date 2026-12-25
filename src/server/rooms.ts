import { BAD, Bucket, clean, int, isName, isObject, isSecret, publicId } from './clean.ts'
import type { Store } from './db.ts'
import type { Pace } from './desk.ts'
import type { Limits } from './limits.ts'
import type { ClientFrame, PeerData, ServerFrame, State } from './protocol.ts'

interface Peer { id: string; state: State; json: Map<string, string>; joined: number; conns: number }
interface Room { world: string; name: string; topic: string; cap: number; auto: boolean; peers: Map<string, Peer>; pending: Map<string, State> }
export interface Socket {
  /** Called when this browser is gone. */
  left: () => void
  room: Room | null
  peer: Peer | null
  strikes: number
  timer: ReturnType<typeof setTimeout> | null
  frames: Bucket
  bytes: Bucket
  msgs: Bucket
  kept: Bucket
  reads: Bucket
  pace?: Pace
}

/** A connected browser. Bun's own sockets are this already; ../cloud/worker.ts makes its own. */
export interface Wire {
  data: Socket
  send(text: string): unknown
  close(code: number, reason: string): void
  subscribe(topic: string): unknown
  unsubscribe(topic: string): unknown
  /** To everybody on the topic but this one. */
  publish(topic: string, text: string): unknown
}
export type Everybody = (topic: string, text: string) => unknown

export const socketData = ({ left, pace }: { left: () => void; pace?: Pace }): Socket => ({
  left, pace, room: null, peer: null, strikes: 0, timer: null,
  frames: new Bucket(60, 120), bytes: new Bucket(64 * 1024, 192 * 1024),
  msgs: new Bucket(20, 40), kept: new Bucket(5, 40), reads: new Bucket(2, 10),
})

export function roomHub(store: Store, limits: Limits, tickHz: number, exists: (world: string) => boolean = () => true) {
  const worlds = new Map<string, Map<string, Room>>()
  const dirty = new Set<Room>()
  let total = 0
  let publish: Everybody

  const send = (ws: Wire, frame: ServerFrame) => ws.send(JSON.stringify(frame))
  const data = (p: Peer): PeerData => ({ id: p.id, state: p.state, joined: p.joined })
  const others = (room: Room, me: Peer) => {
    const out: PeerData[] = []
    for (const p of room.peers.values()) if (p !== me) out.push(data(p))
    return out
  }

  /** Merge a presence patch, remembering only the keys whose value really changed. */
  function merge(room: Room, peer: Peer, patch: unknown) {
    if (!isObject(patch)) return
    const safe = clean(patch, limits.stateText)
    if (safe === BAD) return
    let size = 0
    for (const s of peer.json.values()) size += s.length
    for (const k of Object.keys(safe)) {
      const json = JSON.stringify(safe[k])
      const old = peer.json.get(k)
      if (json === old) continue
      const next = size + json.length - (old?.length ?? 0) + (old === undefined ? k.length : 0)
      if (next > limits.stateBytes || (old === undefined && peer.json.size >= limits.stateKeys)) continue
      size = next
      peer.json.set(k, json)
      peer.state[k] = safe[k]
      let pending = room.pending.get(peer.id)
      if (!pending) room.pending.set(peer.id, (pending = {}))
      pending[k] = safe[k]
      dirty.add(room)
    }
  }

  function place(world: string, wanted: string | undefined, auto: boolean, cap: number, id: string): Room | null {
    let rooms = worlds.get(world)
    const fits = (r: Room) => r.peers.has(id) || r.peers.size < Math.min(r.cap, cap)
    const existing = wanted ? rooms?.get(wanted) : undefined
    if (existing) {
      if (fits(existing)) return existing
      if (!auto) return null
    }
    let name = existing ? undefined : wanted
    if (!name) {
      // Fill the fullest open room first, so people meet instead of spreading thin.
      let best: Room | null = null
      for (const r of rooms?.values() ?? []) if (r.auto && fits(r) && (!best || r.peers.size > best.peers.size)) best = r
      if (best) return best
      let n = 1
      while (rooms?.has(`r${n}`)) n++
      name = `r${n}`
    }
    if (total >= limits.rooms) return null
    if (!rooms) worlds.set(world, (rooms = new Map()))
    const room: Room = { world, name, topic: `${world}/${name}`, cap, auto: auto || !wanted, peers: new Map(), pending: new Map() }
    rooms.set(name, room)
    total++
    return room
  }

  function hello(ws: Wire, f: Extract<ClientFrame, { t: 'hello' }>) {
    const d = ws.data
    if (d.room || !isName(f.world) || !exists(f.world) || !isSecret(f.secret) || (f.room !== undefined && !isName(f.room))) return ws.close(1008, 'bad hello')
    const id = publicId(f.secret)
    const room = place(f.world, f.room, f.auto === true, int(f.cap, 1, limits.roomPeople, limits.roomPeople), id)
    if (!room) {
      send(ws, { t: 'full' })
      return ws.close(1013, 'full')
    }
    if (d.timer) clearTimeout(d.timer)
    let peer = room.peers.get(id)
    const fresh = !peer
    if (!peer) room.peers.set(id, (peer = { id, state: {}, json: new Map(), joined: Date.now(), conns: 0 }))
    peer.conns++
    d.room = room
    d.peer = peer
    merge(room, peer, f.state)
    if (fresh) {
      room.pending.delete(id)
      publish(room.topic, JSON.stringify({ t: 'join', p: data(peer) } satisfies ServerFrame))
    }
    ws.subscribe(room.topic)
    ws.subscribe(room.topic + '#s')
    send(ws, { t: 'welcome', room: room.name, me: id, now: Date.now(), peers: others(room, peer) })
  }

  function message(ws: Wire, raw: string | Buffer) {
    const d = ws.data
    const { pace } = d
    if (pace && !(pace.day.take() && pace.everybody.take())) return ws.close(1013, 'full')
    if (!d.frames.take() || !d.bytes.take(raw.length) || (pace && !(pace.frames.take() && pace.bytes.take(raw.length)))) return strike(ws)
    let f: ClientFrame
    try {
      f = JSON.parse(String(raw))
    } catch {
      return strike(ws)
    }
    if (!isObject(f)) return strike(ws)
    if (f.t === 'hello') return void hello(ws, f)
    if (f.t === 'ping') return void send(ws, { t: 'pong', c: Number(f.c) || 0, now: Date.now() })
    const { room, peer } = d
    if (!room || !peer) return strike(ws)
    if (f.t === 's') merge(room, peer, f.s)
    else if (f.t === 'm') {
      const keep = f.keep === true && limits.keepMessages
      if (!d.msgs.take() || (d.pace && !d.pace.msgs.take()) || (keep && !d.kept.take())) return strike(ws)
      const msg = clean(f.m, limits.messageText)
      if (msg === BAD) return strike(ws)
      if (keep) {
        try {
          store.log(room.world, room.name, JSON.stringify(msg), peer.id)
        } catch {
          // A full store stops the keeping, not the conversation.
        }
      }
      ws.publish(room.topic, JSON.stringify({ t: 'm', from: peer.id, at: Date.now(), m: msg } satisfies ServerFrame))
    } else if (f.t === 'log') {
      if (!d.reads.take()) return strike(ws)
      const since = typeof f.since === 'number' ? int(f.since, 0, Number.MAX_SAFE_INTEGER, 0) : undefined
      send(ws, { t: 'log', r: Number(f.r) || 0, entries: store.readLog(room.world, room.name, { since, limit: int(f.limit, 1, limits.logLength, 100) }) })
    } else if (f.t === 'hide') {
      if (f.v === true) ws.unsubscribe(room.topic + '#s')
      else {
        ws.subscribe(room.topic + '#s')
        // A full picture is large, so flicking visibility cannot be used to pump it out.
        if (d.reads.take()) send(ws, { t: 'sync', peers: others(room, peer) })
      }
    } else strike(ws)
  }

  // Excess is dropped quietly. Something that never stops is disconnected.
  function strike(ws: Wire) {
    if (++ws.data.strikes > 200) ws.close(1008, 'too much')
  }

  function close(ws: Wire) {
    const { room, peer, timer } = ws.data
    if (timer) clearTimeout(timer)
    ws.data.room = ws.data.peer = null
    if (!room || !peer || --peer.conns > 0) return
    room.peers.delete(peer.id)
    room.pending.delete(peer.id)
    if (room.peers.size) publish(room.topic, JSON.stringify({ t: 'leave', id: peer.id } satisfies ServerFrame))
    else {
      const rooms = worlds.get(room.world)!
      rooms.delete(room.name)
      if (!rooms.size) worlds.delete(room.world)
      dirty.delete(room)
      total--
    }
  }

  // One serialised delta per room per tick, however many people moved.
  const tick = () => {
    for (const room of dirty) {
      if (!room.pending.size) continue
      publish(room.topic + '#s', JSON.stringify({ t: 'd', s: Object.fromEntries(room.pending) } satisfies ServerFrame))
      room.pending.clear()
    }
    dirty.clear()
  }
  let timer: ReturnType<typeof setInterval> | null = null

  return {
    attach(everybody: Everybody) { publish = everybody },
    open(ws: Wire) {
      timer ??= setInterval(tick, 1000 / tickHz)
      ws.data.timer = setTimeout(() => ws.close(1008, 'no hello'), 10_000)
    },
    message,
    close,
    /** Until somebody comes in again. */
    stop() {
      if (timer) clearInterval(timer)
      timer = null
    },
    counts() {
      let people = 0
      const out: Record<string, { rooms: number; people: number }> = {}
      for (const [world, rooms] of worlds) {
        let n = 0
        for (const r of rooms.values()) n += r.peers.size
        out[world] = { rooms: rooms.size, people: n }
        people += n
      }
      return { rooms: total, people, worlds: out }
    },
  }
}
