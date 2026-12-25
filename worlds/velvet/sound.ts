import type { Vector3 } from 'three/webgpu'
import { audio, type Voice } from '@core/audio'
import { clamp, damp, lerp, random, smooth } from '@core/feel'
import { samples } from '@core/samples.gen'
import { file } from '@core/files'

/**
 * The rub is two tapes the hand plays by moving: thousands of small fibre releases, and real cloth with its own swells
 * ironed out, so it can never drift from the motion. The clock, the springs and the waltz are struck resonances.
 */
const { ctx } = audio
const rate = ctx.sampleRate
const r = random('sound')

function make(seconds: number, fill: (d: Float32Array, c: number) => void, channels = 1) {
  const b = ctx.createBuffer(channels, Math.floor(seconds * rate), rate)
  for (let c = 0; c < channels; c++) fill(b.getChannelData(c), c)
  return b
}
/** A ringing body: rings add a decaying partial, `soft` rounds the strike. */
function ring(d: Float32Array, at: number, hz: number, decay: number, amp: number, bend = 0, soft = 0.002) {
  const from = Math.floor(at * rate), n = Math.min(d.length - from, Math.floor(decay * 6 * rate))
  let ph = r() * 6.28
  for (let i = 0; i < n; i++) {
    const t = i / rate
    ph += (6.2832 * hz * (1 + bend * Math.exp(-t * 9))) / rate
    d[from + i] += Math.sin(ph) * amp * Math.exp(-t / decay) * (1 - Math.exp(-t / soft))
  }
}
/** A puff of noise through a one-pole pair, for thumps and cloth. */
function puff(d: Float32Array, at: number, seconds: number, low: number, high: number, amp: number, attack = 0.004) {
  const from = Math.floor(at * rate), n = Math.min(d.length - from, Math.floor(seconds * 5 * rate))
  const a = 1 - Math.exp((-6.2832 * low) / rate), h = 1 - Math.exp((-6.2832 * high) / rate)
  let x = 0, y = 0, z = 0
  for (let i = 0; i < n; i++) {
    const t = i / rate
    x += (r() * 2 - 1 - x) * a; y += (x - y) * a; z += (y - z) * h
    d[from + i] += (y - z) * amp * Math.exp(-t / seconds) * (1 - Math.exp(-t / attack))
  }
}
function level(d: Float32Array, peak: number) { let m = 1e-9; for (const v of d) m = Math.max(m, Math.abs(v)); for (let i = 0; i < d.length; i++) d[i] *= peak / m }
function seam(d: Float32Array, n: number) { for (let i = 0; i < n; i++) { const k = i / n, j = d.length - n + i; d[i] = d[i] * Math.sqrt(k) + d[j] * Math.sqrt(1 - k) } }

