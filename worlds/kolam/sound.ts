// A lane before six in the morning. Near things dry, far things dull. The flour's whisper is driven by the same number
// that lets the flour go.
import { audio } from '@core/audio'
import { clamp, damp, drift, random, smooth } from '@core/feel'
import type { Vector3 } from 'three/webgpu'

export interface Sound {
  start(): void
  update(dt: number, t: number, o: { flow: number; speed: number; pan: number; hour: number; still: number; crows: Vector3[]; ants: number }): void
  bell(gain?: number, delay?: number): void
  /** one grain lifted, heard only because everything else is quiet */
  grain(): void
  /** fingertips taking a fresh pinch */
  pinch(): void
  /** a loop has closed: somebody indoors, up early, answers it with one string */
  pluck(count: number, gain: number): void
  /** the last loop: three strings, let ring */
  strum(): void
  /** a bucket of water over the ground, and the broom behind it */
  wash(): void
  /** the side of a hand over dry flour on wet ground */
  brush(): void
}

const CROWS = [3, 4, 6, 7, 8].map((n) => `/worlds/kolam/audio/crow-${n}.ogg`)
// Bhupalam, the raga of the hour before sunrise: semitones over the tonic, one note for each loop, never the same way up twice
const TUNE = [0, 3, 7, 8, 7, 3, 1, 0, 7, 8, 12, 8, 7, 8, 7, 3, 1, 3, 0, 1, 3, 7, 12, 13, 12, 8, 7, 3, 7, 1, 0]
const TONIC = 146.8
const HUM = [1, 2.0, 2.4, 3.01, 4.17, 5.43, 6.8]
const HUM_G = [1, 0.62, 0.5, 0.34, 0.2, 0.12, 0.06]
const HUM_T = [7.5, 5.6, 4.6, 3.4, 2.2, 1.3, 0.8]

