// Every sheet there has ever been: whose lines are on it, whether it is torn off, and what shows through from above.
import { store, type Entry } from '@core/net'
import type { Field } from './ink/field'
import { decoder, MOST_POINTS } from './ink/codec'
import { PENS } from './ink/pens'
import { H, W } from './ink/size'
import { stroke, warmBall } from './ink/stroke'
import { seeds } from './seed'

/** One stroke as it is kept. Short names: there will be a lot of them. */
export interface Line {
  /** Sheet. */
  n: number
  /** Which pen. */
  k: number
  /** Seed 0..999: where this one skips. */
  s: number
  /** Points. */
  d: string
  /** A ballpoint that had not caught yet: millimetres rolled, tenths of a radian turned. */
  w?: [number, number]
  /** 1 when the points carry pressure. */
  p?: 1
  /** Held flat from the start, hundredths. */
  l?: number
  at?: number
}
export interface Torn { n: number; at: number }

const LISTS = 400
const listOf = (n: number) => 'sheet' + (n % LISTS)
const COLS = 40, ROWS = 31

export function valid(x: any): x is Line {
  return !!x && Number.isInteger(x.n) && x.n >= 0 && Number.isInteger(x.k) && x.k >= 0 && x.k < PENS.length && Number.isFinite(x.s)
    && typeof x.d === 'string' && x.d.length > 1 && x.d.length < 20000 && (x.w === undefined || (Array.isArray(x.w) && x.w.length === 2 && x.w.every((v: unknown) => typeof v === 'number' && v >= 0 && v < 1e4)))
    && (x.l === undefined || (typeof x.l === 'number' && x.l >= 0 && x.l <= 100)) && (x.p === undefined || x.p === 1)
}

/** `name` is another pad altogether: tests scribble on those. */
export function book(f: Field, name = '') {
  const db = store('penpad' + name)
  const sheets = new Map<number, Line[]>()
  const loading = new Map<number, Promise<Line[]>>()
  const cover = new Map<number, Uint8Array>()

  async function kept(n: number): Promise<Line[]> {
    const out: Line[] = []
    // A page may be cut short because it is heavy, so only an empty one is the last.
    for (let page = 0, before: number | undefined; page < 8 && out.length < 1000; page++) {
      const got = await db.list(listOf(n), { limit: 1000, before })
      if (!got.length) break
      out.unshift(...got.map((e) => e.value).filter((v): v is Line => valid(v) && v.n === n))
      before = got[0].id
    }
    return out
  }

  /** Everything on a sheet: ours first, then everybody's. */
  function get(n: number): Promise<Line[]> {
    if (n < 0) return Promise.resolve(seeds(n))
    let p = loading.get(n)
    if (!p) {
      p = kept(n).then((all) => {
        const mine = [...seeds(n), ...all]
        // lines that arrived while we were asking
        const early = sheets.get(n) ?? []
        for (const e of early) if (!mine.some((m) => m.d === e.d)) mine.push(e)
        sheets.set(n, mine)
        cover.delete(n)
        return mine
      })
      loading.set(n, p)
    }
    return p
  }

  function mark(c: Uint8Array, l: Line) {
    let px = 0, py = 0, has = false
    const wide = PENS[l.k].kind === 'marker' ? 1 : 0
    decoder(!!l.p, (x, y) => {
      const n = has ? Math.max(1, Math.ceil(Math.hypot(x - px, y - py) / 4)) : 1
      for (let i = 1; i <= n; i++) {
        const cx = Math.floor(((has ? px + ((x - px) * i) / n : x) / W) * COLS), cy = Math.floor(((has ? py + ((y - py) * i) / n : y) / H) * ROWS)
        for (let a = cx; a <= cx + wide; a++) if (a >= 0 && a < COLS && cy >= 0 && cy < ROWS) c[cy * COLS + a] = Math.min(255, c[cy * COLS + a] + 1)
      }
      px = x; py = y; has = true
    })(l.d)
  }

  const b = {
    db, get,
    known: (n: number) => sheets.get(n) ?? seeds(n),
    add(l: Line) {
      const list = sheets.get(l.n)
      if (list) list.push(l); else sheets.set(l.n, [...seeds(l.n), l])
      const c = cover.get(l.n)
      if (c) mark(c, l)
    },
    keep(l: Line) { b.add(l); return db.append(listOf(l.n), l) },
    /** 0..1: how little room is left. Everyone works it out from the same lines, so everyone agrees. */
    fullness(n: number) {
      const list = b.known(n)
      let c = cover.get(n)
      if (!c) { c = new Uint8Array(COLS * ROWS); for (const l of list) mark(c, l); cover.set(n, c) }
      let hit = 0
      for (let i = 0; i < c.length; i++) hit += Math.min(3, c[i]) / 3
      return Math.max(hit / c.length / 0.66, list.length / 900)
    },
    /** Lay a whole sheet down at once: what came through from the two above it, then its own lines in order. */
    draw(n: number) {
      f.clear()
      let any = false
      for (const [back, gain, blur] of [[2, 0.26, 2.3], [1, 0.62, 1.5]] as const) any = all(n - back, { gain, blur }) || any
      if (any) f.flush({ dentOnly: true })
      all(n)
      f.flush()
      f.settle()
    },
    /** Its own lines and nothing pressed through. Uses the living fields, so draw the current sheet again afterwards. */
    lay(n: number) {
      f.clear()
      all(n)
      f.flush()
      f.settle()
    },
    /** The last few that came off. They come off one after another, so whatever else is in the list never was a sheet. */
    async torn(limit = 12): Promise<Torn[]> {
      const said: Entry[] = [], out: Torn[] = []
      for (let page = 0, before: number | undefined; page < 6; page++) {
        const got = await db.list('torn', { limit: 1000, before }).catch(() => [])
        if (!got.length) break
        said.unshift(...got)
        before = got[0].id
      }
      for (const e of said) if (e.value?.n === out.length && (!out.length || e.at - out[out.length - 1].at > 60_000)) out.push({ n: out.length, at: e.at })
      return out.slice(-limit)
    },
    /** Two people may pull at once. Then it is written down twice, and `torn` reads it once. */
    async tear(n: number, at: number) { await db.append('torn', { n, at }) },
  }

  /** A sheet's own lines, or what they leave on a sheet below. True when there were any. */
  function all(n: number, through?: { gain: number; blur: number }) {
    const lines = b.known(n)
    let laid = 0
    for (const l of lines) {
      const was = f.queued
      ink(l, through)
      laid += f.queued - was
      if (f.queued > 60_000) f.flush(through && { dentOnly: true })
      // far more than a full sheet holds
      if (laid > 600_000) break
    }
    return lines.length > 0
  }
  function ink(l: Line, through?: { gain: number; blur: number }) {
    const pen = PENS[l.k]
    const ball = pen.kind === 'ball' ? (l.w ? { dist: l.w[0], turn: l.w[1] / 10, caught: false } : warmBall()) : undefined
    const k = stroke(f, pen, { seed: (l.s % 1000) / 1000, ball, through, tilt: l.l === undefined ? undefined : Math.max(0, Math.min(1, l.l / 100)) })
    let t0 = 0, first = true
    decoder(!!l.p, (x, y, t, p) => { if (first) { t0 = t; first = false } k.add(x, y, t - t0, p) })(l.d)
    k.end()
  }
  void MOST_POINTS
  return b
}
export type Book = ReturnType<typeof book>
