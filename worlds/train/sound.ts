import { audio, type Voice } from '@core/audio'
import { clamp, random, smooth } from '@core/feel'
import { COACH, coachX, COACHES, LENGTH, LOCO, RAIL_Y, SPEED, TRACK_Z } from './plan.ts'

/** The train is made here, out of noise and ringing modes, and moved by the same numbers as the picture. The field under it is two recordings. */
const rate = audio.ctx.sampleRate
const TAU = Math.PI * 2
const C = 343
/** Everything the train makes, next to the field. A train is loud because the field was quiet, not because the speakers are. */
const IRON = 0.62, FIELD = 1.28

function make(seconds: number, fill: (d: Float32Array, n: number) => void, peak = 0.9) {
  const n = Math.floor(rate * seconds)
  const b = audio.ctx.createBuffer(1, n, rate)
  const d = b.getChannelData(0)
  fill(d, n)
  let m = 1e-6
  for (let i = 0; i < n; i++) m = Math.max(m, Math.abs(d[i]))
  for (let i = 0; i < n; i++) d[i] *= peak / m
  return b
}

/** Two-pole resonator, added into `out`. */
function ring(x: Float32Array, out: Float32Array, hz: number, q: number, gain: number) {
  const w = (TAU * hz) / rate, r = Math.exp(-w / (2 * q)), a = 2 * r * Math.cos(w), b = -r * r, g = (1 - r * r) * gain
  let y1 = 0, y2 = 0
  for (let i = 0; i < x.length; i++) { const y = g * x[i] + a * y1 + b * y2; y2 = y1; y1 = y; out[i] += y }
}
/** One-pole filters, in place. */
function low(d: Float32Array, hz: number) { const k = 1 - Math.exp((-TAU * hz) / rate); let y = 0; for (let i = 0; i < d.length; i++) { y += (d[i] - y) * k; d[i] = y } }
function high(d: Float32Array, hz: number) { const k = 1 - Math.exp((-TAU * hz) / rate); let y = 0; for (let i = 0; i < d.length; i++) { y += (d[i] - y) * k; d[i] -= y } }
/** Makes the end run into the beginning. */
function seamless(d: Float32Array, over = 0.35) { const n = Math.floor(rate * over), N = d.length - n; for (let i = 0; i < n; i++) { const k = i / n; d[i] = d[i] * Math.sqrt(k) + d[N + i] * Math.sqrt(1 - k) } return N }

function loop(seconds: number, fill: (d: Float32Array, n: number) => void) {
  const full = make(seconds + 0.35, fill)
  const d = full.getChannelData(0)
  const n = seamless(d)
  const b = audio.ctx.createBuffer(1, n, rate)
  b.getChannelData(0).set(d.subarray(0, n))
  return b
}

const r = random('sound')
const white = () => r() * 2 - 1

function clack(i: number) {
  // A wheel dropping a few millimetres onto the next rail: a crack, the rail ringing, and the ground.
  const f = 1 + (i % 5) * 0.022 - 0.04
  return make(0.55, (d, n) => {
    const hit = new Float32Array(n)
    for (let j = 0; j < rate * 0.004; j++) hit[j] = white() * Math.exp(-j / (rate * 0.0009))
    for (let j = 0; j < rate * 0.003; j++) hit[j + Math.floor(rate * 0.011)] += white() * 0.5 * Math.exp(-j / (rate * 0.0007))
    for (const [hz, q, g] of [[172, 9, 1.0], [297, 13, 1.1], [455, 14, 1.2], [718, 17, 1.3], [1130, 20, 1.2], [1690, 24, 0.9], [2540, 28, 0.6], [3860, 32, 0.32]]) ring(hit, d, hz * f * r.range(0.985, 1.015), q, g * r.range(0.7, 1.2))
    for (let j = 0; j < n; j++) { const t = j / rate; d[j] = d[j] * 3.4 + Math.sin(TAU * (58 * t + 14 * (1 - Math.exp(-t * 30)) / 30)) * Math.exp(-t * 19) * 0.03 + hit[j] * 0.09 }
  })
}

