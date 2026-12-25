/** A weekday, heard from the floor. Everything here is made from noise and struck resonances, and driven by the scene. */
import * as THREE from 'three/webgpu'
import { audio, type Voice } from '@core/audio'
import { clamp, damp, lerp, random, smooth } from '@core/feel'
import type { Stage } from '@core/stage'
import type { Sky } from './sky.ts'

const rate = () => audio.ctx.sampleRate
function make(seconds: number, f: (d: Float32Array, sr: number, c: number) => void, channels = 1) {
  const sr = rate()
  const b = audio.ctx.createBuffer(channels, Math.max(1, Math.floor(seconds * sr)), sr)
  for (let c = 0; c < channels; c++) f(b.getChannelData(c), sr, c)
  return b
}
function level(d: Float32Array, to = 0.8) { let m = 1e-6; for (const x of d) m = Math.max(m, Math.abs(x)); for (let i = 0; i < d.length; i++) d[i] *= to / m }

/** Adds one ringing partial, by recurrence: two multiplies a sample, so a whole piano is built while the title is up. */
function ring(d: Float32Array, sr: number, hz: number, phase: number, gain: number, decay: number, attack: number) {
  const w = (2 * Math.PI * hz) / sr, c = 2 * Math.cos(w), fall = Math.exp(-1 / (sr * decay)), rise = 1 / Math.max(1, attack * sr)
  let a = Math.sin(phase - w), b = Math.sin(phase - 2 * w), e = gain
  const n = Math.min(d.length, Math.ceil(sr * decay * 9))
  for (let i = 0; i < n; i++) { const y = c * a - b; b = a; a = y; d[i] += y * e * (i * rise < 1 ? i * rise : 1); e *= fall }
}

/** Something struck: a burst of noise ringing in a few modes. */
function knock(modes: [hz: number, decay: number, gain: number][], o: { seconds?: number; click?: number; soft?: number } = {}) {
  return make(o.seconds ?? 0.35, (d, sr) => {
    const soft = o.soft ?? 0.002
    for (const [hz, decay, gain] of modes) ring(d, sr, hz * (1 + (Math.random() - 0.5) * 0.03), Math.random() * 6, gain, decay, soft)
    let lp = 0
    for (let i = 0; i < d.length; i++) { const t = i / sr; lp += (Math.random() * 2 - 1 - lp) * 0.35; d[i] += lp * (o.click ?? 0.4) * Math.exp(-t / 0.006) * Math.min(1, t / (soft * 0.5)) }
    level(d)
  })
}

/** One key on an upright that has not been tuned since somebody's grandmother. */
function key(midi: number) {
  const f = 440 * Math.pow(2, (midi - 69) / 12) * (1 + (Math.sin(midi * 12.9) * 0.0032))
  return make(2.6, (d, sr) => {
    const stiff = 0.00042
    for (let n = 1; n <= 9; n++) for (const s of [-1, 1]) {
      const hz = n * f * Math.sqrt(1 + stiff * n * n) * (1 + s * 0.0009)
      if (hz > 5200) continue
      const a = Math.pow(n, -1.15) * (n === 7 ? 0.3 : 1), decay = 1.5 / (1 + n * 0.42) * Math.pow(220 / f, 0.35) * (s > 0 ? 1 : 0.55)
      ring(d, sr, hz, n * 1.7 + s, a, decay, 0.0035)
    }
    let lp = 0
    for (let i = 0; i < 2600; i++) { lp += (Math.random() * 2 - 1 - lp) * 0.10; d[i] += lp * 0.9 * Math.exp(-i / 420) }
    const end = d.length - 6000
    for (let i = end; i < d.length; i++) d[i] *= 1 - (i - end) / 6000
    level(d, 0.7)
  })
}

