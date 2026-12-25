import { audio, type Voice } from '@core/audio'
import { clamp, damp, lerp, smooth } from '@core/feel'
import { TRAIN, type Drive } from './drive.ts'

const { ctx } = audio
const R = Math.random

/** Renders a mono sound once, so that every contact is a small recording and not a live oscillator. */
function render(seconds: number, f: (t: number, i: number) => number, peak = 0.9): AudioBuffer {
  const n = Math.floor(ctx.sampleRate * seconds)
  const b = ctx.createBuffer(1, n, ctx.sampleRate)
  const d = b.getChannelData(0)
  let m = 1e-6
  for (let i = 0; i < n; i++) { d[i] = f(i / ctx.sampleRate, i); m = Math.max(m, Math.abs(d[i])) }
  const fade = Math.min(200, n >> 2)
  for (let i = 0; i < n; i++) d[i] *= (peak / m) * Math.min(1, (n - i) / fade)
  return b
}
/** A few struck partials, each dying at its own rate. */
function struck(seconds: number, parts: [hz: number, gain: number, decay: number][], click = 0.3, clickDecay = 900, body = 0) {
  const ph = parts.map(() => R() * 6.28)
  let lp = 0
  return render(seconds, (t) => {
    let s = 0
    for (let k = 0; k < parts.length; k++) s += Math.sin(6.28318 * parts[k][0] * t + ph[k]) * parts[k][1] * Math.exp(-t * parts[k][2])
    const w = R() * 2 - 1
    lp += (w - lp) * 0.12
    return s * Math.min(1, t * 3000) + w * click * Math.exp(-t * clickDecay) + lp * body * Math.exp(-t * 28)
  })
}
/** Four cylinders heard through a firewall and a seat: uneven firing, never two cycles alike. */
function engineLoop() {
  const rate = ctx.sampleRate, hz = 48, cycles = 48 * 4
  const n = Math.floor((rate * cycles) / hz)
  const b = ctx.createBuffer(1, n, rate)
  const d = b.getChannelData(0)
  const cyl = [1, 0.84, 0.95, 0.78]
  const jit = Array.from({ length: cycles }, () => 0.86 + R() * 0.28), late = Array.from({ length: cycles }, () => (R() - 0.5) * 0.05)
  let l1 = 0, l2 = 0, peak = 0
  for (let pass = 0; pass < 2; pass++) for (let i = 0; i < n; i++) {
    const c = (i * hz) / rate, k = Math.floor(c) % cycles, x = c - Math.floor(c) - 0.12 - late[k]
    const a = cyl[k % 4] * jit[k]
    let s = x > 0 ? a * Math.exp(-x * 7) * Math.sin(x * 15) : 0
    s += 0.12 * a * Math.sin(6.283 * c * 0.5) + (R() - 0.5) * 0.05 * a * Math.exp(-Math.max(0, x) * 5)
    l1 += (s - l1) * 0.055; l2 += (l1 - l2) * 0.09
    if (pass) { d[i] = l2; peak = Math.max(peak, Math.abs(l2)) }
  }
  for (let i = 0; i < n; i++) d[i] *= 0.9 / peak
  return b
}
/** Drops on sheet metal above your head: each one a tap with its own pitch, and the thin roar behind them. */
function roofRain() {
  const seconds = 9, n = Math.floor(ctx.sampleRate * seconds), b = ctx.createBuffer(2, n, ctx.sampleRate)
  for (let c = 0; c < 2; c++) {
    const d = b.getChannelData(c)
    for (let q = 0; q < 2100; q++) {
      const at = Math.floor(R() * n), hz = 260 * Math.pow(2, R() * 2.6), g = Math.pow(R(), 3.2) * 0.9 + 0.03, len = Math.floor(ctx.sampleRate * (0.012 + R() * 0.03)), ph = R() * 6.28
      for (let i = 0; i < len; i++) { const t = i / ctx.sampleRate; d[(at + i) % n] += g * (Math.sin(6.283 * hz * t + ph) * 0.6 + (R() - 0.5) * Math.exp(-t * 700)) * Math.exp(-t * (130 + hz * 0.12)) }
    }
  }
  return b
}
const biquad = (type: BiquadFilterType, hz: number, q = 0.7) => { const f = ctx.createBiquadFilter(); f.type = type; f.frequency.value = hz; f.Q.value = q; return f }
const ramp = (p: AudioParam, v: number, s = 0.08) => p.setTargetAtTime(v, ctx.currentTime, s / 3)