function pileStrip() {
  const full = make(5, (d) => {
    // each fibre bends and lets go: a tick a third of a millisecond long, thousands a second, in loose tufts
    let dense = 1
    for (let i = 0; i < d.length; i++) {
      if (i % 512 === 0) dense = clamp(dense + (r() - 0.5) * 0.5, 0.35, 1.5)
      if (r() < 0.085 * dense) {
        const a = Math.pow(r(), 2.6) * (r() < 0.5 ? -1 : 1) * dense, l = 6 + r() * 26
        for (let k = 0; k < l && i + k < d.length; k++) d[i + k] += a * Math.sin((k / l) * Math.PI * (1.6 + r() * 0.1)) * (1 - k / l)
      }
    }
    seam(d, 6000); level(d, 0.9)
  })
  return full
}
function wander() {
  // slow unevenness, read at the speed of the hand
  return make(4, (d) => { let v = 0, w = 0; for (let i = 0; i < d.length; i++) { v += (r() * 2 - 1 - v) * 0.0032; w += (r() * 2 - 1 - w) * 0.0006; d[i] = v * 14 + w * 16 } seam(d, 6000); for (let i = 0; i < d.length; i++) d[i] = clamp(d[i], -0.8, 0.8) })
}
function springs(k: number, long: number) {
  return make(2.6 * long, (d) => {
    const base = 74 + k * 9
    // coils disagree with each other, and each one slides in pitch as it opens
    for (const [m, a, t] of [[1, 1, 0.42], [1.47, 0.75, 0.5], [2.09, 0.8, 0.62], [2.91, 0.5, 0.55], [3.83, 0.42, 0.7], [5.12, 0.24, 0.5], [6.6, 0.13, 0.4], [8.9, 0.07, 0.34]]) {
      const n = 1 + Math.floor(r() * 2)
      for (let i = 0; i < n; i++) ring(d, r() * 0.05 + i * (0.04 + r() * 0.09), base * m * (0.98 + r() * 0.05), t * long * (0.7 + r() * 0.5), a * (0.4 + r() * 0.6), (r() - 0.3) * 0.09, 0.006)
    }
    puff(d, 0, 0.07, 190, 40, 5, 0.012); level(d, 0.9)
  })
}
const tick = (low: boolean) => make(0.5, (d) => {
  puff(d, 0, 0.0012, 7000, 1200, 2.2, 0.0002); puff(d, 0.019, 0.0009, 6000, 1500, 0.9, 0.0002)
  const k = low ? 0.86 : 1
  ring(d, 0, 2150 * k, 0.011, 0.35, 0, 0.0003); ring(d, 0, 1240 * k, 0.018, 0.4, 0, 0.0004); ring(d, 0.001, 610 * k, 0.03, 0.45, 0, 0.001); ring(d, 0.001, 236 * k, 0.05, 0.5, 0, 0.002); ring(d, 0.019, 1720 * k, 0.012, 0.16, 0, 0.0004)
  level(d, 0.8)
})
const gong = () => make(4.6, (d) => {
  for (const [hz, a, t] of [[218, 1, 1.5], [219.1, 0.7, 1.35], [437, 0.5, 0.9], [652, 0.42, 0.7], [1043, 0.2, 0.42], [1522, 0.13, 0.26], [2110, 0.07, 0.16]]) ring(d, 0, hz, t, a, 0, 0.0015)
  puff(d, 0, 0.012, 2500, 300, 1.6, 0.001); level(d, 0.8)
})
const click = () => make(0.35, (d) => {
  puff(d, 0, 0.002, 5200, 900, 1.2, 0.0003); ring(d, 0, 1900, 0.008, 0.3, 0, 0.0003)
  puff(d, 0.052, 0.003, 6500, 700, 2.4, 0.0002); ring(d, 0.052, 2780, 0.012, 0.4, 0, 0.0002); ring(d, 0.052, 840, 0.022, 0.5, 0, 0.0005); ring(d, 0.053, 310, 0.03, 0.4, 0, 0.001)
  level(d, 0.8)
})
const step = () => make(0.8, (d) => {
  puff(d, 0, 0.05, 210, 45, 6, 0.006); ring(d, 0.002, 82 + r() * 20, 0.09, 0.8, -0.1, 0.006); puff(d, 0.05 + r() * 0.03, 0.02, 900, 200, 0.7, 0.008)
  if (r() < 0.55) for (let i = 0; i < 14; i++) ring(d, 0.12 + i * (0.011 + r() * 0.004), 320 + r() * 60 + i * 9, 0.012, 0.09, 0, 0.002)
  level(d, 0.8)
})

/** Somebody else's wireless, two rooms away: a small band playing a slow waltz. One note at a time, so it can be made while you read the title. */
function* wireless(): Generator<void, AudioBuffer> {
  const tape = make(33.5, () => {}), d = tape.getChannelData(0)
  const f = (n: number) => 440 * Math.pow(2, (n - 69) / 12)
  const beat = 60 / 92
  const reed = (at: number, n: number, l: number, a: number, vib = 0.006) => {
    const from = Math.floor(at * rate), len = Math.floor(l * rate), hz = f(n)
    let ph = 0
    for (let i = 0; i < len && from + i < d.length; i++) {
      const t = i / rate, e = Math.min(1, t / 0.05) * Math.min(1, (l - t) / 0.08)
      ph += (hz * (1 + vib * Math.sin(t * 33) * Math.min(1, t * 3))) / rate
      const x = ph * 6.2832
      d[from + i] += (Math.sin(x) + 0.42 * Math.sin(3 * x) + 0.13 * Math.sin(5 * x) + 0.1 * Math.sin(2 * x)) * e * a
    }
  }
  const chords = [[53, 57, 60, 65], [53, 57, 62, 65], [55, 58, 62, 67], [48, 58, 64, 67], [53, 57, 60, 65], [50, 57, 62, 66], [55, 58, 62, 67], [48, 58, 64, 70]]
  const tune: [number, number, number][] = [[0, 72, 2], [2, 74, 1], [3, 77, 2.6], [6, 79, 1], [7, 77, 1], [8, 74, 1], [9, 76, 2.7], [12, 72, 2], [14, 69, 1], [15, 74, 2.6], [18, 70, 1], [19, 74, 1], [20, 79, 1], [21, 77, 1.4], [22.5, 76, 1.4]]
  for (let pass = 0; pass < 2; pass++) {
    const t0 = 0.4 + pass * 24 * beat
    for (let i = 0; i < chords.length; i++) {
      const c = chords[i], at = t0 + i * 3 * beat
      ring(d, at, f(c[0] - 12), 0.36, 0.5, 0, 0.008); yield
      for (const k of [1, 2]) for (const n of c.slice(1)) { ring(d, at + k * beat + r() * 0.012, f(n), 0.13, 0.09, 0, 0.004); yield }
    }
    for (const [b, n, l] of tune) {
      reed(t0 + b * beat + r() * 0.02, n, l * beat * 0.96, 0.17); yield
      if (pass) { reed(t0 + b * beat + 0.012, n - (b % 3 ? 4 : 3), l * beat * 0.94, 0.07); yield }
    }
  }
  level(d, 0.8)
  return tape
}