/** A purr is a train of soft thumps, faster on the way in, with a catch at each turn of the breath. */
function purrLoop(period: number) {
  return make(period, (d, sr) => {
    const rnd = random('purr')
    let t = 0
    const modes: [number, number, number][] = [[54, 0.018, 0.42], [102, 0.013, 0.75], [184, 0.009, 0.85], [320, 0.006, 0.7], [580, 0.0036, 0.42], [1150, 0.002, 0.2]]
    while (t < period) {
      const k = t / period
      const inward = k < 0.46
      const gap = smooth(Math.abs(k - 0.46), 0.0, 0.022) * smooth(Math.min(k, 1 - k), 0, 0.022)
      const env = (inward ? 0.78 : 1) * gap * (0.75 + 0.25 * Math.sin((inward ? k / 0.46 : (k - 0.46) / 0.54) * Math.PI))
      const start = Math.floor(t * sr)
      const power = env * rnd.range(0.82, 1.1)
      for (const [hz, decay, gain] of modes) {
        const w = (2 * Math.PI * hz * (inward ? 1.1 : 1) * rnd.range(0.97, 1.03)) / sr
        for (let i = 0; i < sr * 0.075; i++) { const j = (start + i) % d.length, s = i / sr; d[j] += Math.sin(w * i) * Math.exp(-s / decay) * gain * power * Math.min(1, s / 0.0022) }
      }
      let lp = 0
      for (let i = 0; i < sr * 0.022; i++) { lp += (rnd() * 2 - 1 - lp) * 0.16; d[(start + i) % d.length] += lp * power * 0.55 * Math.exp(-i / (sr * 0.006)) }
      t += 1 / ((inward ? 26.5 : 23.6) * rnd.range(0.985, 1.015))
    }
    level(d, 0.8)
  })
}

// Petzold's minuet, first strain, the way it sounds through two gardens: pitch, beats.
const RIGHT: [number, number][][] = [
  [[74, 1], [67, 0.5], [69, 0.5], [71, 0.5], [72, 0.5]], [[74, 1], [67, 1], [67, 1]], [[76, 1], [72, 0.5], [74, 0.5], [76, 0.5], [78, 0.5]], [[79, 1], [67, 1], [67, 1]],
  [[72, 1], [74, 0.5], [72, 0.5], [71, 0.5], [69, 0.5]], [[71, 1], [72, 0.5], [71, 0.5], [69, 0.5], [67, 0.5]], [[66, 1], [67, 0.5], [69, 0.5], [71, 0.5], [67, 0.5]], [[69, 3]],
]
const LEFT: [number, number][][] = [[[55, 2], [57, 1]], [[59, 3]], [[60, 3]], [[59, 3]], [[57, 3]], [[55, 3]], [[62, 1], [59, 1], [55, 1]], [[62, 1], [50, 1], [60, 1]]]

export interface Sounds {
  update(o: { dt: number; t: number; gust: number; shut: number; sun: number; heat: number; effort: number; stroke: number; content: number; handSpeed: number; onFloor: boolean; onCat: boolean; lying: boolean }): void
  land(what: 'knee' | 'hand' | 'head'): void
  hitch(k: number): void
  breath(out: boolean, depth: number): void
  tick(second: number): void
  sky(s: Sky): void
  /** Four soft feet, from here to there. Returns how long it takes. */
  steps(from: THREE.Vector3, to: THREE.Vector3): number
  settle(at: THREE.Vector3): void
  purr(at: THREE.Vector3, on: boolean): void
  hello(at: THREE.Vector3): void
  flick(at: THREE.Vector3): void
  /** The hour going by. */
  hour(seconds: number): void
  /** Everything between the dead of night and the morning, by the sun's height in degrees. */
  dawn(alt: number, hall: number): void
}