export function makeSound(): Sound {
  const { ctx } = audio
  const rnd = random('lane' + Math.floor(Math.random() * 1e6))
  let whisper: { level: GainNode; tone: BiquadFilterNode; body: GainNode } | null = null
  let bed: ReturnType<typeof audio.hiss> | null = null, air: ReturnType<typeof audio.hiss> | null = null
  let birds: ReturnType<typeof audio.play> | null = null, crickets: ReturnType<typeof audio.play> | null = null
  let tick = 9, sweep = 3, caw = 2.5, ring = 9, flow = 0, quiet = 0

  /** Powder: thousands of grains, each a click too small to hear alone. */
  const powder = () => {
    const n = ctx.sampleRate * 4, b = ctx.createBuffer(2, n, ctx.sampleRate)
    for (let c = 0; c < 2; c++) {
      const d = b.getChannelData(c)
      for (let k = 0; k < 15000; k++) {
        const at = Math.floor(Math.random() * (n - 90)), g = 0.12 + Math.random() ** 5 * 0.9, f = 0.45 + Math.random() * 1.6, len = 14 + Math.random() * 40
        for (let i = 0; i < len; i++) d[at + i] += Math.sin(i * f) * Math.exp(-i / (len * 0.24)) * g * (Math.random() * 0.6 + 0.4)
      }
    }
    return b
  }

  const thump = (o: { f: number; q: number; gain: number; len: number; attack?: number; pan?: number; at?: { x: number; y: number; z: number }; low?: number; room?: number; sweepTo?: number; delay?: number }) => {
    const t = ctx.currentTime + (o.delay ?? 0)
    const src = ctx.createBufferSource(); src.buffer = audio.noise('pink')
    const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.setValueAtTime(o.f, t); f.Q.value = o.q
    if (o.sweepTo) f.frequency.exponentialRampToValueAtTime(o.sweepTo, t + o.len)
    const g = ctx.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(o.gain, t + (o.attack ?? 0.01)); g.gain.setTargetAtTime(0, t + (o.attack ?? 0.01), o.len / 3)
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = o.low ?? 9000
    const p = ctx.createStereoPanner(); p.pan.value = o.pan ?? 0
    src.connect(f).connect(g).connect(lp).connect(p).connect(audio.buses.world.input)
    const wet = ctx.createGain(); wet.gain.value = o.room ?? 0.2; p.connect(wet).connect(audio.wet)
    src.start(t, Math.random() * 4, o.len * 3 + 0.1)
    src.onended = () => { p.disconnect(); wet.disconnect() }
  }

  /** A coconut broom next door: the ribs land, drag, and flick. */
  const broomStroke = (gain: number, delay: number, back: boolean) => {
    const pan = -0.72 + rnd() * 0.06, long = 0.26 + rnd() * 0.12
    thump({ f: back ? 1700 : 1250, sweepTo: back ? 2500 : 2900, q: 0.8, gain: gain * 0.5, len: long, attack: long * 0.4, pan, low: 3400, room: 0.5, delay })
    thump({ f: 3600, sweepTo: 2600, q: 1.6, gain: gain * 0.16, len: long * 0.8, attack: long * 0.55, pan, low: 4600, room: 0.4, delay: delay + 0.03 })
  }

  /** House crows, recorded one morning in Colombo. Harsh near, only a scratch when far. */
  const crow = (where: Vector3 | null, gain: number) => {
    const n = CROWS[Math.floor(rnd() * CROWS.length)]
    const at = where ?? { x: (rnd() - 0.5) * 50, y: 9, z: -18 - rnd() * 30 }
    audio.play(n, { at, near: where ? 5 : 12, gain, spread: 0.07, lowpass: where ? 7000 : 2600, room: where ? 0.3 : 0.7, bus: 'world' })
  }

  /** A wire over a jackwood bowl, plucked: noise going round and round in a loop as long as the note, losing its top as it goes. */
  const strings = new Map<number, AudioBuffer>()
  const wire = (semi: number) => {
    let b = strings.get(semi)
    if (b) return b
    const sr = ctx.sampleRate, f = TONIC * 2 ** (semi / 12), n = Math.floor(sr * 3.6), loop = sr / f, N = Math.floor(loop - 0.5), part = loop - 0.5 - N
    b = ctx.createBuffer(1, n, sr)
    const d = b.getChannelData(0), line = new Float32Array(N), pick = Math.floor(N * 0.14)
    let soft = 0
    for (let i = 0; i < N; i++) { soft += (Math.random() * 2 - 1 - soft) * 0.42; line[i] = soft }
    for (let i = N - 1; i >= pick; i--) line[i] -= line[i - pick] * 0.92
    const lose = Math.pow(0.001, 1 / (f * 4.2))
    let last = 0, at = 0, was = 0
    for (let i = 0; i < n; i++) {
      const v = line[at], tuned = v + (was - v) * part
      was = v
      line[at] = (tuned * 0.62 + last * 0.38) * lose
      last = tuned
      // the bridge is nearly flat, so a loud string grazes it and buzzes a little
      d[i] = Math.tanh(v * 1.8) * 0.7 * Math.min(1, i / 60) * Math.min(1, (n - i) / 4000)
      at = (at + 1) % N
    }
    strings.set(semi, b)
    return b
  }
  const string = (semi: number, gain: number, delay = 0, slide = 0) => {
    const t = ctx.currentTime + 0.01 + delay
    const src = ctx.createBufferSource(); src.buffer = wire(semi)
    // the finger is already on the way when the string is struck
    src.playbackRate.setValueAtTime(2 ** (slide / 12), t); src.playbackRate.setTargetAtTime(1, t + 0.05, 0.045)
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 2100; lp.Q.value = 0.4
    const g = ctx.createGain(); g.gain.value = gain
    const p = ctx.createStereoPanner(); p.pan.value = -0.42
    src.connect(lp).connect(g).connect(p).connect(audio.buses.world.input)
    const wet = ctx.createGain(); wet.gain.value = 0.95; p.connect(wet).connect(audio.wet)
    src.start(t)
    src.onended = () => { p.disconnect(); wet.disconnect() }
  }

  const s: Sound = {
    start() {
      for (const semi of new Set(TUNE)) wire(semi)
      audio.room({ seconds: 1.7, damp: 0.72, pre: 0.035, early: 0.22, level: 0.5 })
      audio.load(...CROWS).catch(() => {})
      // the street itself, when the library has it: birds and far traffic by day, crickets by night
      if (audio.has('morning-birds-street')) birds = audio.play('morning-birds-street', { loop: true, gain: 0, bus: 'world', room: 0 })
      if (audio.has('night-crickets')) crickets = audio.play('night-crickets', { loop: true, gain: 0, bus: 'world', room: 0, lowpass: 7000 })
      bed = audio.hiss({ kind: 'brown', gain: 0, lowpass: 260, highpass: 75, bus: 'world', room: 0 })
      bed.gain(0.045, 3)
      air = audio.hiss({ kind: 'pink', gain: 0, lowpass: 1500, highpass: 260, bus: 'world', room: 0 })
      air.gain(0.014, 4)
      const src = ctx.createBufferSource(); src.buffer = powder(); src.loop = true
      const hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 1500; hp.Q.value = 0.4
      const tone = ctx.createBiquadFilter(); tone.type = 'lowpass'; tone.frequency.value = 6000; tone.Q.value = 0.3
      const level = ctx.createGain(); level.gain.value = 0
      const body = ctx.createGain(); body.gain.value = 0
      const thud = ctx.createBufferSource(); thud.buffer = audio.noise('pink'); thud.loop = true
      const tf = ctx.createBiquadFilter(); tf.type = 'bandpass'; tf.frequency.value = 620; tf.Q.value = 0.5
      thud.connect(tf).connect(body).connect(audio.buses.foley.input)
      src.connect(hp).connect(tone).connect(level).connect(audio.buses.foley.input)
      src.start(); thud.start()
      whisper = { level, tone, body }
    },
    update(dt, t, o) {
      const now = ctx.currentTime
      flow = damp(flow, o.flow, 26, dt)
      if (whisper) {
        // it never runs quite evenly between two fingertips
        const k = clamp(o.speed / 0.5), run = flow * (0.86 + drift(t * 7.3, 21) * 0.2 + drift(t * 19, 22) * 0.16)
        whisper.level.gain.setTargetAtTime(run * (0.25 + 0.5 * Math.sqrt(k)), now, 0.012)
        whisper.tone.frequency.setTargetAtTime(3200 + 6200 * k, now, 0.03)
        whisper.body.gain.setTargetAtTime(run * (0.03 + 0.06 * k), now, 0.02)
      }
      // when someone stays still the lane leans back
      quiet = damp(quiet, smooth(o.still, 8, 20), 0.5, dt)
      bed?.gain(0.045 * (1 - quiet * 0.55), 0.4)
      air?.gain(0.014 * (1 - quiet * 0.6), 0.4)
      const early = smooth(o.hour, 4.6, 5.1) * (1 - smooth(o.hour, 7.4, 8.4)), day = smooth(o.hour, 5.3, 6.2) * (1 - smooth(o.hour, 18.6, 19.6))
      sweep -= dt
      if (sweep <= 0) {
        // six or eight strokes, a rest, a few steps along
        const n = 5 + Math.floor(rnd() * 5), gain = 0.46 * early * (1 - quiet * 0.6)
        if (gain > 0.02) for (let i = 0; i < n; i++) broomStroke(gain * (0.8 + rnd() * 0.4), i * (0.62 + rnd() * 0.05), i % 2 === 1)
        sweep = n * 0.64 + 2.6 + rnd() * 6
      }
      caw -= dt
      if (caw <= 0) {
        const near = rnd() < 0.45 && o.crows.length > 0
        const gain = (0.05 + 0.5 * day) * (near ? 0.16 : 0.2) * (1 - quiet * 0.7)
        if (gain > 0.012) crow(near ? o.crows[Math.floor(rnd() * o.crows.length)] : null, gain * 3)
        caw = 2.5 + rnd() * 9
      }
      ring -= dt
      if (ring <= 0) { if ((o.hour > 5.4 && o.hour < 7) || (o.hour > 17.6 && o.hour < 19.2)) { const n = 2 + Math.floor(rnd() * 3); for (let i = 0; i < n; i++) s.bell(0.05 * (1 - i * 0.12), i * 2.4) } ring = 34 + rnd() * 40 }
      tick += dt
      if (tick > 1.5) {
        tick = 0
        const light = smooth(o.hour, 5.2, 6.3) * (1 - smooth(o.hour, 18.2, 19.2)), night = Math.max(1 - smooth(o.hour, 5.4, 6.2), smooth(o.hour, 18.4, 19.4))
        birds?.gain((0.07 + 0.2 * light) * (1 - quiet * 0.45), 1.5)
        crickets?.gain(0.2 * night * (1 - quiet * 0.3), 1.5)
      }
    },
    bell(gain = 0.09, delay = 0) {
      const t = ctx.currentTime + delay + 0.02, f0 = 415
      const out = ctx.createGain(); out.gain.value = gain
      const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 1350; lp.Q.value = 0.3
      const pan = ctx.createStereoPanner(); pan.pan.value = 0.12
      HUM.forEach((m, i) => {
        for (const d of [-0.35, 0.4]) { // two nearly equal partials: the slow beat of a cast bell
          const o = ctx.createOscillator(); o.frequency.value = f0 * m + d * (1 + i * 0.4)
          const g = ctx.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(HUM_G[i] * 0.24, t + 0.012 + i * 0.002); g.gain.setTargetAtTime(0, t + 0.02, HUM_T[i] / 3.2)
          o.connect(g).connect(out); o.start(t); o.stop(t + HUM_T[i] * 1.8)
        }
      })
      out.connect(lp).connect(pan).connect(audio.buses.world.input)
      const wet = ctx.createGain(); wet.gain.value = 1.6; pan.connect(wet).connect(audio.wet)
      setTimeout(() => { pan.disconnect(); wet.disconnect() }, (delay + 16) * 1000)
    },
    pluck(count, gain) { const i = (count - 1) % TUNE.length; string(TUNE[i], 0.52 * gain, 0, TUNE[i] === 3 || TUNE[i] === 8 ? -1 : 0) },
    strum() { string(0, 0.44, 0.1); string(7, 0.38, 0.42); string(12, 0.36, 0.8, -1); string(0, 0.3, 2.6) },
    wash() {
      thump({ f: 900, sweepTo: 420, q: 0.4, gain: 0.7, len: 0.5, attack: 0.05, pan: -0.35, low: 5200, room: 0.35 })
      thump({ f: 2600, sweepTo: 1300, q: 0.5, gain: 0.5, len: 1.1, attack: 0.09, pan: -0.1, low: 6800, room: 0.4, delay: 0.06 })
      thump({ f: 1500, sweepTo: 700, q: 0.5, gain: 0.16, len: 1.8, attack: 0.3, pan: 0.2, low: 4200, room: 0.4, delay: 0.3 })
      for (let i = 0; i < 6; i++) broomStroke(0.34, 1.7 + i * 0.6, i % 2 === 1)
    },
    brush() {
      thump({ f: 1500, sweepTo: 2700, q: 0.5, gain: 0.3, len: 0.62, attack: 0.2, pan: -0.1, low: 5200, room: 0.12 })
      thump({ f: 3800, sweepTo: 2600, q: 0.9, gain: 0.12, len: 0.5, attack: 0.16, pan: 0.1, low: 8000, room: 0.08, delay: 0.05 })
    },
    grain() { for (let i = 0; i < 3; i++) thump({ f: 5200 + rnd() * 2400, q: 9, gain: 0.05, len: 0.012, attack: 0.001, room: 0.02, delay: i * (0.03 + rnd() * 0.05), low: 12000 }) },
    pinch() { thump({ f: 2600, q: 0.7, gain: 0.055, len: 0.1, attack: 0.03, room: 0.03, low: 8000 }); thump({ f: 3800, q: 0.8, gain: 0.035, len: 0.08, attack: 0.02, room: 0.03, delay: 0.09, low: 9000 }) },
  }
  return s
}
