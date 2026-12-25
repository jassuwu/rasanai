import { random } from '@core/feel'

export type Strip = 'drums' | 'tops' | 'bass' | 'keys' | 'pads' | 'lead' | 'vox' | 'fx'
/** `at` in sixteenths from the start of the bar, before swing. */
export interface Hit { at: number; what: string; gain: number; strip: Strip; pan?: number; rate?: number; echo?: number; dur?: number }
/** Filter and level moves, 0..1 on a log scale for `tone`. */
export interface Move { strip: Strip; tone?: number; level?: number; echo?: number; verb?: number }
export interface Bar { hits: Hit[]; moves: Move[]; energy: number; /** colour of the lights, 0..1 round the wheel */ hue: number; lift: number; kick: number[]; bass: [at: number, midi: number, len: number][]; name: string }
export interface Song { id: string; bpm: number; swing: number; bars: number; pump: number; bar(i: number): Bar }

type Section = { name: string; bars: number; energy: number; hue: number } & Record<string, any>

function maker(id: string, sections: Section[]) {
  const total = sections.reduce((s, x) => s + x.bars, 0)
  const find = (i: number) => { let a = 0; for (const s of sections) { if (i < a + s.bars) return { s, k: i - a, u: (i - a) / s.bars, last: i - a === s.bars - 1, first: i === a }; a += s.bars } return { s: sections[sections.length - 1], k: 0, u: 1, last: false, first: false } }
  return { total, find, rng: (i: number) => random(`${id}-${i}`) }
}
const cached = (f: (i: number) => Bar) => { const c = new Map<number, Bar>(); return (i: number) => { let b = c.get(i); if (!b) { b = f(i); c.set(i, b) } return b } }

/** Things every tune shares: a blank bar with helpers that keep the hits, the pump and the picture in one place. */
function blank(energy: number, hue: number, name: string, r: ReturnType<typeof random>) {
  const b: Bar = { hits: [], moves: [], energy, hue, lift: 0, kick: [], bass: [], name }
  return {
    b,
    hit(strip: Strip, what: string, at: number, gain: number, o: Partial<Hit> = {}) { b.hits.push({ strip, what, at: Math.max(0, at + (r() - 0.5) * 0.045), gain: gain * (0.94 + r() * 0.12), ...o }) },
    kick(what: string, at: number, gain = 1) { b.hits.push({ strip: 'drums', what, at, gain }); b.kick.push(at) },
    bass(what: string, midi: number, at: number, len: number, gain = 1) { b.hits.push({ strip: 'bass', what: `${what}:${midi}`, at, gain, dur: len }); b.bass.push([at, midi, len]) },
    move(m: Move) { b.moves.push(m) },
  }
}