export function sounds(st: Stage): Sounds {
  const WINDOW = { x: 0.1, y: 1.3, z: -0.6 }, HALL = { x: 2.6, y: 0.9, z: 3.6 }, CLOCK = { x: 1.42, y: 1.88, z: 0.1 }
  audio.room({ seconds: 0.72, damp: 0.6, level: 0.95, early: 0.35 })
  // A quiet room, but not one you have to turn the volume up for.
  audio.level('world', 1.75, 0); audio.level('foley', 1.75, 0)
  const rnd = random(Math.floor(Math.random() * 1e6))
  const keys = new Map<number, AudioBuffer>()
  const ticks = [0, 1, 2, 3].map((i) => knock([[i % 2 ? 1750 : 2100, 0.006, 0.7], [i % 2 ? 3300 : 3900, 0.0035, 0.5], [610, 0.011, 0.35]], { seconds: 0.09, click: 0.5, soft: 0.0004 }))
  const pads = [0, 1, 2, 3].map(() => knock([[150, 0.018, 0.8], [290, 0.010, 0.4]], { seconds: 0.12, click: 0.5, soft: 0.003 }))
  const claws = [0, 1, 2, 3].map(() => knock([[3400, 0.003, 0.6], [5200, 0.002, 0.5], [1500, 0.004, 0.3]], { seconds: 0.05, click: 0.6, soft: 0.0003 }))
  const knee = knock([[66, 0.06, 0.8], [118, 0.045, 0.8], [226, 0.024, 0.5], [410, 0.012, 0.2]], { seconds: 0.45, click: 0.35, soft: 0.005 })
  const palm = knock([[128, 0.028, 0.8], [255, 0.016, 0.4], [640, 0.006, 0.2]], { seconds: 0.25, click: 0.7, soft: 0.003 })
  const skull = knock([[74, 0.06, 0.9], [143, 0.045, 0.7], [320, 0.02, 0.25]], { seconds: 0.4, click: 0.2, soft: 0.006 })
  // A board giving: stick and slip, a few dozen tiny releases on a falling pitch.
  const creak = (seed: number) => make(0.55, (d, sr) => {
    const r = random(seed)
    let t = 0.02
    while (t < 0.5) {
      const k = t / 0.5, f = lerp(420, 265, k) * r.range(0.96, 1.04), s0 = Math.floor(t * sr), g = Math.sin(k * Math.PI) * r.range(0.4, 1)
      for (let i = 0; i < sr * 0.02 && s0 + i < d.length; i++) d[s0 + i] += (Math.sin((2 * Math.PI * f * i) / sr) + 0.5 * Math.sin((2 * Math.PI * f * 2.7 * i) / sr)) * Math.exp(-i / (sr * 0.004)) * g
      t += 1 / (lerp(58, 34, k) * r.range(0.8, 1.25))
    }
    level(d, 0.6)
  })
  const creaks = [creak(3), creak(11), creak(29)]
  const purring = purrLoop(3.25)

  // --- things that never stop
  const air = audio.hiss({ kind: 'brown', gain: 0.05, lowpass: 420, bus: 'world', room: 0 })
  const leafHigh = audio.hiss({ kind: 'pink', gain: 0, highpass: 1700, lowpass: 7600, at: WINDOW, near: 1.4, bus: 'world', room: 0.12 })
  const leafLow = audio.hiss({ kind: 'pink', gain: 0, highpass: 420, lowpass: 1500, at: { x: -0.8, y: 1.6, z: -0.6 }, near: 1.4, bus: 'world', room: 0.12 })
  const fridgeTone = make(4, (d, sr) => {
    const parts: [number, number][] = [[50, 0.55], [100, 1], [150, 0.34], [200, 0.42], [250, 0.10], [300, 0.2], [400, 0.10], [600, 0.05]]
    for (const [hz, g] of parts) for (let i = 0; i < d.length; i++) d[i] += Math.sin((2 * Math.PI * hz * i) / sr + hz) * g * (1 + 0.12 * Math.sin((2 * Math.PI * (hz % 3 ? 0.5 : 0.75) * i) / sr + hz))
    level(d, 0.6)
  })
  const fridge = audio.playBuffer(fridgeTone, { loop: true, gain: 0.0, at: HALL, near: 1.1, bus: 'world', room: 0.45, lowpass: 640 })
  // The same machine, through the boards and the bones of the ear on them.
  const through = audio.playBuffer(fridgeTone, { loop: true, gain: 0.0, bus: 'world', room: 0, lowpass: 130, rate: 1 })
  const warmth = audio.hiss({ kind: 'pink', gain: 0, lowpass: 240, bus: 'foley', room: 0 })
  const blood = audio.hiss({ kind: 'brown', gain: 0, lowpass: 95, bus: 'foley', room: 0 })
  const rubFur = audio.friction({ tone: [850, 4300], density: [26, 110], grain: 0.075, gain: 0.20, kind: 'pink', room: 0.02 })
  const rubWood = audio.friction({ tone: [420, 2400], density: [30, 120], grain: 0.05, gain: 0.13, kind: 'pink', room: 0.06 })
  const cloth = audio.friction({ tone: [320, 2100], density: [16, 70], grain: 0.11, gain: 0.34, kind: 'pink', room: 0.04, q: 0.5 })
  let purr: Voice | null = null
  let purrLevel = 0, day = 1, warm = 0, fridgeOn = 1, fridgeTurn = 26, planeAt = 14, birdAt = 5, cricket: Voice | null = null, sunWas = 0, early = 0

  // --- the pianist
  let bar = 0, note = 0, due = 3, base = 0.62, again = 0
  for (const bars of [RIGHT, LEFT]) for (const b of bars) for (const [m] of b) for (const slip of bars === RIGHT ? [-1, 0, 1, 2] : [0]) if (!keys.has(m + slip)) keys.set(m + slip, key(m + slip))
  const play = (midi: number, soft: number) => {
    audio.playBuffer(keys.get(midi)!, { gain: 0.085 * soft, at: { x: -5.5, y: 1.4, z: -7 }, near: 5, bus: 'world', room: 0.7, lowpass: 1050 })
  }
  const practise = (t: number) => {
    if (t < due || day < 0.5 || early > 0.55) return
    const r = RIGHT[bar]
    let [pitch, beats] = r[note]
    const beat = base * (1 + (bar === 2 || bar === 6 ? 0.16 : 0) + rnd.range(-0.05, 0.07))
    const slip = rnd.chance(bar === 2 ? 0.13 : bar === 6 ? 0.16 : 0.035)
    if (note === 0) for (const [m, at] of LEFT[bar].reduce<[number, number][]>((a, [m, b], i, l) => { a.push([m, l.slice(0, i).reduce((s, x) => s + x[1], 0)]); void b; return a }, [])) if (at === 0) play(m, 0.75)
    const beatsIn = r.slice(0, note).reduce((s, x) => s + x[1], 0)
    for (let i = 1, sum = LEFT[bar][0][1]; i < LEFT[bar].length; sum += LEFT[bar][i][1], i++) if (sum === beatsIn) play(LEFT[bar][i][0], 0.7)
    play(slip ? pitch + rnd.pick([-1, 1, 2]) : pitch, rnd.range(0.7, 1) * (note === 0 ? 1.1 : 0.9))
    due = t + beats * beat
    if (slip) {
      // stops, finds it, and either carries on or goes back to where it was still good
      if (rnd.chance(0.55)) { due = t + rnd.range(0.5, 1.0); return }
      due = t + rnd.range(0.9, 1.9); note = 0; return
    }
    note++
    if (note >= r.length) {
      note = 0
      if (bar === 6 && again < 2 && rnd.chance(0.5)) { again++; due += rnd.range(0.3, 0.9); return }
      bar++; again = 0
      if (bar >= RIGHT.length) { bar = rnd.chance(0.3) ? 4 : 0; due = t + rnd.range(5, 15); base = rnd.range(0.55, 0.70) } else if (rnd.chance(0.12)) due += rnd.range(0.25, 0.7)
    }
  }

  const puff = (o: { kind: 'pink' | 'white' | 'brown'; at?: { x: number; y: number; z: number }; near?: number; low: number; high: number; gain: number; attack: number; hold: number; release: number; room?: number; bus?: 'world' | 'foley' }) => {
    const v = audio.hiss({ kind: o.kind, gain: 0, lowpass: o.low, highpass: o.high, at: o.at, near: o.near, room: o.room ?? 0.05, bus: o.bus ?? 'foley' })
    v.gain(o.gain, o.attack * 1.6)
    const end = st.time + o.attack + o.hold
    const off = st.tick(() => { if (st.time >= end) { off(); v.stop(o.release) } })
    return v
  }
  const phrase = () => {
    const n = rnd.int(2, 5), f = rnd.range(2900, 4300)
    return make(0.16 * n + 0.1, (d, sr) => {
      for (let k = 0; k < n; k++) {
        let ph = 0
        const s0 = Math.floor(k * 0.15 * sr), l = Math.floor(sr * rnd.range(0.05, 0.08)), up = rnd.range(0.75, 1.3)
        for (let i = 0; i < l; i++) { const q = i / l; ph += (2 * Math.PI * f * lerp(1, up, q * q) * (1 + 0.025 * Math.sin(q * 55))) / sr; d[s0 + i] = Math.sin(ph) * Math.sin(q * Math.PI) ** 2 * (1 - k * 0.09) }
      }
      level(d, 0.5)
    })
  }
  const sing = (b: AudioBuffer, gain: number, x: number) => { audio.playBuffer(b, { gain, at: { x, y: 4, z: -7 }, near: 5, bus: 'world', room: 0.5, lowpass: 4600 }) }
  const chirp = () => sing(phrase(), 0.035, rnd.range(-5, 5))
  // One wakes up, and then another. By the sun's height, as in any garden.
  const WAKING = [-8.6, -6.4, -5, -4.1, -3.3, -2.6, -1.9, -1.2, -0.6, 0.1, 0.9, 1.8, 2.8, 4, 5.4, 7, 9, 11.5, 14.5, 18, 22]
  const choir = Array.from({ length: 7 }, phrase)
  const toggle = knock([[1850, 0.004, 0.6], [820, 0.009, 0.6], [310, 0.016, 0.4]], { seconds: 0.12, click: 0.6, soft: 0.0006 })
  let up = 0, sang = 0, lampOn = 1

  return {
    update({ dt, t, gust, shut, sun, heat, effort, stroke, content, handSpeed, onFloor, onCat, lying }) {
      const g = gust * gust
      leafHigh.gain(0.015 + g * 0.21, 0.12); leafHigh.lowpass(3600 + gust * 5200, 0.2)
      leafLow.gain(0.010 + g * 0.10, 0.2)
      if (t > fridgeTurn) {
        fridgeOn = fridgeOn ? 0 : 1
        fridgeTurn = t + (fridgeOn ? rnd.range(38, 60) : rnd.range(24, 42))
        if (!fridgeOn) audio.playBuffer(knee, { gain: 0.12, at: HALL, near: 1.2, bus: 'world', room: 0.6, lowpass: 380, rate: 1.3 })
      }
      fridge.gain(fridgeOn * 0.075, fridgeOn ? 1.2 : 0.35)
      through.gain(fridgeOn * (lying ? 0.05 : 0), fridgeOn ? 1.2 : 0.35)
      practise(t)
      if (t > planeAt && day > 0.3) {
        planeAt = t + rnd.range(80, 140)
        const v = audio.hiss({ kind: 'brown', gain: 0, lowpass: 520, highpass: 90, bus: 'world', room: 0.3, pan: rnd.range(-0.5, 0.5), rate: 1.12 })
        v.gain(0.13, 11); v.rate(0.9, 26)
        const end = t + 13
        const off = st.tick((_, now) => { if (now > end) { off(); v.stop(15) } })
      }
      if (t > birdAt && day > 0.6) { chirp(); birdAt = t + (rnd.chance(0.4 + early * 0.25) ? rnd.range(0.5, 1.4) : rnd.range(4, 13) * (1 - early * 0.6)) }

      // Behind closed eyes the room steps back and goes round at the edges.
      const inwards = smooth(shut, 0.4, 1)
      audio.muffle('world', inwards * (0.36 + heat * 0.14), 0.35)
      const rise = Math.max(0, (sun - sunWas) / Math.max(dt, 1e-3)); sunWas = sun
      warm = damp(warm, sun * (0.35 + inwards * 0.65) + Math.min(0.5, rise * 0.25) * inwards, rise > 0.02 ? 6 : 1.3, dt)
      warmth.gain(warm * 0.075 * (0.4 + inwards), 0.1); warmth.lowpass(170 + warm * 520 - heat * 130, 0.15)
      blood.gain(inwards * (0.045 + heat * 0.085), 0.4)
      fridge.rate(1 - heat * inwards * 0.035, 1.5); through.rate(1 - heat * inwards * 0.035, 1.5)

      cloth.set(clamp(effort * 0.9), clamp(effort * 1.2))
      rubFur.set(onCat ? clamp(handSpeed * 1.7) : 0, onCat ? 0.6 : 0)
      rubWood.set(onFloor && !onCat ? clamp(handSpeed * 1.1) : 0, onFloor ? 0.45 : 0)
      if (purr) {
        purrLevel = damp(purrLevel, 0.34 + content * 0.22 + stroke * 0.20, stroke > 0.1 ? 1.4 : 0.35, dt)
        purr.gain(purrLevel * 0.95, 0.1); purr.rate(1 - content * 0.04 + stroke * 0.03, 0.5); purr.lowpass(760 + purrLevel * 1300 - inwards * 180, 0.2)
      }
    },
    sky(s) {
      const was = day
      early = s.source === 'sun' ? 1 - smooth(s.hour, 7.5, 11) : 0
      day = s.source === 'sun' ? 1 : s.sunAlt > -8 ? 0.35 : 0
      if (day < 0.4 && !cricket) {
        const b = make(2.4, (d, sr, c) => {
          for (let i = 0; i < d.length; i++) { const x = i / sr, trill = (x * (c ? 1.25 : 1.6667)) % 1; const p = trill < 0.42 ? Math.max(0, Math.sin(2 * Math.PI * (c ? 31.25 : 33.3333) * x)) ** 2 : 0; d[i] = Math.sin(2 * Math.PI * (c ? 4125 : 4350) * x) * p * 0.4 }
        }, 2)
        cricket = audio.playBuffer(b, { loop: true, gain: 0, bus: 'world', room: 0.3, lowpass: 5200 })
        cricket.gain(0.012, 4)
      } else if (day > 0.6 && cricket) { cricket.stop(3); cricket = null }
      if (was !== day && day > 0.6) due = st.time + 4
    },
    dawn(alt, hall) {
      cricket?.gain(0.012 * (1 - smooth(alt, -12, -7)), 0.2)
      if (alt > WAKING[up] && st.time > sang + 0.1) {
        sing(choir[(up * 3) % choir.length], lerp(0.036, 0.07, Math.min(1, up / 8)), [-3.5, 4, -1, 2.5, -5, 0.8, 5][up % 7])
        sang = st.time
        up++
      }
      if (!hall && lampOn) audio.playBuffer(toggle, { gain: 0.16, at: HALL, near: 1.2, bus: 'world', room: 0.6, lowpass: 3200 })
      lampOn = hall
    },
    land(what) {
      if (what === 'knee') { audio.playBuffer(knee, { gain: 0.34, room: 0.3, rate: rnd.range(0.94, 1.1) }); if (rnd.chance(0.75)) audio.playBuffer(rnd.pick(creaks), { gain: 0.10, room: 0.3, delay: 0.05, rate: rnd.range(0.85, 1.1) }) }
      if (what === 'hand') audio.playBuffer(palm, { gain: 0.42, room: 0.25, pan: 0.3 })
      if (what === 'head') audio.playBuffer(skull, { gain: 0.36, room: 0.04, pan: -0.15 })
      puff({ kind: 'pink', low: 2600, high: 260, gain: 0.12, attack: 0.05, hold: 0.12, release: 0.35 })
    },
    hitch(k) {
      puff({ kind: 'pink', low: 1900, high: 180, gain: 0.05 + k * 0.05, attack: 0.09, hold: 0.12, release: 0.3 })
      if (rnd.chance(0.3)) audio.playBuffer(rnd.pick(creaks), { gain: 0.05 + k * 0.05, room: 0.2, rate: rnd.range(0.8, 1.2) })
      audio.playBuffer(rnd.pick(pads), { gain: 0.10 * k, room: 0.1, rate: 0.7 })
    },
    breath(out, depth) {
      if (out) puff({ kind: 'pink', low: 780, high: 190, gain: 0.042 * depth, attack: 0.5, hold: 0.3, release: 1.5, room: 0.02 })
      else puff({ kind: 'pink', low: 2100, high: 620, gain: 0.021 * depth, attack: 0.7, hold: 0.35, release: 0.7, room: 0.02 })
    },
    tick(second) { audio.playBuffer(ticks[(second % 2) + (rnd.chance(0.5) ? 2 : 0)], { gain: second % 2 ? 0.30 : 0.38, at: CLOCK, near: 1.2, bus: 'world', room: 0.35, spread: 0.01 }) },
    steps(from, to) {
      const far = from.distanceTo(to), n = Math.max(4, Math.round(far / 0.115)), pace = 0.185
      for (let i = 0; i < n; i++) {
        const k = i / (n - 1), at = { x: lerp(from.x, to.x, k), y: 0.01, z: lerp(from.z, to.z, k) }
        const when = i * pace + (i % 2 ? 0.03 : 0) + rnd.range(-0.012, 0.012) + (k > 0.8 ? (k - 0.8) * 1.6 : 0)
        audio.playBuffer(rnd.pick(pads), { gain: 0.12, at, near: 0.5, room: 0.15, delay: Math.max(0, when), rate: rnd.range(1.1, 1.5) })
        if (rnd.chance(0.75)) audio.playBuffer(rnd.pick(claws), { gain: 0.05, at, near: 0.5, room: 0.18, delay: Math.max(0, when + 0.012), rate: rnd.range(0.85, 1.2) })
      }
      return n * pace + 0.4
    },
    settle(at) {
      audio.playBuffer(knee, { gain: 0.22, at, near: 0.5, rate: 1.7, room: 0.1 })
      puff({ kind: 'pink', at, near: 0.5, low: 2400, high: 400, gain: 0.10, attack: 0.12, hold: 0.25, release: 0.6 })
    },
    hello(at) {
      // Not a miaow. The little closed-mouth roll they do on the way in.
      const b = make(0.42, (d, sr) => {
        let ph = 0
        for (let i = 0; i < d.length; i++) {
          const q = i / d.length, f = lerp(330, 560, Math.pow(q, 0.8)) * (1 + 0.035 * Math.sin(2 * Math.PI * 24 * (i / sr)))
          ph += (2 * Math.PI * f) / sr
          const roll2 = 0.55 + 0.45 * Math.sin(2 * Math.PI * 24 * (i / sr))
          let s = 0; for (let n = 1; n < 9; n++) s += Math.sin(ph * n) * Math.exp(-(((n * f - 900) / 620) ** 2)) * 0.8 + (n === 1 ? Math.sin(ph) * 0.5 : 0)
          d[i] = s * lerp(roll2, 1, q * 0.7) * Math.min(1, q * 14) * Math.pow(1 - q, 0.7)
        }
        level(d, 0.5)
      })
      audio.playBuffer(b, { gain: 0.10, at, near: 0.6, room: 0.35, lowpass: 2300 })
    },
    flick(at) { for (let i = 0; i < 2; i++) puff({ kind: 'pink', at, near: 0.3, low: 5200, high: 1400, gain: 0.035, attack: 0.008, hold: 0.01, release: 0.05 }) },
    purr(at, on) {
      if (on && !purr) { purr = audio.playBuffer(purring, { loop: true, gain: 0, at, near: 0.42, bus: 'foley', room: 0.05, lowpass: 700, offset: 0 }); purrLevel = 0 }
      else if (on) purr!.move(at)
      else if (purr) { purr.stop(1.5); purr = null }
    },
    hour(seconds) {
      // Time running under the lids: the leaves rush, a day goes past far away.
      const v = audio.hiss({ kind: 'pink', gain: 0, lowpass: 900, highpass: 240, bus: 'foley', room: 0.2, rate: 0.6 })
      v.gain(0.05, seconds * 0.5); v.rate(0.95, seconds)
      const end = st.time + seconds * 0.7
      const off = st.tick(() => { if (st.time > end) { off(); v.stop(seconds * 0.4) } })
    },
  }
}