/** Three recordings of cloth, end to end, with the recordist's own gestures levelled off: what is left is the material. */
async function clothTape() {
  const parts = await Promise.all(['fabric-rub-03', 'fabric-rub-04', 'fabric-rub-05'].map(async (n) => (await ctx.decodeAudioData(await (await fetch(file(samples[n].url))).arrayBuffer())).getChannelData(0)))
  const lap = Math.floor(rate * 0.12), trim = Math.floor(rate * 0.12)
  const cut = parts.map((d) => d.subarray(trim, d.length - trim * 2))
  const b = ctx.createBuffer(1, cut.reduce((n, d) => n + d.length - lap, 0), rate), out = b.getChannelData(0)
  let at = 0
  for (const d of cut) {
    const reach = Math.floor(rate * 0.035)
    let e = 0
    for (let i = 0; i < reach; i++) e += d[i] * d[i]
    for (let i = 0; i < d.length; i++) {
      if (i + reach < d.length) e += d[i + reach] * d[i + reach]
      if (i - reach >= 0) e -= d[i - reach] * d[i - reach]
      const k = Math.min(1, i / lap, (d.length - i) / lap), j = (at + i) % out.length
      out[j] += (d[i] / Math.sqrt(Math.max(e, 0) / (2 * reach) + 1e-5)) * 0.16 * Math.sqrt(k)
    }
    at += d.length - lap
  }
  return b
}