export function sounds() {
  const carRoom = () => audio.room({ seconds: 0.14, damp: 0.75, level: 0.5, early: 0.4, pre: 0.002 })
  carRoom()
  // The car reaches you two ways: through the air, and through the seat into your ear.
  const air = ctx.createGain(), seat = ctx.createGain(), airTone = biquad('lowpass', 2600, 0.4)
  air.connect(airTone).connect(audio.buses.world.input); seat.connect(audio.buses.world.input)
  const loop = (b: AudioBuffer, to: AudioNode, g = 0, rate = 1) => { const s = ctx.createBufferSource(); s.buffer = b; s.loop = true; s.playbackRate.value = rate; const v = ctx.createGain(); v.gain.value = g; s.connect(v).connect(to); s.start(0, R() * b.duration * 0.9); return { src: s, gain: v.gain, node: v } }

  const eng = loop(engineLoop(), seat), engAir = loop(eng.src.buffer!, air)
  const rumbleLow = biquad('lowpass', 105, 0.9); rumbleLow.connect(seat)
  const rumble = loop(audio.noise('brown', 7), rumbleLow)
  const roarBand = biquad('bandpass', 420, 0.55); roarBand.connect(air)
  const roar = loop(audio.noise('pink', 6), roarBand)
  const hissBand = biquad('highpass', 1500, 0.5); hissBand.connect(air)
  const wet = loop(audio.noise('pink', 5), hissBand)
  const windBand = biquad('bandpass', 760, 1.6); windBand.connect(air)
  const wind = loop(audio.noise('pink', 8), windBand)
  const roof = loop(roofRain(), air), roof2 = loop(roof.src.buffer!, seat, 0, 0.73)
  // Yourself, very close.
  const own = ctx.createGain(); own.gain.value = 0; own.connect(audio.buses.foley.input)
  const breathBand = biquad('bandpass', 900, 0.8); breathBand.connect(own)
  const breath = loop(audio.noise('pink', 4), breathBand)

  const bank = {
    joint: [0, 1, 2].map(() => struck(0.5, [[58 + R() * 8, 1, 17], [92 + R() * 12, 0.5, 26], [171, 0.12, 40]], 0.12, 260, 0.9)),
    knock: [0, 1, 2, 3].map(() => struck(0.24, [[310 + R() * 160, 0.4, 60], [720 + R() * 300, 0.2, 90], [1500 + R() * 500, 0.1, 130]], 0.4, 420, 0.3)),
    tick: struck(0.09, [[2350, 0.35, 260], [3420, 0.3, 330], [5200, 0.14, 420], [880, 0.2, 180]], 0.9, 1500),
    tock: struck(0.09, [[1820, 0.35, 240], [2760, 0.3, 300], [4300, 0.12, 400], [690, 0.24, 170]], 0.8, 1300),
    /** The bell at a level crossing, through a wet window. */
    bell: struck(1.1, [[1174, 0.5, 5], [1912, 0.34, 7.5], [2810, 0.22, 11], [3905, 0.12, 17]], 0.5, 1700),
    thunk: struck(0.3, [[118, 0.8, 30], [236, 0.3, 45], [540, 0.12, 80]], 0.25, 300, 0.7),
  }
  /** Dry, close, and usually a little dull. */
  const hit = (b: AudioBuffer, gain: number, o: { pan?: number; lowpass?: number; rate?: number; delay?: number; room?: number } = {}) => audio.playBuffer(b, { bus: 'foley', gain, pan: o.pan, lowpass: o.lowpass ?? 6000, rate: o.rate ?? 1, spread: 0.04, delay: o.delay, room: o.room ?? 0.2 })
  const cloth = audio.friction({ kind: 'pink', tone: [700, 3400], grain: 0.09, density: [14, 46], gain: 0.5, room: 0.05, q: 0.5 })

  /** One finger on wet glass. */
  const finger = audio.friction({ kind: 'pink', tone: [900, 2300], grain: 0.05, density: [24, 60], gain: 0.34, room: 0.1, q: 3.4 })

  // Real ones underneath: the inside of a car on a motorway, and rain on a tin roof. What is worked out here follows the car; these give it air.
  const real = { car: audio.play('car-motorway', { bus: 'world', loop: true, gain: 0, lowpass: 1600 }), rain: audio.play('rain-tin-roof', { bus: 'world', loop: true, gain: 0, lowpass: 3800 }) }

  let rail: Voice | null = null, bells = 0, wheel = 0
  let tape: Voice | null = null, tapeAt = -1, tapeFor = 0, tapeFrom = 0
  let wipe = 0, wasOn = false, parked = false
  let near = 0
  const s = {
    bank, hit, cloth, render, struck, biquad, loop, ramp, air, seat, own, carRoom,
    /** Where the parents' tape is, seconds, or -1. */
    get tape() { return tapeAt },
    /** 0..1 position of the wiper blade, for the picture. */
    wiper: 0,
    /** 1 while the car is around you, 0 once you are out of it. */
    inside: 1,
    talk(on: boolean) {
      if (on && !tape) { tapeFrom = 0; tapeFor = 0; tapeAt = 0; tape = audio.play('/worlds/backseat/voices.m4a', { bus: 'voice', loop: true, gain: 0, offset: 0, room: 0.3, lowpass: 700 }) }
      if (!on && tape) { tape.stop(1.2); tape = null; tapeAt = -1 }
    },
    step(dt: number, d: Drive, o: { shut: number; shutFor: number; turn: number; under: number; breath: number; rub: number; beat: number; drowse: number; pass: number; side: number }) {
      if (tape) { tapeFor += dt; tapeAt = (tapeFrom + tapeFor) % 203.1 }
      near = damp(near, smooth(o.shut, 0.75, 1), o.shut > 0.8 ? 1.6 : 3, dt)
      const v = clamp(d.v / 24), on = parked ? 0 : 1
      // Revs: one number, five gears.
      const gear = d.v < 2.5 ? 1 : d.v < 6 ? 2 : d.v < 9.5 ? 3 : d.v < 14 ? 4 : 5
      const revs = d.v < 1 ? 0.42 : clamp(0.42 + (d.v / ([0, 5, 9.5, 14, 19, 27][gear])) * 0.95, 0.42, 1.5)
      ramp(eng.src.playbackRate, revs * (1 + 0.012 * Math.sin(d.s * 0.3)), 0.35); ramp(engAir.src.playbackRate, revs, 0.35)
      const load = clamp(0.5 + d.a * 0.25, 0.25, 1)
      ramp(eng.gain, on * (0.13 + 0.08 * load) * (0.85 + 0.35 * near), 0.2); ramp(engAir.gain, on * 0.05 * (0.6 + load), 0.2)
      ramp(rumble.gain, 0.55 * Math.pow(v, 0.8) * (0.75 + 0.25 * d.rough) * (0.8 + 0.45 * near), 0.2)
      ramp(rumbleLow.frequency, 70 + 70 * v, 0.3)
      ramp(roar.gain, 0.2 * Math.pow(v, 1.15) * (1 + 0.5 * o.under + 0.10 * o.pass), 0.12); ramp(roarBand.frequency, 260 + 330 * v + o.under * 260, 0.25)
      ramp(wet.gain, 0.20 * d.rain * Math.pow(v, 0.9), 0.3); ramp(wind.gain, 0.16 * v * v * (1 + 0.3 * Math.sin(d.s * 0.013)), 0.4)
      ramp(roof.gain, s.inside * 0.2 * d.rain * (1 - o.under), o.under > 0.5 ? 0.05 : 0.2); ramp(roof2.gain, s.inside * 0.2 * d.rain * (1 - o.under), 0.2)
      real.car.gain(s.inside * 0.42 * Math.pow(v, 0.7) * (0.8 + 0.4 * near), 0.25); real.car.lowpass(lerp(900, 2600, near), 0.4)
      real.rain.gain(s.inside * 0.32 * d.rain * (1 - 0.92 * o.under) * (0.8 + 0.4 * near), o.under > 0.5 ? 0.08 : 0.3); real.rain.lowpass(lerp(2600, 5600, near), 0.4)
      // Eyes shut: the room comes up to your ears.
      ramp(airTone.frequency, lerp(1900, 5200, near) * lerp(0.4, 1, s.inside), 0.3); ramp(air.gain, lerp(0.75, 1.15, near), 0.3)
      tape?.lowpass(lerp(720, 1300, near), 0.5); tape?.gain(lerp(1.15, 1.6, near) * (1 + 0.25 * (1 - v)), 0.5)
      // Breath
      const b = Math.sin(o.breath), inn = Math.max(0, b), outb = Math.max(0, -b)
      ramp(breath.gain, (inn * inn * 0.05 + outb * outb * 0.075) * (0.22 + 0.9 * near), 0.1); ramp(breathBand.frequency, b > 0 ? 1500 : 720, 0.2); ramp(own.gain, 1, 0.1)
      cloth.set(clamp(o.turn / 46), 0.35 + 0.3 * near)
      finger.set(clamp(o.rub * 0.5), 0.6)

      for (const h of d.hits) {
        const gap = h.at === 'joint' ? clamp(2.6 / Math.max(3, d.v), 0.1, 0.5) : 0.2
        const a = bank.joint[Math.floor(R() * 3)], k = h.k
        hit(a, 0.5 * k * (1 + 0.4 * near), { lowpass: 260 + 500 * k }); hit(a, 0.7 * k * (1 + 0.4 * near), { lowpass: 300 + 600 * k, delay: gap, rate: 0.93 })
        if (k > 0.55) hit(bank.knock[Math.floor(R() * 4)], 0.05 + 0.08 * k, { delay: 0.03 + R() * 0.05, pan: R() - 0.5, lowpass: 2600 })
        if (k > 0.8) hit(bank.knock[Math.floor(R() * 4)], 0.07 * k, { delay: gap + 0.05 + R() * 0.08, pan: R() - 0.5, lowpass: 3200 })
      }
      if (d.on !== wasOn) { wasOn = d.on; if (d.indicator) hit(d.on ? bank.tick : bank.tock, 0.14 * (1 + 0.8 * near), { pan: 0.28, lowpass: 3800, room: 0.35 }) }

      // The crossing. The bell is in time with the lamps; the train is the loudest thing all night, and still outside.
      const g = d.gate, far = g ? Math.max(0, g.at - d.s) + 9 : 999
      if (g && !g.open && g.waited < TRAIN.gone - 1 && s.inside) {
        const n = Math.floor(o.beat * 2)
        if (n !== bells) { bells = n; const k = 0.24 * clamp(14 / (far + 5)); hit(bank.bell, k * (n % 2 ? 1 : 0.82), { pan: n % 2 ? 0.35 : -0.35, lowpass: lerp(2300, 4200, near), rate: n % 2 ? 1 : 0.985, room: 0.3 }) }
        if (g.waited > TRAIN.from - 3.1 && !rail) rail = audio.play('train-pass-horn', { bus: 'world', gain: 0.001, lowpass: 900, offset: 1.5, room: 0.2 })
        const w = g.waited, by = smooth(w, TRAIN.from - 3, TRAIN.from + 2) * (1 - smooth(w, TRAIN.to - 1.5, TRAIN.to + 2))
        rail?.gain(0.62 * by * (1 + 0.3 * near), 0.2); rail?.lowpass(lerp(700, 1500, by) * (1 + 0.6 * near), 0.2)
        // Wheels over the joint in the rail, two and two.
        const k = (w * TRAIN.speed) / 21, c = Math.floor(k * 1), f = k - c
        if (w > TRAIN.from + 1 && w < TRAIN.to - 1 && (wheel !== c * 2 + (f > 0.34 ? 1 : 0))) { wheel = c * 2 + (f > 0.34 ? 1 : 0); for (const q of [0, 0.14]) hit(bank.joint[wheel % 3], 0.6, { lowpass: 420, delay: q, rate: 1.25, pan: 0.2 }) }
      } else if (rail && (!g || g.open || g.waited > TRAIN.to + 2)) { rail.stop(1.5); rail = null }

      // Wipers, one sweep every two seconds and a bit while it rains.
      if (d.rain > 0.22 || wipe > 0) {
        const before = wipe
        wipe += dt / 2.3
        const sweep = (x: number) => (x < 0.3 ? smooth(x, 0, 0.3) : x < 0.62 ? 1 - smooth(x, 0.32, 0.62) : 0)
        const w = sweep(wipe)
        const speed = Math.abs(w - s.wiper) / Math.max(dt, 1e-3)
        s.wiper = w
        if ((before < 0.3 && wipe >= 0.3) || (before < 0.62 && wipe >= 0.62)) hit(bank.thunk, 0.11 * (1 + 0.6 * near), { pan: 0.1, lowpass: 900 })
        ramp(rub.gain, clamp(speed / 5) * 0.075 * (1 + 0.5 * near) * s.inside, 0.05); ramp(rubBand.frequency, 480 + 260 * w + 180 * clamp(speed / 5), 0.05)
        if (wipe > 1) wipe = d.rain > 0.22 ? wipe - 1 : 0
      } else { s.wiper = 0; ramp(rub.gain, 0, 0.1) }
    },
    /** Ignition off: it does not stop at once, it falls through its last few turns. */
    engineOff() { parked = true; for (const e of [eng, engAir]) { e.src.playbackRate.cancelScheduledValues(ctx.currentTime); e.src.playbackRate.setTargetAtTime(0.12, ctx.currentTime, 0.16); e.gain.cancelScheduledValues(ctx.currentTime); e.gain.setTargetAtTime(0, ctx.currentTime + 0.12, 0.09) } },
    engineOn() { parked = false },
  }
  const rubBand = biquad('bandpass', 620, 1.1); rubBand.connect(air)
  const rub = loop(audio.noise('pink', 3), rubBand)
  return s
}
export type Sounds = ReturnType<typeof sounds>
