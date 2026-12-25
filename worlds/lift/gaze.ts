import { glance, type Body, type Look, type World } from './folk.ts'
import type { Me } from './me.ts'

/** How long two strangers can stand it. The first quarter goes to finding each other. */
const HALF_SECOND = 960
const WARM = 1500
/** A head takes this long to come round before it counts. */
const COMING = 330

const hash = (n: number, s: number) => { let h = Math.imul(n ^ Math.imul(s + 7, 374761393), 668265263); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296 }
const UP: Look = { kind: 'numbers' }, DOWN: Look = { kind: 'floor' }
/** About one in three cannot help it. It is in them, not in you, and nothing else about them says so. */
export const smiles = (b: Body) => !b.real && b.rider.k !== 'phone' && hash(b.seed, 77) < 0.36
/** After the lift has stopped once, or a door has been held, nobody minds as much. */
const kind = (b: Body, mine: Body, warm: boolean) => warm || b.fond === mine.id

/**
 * The thing itself. You look at someone in the steel; they feel it, or they do not; if they do, there is half a second
 * in which you both know. Then they find the floor number very interesting, and you are free to go.
 */
export function gaze(me: Me, on: { meet(b: Body, warm: boolean, hold: number): void; part(b: Body, warm: boolean): void }) {
  /** scripted people who have been looked at: by whom, since when, and whether they will do something about it */
  const felt = new Map<string, { by: string; since: number; answer: number; back: boolean }>()
  let met: { b: Body; at: number; hold: number } | null = null
  let quiet = 0

  return {
    get met() { return met?.b.id ?? '' },
    update(w: World, mine: Body, all: readonly Body[], looks: ReadonlyMap<string, string>, warm: boolean) {
      const now = w.now
      // ---------- being looked at, for those who are not real; everyone works this out alike ----------
      for (const b of all) {
        if (b.real || !b.inside || !b.settled) { felt.delete(b.id); continue }
        let by = ''
        for (const [who, at] of looks) if (at === b.id) { by = who; break }
        const f = felt.get(b.id)
        if (!by) { if (f && now > f.answer + 1500) felt.delete(b.id); continue }
        if (!f || f.by !== by) {
          const n = Math.floor(now / 3000)
          const shy = b.rider.k === 'phone' ? 0.3 : b.rider.k === 'curious' ? 0.95 : 0.7
          felt.set(b.id, { by, since: now, answer: now + 260 + hash(n, b.seed) * 900, back: hash(n, b.seed + 3) < shy })
          continue
        }
        if (f.back && now > f.answer) {
          f.back = false
          b.force = { look: glance(b, by), until: now + COMING + (warm || b.fond === by || w.stalled ? WARM : HALF_SECOND) + 160 }
        } else if (!f.back && now > f.answer + 4200) { f.answer = now + 700 + hash(Math.floor(now / 1000), b.seed) * 1500; f.back = true }
      }

      // ---------- the two of us ----------
      const r = me.regard
      if (!met) {
        if (r.kind !== 'who' || !r.via || now < quiet || r.for < 0.2) return
        const b = all.find((x) => x.id === r.id)
        if (!b || !b.ready || !me.clear(b, all)) return
        const back = b.look.kind === 'who' && b.look.id === mine.id
        if (!back) return
        // it only counts once their eyes have actually arrived
        const since = b.force ? now > b.force.until - (kind(b, mine, warm) || w.stalled ? WARM : HALF_SECOND) - 160 : true
        if (!since) return
        const hold = w.stalled ? 2600 : kind(b, mine, warm) ? WARM : HALF_SECOND
        met = { b, at: now, hold }
        me.meet(b, all)
        on.meet(b, kind(b, mine, warm) || w.stalled > 0, hold)
        return
      }
      const { b } = met
      const t = now - met.at
      const lost = r.id !== b.id || (b.real && !(b.look.kind === 'who' && b.look.id === mine.id))
      if (t < met.hold && !(lost && t > 160)) return
      // they have suddenly remembered the floor number; you are left holding your own eyes
      if (!b.real) {
        const h = hash(Math.floor(now), b.seed)
        // or, one time in four, their own shoes, and only then the number
        b.then = h < 0.25 ? { look: UP, until: now + 3400 + h * 3000 } : null
        b.force = b.then ? { look: DOWN, until: now + 620 + h * 1600 } : { look: UP, until: now + 2300 + h * 1500 }
      }
      me.part()
      on.part(b, kind(b, mine, warm) || w.stalled > 0)
      quiet = now + (kind(b, mine, warm) ? 1400 : 2600)
      met = null
    },
  }
}