export function sounds() {
  const strip = pileStrip(), uneven = wander()
  const coils = [0, 1, 2, 3, 4].map((k) => springs(k, 0.8 + k * 0.06)), sit = springs(-1, 1.35)
  const ticks = [tick(false), tick(true)], bell = gong(), switchOn = click(), steps = [step(), step()]
  const pat = [0, 1, 2].map(() => make(0.6, (d) => { puff(d, 0, 0.06, 260, 50, 5, 0.006); puff(d, 0.004, 0.03, 1500, 300, 0.7, 0.01); level(d, 0.8) }))

  // ---------- the rub
  const out = ctx.createGain(); out.gain.value = 1.02
  out.connect(audio.buses.foley.input)
  const send = ctx.createGain(); send.gain.value = 0.07; out.connect(send).connect(audio.wet)
  const pan = ctx.createStereoPanner(); pan.connect(out)
  const lane = (buffer: AudioBuffer, type: BiquadFilterType, hz: number, q: number) => {
    const s = ctx.createBufferSource(); s.buffer = buffer; s.loop = true
    const f = ctx.createBiquadFilter(); f.type = type; f.frequency.value = hz; f.Q.value = q
    const g = ctx.createGain(); g.gain.value = 0
    s.connect(f).connect(g).connect(pan); s.start(0, r() * buffer.duration * 0.7)
    return { s, f, g }
  }
  const fibres = lane(strip, 'bandpass', 2400, 0.55)
  const air = lane(audio.noise('pink'), 'bandpass', 1500, 0.5)
  const body = lane(audio.noise('brown'), 'lowpass', 260, 0.7)
  const scratch = lane(strip, 'bandpass', 5200, 1.6)
  const rough = ctx.createBufferSource(); rough.buffer = uneven; rough.loop = true
  const depth = ctx.createGain(); depth.gain.value = 0
  const rough2 = ctx.createGain(); rough2.gain.value = 0
  rough.connect(depth).connect(fibres.g.gain); rough.connect(rough2).connect(air.g.gain); rough.start()
  let real = 0
  let weave: AudioBufferSourceNode | null = null
  void clothTape().then((b) => {
    weave = ctx.createBufferSource(); weave.buffer = b; weave.loop = true
    weave.connect(air.f); weave.start()
    air.s.disconnect(); real = 1
  }, (e) => console.warn(String(e)))
  void audio.load('switch-click-03', 'fabric-rub-06', 'stair-step-02', 'stair-step-04', 'stair-step-05', 'stair-step-09', 'door-bathroom-open-04', 'door-bathroom-close-02')
  const set = (p: AudioParam, v: number, k = 0.016) => p.setTargetAtTime(v, ctx.currentTime, k)

  let talk: Voice | null = null, tone: Voice | null = null, outside: Voice | null = null, birds: Voice | null = null
  let next = Infinity, talking = false
  let walked = 0, beat = 0, side = 0, sprung = -9, clock = 0
  let v = 0, g = 0
  const place = { clock: { x: -2.24, y: 1.5, z: -0.32 }, lamp: { x: -1.23, y: 0.95, z: -0.33 }, door: { x: 2.6, y: 1.2, z: 1.7 } }
  audio.room({ seconds: 0.42, damp: 0.72, early: 0.4, level: 0.7 })
  const band = wireless()
  let tape: AudioBuffer | null = null

  return {
    /** The place starts sounding. */
    begin() {
      tone = audio.hiss({ kind: 'brown', gain: 0, room: 0, bus: 'world', lowpass: 420 }); tone.gain(0.05, 3)
      outside = audio.hiss({ kind: 'pink', gain: 0, room: 0, bus: 'world', lowpass: 700, highpass: 180, at: { x: 1.5, y: 1.4, z: 2.6 }, near: 2 }); outside.gain(0.02, 4)
      birds = audio.play('morning-birds-street', { gain: 0, room: 0.1, bus: 'world', lowpass: 3400, highpass: 300, at: { x: 1.5, y: 1.6, z: 2.6 }, near: 1.6 }); birds.gain(0.16, 5)
      talk = audio.play('talk-through-wall', { gain: 0, room: 0.8, bus: 'world', highpass: 170, at: place.door, near: 1.5 })
      next = 0; talking = true
    },
    /** You drop into the cushion. */
    sit(now: number) { audio.playBuffer(sit, { gain: 0.4, lowpass: 620, room: 0.25 }); audio.playBuffer(pat[0], { gain: 0.64, rate: 0.62, lowpass: 520, room: 0.12 }); audio.play('fabric-rub-06', { gain: 0.5, rate: 0.86, lowpass: 2600, room: 0.1 }); sprung = now },
    land(now: number, palm: boolean, where: Vector3) {
      audio.playBuffer(pat[Math.floor(r() * 3)], { gain: palm ? 0.36 : 0.085, rate: palm ? 0.8 : 1.35, spread: 0.12, lowpass: palm ? 900 : 1500, room: 0.05, at: where, near: 0.8 })
      if (palm || now - sprung > 2.5) { audio.playBuffer(coils[Math.floor(r() * 5)], { gain: palm ? 0.2 : 0.045, spread: 0.08, lowpass: palm ? 480 : 380, room: 0.2, at: where, near: 0.8, delay: 0.03 }); sprung = now }
    },
    lift(palm: boolean, where: Vector3) { if (palm) { audio.playBuffer(coils[Math.floor(r() * 5)], { gain: 0.09, rate: 1.16, spread: 0.08, lowpass: 420, room: 0.22, at: where, near: 0.8 }); audio.playBuffer(pat[1], { gain: 0.1, rate: 1.5, lowpass: 1100, room: 0.05, at: where, near: 0.8 }) } },
    strike(k: number) { audio.playBuffer(bell, { gain: 0.24 * (1 - k * 0.02), at: place.clock, near: 1.4, room: 0.5, lowpass: 2600, bus: 'world' }) },
    /** Somebody walking on the boards and the rug. `firm` 0 is the last half step before they stand still. */
    step(at: Vector3, firm: number) {
      const k = walked++, rug = smooth(Math.max(Math.abs(at.x + 0.55) - 1.35, Math.abs(at.z - 1.28) - 0.9), 0.05, -0.05), g = 0.4 + firm * 0.6
      audio.play(['stair-step-02', 'stair-step-05', 'stair-step-04', 'stair-step-09'][k % 4], { gain: 0.6 * g * (1 - rug * 0.45), rate: 0.88, spread: 0.05, at, near: 1.4, lowpass: 1100 - rug * 560, room: 0.45, bus: 'world' })
      audio.playBuffer(steps[k % 2], { gain: 0.09 * g, spread: 0.06, at, near: 1.4, lowpass: 260, room: 0.3, bus: 'world' })
    },
    door(open: boolean) { audio.play(open ? 'door-bathroom-open-04' : 'door-bathroom-close-02', { gain: open ? 0.2 : 0.3, rate: open ? 0.84 : 0.8, at: place.door, near: 1.4, lowpass: open ? 1900 : 1300, room: 0.5, bus: 'world' }) },
    click() { audio.play('switch-click-03', { gain: 1.25, rate: 0.92, at: place.lamp, near: 1, room: 0.3 }); audio.playBuffer(switchOn, { gain: 0.26, at: place.lamp, near: 1, room: 0.25, lowpass: 7000 }) },
    dusk(k: number) { outside?.gain(lerp(0.02, 0.008, k), 2); outside?.lowpass(lerp(700, 380, k), 2); birds?.gain(lerp(0.16, 0, k), 2) },
    /** Every frame. speed m/s, grain -1 against .. 1 with, weight 0..1, x -1..1 across the screen. */
    rub(dt: number, now: number, t: { on: boolean; speed: number; grain: number; weight: number; mode: string }, x: number) {
      v = damp(v, t.on ? t.speed : 0, 30, dt); g = damp(g, t.grain, 22, dt)
      const go = smooth(v, 0.004, 0.09), quick = clamp(Math.pow(v / 0.9, 0.62), 0, 1.25), w = t.weight
      const against = clamp(-g * 1.5), along = clamp(g * 1.5)
      const palm = t.mode === 'palm', nail = t.mode === 'nail'
      // against the lie the fibres are bent over backwards: higher, rougher, louder. With it they just lie down.
      const pitch = (palm ? 0.74 : nail ? 1.25 : 1) * (1 + against * 0.42 - along * 0.2)
      const loud = go * quick * w
      set(fibres.s.playbackRate, clamp((0.42 + quick * 0.8) * pitch, 0.25, 2.6)); set(fibres.f.frequency, (1500 + quick * 2300) * pitch)
      const a = loud * (0.12 + against * 0.2) * (nail ? 0.35 : palm ? 1.2 : 1)
      set(fibres.g.gain, a); set(depth.gain, a * (0.35 + against * 0.55))
      set(air.f.frequency, (850 + quick * 1300) * pitch)
      const b = loud * (0.3 + along * 0.16 - against * 0.06) * (nail ? 0.18 : palm ? 1.5 : 1)
      if (weave) set(weave.playbackRate, clamp((0.5 + quick * 0.62) * pitch, 0.35, 2.2))
      set(air.g.gain, b * (1 + real * 0.4)); set(rough2.gain, b * 0.35)
      set(body.f.frequency, 160 + quick * 170); set(body.g.gain, loud * (nail ? 0.05 : palm ? 0.72 : 0.4))
      set(scratch.s.playbackRate, clamp((0.6 + quick) * pitch, 0.3, 2.8)); set(scratch.f.frequency, (3600 + quick * 2600) * (1 + against * 0.2)); set(scratch.g.gain, nail ? loud * 0.6 : 0)
      set(rough.playbackRate, clamp(0.25 + quick * 2.2, 0.2, 4))
      set(pan.pan, clamp(x * 0.45, -0.6, 0.6), 0.05)

      if (!tape) { const note = band.next(); if (note.done) tape = note.value }
      if (now >= next) {
        talking = !talking || !tape
        if (tape && !talking) audio.playBuffer(tape, { offset: 0.2, gain: 0.2, fade: 1.5, lowpass: 560, highpass: 130, at: place.door, near: 1.5, room: 0.85, bus: 'world' })
        talk?.gain(talking ? 0.3 : 0, 1.2)
        next = now + (tape && !talking ? tape.duration - 0.4 : 26)
      }
      clock += dt
      if (clock > 0.3 && now >= beat) {
        beat = Math.max(now, beat + 1)
        if (beat - now > 1.2) beat = now + 1
        audio.playBuffer(ticks[side], { gain: 0.115, spread: 0.012, at: place.clock, near: 1.2, room: 0.4, lowpass: 3600, bus: 'world' })
        side = 1 - side
      }
    },
  }
}
