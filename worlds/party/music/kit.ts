/** Every sound the party can make, built note by note. Names are `voice` or `voice:midi`. */
import { convolve, each, ensemble, env, fade, filter, hz, inRoom, level, mono, noise, pair, Pole, Pulse, reseed, rnd, room, Saw, Sine, Svf, tape, TAU, type Stereo, type Wave } from './dsp'

export type Sound = Wave | Stereo
export type Recipe = () => Sound
void convolve

/** Vowels as three resonances: frequency, width, strength. */
const VOWEL = {
  ooh: [[330, 60, 1], [800, 90, 0.32], [2400, 160, 0.06]],
  ah: [[760, 90, 1], [1220, 110, 0.5], [2700, 180, 0.16]],
  oh: [[460, 70, 1], [880, 90, 0.45], [2550, 170, 0.09]],
  mm: [[250, 60, 1], [1000, 200, 0.045], [2200, 260, 0.012]],
} as const

export function kit(sr: number): Record<string, Recipe> {
  const k: Record<string, Recipe> = {}
  reseed(77)
  const small = room(sr, 0.22, { bright: 8000, early: 0.7 })
  const wood = room(sr, 0.42, { bright: 5200, early: 0.6 })
  const plate = room(sr, 0.95, { bright: 9000, early: 0.2, low: 260 })

  // ------------------------------------------------------------------ drums
  const kick = (base: number, sweep: number, decay: number, click: number, drive: number) => () => {
    const w = mono(sr, 0.5), o = new Sine(), lp = new Pole(), hp = new Pole()
    each(w, (_, i) => {
      const t = i / sr
      const f = base + sweep * Math.exp(-t * 34) + sweep * 2.6 * Math.exp(-t * 210)
      const body = o.next(f, sr) * env(t, 0.0012, decay, 0, 0.42, 0.02) 
      const n = lp.step(noise(), 5200, sr)
      const tick = (n - hp.step(n, 900, sr)) * Math.exp(-t * 420) * click
      return tape(body * 1.25 + tick, drive, 0.12)
    })
    return level(fade(w, sr, 0.04), 0.95)
  }
  k.kick1 = kick(47, 96, 0.17, 0.5, 1.7)
  k.kick2 = kick(51, 120, 0.135, 0.8, 2.1)
  k.kick3 = kick(49, 104, 0.155, 0.6, 1.9)

  const metal = (t: number, o: Pulse[], base: number) => { let s = 0; const r = [1, 1.342, 1.2312, 1.6532, 1.9523, 2.1523]; for (let j = 0; j < 6; j++) s += o[j].next(base * r[j], sr); return s / 6 + 0 * t }
  const hat = (decay: number, len: number, tone: number, air: number) => () => {
    const w = mono(sr, len), o = Array.from({ length: 6 }, () => new Pulse(0.5)), hp = new Svf(), bp = new Svf()
    each(w, (_, i) => {
      const t = i / sr
      const m = metal(t, o, tone) * 0.75 + noise() * air
      hp.step(m, 7200, 0.8, sr); bp.step(hp.high, 10200, 1.1, sr)
      return (hp.high * 0.5 + bp.band * 0.6) * env(t, 0.0008, decay, 0, len * 0.8, 0.02)
    })
    return level(inRoom(fade(w, sr, 0.02), small, 1, 0.16), 0.8)
  }
  k.hat = hat(0.026, 0.12, 318, 0.55)
  k.hatb = hat(0.036, 0.15, 331, 0.7)
  k.open = hat(0.15, 0.5, 322, 0.6)
  k.ride = () => {
    const w = mono(sr, 1.1), o = Array.from({ length: 6 }, () => new Pulse(0.5)), hp = new Svf(), s = new Sine(), s2 = new Sine()
    each(w, (_, i) => { const t = i / sr; hp.step(metal(t, o, 452) + noise() * 0.25, 5200, 0.7, sr); return hp.high * (0.5 * Math.exp(-t * 26) + 0.3 * Math.exp(-t * 4.6)) + (s.next(3140, sr) + s2.next(4622, sr)) * 0.05 * Math.exp(-t * 9) })
    return level(inRoom(fade(w, sr, 0.1), small, 1, 0.12), 0.7)
  }
  const shake = (up: number, down: number, f: number) => () => {
    const w = mono(sr, up + down * 5), b = new Svf()
    each(w, (_, i) => { const t = i / sr; b.step(noise() * (0.6 + 0.4 * rnd()), f, 0.9, sr); return (b.band * 0.7 + b.high * 0.3) * (t < up ? Math.pow(t / up, 2.2) : Math.exp(-(t - up) / down)) })
    return level(fade(w, sr, 0.01), 0.7)
  }
  k.shake = shake(0.034, 0.016, 6100)
  k.shakeb = shake(0.022, 0.024, 7300)
  const clap = (ir: Stereo, tone: number, wet: number, seedling: number) => () => {
    reseed(seedling)
    const w = mono(sr, 0.3), b = new Svf(), b2 = new Svf()
    const hits = [0, 0.0095 + rnd() * 0.002, 0.0195 + rnd() * 0.003, 0.0305]
    each(w, (_, i) => {
      const t = i / sr
      let e = 0
      for (const h of hits) if (t >= h) e += Math.exp(-(t - h) * (h === hits[3] ? 24 : 210)) * (h === hits[3] ? 0.75 : 0.8)
      b.step(noise(), tone, 1.5, sr); b2.step(noise(), tone * 2.3, 1.2, sr)
      return tape((b.band * 1.3 + b2.band * 0.45) * e, 1.6)
    })
    return level(inRoom(w, ir, 0.8, wet), 0.85)
  }
  k.clap1 = clap(wood, 1080, 0.55, 31)
  k.clap2 = clap(small, 1250, 0.5, 47)
  k.clap3 = clap(plate, 1150, 0.75, 53)
  k.rim = () => { const w = mono(sr, 0.09), a = new Sine(), b = new Sine(), h = new Svf(); each(w, (_, i) => { const t = i / sr; h.step(noise(), 2600, 1.2, sr); return tape((a.next(1720, sr) * 0.5 + b.next(478, sr) * 0.8) * Math.exp(-t * 120) + h.band * 0.8 * Math.exp(-t * 260), 1.8) }); return level(inRoom(w, small, 1, 0.3), 0.8) }
  k.snare = () => { const w = mono(sr, 0.24), a = new Sine(), b = new Sine(), h = new Svf(); each(w, (_, i) => { const t = i / sr; h.step(noise(), 3000, 0.7, sr); return tape((a.next(182 + 60 * Math.exp(-t * 60), sr) + b.next(331, sr) * 0.5) * Math.exp(-t * 26) * 0.7 + (h.band + h.high * 0.5) * Math.exp(-t * 19) * 0.7, 1.5) }); return level(inRoom(w, wood, 1, 0.3), 0.85) }
  const conga = (f: number, slap: number, d: number) => () => { const w = mono(sr, 0.4), a = new Sine(), b = new Sine(), h = new Svf(); each(w, (_, i) => { const t = i / sr; h.step(noise(), 1900, 1.4, sr); return tape((a.next(f * (1 + 0.16 * Math.exp(-t * 55)), sr) + b.next(f * 1.52, sr) * 0.28 * Math.exp(-t * 22)) * env(t, 0.002, d, 0, 0.32, 0.03) + h.band * slap * Math.exp(-t * 95), 1.4) }); return level(inRoom(fade(w, sr, 0.03), wood, 1, 0.22), 0.8) }
  k.congalo = conga(176, 0.35, 0.11); k.congahi = conga(262, 0.5, 0.085); k.congamute = conga(282, 0.9, 0.028); k.tom = conga(112, 0.3, 0.16); k.tomlo = conga(84, 0.25, 0.19)
  k.tamb = () => { const w = mono(sr, 0.2), h = new Svf(), o = Array.from({ length: 6 }, () => new Sine(rnd())); const f = [5100, 6280, 7420, 8830, 9970, 11300]; each(w, (_, i) => { const t = i / sr; h.step(noise(), 7600, 0.9, sr); let s = 0; for (let j = 0; j < 6; j++) s += o[j].next(f[j], sr) * Math.exp(-t * (30 + j * 6)); return (h.band * 0.9 + s * 0.12) * (Math.exp(-t * 34) + (t > 0.018 ? 0.6 * Math.exp(-(t - 0.018) * 40) : 0)) }); return level(w, 0.7) }
  k.bell = () => { const w = mono(sr, 0.3), a = new Pulse(0.5), b = new Pulse(0.5), f = new Svf(); each(w, (_, i) => { const t = i / sr; f.step(a.next(562, sr) + b.next(845, sr), 1450, 1.4, sr); return tape(f.band * (Math.exp(-t * 46) * 0.8 + Math.exp(-t * 14) * 0.35), 1.6) }); return level(inRoom(w, small, 1, 0.2), 0.75) }
  k.snap = () => { const w = mono(sr, 0.12), f = new Svf(); each(w, (_, i) => { const t = i / sr; f.step(noise(), 2150, 2.6, sr); return f.band * (Math.exp(-t * 180) + (t > 0.008 ? Math.exp(-(t - 0.008) * 90) : 0)) }); return level(inRoom(w, wood, 0.9, 0.5), 0.8) }

  // ------------------------------------------------------------------ sweeps
  k.crash = () => { const l = pair(sr, 2.6); for (const w of l) { const h = new Svf(), o = Array.from({ length: 6 }, () => new Pulse(0.5)); each(w, (_, i) => { const t = i / sr; h.step(noise() * 0.7 + metal(t, o, 390) * 0.7, 3600, 0.6, sr); return h.high * (0.7 * Math.exp(-t * 7) + 0.4 * Math.exp(-t * 1.7)) }); fade(w, sr, 0.5) } return level(l, 0.6) }
  k.rise = () => { const l = pair(sr, 8.2); for (const w of l) { const f = new Svf(); each(w, (_, i) => { const x = i / w.length; f.step(noise(), 300 * Math.pow(26, x), 1.6, sr); return f.band * Math.pow(x, 1.9) * (0.75 + 0.25 * Math.sin(TAU * i / sr * (2 + 6 * x))) }); fade(w, sr, 0.04) } return level(l, 0.55) }
  k.fall = () => { const l = pair(sr, 4); for (const w of l) { const f = new Svf(); each(w, (_, i) => { const x = i / w.length; f.step(noise(), 7000 * Math.pow(0.03, x), 1.1, sr); return f.band * Math.pow(1 - x, 1.6) }) } return level(l, 0.5) }
  k.boom = () => { const w = mono(sr, 1.6), o = new Sine(); each(w, (_, i) => { const t = i / sr; return tape(o.next(38 + 46 * Math.exp(-t * 9), sr) * Math.exp(-t * 2.7), 1.5) }); return level(inRoom(fade(w, sr, 0.3), wood, 1, 0.3), 0.8) }
  k.crackle = () => { const l = pair(sr, 5); for (const w of l) { const f = new Svf(); let pop = 0; each(w, () => { if (rnd() < 0.00042) pop = (rnd() - 0.5) * (rnd() < 0.08 ? 3 : 1); pop *= 0.72; f.step(pop + noise() * 0.012, 2600, 0.6, sr); return f.band + f.low * 0.4 }) } return level(l, 0.5) }

  // ------------------------------------------------------------------ bass
  /** 1: round and lazy, a sine with a warm edge. */
  const bass1 = (m: number, len: number) => () => {
    const f = hz(m), w = mono(sr, len + 0.12), a = new Sine(), b = new Saw(0), lp = new Svf()
    each(w, (_, i) => {
      const t = i / sr
      const e = env(t, 0.006, 0.34, 0.55, len, 0.028)
      const s = a.next(f * (1 + 0.012 * Math.exp(-t * 60)), sr, 0.55 * Math.exp(-t * 14) * Math.sin(TAU * f * t * 2)) 
      lp.step(b.next(f, sr), 150 + f * 2.2 + 900 * Math.exp(-t * 15), 0.9, sr)
      return tape(s * 0.95 + lp.low * 0.42, 1.5, 0.15) * e
    })
    return level(fade(w, sr, 0.012), 0.9)
  }
  /** 2: a plucked disco bass, thumb and all. */
  const bass2 = (m: number, len: number) => () => {
    const f = hz(m), w = mono(sr, len + 0.1), a = new Saw(0), p = new Pulse(0.38, 0), s = new Sine(), lp = new Svf(), bp = new Svf()
    each(w, (_, i) => {
      const t = i / sr
      const e = env(t, 0.0025, 0.2, 0.38, len, 0.018)
      lp.step(a.next(f, sr) * 0.7 + p.next(f, sr) * 0.4, 190 + f * 1.6 + 2300 * Math.exp(-t * 24), 1.5, sr)
      bp.step(noise(), 1700, 2, sr)
      return tape(lp.low * 0.8 + s.next(f, sr) * 0.6 + bp.band * 0.5 * Math.exp(-t * 240), 1.9, 0.12) * e
    })
    return level(fade(w, sr, 0.01), 0.9)
  }
  /** 3: the one you know through a wall. Sings: a slow bloom, a touch of growl on the long notes, all of it below 300. */
  const bass3 = (m: number, len: number) => () => {
    const f = hz(m), w = mono(sr, len + 0.16), c = new Sine(), q = new Sine(), a = new Saw(0), b = new Saw(0.31), lp = new Svf(), lp2 = new Svf()
    each(w, (_, i) => {
      const t = i / sr
      const e = env(t, 0.005, 0.42, 0.66, len, 0.036)
      const bend = 1 + 0.02 * Math.exp(-t * 38) + (t > 0.25 ? 0.0022 * Math.sin(TAU * 4.8 * t) * Math.min(1, (t - 0.25) * 4) : 0)
      const idx = 1.35 * Math.exp(-t * 8) + 0.32
      const x = c.next(f * bend, sr, idx * q.next(f * bend, sr))
      lp.step(a.next(f * bend, sr) + 0.6 * b.next(f * bend * 1.003, sr), 120 + f * 2.6 + 1300 * Math.exp(-t * 11), 1.15, sr)
      lp2.step(tape(x * 0.9 + lp.low * 0.5, 1.9, 0.16), 2600, 0.7, sr)
      return lp2.low * e
    })
    return level(fade(w, sr, 0.014), 0.92)
  }

  // ------------------------------------------------------------------ chords
  /** FM organ stab, the kind that fell out of every rack in 1991. Slightly glassy, mostly wood. */
  const organ = (notes: number[], len: number, bright: number) => () => {
    const w = mono(sr, len + 0.5), out = [new Svf(), new Svf()]
    const l = pair(sr, len + 0.5)
    notes.forEach((m, n) => {
      const f = hz(m), o = [new Sine(rnd()), new Sine(rnd()), new Sine(rnd()), new Sine(rnd())], md = new Sine(rnd())
      const late = n * 0.0016, pan = (n / Math.max(1, notes.length - 1) - 0.5) * 0.7
      for (let i = 0; i < w.length; i++) {
        const t = i / sr - late
        if (t < 0) continue
        const e = env(t, 0.003, 0.15, 0.24, len, 0.09)
        const mod = md.next(f * 3.003, sr) * bright * 1.7 * Math.exp(-t * 20)
        const x = (o[0].next(f, sr, mod) + o[1].next(f * 2, sr) * 0.5 * Math.exp(-t * 4) + o[2].next(f * 3, sr) * 0.24 * Math.exp(-t * 12) + o[3].next(f * 0.5, sr) * 0.22) * e
        l[0][i] += x * (1 - pan * 0.6); l[1][i] += x * (1 + pan * 0.6)
      }
    })
    l.forEach((c, j) => each(c, (x, i) => { const t = i / sr; out[j].step(tape(x * 0.34, 1.7), 700 + bright * 3200 + 1600 * Math.exp(-t * 18), 0.8, sr); return out[j].low }))
    for (const c of l) fade(c, sr, 0.05)
    return level(l, 0.8)
  }
  /** Electric piano: tine, tone bar, and a pickup that leans into the loud notes. */
  const rhodes = (notes: number[], len: number, vel: number) => () => {
    const l = pair(sr, len + 0.7)
    notes.forEach((m, n) => {
      const f = hz(m), c = new Sine(), md = new Sine(), tn = new Sine(), sub = new Sine()
      const late = n * 0.007 * (0.5 + rnd()), pan = (n / Math.max(1, notes.length - 1) - 0.5) * 0.5
      const life = 1.5 * Math.pow(261 / f, 0.35)
      for (let i = 0; i < l[0].length; i++) {
        const t = i / sr - late
        if (t < 0) continue
        const e = env(t, 0.002, life, 0, len, 0.14)
        const x = c.next(f, sr, (0.5 + vel * 1.1) * Math.exp(-t * 5.5) * md.next(f, sr)) + tn.next(f * 14.02, sr) * 0.055 * vel * Math.exp(-t * 26) + sub.next(f * 0.5, sr) * 0.06
        const trem = Math.sin(TAU * 4.3 * (i / sr)) * 0.16
        l[0][i] += x * e * (1 - pan) * (1 + trem); l[1][i] += x * e * (1 + pan) * (1 - trem)
      }
    })
    for (const c of l) { each(c, (x) => tape(x * 0.42, 1.5, 0.2)); fade(c, sr, 0.06) }
    return level(l, 0.8)
  }
  /** Poly synth with a chorus on it: two saws and a pulse per finger. */
  const poly = (notes: number[], len: number, o: { a: number; d: number; s: number; r: number; cut: number; sweep: number; decay: number; q?: number; sub?: number }) => () => {
    const w = mono(sr, len + o.r * 5)
    notes.forEach((m) => {
      const f = hz(m), s1 = new Saw(), s2 = new Saw(), p = new Pulse(0.42), f1 = new Svf(), f2 = new Svf(), dt = 1 + (rnd() - 0.5) * 0.002
      for (let i = 0; i < w.length; i++) {
        const t = i / sr
        const e = env(t, o.a, o.d, o.s, len, o.r)
        const x = s1.next(f * dt * 0.9975, sr) + s2.next(f * dt * 1.0028, sr) + p.next(f * dt, sr) * 0.45
        const c = o.cut + o.sweep * (o.a > 0.1 ? Math.min(1, t / (len * 0.7)) : Math.exp(-t / o.decay)) + f * 0.6
        f1.step(x * 0.3, c, o.q ?? 0.8, sr); f2.step(f1.low, c * 1.3, 0.6, sr)
        w[i] += f2.low * e
      }
    })
    each(w, (x) => tape(x * 0.6, 1.4))
    const s = ensemble(w, sr, 0.0024, 0.5, 0.8)
    for (const c of s) { filter(c, sr, 'high', 150, 0.7); fade(c, sr, 0.06) }
    return level(s, 0.8)
  }
  /** String machine, bright and a bit cheap. */
  const strings = (notes: number[], len: number, bright: number) => () => {
    const w = mono(sr, len + 0.9)
    for (const m of notes) for (const oct of [0, 12]) {
      const f = hz(m + oct), a = new Saw(), b = new Saw()
      for (let i = 0; i < w.length; i++) { const t = i / sr; w[i] += (a.next(f * 0.9985, sr) + b.next(f * 1.0021, sr)) * env(t, 0.09, 1, 0.85, len, 0.2) * (oct ? 0.45 : 0.75) }
    }
    const lp = new Svf(), hp = new Svf(), res = new Svf()
    each(w, (x) => { lp.step(x * 0.2, 1500 + bright * 4200, 0.7, sr); hp.step(lp.low, 320, 0.7, sr); res.step(hp.high, 1900, 1, sr); return hp.high + res.band * 0.4 })
    const s = ensemble(w, sr, 0.0036, 0.62, 0.95)
    for (const c of s) fade(c, sr, 0.15)
    return level(s, 0.75)
  }
  /** Muted guitar chank: a comb of plucked strings with the heel of the hand on them. */
  const chank = (notes: number[], len: number, bright: number) => () => {
    const w = mono(sr, 0.36)
    notes.forEach((m, n) => {
      const N = Math.round(sr / hz(m)), d = new Float32Array(N), lp = new Pole()
      for (let i = 0; i < N; i++) d[i] = lp.step(noise(), 3800 + bright * 4000, sr)
      let p = 0, last = 0
      const start = Math.floor(n * 0.0022 * sr), g = Math.exp(-6.9 / (len * hz(m)))
      for (let i = start; i < w.length; i++) { const x = d[p]; const y = (x * 0.55 + last * 0.45) * g; last = x; d[p] = y; p = (p + 1) % N; w[i] += x }
    })
    filter(w, sr, 'high', 380, 0.7)
    const b = new Svf()
    each(w, (x) => { b.step(x, 1850, 1.3, sr); return tape(x * 0.5 + b.band * 0.5, 1.5) })
    fade(w, sr, 0.05)
    return level(inRoom(w, small, 1, 0.22), 0.75)
  }

  // ------------------------------------------------------------------ voices and leads
  /** Somebody who is only vowels. Harmonics weighted by a moving throat, with breath and a human wobble. */
  const vox = (m: number, len: number, from: keyof typeof VOWEL, to: keyof typeof VOWEL, o: { slide?: number; breath?: number } = {}) => () => {
    const f0 = hz(m), n = Math.min(40, Math.floor(9000 / f0)), w = mono(sr, len + 0.22), ph = Array.from({ length: n }, () => rnd())
    const amp = new Float32Array(n), A = VOWEL[from], B = VOWEL[to], bp = new Svf(), bp2 = new Svf()
    let p = 0, jit = 0, f = f0
    each(w, (_, i) => {
      const t = i / sr
      if (i % 64 === 0) {
        jit = jit * 0.96 + noise() * 0.0009
        const v = t > 0.16 ? Math.min(1, (t - 0.16) * 4) : 0
        f = f0 * Math.pow(2, ((o.slide ?? -1.6) * Math.exp(-t * 26)) / 12) * (1 + jit + 0.0068 * v * Math.sin(TAU * 5.3 * t))
        const k = Math.min(1, t / Math.max(0.08, len * 0.6)), kk = k * k * (3 - 2 * k)
        for (let h = 0; h < n; h++) {
          const x = f * (h + 1)
          let g = 0
          for (let r = 0; r < 3; r++) { const c = A[r][0] + (B[r][0] - A[r][0]) * kk, bw = A[r][1] + (B[r][1] - A[r][1]) * kk, s = A[r][2] + (B[r][2] - A[r][2]) * kk; g += s / (1 + Math.pow((x - c) / bw, 2)) }
          amp[h] = (g + 0.012) / Math.pow(h + 1, 0.35)
        }
      }
      p += f / sr
      let s = 0
      for (let h = 0; h < n; h++) if (f * (h + 1) < sr * 0.45) s += Math.sin(TAU * (p * (h + 1) + ph[h] * 0.18)) * amp[h]
      const br = noise() * (o.breath ?? 0.08)
      bp.step(br, 1500, 0.9, sr); bp2.step(br, 5200, 0.8, sr)
      return (s * 0.5 + (bp.band + bp2.band * 0.5) * (0.4 + 0.6 * Math.exp(-t * 18))) * env(t, 0.028, 0.6, 0.78, len, 0.05)
    })
    const c = ensemble(fade(w, sr, 0.04), sr, 0.0011, 0.8, 0.45)
    return level(c, 0.8)
  }
  /** Soft hollow lead: two operators and a breath of noise. Somewhere between a flute and a doorbell. */
  const flute = (m: number, len: number) => () => {
    const f = hz(m), w = mono(sr, len + 0.4), a = new Sine(), b = new Sine(), c = new Sine(), bp = new Svf()
    each(w, (_, i) => { const t = i / sr; const v = 1 + 0.004 * Math.sin(TAU * 5.1 * t) * Math.min(1, t * 3); bp.step(noise(), f * 2, 3, sr); return (a.next(f * v, sr, 0.9 * Math.exp(-t * 7) * b.next(f * 2 * v, sr)) + c.next(f * 3 * v, sr) * 0.1 + bp.band * 0.13) * env(t, 0.014, 0.35, 0.5, len, 0.09) })
    return level(ensemble(fade(w, sr, 0.05), sr, 0.0014, 0.7, 0.5), 0.75)
  }

  // ------------------------------------------------------------------ the notes each tune needs
  const make = (name: string, r: Recipe) => { k[name] = r }
  for (const m of [27, 29, 31, 32, 34, 36, 37, 39, 41, 44]) { make(`b1:${m}`, bass1(m, 0.24)); make(`b1l:${m}`, bass1(m, 0.62)) }
  for (const m of [31, 33, 35, 36, 38, 40, 42, 43, 45, 47, 48, 50, 52, 55]) make(`b2:${m}`, bass2(m, 0.2))
  for (const m of [30, 32, 33, 35, 37, 38, 40, 42]) { make(`b3:${m}`, bass3(m, 0.32)); make(`b3s:${m}`, bass3(m, 0.17)) }

  // Fm9  Dbmaj9  Bbm9  Cm7(11), voiced close and high so that the bass has the floor to itself
  const S1 = { f: [56, 60, 63, 67], d: [56, 60, 61, 65, 68], b: [56, 60, 61, 65], c: [55, 58, 63, 65] }
  for (const [n, v] of Object.entries(S1)) { make(`organ:${n}`, organ(v, 0.13, 0.35)); make(`organb:${n}`, organ(v, 0.17, 0.8)); make(`pad1:${n}`, poly(v, 2.03 * 2, { a: 0.7, d: 2, s: 0.9, r: 0.5, cut: 420, sweep: 900, decay: 1 })); make(`rh1:${n}`, rhodes(v.map((x) => x + 0), 1.6, 0.5)) }
  for (const m of [72, 75, 77, 79, 80, 84]) make(`tine:${m}`, rhodes([m], 0.7, 0.75))
  for (const m of [68, 70, 72, 75, 77]) { make(`ooh:${m}`, vox(m, 0.34, 'ooh', 'oh')); make(`oohl:${m}`, vox(m, 1.0, 'oh', 'ooh', { slide: -2.2 })) }

  // Am9  D9  Gmaj9  Cmaj7: round the houses
  const S2 = { a: [60, 64, 67, 71], d: [60, 64, 66, 69], g: [59, 62, 66, 69], c: [59, 64, 67, 71] }
  for (const [n, v] of Object.entries(S2)) { make(`str:${n}`, strings(v, 1.75, 0.5)); make(`strb:${n}`, strings([...v.slice(1), v[0] + 12], 1.75, 1)); make(`gtr:${n}`, chank(v.map((x) => x + 12), 0.2, 0.7)); make(`gtrm:${n}`, chank(v.map((x) => x + 12), 0.035, 0.3)); make(`stab2:${n}`, poly(v, 0.15, { a: 0.003, d: 0.12, s: 0.3, r: 0.05, cut: 600, sweep: 3000, decay: 0.07, q: 1.1 })) }
  for (const m of [71, 72, 74, 76, 78, 79, 81, 83, 84]) make(`fl:${m}`, flute(m, 0.24))

  // Dmaj9  C#m7  F#m9  E6sus: the good one
  const S3 = { d: [57, 61, 64, 66], c: [56, 59, 64, 68], f: [57, 61, 64, 68], e: [57, 59, 64, 66] }
  for (const [n, v] of Object.entries(S3)) {
    make(`warm:${n}`, poly(v, 0.34, { a: 0.006, d: 0.3, s: 0.55, r: 0.08, cut: 520, sweep: 1900, decay: 0.16 }))
    make(`warmb:${n}`, poly([...v, v[1] + 12], 0.4, { a: 0.004, d: 0.3, s: 0.6, r: 0.1, cut: 900, sweep: 3600, decay: 0.2 }))
    make(`pad3:${n}`, poly([v[0] - 12, ...v], 2.1, { a: 0.35, d: 2, s: 0.95, r: 0.35, cut: 600, sweep: 1500, decay: 1 }))
    make(`str3:${n}`, strings([v[1], v[2], v[3], v[1] + 12], 1.95, 0.8))
    make(`rh3:${n}`, rhodes(v, 1.5, 0.6))
  }
  for (const m of [69, 71, 73, 76, 78, 80, 81]) make(`br3:${m}`, poly([m], 0.24, { a: 0.02, d: 0.3, s: 0.6, r: 0.07, cut: 500, sweep: 2800, decay: 0.2, q: 1.2 }))
  // someone humming to themselves over the basin
  for (const m of [54, 56, 57, 59, 61, 62, 64, 66]) make(`hum:${m}`, vox(m, 0.34, 'mm', 'mm', { slide: -0.9, breath: 0.03 }))
  return k
}
