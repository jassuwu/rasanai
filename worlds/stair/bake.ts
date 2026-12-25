// Small struck and rubbed things, worked out sample by sample before anyone comes in.
// It runs in a worker (bake.worker.ts), so nothing here may touch the page or import what does.

/** The same dice as in @core/feel, which would bring all of three.js along. */
const r = (() => {
  let s = [...'stair-sound'].reduce((h, c) => Math.imul(h ^ c.charCodeAt(0), 16777619), 2166136261) >>> 0
  const next = () => {
    s = (s + 0x6d2b79f5) >>> 0
    let t = Math.imul(s ^ (s >>> 15), 1 | s)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
  return Object.assign(next, { range: (a: number, b: number) => a + (b - a) * next(), int: (a: number, b: number) => a + Math.floor(next() * (b - a + 1)) })
})()

/** What an AudioBuffer is made of, before there is one. */
export interface Raw { rate: number; channels: Float32Array<ArrayBuffer>[] }
let full = 48000
// Long, dull beds are worked out at a lower rate: nothing in them would use the rest.
let slow = 0
const SR = () => slow || full

/** [frequency, seconds to silence, level] */
export type Mode = [number, number, number]

/** Rings a bank of modes with whatever hits it. */
export function ring(hit: Float32Array, modes: Mode[], out: Float32Array, level = 1) {
  const sr = SR()
  for (const [f, t60, a] of modes) {
    if (f > sr * 0.45) continue
    const R = Math.exp(-6.91 / (t60 * sr))
    const w = (2 * Math.PI * f) / sr
    const c1 = 2 * R * Math.cos(w), c2 = -R * R
    // driven by the change in force: the push itself is not a sound
    const g = a * level
    let y1 = 0, y2 = 0, was = 0
    for (let i = 0; i < out.length; i++) {
      const x = i < hit.length ? hit[i] : 0
      const y = (x - was) * g + c1 * y1 + c2 * y2
      was = x
      y2 = y1; y1 = y
      out[i] += y
    }
  }
}
/** A soft body pressing for a few milliseconds: longer is duller. */
export function press(ms: number, rough = 0.1) {
  const n = Math.max(3, Math.round((ms / 1000) * SR()))
  const x = new Float32Array(n)
  let lp = 0
  for (let i = 0; i < n; i++) {
    const s = Math.sin((Math.PI * i) / n)
    lp += (r() * 2 - 1 - lp) * 0.35
    x[i] = (s * s + lp * rough * s) * (180 / n)
  }
  return x
}
/** Noise with an envelope and two one-pole filters. */
export function puff(out: Float32Array, at: number, attack: number, decay: number, lo: number, hi: number, level: number) {
  const sr = SR()
  const a = 1 - Math.exp((-2 * Math.PI * hi) / sr), b = 1 - Math.exp((-2 * Math.PI * lo) / sr)
  let l = 0, l2 = 0, h = 0
  const from = Math.round(at * sr)
  const n = Math.min(out.length - from, Math.round((attack + decay * 7) * sr))
  for (let i = 0; i < n; i++) {
    const t = i / sr
    l += (r() * 2 - 1 - l) * a
    l2 += (l - l2) * a
    h += (l2 - h) * b
    const e = t < attack ? t / attack : Math.exp(-(t - attack) / decay)
    out[from + i] += (l2 - h) * e * level
  }
}
export function bake(seconds: number, f: (out: Float32Array, channel: number) => void, channels = 1, peak = 0.9, rate = 0): Raw {
  slow = rate
  const n = Math.ceil(seconds * SR())
  const b = Array.from({ length: channels }, () => new Float32Array(n)), at = SR()
  let top = 1e-6
  for (let c = 0; c < channels; c++) {
    const d = b[c]
    f(d, c)
    for (let i = 0; i < n; i++) top = Math.max(top, Math.abs(d[i]))
  }
  for (let c = 0; c < channels; c++) {
    const d = b[c]
    const fade = Math.min(n, Math.round(0.02 * SR()))
    for (let i = 0; i < n; i++) d[i] *= (peak / top) * (i > n - fade && rate === 0 ? (n - i) / fade : 1)
  }
  slow = 0
  return { rate: at, channels: b }
}
const jit = (m: Mode[], k = 0.06): Mode[] => m.map(([f, t, a]) => [f * (1 + (r() - 0.5) * 2 * k), t * r.range(0.8, 1.2), a * r.range(0.7, 1.3)])
const late = (out: Float32Array, seconds: number) => out.subarray(Math.round(seconds * SR()))

const TREAD: Mode[] = [[62, 0.14, 0.5], [88, 0.18, 0.85], [124, 0.17, 1.1], [171, 0.15, 1.2], [232, 0.13, 1.1], [310, 0.11, 0.85], [405, 0.09, 0.62], [560, 0.065, 0.42], [790, 0.045, 0.26], [1180, 0.03, 0.13]]
const HOLLOW: Mode[] = [[52, 0.2, 0.9], [78, 0.2, 1.2], [112, 0.17, 1.1], [158, 0.14, 0.8], [214, 0.11, 0.5], [330, 0.08, 0.25]]
const PLANK: Mode[] = [[92, 0.18, 0.6], [138, 0.22, 1], [196, 0.21, 1.2], [268, 0.19, 1.1], [372, 0.15, 0.85], [518, 0.11, 0.6], [705, 0.08, 0.4], [1060, 0.05, 0.24], [1490, 0.035, 0.12]]
const SLAB: Mode[] = [[72, 0.05, 0.7], [110, 0.045, 0.8], [170, 0.035, 0.7], [262, 0.025, 0.5], [410, 0.018, 0.3]]

export type Floor = 'wood' | 'boards' | 'concrete' | 'wet' | 'carpet' | 'plank' | 'tile' | 'splash'

/** Adds a layer with a given share of the energy, so that a knock never buries the skin on top of it. */
function layer(o: Float32Array, share: number, f: (t: Float32Array) => void) {
  const t = new Float32Array(o.length)
  f(t)
  let e = 0
  for (const x of t) e += x * x
  const k = share / Math.sqrt(e + 1e-9)
  for (let i = 0; i < o.length; i++) o[i] += t[i] * k
}
/** One foot in a sock coming down. Ball first, then the heel, never the same twice. */
export function step(kind: Floor): Raw {
  return bake(0.62, (o) => {
    const gap = r.range(0.028, 0.055)
    const knock = (share: number, modes: Mode[], ball: [number, number], heel: [number, number], soft = 0.5, rough = 0.12) => layer(o, share, (t) => {
      ring(press(r.range(...ball), rough), jit(modes), t, soft)
      ring(press(r.range(...heel), rough), jit(modes), late(t, gap), 1)
    })
    if (kind === 'wood' || kind === 'boards') {
      knock(0.92, TREAD, [4.5, 6], [2.6, 3.8])
      layer(o, 0.3, (t) => { puff(t, 0, 0.003, 0.016, 300, 2200, 0.7); puff(t, gap, 0.0015, 0.009, 420, 3600, 1) })
      if (r() < 0.6) layer(o, 0.16, (t) => ring(press(1.1), jit([[510, 0.05, 0.4], [820, 0.04, 0.3], [1260, 0.03, 0.2]]), late(t, gap + r.range(0.018, 0.04))))
    } else if (kind === 'plank') {
      knock(0.92, PLANK, [3, 4.2], [1.8, 2.8], 0.5, 0.2)
      layer(o, 0.24, (t) => puff(t, 0, 0.002, 0.012, 400, 3600, 1))
      layer(o, 0.24, (t) => ring(press(0.9), jit([[620, 0.07, 0.4], [980, 0.06, 0.34], [1530, 0.04, 0.24]]), late(t, gap + r.range(0.03, 0.07))))
    } else if (kind === 'carpet') {
      knock(0.86, HOLLOW, [7, 9], [5, 7])
      layer(o, 0.46, (t) => { puff(t, 0, 0.008, 0.028, 200, 1100, 1); puff(t, gap, 0.005, 0.018, 260, 1700, 0.8) })
    } else if (kind === 'wet') {
      knock(0.42, SLAB, [2.4, 3], [1.8, 2.4])
      layer(o, 0.8, (t) => { puff(t, 0, 0.001, 0.007, 700, 5200, 1); puff(t, gap * 0.8, 0.0015, 0.011, 450, 3600, 0.9); puff(t, gap + 0.05, 0.025, 0.028, 1100, 4200, 0.3) })
      layer(o, 0.3, (t) => { for (let i = 0; i < 7; i++) drop(late(t, r.range(0.02, 0.24)), r.range(900, 2900), r.range(0.008, 0.02), r.range(0.1, 0.5)) })
    } else if (kind === 'splash') {
      knock(0.3, SLAB, [4, 5], [3, 4])
      layer(o, 0.95, (t) => water(t, 1))
    } else {
      const grit = kind === 'concrete'
      knock(grit ? 0.8 : 0.66, SLAB, [3.2, 4.4], [1.9, 2.7], grit ? 0.7 : 0.5)
      layer(o, grit ? 0.42 : 0.62, (t) => { puff(t, 0, 0.002, 0.011, 300, 2300, 0.8); puff(t, gap, 0.0012, 0.008, 420, grit ? 3200 : 4600, 1) })
      if (grit) layer(o, 0.22, (t) => { for (let i = 0; i < 18; i++) puff(t, r.range(0, 0.13), 0.0004, r.range(0.0008, 0.003), 1500, 7000, r.range(0.1, 1)) })
    }
  })
}
/** A knee into its trouser leg and a heel off the cloth. All of it is in the first hundredth of a second. */
export const lift = (): Raw => bake(0.2, (o) => {
  puff(o, 0, 0.0008, 0.013, 700, 5200, 1)
  puff(o, 0.009, 0.004, 0.026, 420, 2600, 0.8)
  layer(o, 0.35, (t) => ring(press(4, 0.3), jit([[118, 0.05, 0.6], [190, 0.045, 0.8], [330, 0.03, 0.5]]), t))
})
/** A drip: the pitch climbs as the bubble closes. */
function drop(o: Float32Array, f: number, t: number, level: number) {
  let ph = 0
  const n = Math.min(o.length, Math.round(t * 8 * SR()))
  for (let i = 0; i < n; i++) {
    const s = i / SR()
    ph += (2 * Math.PI * f * (1 + 0.5 * Math.min(1, s / (t * 4)))) / SR()
    o[i] += Math.sin(ph) * Math.exp(-s / t) * Math.min(1, i / 20) * level
  }
}

/** A foot going through a skin of water: the clap, the hole closing, and what falls back. */
function water(o: Float32Array, size: number) {
  puff(o, 0, 0.002, 0.012, 500, 5200, 7)
  puff(o, 0.012, 0.018, 0.05 * size, 300, 2100, 7 * size)
  puff(o, 0.05, 0.05, 0.06 * size, 800, 4600, 3 * size)
  const n = Math.round(22 * size)
  for (let i = 0; i < n; i++) { const at = 0.03 + r() ** 1.6 * 0.5 * size; if (at < o.length / SR() - 0.05) drop(late(o, at), r.range(380, 2400) / size, r.range(0.006, 0.022) * size, r.range(0.15, 0.9)) }
}

/** Everything a body weighs, arriving at once. `bone` is what you hear through your own skeleton. */
export function slam(kind: Floor, early: boolean): Raw {
  const wooden = kind !== 'concrete' && kind !== 'wet' && kind !== 'tile' && kind !== 'splash'
  return bake(1.5, (o) => {
    const base = kind === 'carpet' ? HOLLOW : wooden ? TREAD : SLAB
    const deep: Mode[] = early ? [[58, 0.16, 0.9], [84, 0.14, 0.8]] : [[38, 0.36, 1.5], [54, 0.34, 1.5], [76, 0.24, 1]]
    layer(o, early ? 0.42 : 0.8, (t) => ring(press(early ? 4 : 7, 0.25), jit(deep, 0.02), t))
    layer(o, early ? 0.8 : 0.72, (t) => ring(press(early ? 1.8 : 2.4, 0.3), jit(base.map(([f, t60, a]) => [f, t60 * 1.5, a])), t))
    if (wooden && kind !== 'carpet') layer(o, early ? 0.42 : 0.3, (t) => ring(press(1.1, 0.4), jit([[430, 0.16, 0.5], [640, 0.12, 0.42], [945, 0.09, 0.3], [1420, 0.05, 0.2]]), t))
    if (kind === 'splash') layer(o, 0.95, (t) => water(t, 1.8))
    layer(o, kind === 'carpet' ? 0.3 : 0.48, (t) => { puff(t, 0, 0.001, 0.012, 300, early ? 4600 : 3400, 1); puff(t, 0.012, 0.01, 0.06, 140, 900, 0.35) })
    // teeth and knee
    layer(o, early ? 0.14 : 0.07, (t) => ring(press(0.7, 0), [[1480, 0.011, 1], [2350, 0.008, 0.7], [3300, 0.005, 0.4]], t))
    // the second foot, catching up
    if (!early) layer(o, 0.36, (t) => ring(press(3), jit(base), late(t, r.range(0.17, 0.2))))
    // packed down, so that it lands as weight and not as a click
    let top = 0
    for (const x of o) top = Math.max(top, Math.abs(x))
    for (let i = 0; i < o.length; i++) o[i] = Math.tanh((o[i] / top) * 2.6)
  })
}
/** Loose things nearby answer a moment later: a drawer handle, keys in a bowl, a pane. */
export function rattle(kind: 'keys' | 'pipe' | 'rail' | 'glass'): Raw {
  return bake(1.1, (o) => {
    const sets: Record<string, [Mode[], number, number]> = {
      keys: [[[2310, 0.12, 0.6], [3480, 0.1, 0.8], [5120, 0.08, 0.7], [6930, 0.05, 0.4]], 9, 0.32],
      glass: [[[1870, 0.3, 0.8], [2960, 0.22, 0.6], [4410, 0.15, 0.4]], 5, 0.2],
      pipe: [[[182, 0.7, 0.9], [404, 0.6, 0.8], [731, 0.5, 0.6], [1153, 0.35, 0.45], [1840, 0.2, 0.3]], 3, 0.1],
      rail: [[[208, 0.12, 1], [346, 0.1, 0.9], [573, 0.07, 0.6], [905, 0.05, 0.35]], 7, 0.16],
    }
    const [modes, n, spread] = sets[kind]
    for (let i = 0; i < n; i++) ring(press(kind === 'pipe' ? 1.2 : kind === 'rail' ? 2.2 : 0.5, 0.2), jit(modes, 0.05), late(o, Math.pow(r(), 1.5) * spread), Math.exp(-i * 0.25) * r.range(0.4, 1))
  })
}
export const beat = (second: boolean) => bake(0.42, (o) => {
  ring(press(second ? 6 : 8, 0.05), second ? [[64, 0.1, 0.8], [92, 0.08, 0.8], [136, 0.06, 0.7], [205, 0.04, 0.4]] : [[46, 0.15, 1], [66, 0.13, 1], [99, 0.08, 0.8], [148, 0.05, 0.5], [220, 0.035, 0.25]], o, 1)
})
export const slap = () => bake(0.4, (o) => {
  layer(o, 0.75, (t) => { puff(t, 0, 0.0008, 0.007, 500, 4600, 1); puff(t, 0.006, 0.002, 0.02, 220, 1300, 0.6) })
  layer(o, 0.66, (t) => ring(press(2), jit([[230, 0.09, 1], [370, 0.07, 0.8], [590, 0.05, 0.5]]), t))
})
export const tick = (tock: boolean) => bake(0.5, (o) => {
  ring(press(0.6, 0.3), jit(tock ? [[430, 0.09, 1], [980, 0.05, 0.7], [1720, 0.03, 0.4], [2900, 0.02, 0.25]] : [[510, 0.08, 1], [1180, 0.05, 0.8], [2050, 0.03, 0.5], [3300, 0.02, 0.3]], 0.02), o, 1)
  ring(press(5), [[142, 0.16, 1], [203, 0.13, 0.6]], late(o, 0.004), 0.4)
})
export const bell = () => bake(9, (o, c) => {
  ring(press(1.6), [[211, 9, 0.9], [424, 7, 1], [507, 6, 0.6], [636, 5, 0.6], [851, 4, 0.5], [1130, 2.6, 0.3], [1490, 1.6, 0.2]].map(([f, t, a]) => [f + c * 0.4, t, a] as Mode), o, 1)
}, 2)
export const gulp = () => bake(0.3, (o) => {
  const n = Math.round(0.11 * SR())
  let ph = 0
  const f0 = r.range(150, 190)
  for (let i = 0; i < n; i++) { const k = i / n; ph += (2 * Math.PI * (f0 + 170 * k * k)) / SR(); o[i] += Math.sin(ph) * Math.sin(Math.PI * k) ** 1.5 * 0.8 }
  puff(o, 0.0, 0.006, 0.012, 200, 900, 0.6)
  drop(late(o, 0.085), 520, 0.016, 0.35)
})
/** Harmonics of the mains, wandering slightly: a fridge or an old tube light. */
export const hum = (base: number, parts: number[], seconds = 8, noise = 0) => bake(seconds, (o, c) => {
  const n = o.length
  for (let h = 0; h < parts.length; h++) {
    if (!parts[h]) continue
    // whole cycles only, so the loop has no seam
    const cycles = Math.round(base * (h + 1) * seconds) + (h % 3 === 1 ? c : 0)
    const ph = r() * 6.28, sway = r.int(1, 5), depth = r.range(0.1, 0.35), p2 = r() * 6.28
    for (let i = 0; i < n; i++) o[i] += Math.sin((2 * Math.PI * cycles * i) / n + ph) * parts[h] * (1 + depth * Math.sin((2 * Math.PI * sway * i) / n + p2))
  }
  if (noise) { let l = 0; for (let i = 0; i < n; i++) { l += (r() * 2 - 1 - l) * 0.2; const k = 0.5 + 0.5 * Math.sin((2 * Math.PI * Math.round(base * seconds) * i) / n); o[i] += l * noise * k * k * k * Math.min(1, i / 2000, (n - i) / 2000) } }
}, 2)
/** The next room's film, through a wall of curtain: slow strings on a tired optical track. */
export const score = () => bake(24, (o, c) => {
  const sr = SR(), n = o.length
  const chords = [[110, 164.8, 220, 261.6, 329.6], [98, 146.8, 220, 246.9, 293.7], [87.3, 130.8, 207.7, 261.6, 349.2], [82.4, 123.5, 196, 246.9, 311.1]]
  const each = n / 4
  chords.forEach((ch, k) => ch.forEach((f, v) => {
    for (const d of [-0.004, 0.0037]) {
      let ph = r() * 6.28
      const sway = r.range(4.6, 5.8)
      const from = Math.round(k * each - each * 0.18), m = Math.round(each * 1.36)
      for (let i = 0; i < m; i++) {
        const e = Math.sin((Math.PI * i) / m) ** 1.3
        ph += (2 * Math.PI * f * (1 + d + c * 0.0006) * (1 + 0.0042 * Math.sin((2 * Math.PI * sway * i) / sr + v))) / sr
        // a bowed string is nearly a saw; four partials are all that would come through anyway
        o[(from + i + n) % n] += (Math.sin(ph) + 0.45 * Math.sin(2 * ph) + 0.28 * Math.sin(3 * ph) + 0.14 * Math.sin(4 * ph)) * e * (v === 0 ? 0.9 : 0.5)
      }
    }
  }))
}, 2, 0.9, 11025)

export const FLOORS: Floor[] = ['wood', 'concrete', 'wet', 'carpet', 'plank', 'tile', 'splash']
/** All of it, one after the other: what the first stairs need comes first, up to `lift`. */
export function* everything(rate: number): Generator<[string, Raw]> {
  full = rate
  for (const f of FLOORS) { for (let i = 0; i < 6; i++) yield ['step ' + f, step(f)]; yield ['slam ' + f, slam(f, true)]; yield ['slam ' + f, slam(f, false)] }
  for (const k of ['keys', 'pipe', 'rail', 'glass'] as const) yield [k, rattle(k)]
  yield ['lub', beat(false)]; yield ['dub', beat(true)]; yield ['slap', slap()]; yield ['tick', tick(false)]; yield ['tock', tick(true)]; yield ['lift', lift()]
  yield ['bell', bell()]
  for (const k of ['gulp1', 'gulp2', 'gulp3']) yield [k, gulp()]
  yield ['fridge', hum(50, [0.5, 1, 0.35, 0.6, 0.12, 0.2, 0.06, 0.1], 8, 0.35)]
  yield ['tube', hum(100, [0.35, 0.8, 0.4, 0.55, 0.3, 0.42, 0.25, 0.3, 0.2, 0.24, 0.16, 0.2, 0.12, 0.14, 0.1, 0.1], 6, 1.6)]
  yield ['score', score()]
}