// ------------------------------------------------------------------ 1. low light. deep, patient, F minor
const one = (() => {
  const S: Section[] = [
    { name: 'in', bars: 8, energy: 0.35, hue: 0.92, kick: 1, hat: 0.6, shake: 0.5 },
    { name: 'bass', bars: 8, energy: 0.5, hue: 0.9, kick: 1, hat: 0.8, shake: 0.7, bass: 1, organ: 0.6, tone: [0.35, 0.7] },
    { name: 'groove', bars: 16, energy: 0.65, hue: 0.88, kick: 1, hat: 1, shake: 0.8, clap: 1, bass: 1, organ: 1, tone: [0.65, 0.85], conga: 0.6 },
    { name: 'ooh', bars: 16, energy: 0.75, hue: 0.8, kick: 1, hat: 1, shake: 0.9, clap: 1, bass: 1, organ: 1, ooh: 1, tone: [0.75, 0.95], conga: 0.9, open: 0.7 },
    { name: 'break', bars: 8, energy: 0.4, hue: 0.62, pad: 1, tine: 1, ooh: 0.7, shake: 0.4, rise: 1, tone: [0.4, 0.9] },
    { name: 'drop', bars: 16, energy: 0.92, hue: 0.96, kick: 1, hat: 1, shake: 1, clap: 1, bass: 1, organ: 1.1, pad: 0.45, ooh: 1, conga: 1, open: 0.9, ride: 0.6, tone: [0.95, 1] },
    { name: 'late', bars: 16, energy: 0.8, hue: 0.05, kick: 1, hat: 1, shake: 0.9, clap: 1, bass: 1, organ: 0.9, tine: 1, conga: 1, open: 0.7, tone: [0.9, 0.75], walk: 1 },
    { name: 'strip', bars: 8, energy: 0.55, hue: 0.07, kick: 1, hat: 0.7, shake: 0.7, clap: 0.8, bass: 1, conga: 1, tone: [0.6, 0.5] },
    { name: 'out', bars: 8, energy: 0.35, hue: 0.06, kick: 1, hat: 0.4, shake: 0.6, organ: 0.6, tone: [0.5, 0.2] },
  ]
  const { total, find, rng } = maker('one', S)
  const roots = [41, 37, 34, 36], names = ['f', 'd', 'b', 'c']
  const bar = cached((i) => {
    const { s, k, u, last } = find(i), r = rng(i), c = i % 4
    const { b, hit, kick, bass, move } = blank(s.energy, s.hue, s.name, r)
    const fillBar = last && s.kick
    const tone = s.tone ? s.tone[0] + (s.tone[1] - s.tone[0]) * u : 0.8
    move({ strip: 'keys', tone, echo: 0.32 }); move({ strip: 'pads', tone: s.name === 'break' ? 0.3 + 0.6 * u : 0.7, verb: 0.5 }); move({ strip: 'vox', echo: 0.4, verb: 0.35 }); move({ strip: 'lead', echo: 0.35, verb: 0.3 })
    move({ strip: 'bass', tone: s.name === 'strip' ? 0.55 : 1 }); move({ strip: 'drums', tone: 1 })
    if (s.kick) for (const q of [0, 4, 8, 12]) if (!(fillBar && q === 12 && s.name !== 'out')) kick('kick1', q, 0.98)
    if (s.clap) { hit('drums', 'clap1', 4, 0.62 * s.clap); hit('drums', 'clap1', 12, 0.66 * s.clap); if (c === 3) hit('drums', 'rim', 15, 0.25) }
    if (s.hat) for (const q of [2, 6, 10, 14]) hit('tops', q % 4 === 2 && r.chance(0.2) ? 'hatb' : 'hat', q, 0.4 * s.hat, { pan: 0.12 })
    if (s.hat > 0.7) for (const q of [3, 7, 11, 15, 1, 9]) if (r.chance(q === 7 || q === 15 ? 0.75 : 0.35)) hit('tops', 'hat', q, 0.13 * s.hat, { pan: 0.2 })
    if (s.open) for (const q of [2, 6, 10, 14]) hit('tops', 'open', q, 0.2 * s.open, { pan: -0.1 })
    if (s.shake) for (let q = 0; q < 16; q++) hit('tops', q % 2 ? 'shakeb' : 'shake', q, (q % 4 === 2 ? 0.2 : q % 2 ? 0.1 : 0.13) * s.shake, { pan: -0.35 })
    if (s.ride) for (const q of [0, 4, 8, 12]) hit('tops', 'ride', q + 2, 0.16 * s.ride, { pan: 0.3 })
    if (s.conga) { const pat: [number, string, number][] = c % 2 ? [[3, 'congahi', 0.3], [6, 'congamute', 0.2], [7, 'congalo', 0.36], [11, 'congahi', 0.24], [14, 'congalo', 0.34], [15, 'congahi', 0.2]] : [[3, 'congahi', 0.28], [7, 'congalo', 0.34], [10, 'congamute', 0.18], [14, 'congalo', 0.3]]; for (const [q, n, g] of pat) hit('tops', n, q, g * s.conga, { pan: n === 'congalo' ? 0.42 : 0.28 }) }
    if (s.bass) {
      const n = roots[c]
      // rests on the kick, answers behind it
      const lines: [number, number, number, number][][] = [
        [[0, n, 2.4, 0.95], [3, n, 1.4, 0.7], [6, n + 7 > 44 ? n - 5 : n + 7, 1.6, 0.8], [10, n, 1.6, 0.9], [11.98, n + 3 > 44 ? n - 2 : n + 3, 1.2, 0.6], [14, n - 2 < 27 ? n : n - 2, 1.6, 0.78]],
        [[0, n, 4.6, 0.98], [6, n, 1.4, 0.72], [7, n, 1.2, 0.5], [10, n, 2.4, 0.9], [14, c === 3 ? 39 : n + 2 > 44 ? n : n + 2, 1.7, 0.8]],
      ]
      const L = lines[(s.walk ? 1 : 0) ^ (k % 8 >= 4 ? 1 : 0)]
      const has = new Set([27, 29, 31, 32, 34, 36, 37, 39, 41, 44])
      for (const [q, m, len, g] of L) { let x = Math.round(m); while (!has.has(x)) x--; bass(len > 3 ? 'b1l' : 'b1', x, q, len, g * 0.92) }
    }
    if (s.organ) {
      const rich = tone > 0.72 ? 'organb' : 'organ', n = names[c]
      const pat = c % 2 ? [[0, 0.5], [3, 0.62], [6.98, 0.42], [10, 0.66]] : [[2, 0.55], [5, 0.66], [10, 0.5], [13, 0.62]]
      for (const [q, g] of pat) hit('keys', `${rich}:${n}`, q, g * 0.62 * s.organ, { echo: q === 13 || q === 10 ? 0.6 : 0 })
    }
    if (s.pad && i % 2 === 0) { const n = names[c]; hit('pads', `pad1:${n}`, 0, 0.42 * s.pad); hit('pads', `pad1:${names[c + 1]}`, 16, 0.42 * s.pad) }
    if (s.tine) { const mel: Record<number, [number, number][]> = { 0: [[2, 79], [5, 77], [8, 75]], 1: [[3, 72], [6, 75], [11, 77]], 2: [[2, 80], [5, 77], [8, 75], [12, 72]], 3: [[4, 75], [10, 79], [13, 77]] }; for (const [q, m] of mel[(c + (k % 8 >= 4 ? 2 : 0)) % 4]) hit('lead', `tine:${m}`, q, 0.34 * s.tine, { pan: q % 4 ? -0.25 : 0.2, echo: 0.5 }) }
    if (s.ooh) {
      const line: Record<number, [number, string, number, number][]> = { 0: [[6, 'ooh', 72, 0.5], [8, 'ooh', 75, 0.62]], 1: [[4, 'oohl', 77, 0.62]], 2: [], 3: [[2, 'ooh', 75, 0.5], [5, 'ooh', 72, 0.5], [8, 'oohl', 70, 0.55]] }
      for (const [q, w, m, g] of line[c]) if (!(s.name === 'drop' && k % 8 > 5)) hit('vox', `${w}:${m}`, q, g * 0.66 * s.ooh, { pan: 0.08, echo: 0.45 })
    }
    if (s.rise && k === s.bars - 4) hit('fx', 'rise', 0, 0.36)
    if (s.rise && last) for (const [q, g] of [[8, 0.2], [10, 0.24], [12, 0.3], [13, 0.34], [14, 0.4], [15, 0.46]]) hit('drums', 'snare', q, g)
    if (k === 0 && i > 0 && s.kick) hit('fx', s.energy > 0.7 ? 'crash' : 'fall', 0, s.energy > 0.7 ? 0.32 : 0.24)
    if (fillBar && s.name !== 'out') for (const [q, n, g] of [[12, 'tom', 0.5], [13.5, 'tom', 0.4], [14, 'tomlo', 0.55], [15, 'tomlo', 0.45]] as const) hit('drums', n, q, g)
    if (i % 4 === 0) hit('fx', 'crackle', 0, 0.05)
    b.lift = s.rise ? u : 0
    return b
  })
  return { id: 'low light', bpm: 118, swing: 0.17, bars: total, pump: 0.62, bar } as Song
})()

