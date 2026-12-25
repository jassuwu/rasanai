import { SONGS, type Bar, type Song } from './songs'

/** The one clock. Seconds of party in, song, bar and beat out. It is arithmetic, so the picture never has to ask the speakers. */
export interface Now { song: Song; index: number; bar: number; /** 0..16 in the bar */ step: number; beat: number; score: Bar; /** seconds since this song began */ since: number }

export const barLength = (s: Song) => 240 / s.bpm

export function makeSet(order: { song: number; from?: number; to?: number }[]) {
  const parts = order.map((o) => { const song = SONGS[o.song]; const from = o.from ?? 0, to = o.to ?? song.bars; return { song, index: o.song, from, to, start: 0, length: (to - from) * barLength(song) } })
  let t = 0
  for (const p of parts) { p.start = t; t += p.length }
  const total = t
  return {
    parts, total,
    at(time: number, out?: Now): Now {
      const x = ((time % total) + total) % total
      let p = parts[0]
      for (const q of parts) if (x >= q.start) p = q
      const s = (x - p.start) / barLength(p.song), bar = Math.floor(s)
      const n = out ?? ({} as Now)
      n.song = p.song; n.index = p.index; n.bar = p.from + bar; n.step = (s - bar) * 16; n.beat = (p.from + s) * 4; n.score = p.song.bar(p.from + bar); n.since = x - p.start
      return n
    },
  }
}
export type PartySet = ReturnType<typeof makeSet>

/** Where swing puts a sixteenth. */
export const swung = (s: Song, at: number) => { const i = Math.floor(at), f = at - i; return i + f + (i % 2 ? s.swing : 0) * (f < 0.5 ? 1 : 1 - f) }
