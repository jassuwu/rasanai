import { join, store } from '@core/net'
import type { Slab, SlabData } from './field.ts'
import { makeStamps } from './stamps.ts'
import { TOOL } from './field.ts'
import { Player, fair, fromText, sound, toText, type Mark } from './strokes.ts'
import { EPOCH_DAY, practice } from './time.ts'
import Replay from './replay.worker.ts?worker'
import { file } from '@core/files'

const lab = new URLSearchParams(location.search).has('lab')
const WORLD = lab ? 'cement-lab' : 'cement'
const alone = practice && !lab

type Msg = { k: 'b'; i: number; t: number; m: number; x: number; y: number; a?: number } | { k: 'p'; i: number; n: number; d: string } | { k: 'e'; i: number; n: number }
interface Theirs { from: string; head: ConstructorParameters<typeof Player>[1]; p: Player | null; n: number; queue: number[]; ended: boolean; silent: number }
interface Presence { p?: number[] | null; t?: number }

/** Asks a worker for finished slabs, so that a year of writing never costs a frame. */
export async function reader() {
  const [palm, print] = await Promise.all([
    fetch(file('/worlds/cement/palm.bin')).then((r) => r.arrayBuffer()),
    fetch(file('/worlds/cement/print.bin')).then((r) => new Response(r.body!.pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer()),
  ].map((b) => b.then((v) => new Uint8Array(v))))
  const stamps = makeStamps(palm, print)
  const waiting = new Map<number, (r: any) => void>()
  let id = 0
  const crew = [0, 1].map(() => {
    const k = new Replay()
    k.postMessage({ palm, print })
    k.onmessage = (e: MessageEvent) => { waiting.get(e.data.id)?.(e.data); waiting.delete(e.data.id) }
    return k
  })
  const ask = (who: number, day: number, marks: Mark[], want: string) => new Promise<any>((done) => { waiting.set(++id, done); crew[who].postMessage({ id, day, marks, want }) })
  return {
    stamps,
    field: (day: number, marks: Mark[]) => ask(0, day, marks, 'field').then((r) => r.field as SlabData),
    bake: (day: number, marks: Mark[], want: 'small' | 'skin') => ask(1, day, marks, want),
  }
}
export type Reader = Awaited<ReturnType<typeof reader>>

/** Practice slabs live only in this tab. Tests put their old days here. */
const memory = new Map<number, Mark[]>()
export const practiceDays = memory

const shelf = store(WORLD)
export async function marksOf(day: number): Promise<Mark[]> {
  if (day < EPOCH_DAY) return []
  if (alone) return memory.get(day) ?? []
  const out: { id: number; from: string; value: any }[] = []
  for (let before: number | undefined; ;) {
    const page = await shelf.list('d' + day, { limit: 2000, before })
    if (!page.length) break
    out.unshift(...page)
    before = page[0].id
  }
  return fair(out)
}

/** Tests and practice run on the scene's own time, everybody else on the server's. */
export function clockNow(st: { time: number }): () => number {
  if (alone) { const from = new URLSearchParams(location.search).get('clock') === 'fixed' ? EPOCH_DAY * 864e5 + 43200e3 : Date.now(); return () => from + st.time * 1000 }
  const room = join<Presence, Msg>(WORLD, { hz: 12 })
  return () => room.now()
}

/** Everybody in the same slab. What others do arrives as they do it; what is kept is written once, when a stroke ends. */
export function company(slab: Slab, day: number, read: Reader, on: { replaced(d: SlabData): void; heard(x: number, y: number, moved: number, tool: number): void }) {
  const room = alone ? null : join<Presence, Msg>(WORLD, { hz: 12 })
  const theirs = new Map<string, Theirs>()
  let seq = Math.floor(Math.random() * 1e6)
  let mine: { i: number; n: number; buf: number[]; at: number } | null = null
  let tangled = false
  let quiet = 0
  let busy = false
  /** Goes up with every stroke that ends. */
  let turns = 0

  room?.on('msg', (m, from) => {
    const key = from + ':' + (m as any)?.i
    if (m?.k === 'b') {
      const head = { t: m.t, m: m.m, x: m.x, y: m.y, a: m.a }
      if (!sound({ ...head, d: ['AAAA'] })) return
      // nobody writes with two hands
      let waiting = 0
      for (const s of theirs.values()) if (s.from === from) { waiting++; if (!s.ended) s.ended = tangled = true }
      if (waiting > 12 || theirs.size > 60) { tangled = true; return }
      if (mine || theirs.size) tangled = true
      theirs.set(key, { from, head, p: null, n: 0, queue: [], ended: false, silent: 0 })
    } else if (m?.k === 'p') {
      const s = theirs.get(key)
      if (!s) { tangled = true; return }
      // More than a hand can do is left for the kept list to settle.
      if (m.n !== s.n || typeof m.d !== 'string' || m.d.length > 600 || s.queue.length > 3000) { tangled = true; return }
      s.n++
      s.silent = 0
      try { for (const b of fromText(m.d)) s.queue.push(b) } catch { tangled = true }
    } else if (m?.k === 'e') {
      const s = theirs.get(key)
      if (s) s.ended = true
    }
  })
  room?.on('leave', (peer) => { for (const s of theirs.values()) if (s.from === peer.id) s.ended = tangled = true })
  let was = false
  room?.on('online', (v) => { if (v && was) tangled = true; was ||= v })

  /** What has arrived goes into the slab a little at a time, so that nobody else's hand can cost a frame. */
  function follow(dt: number) {
    const until = performance.now() + 3
    const hands = new Set<string>()
    for (const [key, s] of theirs) {
      if (hands.has(s.from)) continue
      hands.add(s.from)
      if (!s.p) {
        // What the last stroke still owes is paid here a little at a time. Player would ask for all of it at once.
        while (slab.settle(1)) if (performance.now() > until) return
        s.p = new Player(slab, s.head, read.stamps)
      }
      const p = s.p, stamp = p.head.t === TOOL.palm || p.head.t === TOOL.leaf || p.head.t === TOOL.hand
      let moved = 0
      while (s.queue.length && performance.now() < until) { p.feed(s.queue.splice(0, stamp ? 1 : 24)); moved += p.moved }
      if (moved) on.heard(p.x, p.y, moved, p.head.t)
      if (s.queue.length) continue
      s.silent += dt
      if (!s.ended && s.silent > 10) tangled = s.ended = true
      if (!s.ended) continue
      p.end()
      theirs.delete(key)
      quiet = 0
      turns++
    }
  }

  function flush(now: number) {
    if (!mine || !mine.buf.length) return
    for (let i = 0; i < mine.buf.length; i += 420) room?.send({ k: 'p', i: mine.i, n: mine.n++, d: toText(mine.buf.slice(i, i + 420)) })
    mine.buf.length = 0
    mine.at = now
  }

  return {
    room,
    get others() { return room?.peers.size ?? 0 },
    get writing() { return theirs.size },
    /** Whatever other people are holding in the concrete right now. */
    hands(f: (key: string, tool: number, x: number, y: number, depth: number) => void) { for (const [k, s] of theirs) if (s.p) f(k, s.p.head.t, s.p.x, s.p.y, s.p.depth) },
    /** One sparrow every two hours for the whole street, or a busy day would be nothing but birds. */
    async birdMayCome(minute: number) { return alone || (await shelf.claim(`bird-${day}-${Math.floor(minute / 120)}`, 1)).won },
    begin(m: Mark) {
      if (theirs.size) tangled = true
      mine = { i: ++seq, n: 0, buf: [], at: 0 }
      room?.send({ k: 'b', i: mine.i, t: m.t, m: m.m, x: m.x, y: m.y, a: m.a })
    },
    more(bytes: number[], from: number) { if (mine) for (let i = from; i < bytes.length; i++) mine.buf.push(bytes[i]) },
    end(m: Mark, now: number) {
      flush(now)
      if (mine) room?.send({ k: 'e', i: mine.i, n: mine.n })
      mine = null
      quiet = 0
      turns++
      if (!m.d.length) return
      if (alone) { const l = memory.get(day) ?? []; l.push(JSON.parse(JSON.stringify(m))); memory.set(day, l) } else shelf.append('d' + day, m)
    },
    /** The slab here is not what the others see. */
    behind() { tangled = true },
    /** When two people wrote over each other, or something was missed, the kept order settles it, once everyone rests. */
    async tick(dt: number, now: number) {
      follow(dt)
      if (mine && now - mine.at > 0.11) flush(now)
      quiet = mine || theirs.size ? 0 : quiet + dt
      if (!tangled || quiet < 5 || busy) return
      busy = true
      tangled = false
      const was = turns
      const d = await read.field(day, await marksOf(day))
      busy = false
      if (quiet > 0 && turns === was) on.replaced(d); else tangled = true
    },
  }
}
export type Company = ReturnType<typeof company>