// ------------------------------------------------------------------ 2. round the houses. disco through a filter, G
const two = (() => {
  const S: Section[] = [
    { name: 'filter in', bars: 8, energy: 0.45, hue: 0.06, str: 1, gtr: 0.8, tone: [0.12, 0.62], late: 1, bass: 0.6, btone: 0.4 },
    { name: 'round', bars: 16, energy: 0.75, hue: 0.05, kick: 1, clap: 1, hat: 1, tamb: 0.6, bass: 1, str: 1, gtr: 1, tone: [0.62, 0.9] },
    { name: 'bell', bars: 8, energy: 0.8, hue: 0.08, kick: 1, clap: 1, hat: 1, tamb: 0.9, bass: 1, gtr: 1, bell: 1, stab: 1, conga: 1, tone: [0.7, 0.8] },
    { name: 'hands', bars: 8, energy: 0.5, hue: 0.62, str: 1, fl: 1, snap: 1, tone: [0.3, 1], rise: 1 },
    { name: 'full', bars: 24, energy: 0.95, hue: 0.03, kick: 1, clap: 1, hat: 1, tamb: 1, bass: 1, str: 1, gtr: 1, fl: 1, stab: 0.8, bell: 0.6, conga: 0.8, tone: [0.95, 1] },
    { name: 'claps', bars: 8, energy: 0.65, hue: 0.6, clap: 1, bass: 1, conga: 1, bell: 0.7, tone: [0.5, 0.5], halfkick: 1 },
    { name: 'last', bars: 16, energy: 0.8, hue: 0.08, kick: 1, clap: 1, hat: 1, tamb: 0.7, bass: 1, str: 1, gtr: 1, tone: [0.95, 0.1], fl: 0.5 },
  ]
  const { total, find, rng } = maker('two', S)
  const names = ['a', 'd', 'g', 'c'], roots = [33, 38, 31, 36]
  const bar = cached((i) => {
    const { s, k, u, last } = find(i), r = rng(i), c = i % 4, n = names[c]
    const { b, hit, kick, bass, move } = blank(s.energy, s.hue, s.name, r)
    const t = s.tone[0] + (s.tone[1] - s.tone[0]) * u
    move({ strip: 'pads', tone: t, verb: 0.2 }); move({ strip: 'keys', tone: Math.max(0.35, t), echo: 0.18 }); move({ strip: 'bass', tone: s.btone ?? (s.name === 'last' ? 0.4 + 0.6 * (1 - u) : 1) }); move({ strip: 'lead', echo: 0.4, verb: 0.35 }); move({ strip: 'vox', echo: 0.3 }); move({ strip: 'drums', tone: 1 })
    const on = !s.late || k >= 4
    if ((s.kick || (s.late && on)) && !s.halfkick) for (const q of [0, 4, 8, 12]) if (!(last && q > 8 && s.name !== 'last')) kick('kick2', q, 0.96)
    if (s.halfkick) { kick('kick2', 0, 0.9); if (k % 2) kick('kick2', 10, 0.7) }
    if (s.clap) { hit('drums', 'clap2', 4, 0.68); hit('drums', 'clap2', 12, 0.7); hit('drums', 'snare', 4, 0.26); hit('drums', 'snare', 12, 0.28); if (c === 3) { hit('drums', 'clap2', 15, 0.32) } }
    if (s.hat) { for (const q of [2, 6, 10, 14]) hit('tops', 'open', q, 0.34 * s.hat, { pan: 0.1 }); for (let q = 0; q < 16; q++) if (q % 4 !== 2) hit('tops', 'hat', q, q % 2 ? 0.11 : 0.19, { pan: 0.14 }) }
    if (s.tamb) for (const q of [2, 4, 6, 10, 12, 14, 7, 15]) hit('tops', 'tamb', q, (q % 8 === 4 ? 0.3 : 0.16) * s.tamb, { pan: -0.32 })
    if (s.bell) for (const [q, g] of c % 2 ? [[0, 0.3], [3, 0.22], [6, 0.28], [10, 0.22], [12, 0.3]] : [[0, 0.3], [4, 0.24], [6, 0.22], [11, 0.24], [14, 0.2]]) hit('tops', 'bell', q, g * 0.75 * s.bell, { pan: 0.38 })
    if (s.conga) for (const [q, w, g] of [[3, 'congahi', 0.26], [6, 'congalo', 0.3], [7, 'congamute', 0.2], [10, 'congahi', 0.28], [13, 'congalo', 0.26], [15, 'congahi', 0.22]] as const) hit('tops', w, q, g * s.conga, { pan: -0.4 })
    if (s.snap) for (const q of [4, 12]) hit('tops', 'snap', q, 0.5, { pan: 0.05 })
    if (s.bass && (on || !s.late)) {
      // the thumb goes down, the finger goes up an octave, and it walks home at the end of the bar
      const m = roots[c], oct = m + 12, g = s.bass
      const next = roots[(c + 1) % 4]
      const L: [number, number, number, number][] = [[0, m, 1.7, 1], [2, oct, 0.8, 0.62], [4, m, 1.2, 0.86], [6, oct, 0.9, 0.7], [7, oct - 2, 0.7, 0.5], [8, m, 1.7, 0.95], [10, oct, 0.8, 0.66], [11, m + 7, 0.8, 0.6]]
      const walk: Record<string, [number, number, number, number][]> = { a: [[13, 36, 0.8, 0.7], [14, 37, 0.8, 0.6], [15, 37, 0.7, 0.6]], d: [[12, 38, 1, 0.85], [14, 33, 0.9, 0.7], [15, 35, 0.8, 0.6]], g: [[12, 31, 1, 0.9], [14, 33, 0.9, 0.7], [15, 35, 0.8, 0.7]], c: [[12, 36, 1, 0.9], [14, 35, 0.9, 0.7], [15, 35, 0.7, 0.6]] }
      const has = new Set([31, 33, 35, 36, 38, 40, 42, 43, 45, 47, 48, 50, 52, 55])
      for (const [q, x, len, v] of [...L, ...walk[n]]) { let y = x; while (!has.has(y)) y--; bass('b2', y, q, len, v * 0.86 * g) }
      void next
    }
    if (s.str) hit('pads', `${t > 0.7 ? 'strb' : 'str'}:${n}`, 0, 0.5 * s.str)
    if (s.gtr) for (const [q, w, g] of [[0, 'gtrm', 0.3], [2, 'gtr', 0.5], [3, 'gtrm', 0.28], [5, 'gtr', 0.42], [6, 'gtrm', 0.3], [8, 'gtrm', 0.26], [9, 'gtrm', 0.2], [10, 'gtr', 0.5], [12, 'gtrm', 0.28], [13, 'gtr', 0.44], [15, 'gtrm', 0.24]] as const) hit('keys', `${w}:${n}`, q, g * 0.7 * s.gtr, { pan: -0.3 })
    if (s.stab && k % 4 < 4) for (const q of c % 2 ? [3, 10] : [6, 13]) hit('keys', `stab2:${n}`, q, 0.4 * s.stab, { pan: 0.3, echo: 0.4 })
    if (s.fl) {
      // the tune: up the stairs, look out of the window, come down again
      const mel: Record<string, [number, number, number][]> = { a: [[0, 76, 0.6], [3, 79, 0.55], [6, 83, 0.7], [10, 81, 0.5], [14, 79, 0.45]], d: [[2, 78, 0.6], [6, 74, 0.5], [8, 76, 0.6], [11, 78, 0.5]], g: [[0, 79, 0.65], [3, 78, 0.5], [6, 74, 0.6], [10, 71, 0.5], [14, 74, 0.45]], c: [[2, 76, 0.65], [8, 74, 0.5], [10, 72, 0.5], [12, 71, 0.55]] }
      if (s.name !== 'full' || k % 16 < 8 || k >= 16) for (const [q, m, g] of mel[n]) hit('lead', `fl:${m}`, q, g * 0.62 * s.fl, { pan: 0.12, echo: 0.4 })
    }
    // one recording for three tempos: here it has to be out of the way a little sooner
    if (s.rise && k === s.bars - 4) hit('fx', 'rise', 0, 0.4, { rate: 1.075 })
    if (k === 0 && s.kick) hit('fx', 'crash', 0, 0.34)
    if (last && s.kick && s.name !== 'last') for (const [q, w, g] of [[12, 'snare', 0.4], [13, 'snare', 0.28], [14, 'snare', 0.46], [15, 'tom', 0.5]] as const) hit('drums', w, q, g)
    b.lift = s.rise ? u : 0
    return b
  })
  return { id: 'round the houses', bpm: 124, swing: 0.11, bars: total, pump: 0.5, bar } as Song
})()