function horn(hz: number, seconds: number) {
  return make(seconds + 0.5, (d, n) => {
    let phase = 0, flutter = 0
    for (let i = 0; i < n; i++) {
      const t = i / rate
      const on = smooth(t, 0, 0.09) * smooth(t, seconds + 0.3, seconds)
      flutter += (white() - flutter) * 0.0011
      const f = hz * (1 - 0.045 * Math.exp(-t * 16) + flutter * 0.12) * (1 - smooth(t, seconds, seconds + 0.35) * 0.05)
      phase += f / rate
      let s = 0
      // A blown reed: strong low partials, a hump near 1.5 kHz, air around it.
      for (let h = 1; h < 15; h++) { const p = h * f; s += Math.sin(TAU * phase * h + h * 0.7) * (1 / Math.pow(h, 1.05)) * (1 + 1.6 * Math.exp(-(((p - 1450) / 520) ** 2))) }
      d[i] = (Math.tanh(s * 0.8) + white() * 0.05) * on * (0.94 + 0.06 * Math.sin(TAU * 23 * t))
    }
    low(d, 3600)
  })
}

function cricket(hz: number, pulses: number, gap: number, seconds: number) {
  return loop(seconds, (d, n) => {
    let t = r() * gap
    while (t < n / rate) {
      const loud = r.range(0.7, 1)
      for (let p = 0; p < pulses; p++) {
        const at = Math.floor((t + p * 0.0285) * rate), len = Math.floor(rate * 0.019)
        const f = hz * r.range(0.997, 1.003)
        for (let i = 0; i < len && at + i < n; i++) { const k = i / len; d[at + i] += Math.sin((TAU * f * (1 - 0.018 * k) * i) / rate) * Math.sin(Math.PI * k) ** 0.8 * loud * (0.7 + 0.3 * (p / pulses)) }
      }
      t += pulses * 0.0285 + gap * r.range(0.8, 1.35)
    }
  })
}