// ------------------------------------------------------------------ 3. as long as you like. A major, 114, the good one
/** The bassline is the tune. Three-three-two, twice a bar; it asks, asks again lower, tumbles down, and turns round. */
export const RIFF: [number, number, number][][] = [
  [[0, 38, 2.6], [3, 38, 2.2], [6, 33, 1.7], [8, 35, 2.5], [11, 38, 2.4], [14, 40, 1.8]],
  [[0, 37, 2.6], [3, 37, 2.2], [6, 32, 1.7], [8, 35, 2.5], [11, 37, 2.4], [14, 40, 1.8]],
  [[0, 42, 2.6], [3, 42, 2.2], [6, 40, 1.7], [8, 37, 2.5], [11, 35, 2.4], [14, 33, 1.8]],
  [[0, 40, 2.6], [3, 40, 2.2], [6, 35, 1.7], [8, 37, 2.5], [11, 38, 2.4], [14, 37, 1.8]],
]
const three = (() => {
  const S: Section[] = [
    { name: 'bassline', bars: 4, energy: 0.6, hue: 0.07, bass: 1, alone: 1 },
    { name: 'oh this one', bars: 4, energy: 0.75, hue: 0.07, bass: 1, kick: 1, snap: 1, rise2: 1 },
    { name: 'in', bars: 8, energy: 0.85, hue: 0.06, bass: 1, kick: 1, clap: 1, hat: 0.8, shake: 0.7, warm: 0.9, tone: [0.35, 0.8] },
    { name: 'verse', bars: 16, energy: 0.8, hue: 0.03, bass: 1, kick: 1, clap: 1, hat: 0.9, shake: 0.8, warm: 0.8, rh: 1, tone: [0.6, 0.8], talk: 1 },
    { name: 'chorus', bars: 16, energy: 1, hue: 0.08, bass: 1, kick: 1, clap: 1, hat: 1, shake: 1, open: 1, warm: 1.1, str: 0.8, tone: [0.95, 1], sing: 1, tamb: 1 },
    { name: 'break', bars: 8, energy: 0.6, hue: 0.72, pad: 1, rh: 1, tone: [0.5, 0.7], sing: 0.8, solo: 1 },
    { name: 'build', bars: 8, energy: 0.75, hue: 0.85, bass: 0.9, pad: 1, tone: [0.4, 1], roll: 1, rise: 1, snap: 1, btone: [0.25, 0.7] },
    { name: 'everyone', bars: 32, energy: 1, hue: 0.07, bass: 1, kick: 1, clap: 1, hat: 1, shake: 1, open: 1, ride: 0.8, warm: 1.1, str: 1, brass: 1, tone: [1, 1], sing: 1.1, tamb: 1, conga: 0.8 },
    { name: 'claps', bars: 8, energy: 0.8, hue: 0.05, bass: 1, clap: 1, snap: 1, conga: 0.8, sing: 0.7, tone: [0.5, 0.5] },
    { name: 'home', bars: 8, energy: 0.55, hue: 0.06, bass: 1, rh: 1, shake: 0.5, kick: 0.8, tone: [0.5, 0.3] },
  ]
  const { total, find, rng } = maker('three', S)
  const names = ['d', 'c', 'f', 'e']
  const bar = cached((i) => {
    const { s, k, u, last } = find(i), r = rng(i), c = i % 4, n = names[c]
    const { b, hit, kick, bass, move } = blank(s.energy, s.hue, s.name, r)
    const t = s.tone ? s.tone[0] + (s.tone[1] - s.tone[0]) * u : 0.7
    move({ strip: 'keys', tone: t, verb: 0.18, echo: 0.12 }); move({ strip: 'pads', tone: t, verb: 0.35 }); move({ strip: 'bass', tone: s.btone ? s.btone[0] + (s.btone[1] - s.btone[0]) * u : 1 }); move({ strip: 'vox', echo: s.solo ? 0.42 : 0.22, verb: s.solo ? 0.55 : 0.3 }); move({ strip: 'lead', echo: 0.25, verb: 0.3 }); move({ strip: 'drums', tone: 1 })
    if (s.kick) for (const q of [0, 4, 8, 12]) if (!(last && q === 12 && s.name !== 'home')) kick('kick3', q, 0.97 * (s.kick ?? 1))
    if (s.bass) for (const [q, m, len] of RIFF[c]) bass(len > 2.3 ? 'b3' : 'b3s', m, q, len, (q === 0 ? 1 : q === 8 ? 0.94 : 0.86) * 0.95 * s.bass)
    if (s.clap) { hit('drums', 'clap3', 4, 0.62); hit('drums', 'clap3', 12, 0.64); hit('drums', 'clap1', 4, 0.3); hit('drums', 'clap1', 12, 0.3) }
    if (s.snap) for (const q of [4, 12]) hit('tops', 'snap', q, 0.46, { pan: -0.05 })
    if (s.hat) for (const q of [2, 6, 10, 14]) hit('tops', 'hatb', q, 0.36 * s.hat, { pan: 0.12 })
    if (s.hat > 0.85) for (const q of [1, 3, 5, 7, 9, 11, 13, 15]) if (r.chance(0.7)) hit('tops', 'hat', q, 0.12, { pan: 0.2 })
    if (s.open) for (const q of [2, 6, 10, 14]) hit('tops', 'open', q, 0.24 * s.open, { pan: -0.08 })
    if (s.ride) for (const q of [0, 2, 4, 6, 8, 10, 12, 14]) hit('tops', 'ride', q, (q % 4 ? 0.13 : 0.08) * s.ride, { pan: 0.34 })
    if (s.shake) for (let q = 0; q < 16; q++) hit('tops', q % 2 ? 'shakeb' : 'shake', q, (q % 4 === 2 ? 0.19 : 0.11) * s.shake, { pan: -0.35 })
    if (s.tamb) for (const q of [4, 12, 6, 14]) hit('tops', 'tamb', q, q % 8 === 4 ? 0.28 : 0.14, { pan: -0.25 })
    if (s.conga) for (const [q, w, g] of [[3, 'congahi', 0.26], [6, 'congalo', 0.3], [11, 'congahi', 0.24], [14, 'congalo', 0.3], [15, 'congamute', 0.2]] as const) hit('tops', w, q, g * s.conga, { pan: 0.4 })
    if (s.warm) for (const [q, g] of [[2, 0.6], [5, 0.5], [10, 0.62], [13, 0.5]]) hit('keys', `${t > 0.85 ? 'warmb' : 'warm'}:${n}`, q, g * 0.62 * s.warm)
    if (s.rh) for (const [q, g] of c % 2 ? [[0, 0.5], [7, 0.3]] : [[0, 0.52], [10, 0.3]]) hit('keys', `rh3:${n}`, q, g * s.rh, { pan: 0.15 })
    if (s.str) hit('pads', `str3:${n}`, 0, 0.36 * s.str)
    if (s.pad) hit('pads', `pad3:${n}`, 0, 0.5 * s.pad)
    if (s.brass && (k % 8 >= 4 || k >= 16)) { const mel: Record<string, [number, number][]> = { d: [[0, 73], [3, 73], [6, 76]], c: [[0, 71], [3, 71], [6, 76]], f: [[0, 73], [3, 76], [6, 78], [11, 76]], e: [[0, 71], [6, 69], [11, 71], [14, 73]] }; for (const [q, m] of mel[n]) hit('lead', `br3:${m}`, q, 0.4 * s.brass, { pan: q % 2 ? 0.2 : -0.2 }) }
    if (s.sing) {
      const kk = k % 4, big = s.sing > 1
      if (kk === 0) { hit('vox', 'sing:stay', 0, 0.95 * Math.min(1, s.sing)); if (big || k >= 8) hit('vox', 'sing:stay-hi', 0, 0.4, { pan: 0.35 }) }
      if (kk === 2) { hit('vox', k % 8 === 6 ? 'sing:answer-b' : 'sing:answer', 0, 0.82 * Math.min(1, s.sing)) }
    }
    if (s.talk) { const say: Record<number, string> = { 0: 'say:1', 2: 'say:2', 4: 'say:3', 6: 'say:4', 8: 'say:5', 10: 'say:6', 12: 'say:7', 14: 'say:8' }; if (say[k]) hit('vox', say[k], 2, 0.8) }
    if (s.rise && k === s.bars - 4) hit('fx', 'rise', 0, 0.42)
    if (s.roll) { const every = k < 4 ? 4 : k < 6 ? 2 : 1; for (let q = 0; q < 16; q += every) if (!(last && q > 11)) hit('drums', 'snare', q, 0.12 + 0.3 * ((k + q / 16) / s.bars)) }
    if (k === 0 && s.kick && i > 8) hit('fx', 'crash', 0, s.energy >= 1 ? 0.4 : 0.26)
    if (k === 0 && s.name === 'everyone') hit('fx', 'boom', 0, 0.5)
    if (last && s.kick && s.name !== 'home') for (const [q, w, g] of [[12, 'tom', 0.5], [13, 'snare', 0.3], [14, 'tomlo', 0.55], [15, 'snare', 0.4]] as const) hit('drums', w, q, g)
    b.lift = s.rise ? u : 0
    return b
  })
  return { id: 'as long as you like', bpm: 114, swing: 0.13, bars: total, pump: 0.66, bar } as Song
})()

export const SONGS: Song[] = [one, two, three]