export async function sound() {
  audio.level('world', 0.56, 0.01)
  const breathe = () => new Promise<void>((ok) => setTimeout(ok))
  audio.room({ seconds: 2.1, damp: 0.72, level: 0.34, pre: 0.045, early: 0.12 })

  const clacks: AudioBuffer[] = []
  for (let i = 0; i < 9; i++) { clacks.push(clack(i)); if (i % 3 === 2) await breathe() }
  const rolling = loop(5.5, (d, n) => {
    const x = new Float32Array(n)
    let b = 0, g = 0
    for (let i = 0; i < n; i++) { b = (b + 0.02 * white()) / 1.02; g += (white() - g) * 0.0009; x[i] = (white() * 0.5 + b * 0.1) * (0.85 + g * 2.6) }
    // Steel on steel has a few loud places in it, not one.
    for (const [hz, q, k] of [[72, 1.1, 1.5], [230, 1.2, 1.55], [460, 1.3, 1.75], [840, 1.4, 1.6], [1480, 1.4, 0.85], [2600, 1.3, 0.34], [4300, 1.2, 0.1]]) ring(x, d, hz, q, k)
  })
  await breathe()
  const hiss = loop(4, (d, n) => { for (let i = 0; i < n; i++) d[i] = white(); high(d, 1500); low(d, 5200); low(d, 7600) })
  const engine = loop(4, (d, n) => {
    const air = new Float32Array(n)
    for (let i = 0; i < n; i++) air[i] = white()
    ring(air, d, 340, 1.4, 3); ring(air, d, 760, 2.2, 2.2); ring(air, d, 1500, 3, 0.8)
    let w = 0
    for (let i = 0; i < n; i++) {
      const t = i / rate
      w += (white() - w) * 0.0004
      let s = 0
      for (const [h, a] of [[1, 0.3], [2, 0.34], [3, 0.12], [4, 0.16], [6, 0.08], [8, 0.05]]) s += Math.sin(TAU * 100 * h * t + h) * a
      s += Math.sin(TAU * 652 * t + w * 26) * 0.09 + Math.sin(TAU * 1304 * t + w * 52) * 0.05 + Math.sin(TAU * 978 * t + w * 30) * 0.035
      d[i] = d[i] * 0.9 + s * 0.42
    }
  })
  await breathe()
  const singing = loop(7, (d, n) => {
    // The rail carries the train long before the air does: thin, high, with ticks running along it.
    const x = new Float32Array(n)
    for (let i = 0; i < n; i++) x[i] = white() * 0.05
    for (let k = 0; k < 120; k++) { const at = Math.floor(r() * (n - 900)), g = Math.pow(r(), 3) * 2.4; for (let i = 0; i < 90; i++) x[at + i] += white() * g * Math.exp(-i / 16) }
    for (const [hz, q, g] of [[1187, 130, 0.5], [1763, 160, 0.8], [2391, 210, 1], [3128, 240, 0.9], [4019, 260, 0.55], [5230, 280, 0.32], [6740, 300, 0.16]]) ring(x, d, hz, q, g)
    let g = 0
    for (let i = 0; i < n; i++) { g += (white() - g) * 0.00016; d[i] *= 0.6 + Math.abs(g) * 26 }
  })
  const low2 = horn(311, 2.3), high2 = horn(393, 2.3)
  await breathe()
  const pluck = [0, 1, 2, 3, 4].map((k) => make(2.6, (d, n) => {
    // Slack fence wire: a low twang with a tail of rattle.
    const len = Math.floor(rate / (58 + k * 15)), s = new Float32Array(len)
    for (let i = 0; i < len; i++) s[i] = white() * (i < len * 0.4 ? 1 : 0.2)
    let p = 0, y = 0
    for (let i = 0; i < n; i++) { const a = s[p], b = s[(p + 1) % len]; y = (a * 0.62 + b * 0.38) * 0.9962; s[p] = y; p = (p + 1) % len; d[i] = y }
    high(d, 90)
  }))
  const chirps = [cricket(4320, 3, 0.36, 5.3), cricket(4710, 4, 0.52, 6.1), cricket(3890, 2, 0.24, 4.7), cricket(5160, 7, 0.9, 7.3)]
  await breathe()
  const shimmer = loop(5, (d, n) => {
    const x = new Float32Array(n)
    for (let i = 0; i < n; i++) x[i] = white()
    ring(x, d, 6300, 14, 1); ring(x, d, 7350, 18, 0.7); ring(x, d, 8600, 16, 0.4)
    for (let i = 0; i < n; i++) { const t = i / rate; d[i] *= (0.55 + 0.45 * Math.sin(TAU * 47 * t) ** 2) * (0.75 + 0.25 * Math.sin((TAU * t) / 5)) }
  })
  const barbet = make(0.16, (d, n) => { for (let i = 0; i < n; i++) { const t = i / rate; d[i] = (Math.sin(TAU * 742 * t) + 0.12 * Math.sin(TAU * 1484 * t)) * Math.sin(Math.PI * Math.min(1, t / 0.13)) ** 1.4 * (t < 0.13 ? 1 : 0) } })
  const koel = make(0.62, (d, n) => { let ph = 0; for (let i = 0; i < n; i++) { const t = i / rate, k = t / 0.6; const f = t < 0.16 ? 940 + 200 * (t / 0.16) : 1130 + 420 * smooth(k, 0.27, 0.8); ph += f / rate; const g = t < 0.16 ? Math.sin(Math.PI * t / 0.16) * 0.55 : Math.sin(Math.PI * clamp((t - 0.17) / 0.42)) ** 0.7; d[i] = (Math.sin(TAU * ph) + 0.18 * Math.sin(TAU * ph * 2) + 0.05 * Math.sin(TAU * ph * 3)) * g } })

  // ---------- running voices ----------
  const line = { x: 0, y: RAIL_Y, z: TRACK_Z }
  const wind = audio.play('wind-grass', { loop: true, gain: 0, bus: 'world', lowpass: 2400, room: 0 })
  const evening = audio.play('night-crickets', { loop: true, gain: 0, bus: 'world', room: 0 })
  const reeds = audio.playBuffer(hiss, { loop: true, gain: 0, bus: 'world', room: 0, lowpass: 5200 })
  const rumble = audio.hiss({ kind: 'brown', gain: 0, bus: 'world', lowpass: 90, highpass: 32, room: 0 })
  const buffet = audio.hiss({ kind: 'brown', gain: 0, bus: 'world', lowpass: 420, highpass: 80, room: 0 })
  const wash = audio.hiss({ kind: 'pink', gain: 0, bus: 'world', lowpass: 2600, highpass: 240, room: 0.05 })
  const far = audio.hiss({ kind: 'brown', gain: 0, bus: 'world', lowpass: 380, highpass: 85, room: 0.3 })
  const rail = audio.playBuffer(singing, { loop: true, gain: 0, at: { x: -2.4, y: 0.5, z: -9.6 }, near: 9, bus: 'world', room: 0.1 })
  const motor = audio.playBuffer(engine, { loop: true, gain: 0, at: { ...line }, near: 9, bus: 'world', room: 0.12 })
  // Four carriage ends at a time carry the rolling; the nearest is always among them.
  const ends = Array.from({ length: COACHES + 1 }, (_, i) => (i === 0 ? -LOCO + 1 : i === COACHES ? coachX(COACHES - 1) - 7.3 : (coachX(i - 1) + coachX(i)) / 2))
  const wheels = Array.from({ length: 4 }, () => ({ body: audio.playBuffer(rolling, { loop: true, gain: 0, at: { ...line }, near: 7, bus: 'world', room: 0.05 }), edge: audio.playBuffer(hiss, { loop: true, gain: 0, at: { ...line }, near: 7, bus: 'world', room: 0 }) }))
  const insects = [
    { v: audio.playBuffer(chirps[0], { loop: true, gain: 0, at: { x: -2.6, y: 0.2, z: -2.2 }, near: 2, bus: 'world', room: 0.05 }), g: 0.3, back: 9 },
    { v: audio.playBuffer(chirps[1], { loop: true, gain: 0, at: { x: 5, y: 0.2, z: -3 }, near: 3, bus: 'world', room: 0.1 }), g: 0.25, back: 13.5 },
    { v: audio.playBuffer(chirps[2], { loop: true, gain: 0, at: { x: -9, y: 0.2, z: 4 }, near: 4, bus: 'world', room: 0.15 }), g: 0.24, back: 15 },
    { v: audio.playBuffer(chirps[3], { loop: true, gain: 0, at: { x: 7, y: 0.2, z: 7 }, near: 4, bus: 'world', room: 0.2 }), g: 0.22, back: 17.5 },
    { v: audio.playBuffer(shimmer, { loop: true, gain: 0, bus: 'world', room: 0 }), g: 0.022, back: 20 },
  ]
  const stems = audio.friction({ tone: [900, 5200], grain: 0.07, density: [14, 60], gain: 0.16, room: 0 })
  const cloth = audio.friction({ tone: [260, 1900], grain: 0.09, density: [10, 34], gain: 0.05, room: 0 })

  const axles: number[] = []
  for (const c of [-5, -LOCO + 5]) for (const a of [1.85, 0, -1.85]) axles.push(c + a)
  for (let i = 0; i < COACHES; i++) for (const b of [7.32, -7.32]) for (const a of [1.448, -1.448]) axles.push(coachX(i) + b + a)
  /** Places where one rail ends and the next begins. */
  const joints = [{ x: -1.6, g: 1 }, { x: -14.6, g: 0.34 }, { x: 11.4, g: 0.34 }]
  let before = NaN
  const played = new Set<string>()
  let trainNo = NaN
  let nextBird = 14, birdLeft = 0, birdIn = 0, birdKind = 0

  const doppler = (x: number) => { const d = Math.hypot(x, TRACK_Z); return C / (C + (SPEED * x) / d) }
  const loss = (d: number) => 20000 * Math.exp(-Math.max(0, d - 12) / 95) + 260
  const once = (key: string, f: () => void) => { if (!played.has(key)) { played.add(key); f() } }
  const blow = (x: number, gain: number, short: boolean, delay = 0) => {
    const d = Math.hypot(x, TRACK_Z), k = doppler(x)
    const o = { at: { x, y: 4, z: TRACK_Z }, near: 30, bus: 'world' as const, lowpass: clamp(9000 * Math.exp(-d / 170), 620, 9000), room: clamp(d / 420, 0.12, 1), gain, delay, rate: k }
    for (const b of [low2, high2]) audio.playBuffer(b, short ? { ...o, seconds: 0.55, offset: 0.02 } : o)
  }

  return {
    /** Two short ones, from the engine, to you. */
    answer(nose: number) { const k = clamp(Math.hypot(nose, TRACK_Z) / 160, 0.42, 1); blow(nose, 0.78 * k, true, 0); blow(nose + 10, 0.78 * k, true, 0.46) },
    pluck(i: number, x: number, hard: number) { audio.playBuffer(pluck[i], { gain: clamp(hard) * 0.5, at: { x, y: 1.1, z: -1.05 }, near: 1, spread: 0.02, room: 0.08 }) },
    /** Every frame, from the same numbers as the picture. */
    step(dt: number, s: { nose: number; since: number; after: number; number: number; gust: number; evening: number; hand: number; focus: number; grass: number; where: number }) {
      const { nose, since, after } = s
      if (s.number !== trainNo) { trainNo = s.number; played.clear() }
      const live = audio.live
      const tail = nose - LENGTH
      const nearest = clamp(0, tail, nose)
      const dist = Math.hypot(nearest, TRACK_Z)
      const here = nose > 0 && tail < 0
      const duck = 1 - s.focus * 0.42

      // --- the field
      wind.gain((0.12 + s.gust * 0.42) * FIELD * (here ? 0.6 : after > 0 ? 0.35 + 0.65 * smooth(after, 10, 30) : 1), 0.4)
      wind.lowpass(1100 + s.gust * 5200, 0.4)
      reeds.gain(0.004 + s.gust * 0.012 + (here ? 0.02 : after > 0 ? 0.07 * Math.exp(-after / 1.6) : 0), 0.15)
      const hush = smooth(since, -3.2, -7)
      evening.gain((0.1 + s.evening * 0.11) * FIELD * (after > 0 ? smooth(after, 11, 25) : hush), 0.8)
      for (const [i, x] of insects.entries()) {
        const back = after > 0 ? smooth(after, x.back, x.back + 5) : 0
        const night = i === 4 ? 1 + s.evening * 0.5 : 0.75 + s.evening * 0.3
        x.v.gain(x.g * FIELD * night * (after > 0 ? back : hush), 0.5)
      }

      // --- far away and coming, or going
      const away = Math.max(0, dist - 40)
      far.gain((since > -26 ? 0.5 : 0) * Math.exp(-away / 150) * (here ? 0.25 : 1), 0.4)
      far.lowpass(130 + 700 * Math.exp(-away / 120), 0.4)
      const sing = since < 0 ? smooth(since, -23, -1) ** 2.2 : after > 0 ? Math.exp(-after / 5.5) * 0.8 : 1
      rail.gain((since > -23 ? sing : 0) * (here ? 0.2 : 0.95), 0.2)
      rail.rate(since < 0 ? 1.0 : after > 0 ? 0.955 : 0.98, 1.2)

      // --- the engine
      const ex = nose - 9
      const ed = Math.hypot(ex, TRACK_Z)
      motor.move({ x: ex, y: 2.4, z: TRACK_Z })
      motor.rate(doppler(ex), 0.05)
      motor.gain(ed < 420 ? 0.85 * IRON * duck : 0, 0.08)
      motor.lowpass(loss(ed), 0.08)

      // --- the carriages
      let first = 0
      while (first < ends.length - 1 && ends[first + 1] + nose > 30) first++
      wheels.forEach((w, j) => {
        const i = Math.floor((first + 3 - j) / 4) * 4 + j
        const x = ends[Math.min(ends.length - 1, Math.max(0, i))] + nose
        const on = i >= 0 && i < ends.length && Math.abs(x) < 330 ? 1 : 0
        const d = Math.hypot(x, TRACK_Z)
        w.body.move({ x, y: RAIL_Y + 0.4, z: TRACK_Z }); w.edge.move({ x, y: RAIL_Y + 0.4, z: TRACK_Z })
        w.body.rate(doppler(x), 0.05)
        // What passes close is louder than distance alone says: the ear is in front of each pair of trucks in turn.
        w.body.gain(on * 1.2 * IRON * duck * Math.pow(10.6 / d, 1.3), 0.04)
        w.body.lowpass(loss(d), 0.08)
        w.edge.gain(on * 0.2 * IRON * duck * Math.exp(-Math.max(0, d - 10) / 24), 0.06)
      })
      const pass = here ? 1 : 0
      const swell = here ? 0.6 + 0.4 * Math.cos(((-nose - LOCO) / COACH.pitch) * TAU) : 0
      rumble.gain((pass * 0.2 + (since > -2.4 && since < 0 ? smooth(since, -2.4, 0) * 0.3 : 0)) * IRON, 0.12)
      buffet.gain((here ? 0.03 + swell * 0.09 : after > 0 ? 0.3 * Math.exp(-after / 1.1) : 0) * duck, 0.05)
      wash.gain((here ? 0.16 : after > 0 ? 0.3 * Math.exp(-after / 1.5) : 0) * IRON * duck, 0.09)
      wash.lowpass(here ? 2200 : after > 0 ? 260 + 3200 * Math.exp(-after / 1.0) : 300, 0.15)

      // --- each axle over each joint, on the moment it happens
      if (live && Number.isFinite(before) && nose > before && nose - before < 3 && nose > -40 && tail < 40) {
        const v = nose - before
        for (const a of axles) for (const j of joints) {
          const was = before + a, is = nose + a
          if (was < j.x && is >= j.x) audio.playBuffer(clacks[Math.floor(r() * clacks.length)], { at: { x: j.x, y: RAIL_Y, z: TRACK_Z + 0.8 }, near: 8.5, gain: j.g * r.range(0.95, 1.35) * (a > -LOCO ? 1.25 : 1) * IRON * 0.85 * duck, delay: (dt * (j.x - was)) / v, spread: 0.03, bus: 'world', room: 0.05 })
        }
      }
      before = nose

      if (live) {
        // Two long ones far off, for a crossing nobody here can see. Near by it only sounds for somebody who waves.
        if (since > -21.5 && since < -20) once('h1', () => blow(nose, 1.0, false))
        if (since > -17.8 && since < -17) once('h2', () => blow(nose, 1.0, false))
        if (after > 15.5 && after < 17) once('h5', () => blow(nose, 0.9, false))
        cloth.set(clamp(s.hand * 0.55), clamp(s.hand))
        stems.set(clamp(s.grass), clamp(s.grass * 1.4), s.where)
        // Birds wait longer than insects do.
        if (since < -9 || after > 19) {
          nextBird -= dt
          if (nextBird < 0) { nextBird = 16 + r() * 22; birdKind = s.evening < 1.2 && r.chance(0.55) ? 0 : 1; birdLeft = birdKind ? r.int(2, 4) : r.int(9, 17); birdIn = 0 }
          if (birdLeft > 0 && (birdIn -= dt) <= 0) {
            const dark = 1 - smooth(s.evening, 1.7, 2.6)
            if (birdKind) audio.playBuffer(koel, { gain: 0.16 * dark, rate: 0.94 + (4 - birdLeft) * 0.035, at: { x: -40, y: 8, z: -60 }, near: 30, room: 0.7, lowpass: 3000, bus: 'world' })
            else audio.playBuffer(barbet, { gain: 0.15 * dark, spread: 0.008, at: { x: 44, y: 9, z: -58 }, near: 30, room: 0.6, lowpass: 2200, bus: 'world' })
            birdLeft--
            birdIn = birdKind ? 1.25 : 0.62
          }
        } else birdLeft = 0
      }
    },
  }
}
export type Sound = Awaited<ReturnType<typeof sound>>
export type { Voice }
