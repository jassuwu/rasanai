// Subtraction is the instrument. Everything that hums is its own voice, so that each can stop on its own.
import { Vector3 } from 'three/webgpu'
import { audio } from '@core/audio'
import { clamp, random } from '@core/feel'
import { BULB, FAN, FRIDGE, PLATE_IN, ROOM, SCREEN, TUBE } from './plan.ts'
import { samples } from '@core/samples.gen'
import { chatter, chorus, level } from './voices.ts'
import { file } from '@core/files'

const ctx = audio.ctx
const r = random(8)

/** A placed input: whatever is connected to it comes from there. */
function spot(p: Vector3 | null, o: { near?: number; room?: number; low?: number; bus?: 'world' | 'foley' | 'voice' } = {}) {
  const g = ctx.createGain()
  g.gain.value = 0
  const low = ctx.createBiquadFilter()
  low.type = 'lowpass'; low.frequency.value = o.low ?? 18000; low.Q.value = 0.4
  g.connect(low)
  let tail: AudioNode = low
  if (p) {
    const n = ctx.createPanner()
    n.panningModel = 'HRTF'; n.distanceModel = 'inverse'; n.refDistance = o.near ?? 1; n.rolloffFactor = 0.8
    n.positionX.value = p.x; n.positionY.value = p.y; n.positionZ.value = p.z
    low.connect(n); tail = n
  }
  tail.connect(audio.buses[o.bus ?? 'world'].input)
  const send = ctx.createGain()
  send.gain.value = o.room ?? 0.2
  tail.connect(send).connect(audio.wet)
  return { in: g, low, send, to: (v: number, s = 0.05, at = 0) => g.gain.setTargetAtTime(v, ctx.currentTime + at, Math.max(0.002, s / 3)) }
}

function humm(freqs: [number, number][], out: AudioNode, detune = 0) {
  const oscs = freqs.map(([f, a]) => {
    const o = ctx.createOscillator(), g = ctx.createGain()
    o.frequency.value = f; g.gain.value = a; o.detune.value = (r() - 0.5) * detune
    o.connect(g).connect(out); o.start()
    return { o, f, g }
  })
  return { bend(k: number, s: number, at = 0) { for (const x of oscs) x.o.frequency.setTargetAtTime(x.f * k, ctx.currentTime + at, s / 3) } }
}

function render(seconds: number, f: (t: number, i: number) => number, peak = 0.8) {
  const n = Math.ceil(ctx.sampleRate * seconds)
  const b = ctx.createBuffer(1, n, ctx.sampleRate)
  const d = b.getChannelData(0)
  for (let i = 0; i < n; i++) d[i] = f(i / ctx.sampleRate, i)
  return level(b, peak)
}
const white = () => Math.random() * 2 - 1

// recordings from the shared library; every one of them has something made here to fall back on
const TAPES = ['fridge-hum', 'fridge-stop', 'table-fan', 'street-balcony', 'night-crickets', ...[1, 2, 3, 4].map((i) => 'crowd-ohh-0' + i), ...[1, 2, 3, 4, 5, 6, 7].map((i) => 'dog-far-0' + i), ...[1, 2, 4, 5, 6].map((i) => 'match-strike-0' + i)]
const tape: Record<string, AudioBuffer | undefined> = {}
const fetchTapes = () => Promise.all(TAPES.map(async (n) => {
  try { tape[n] = await ctx.decodeAudioData(await (await fetch(file(samples[n].url))).arrayBuffer()) } catch {}
}))
/** A stretch of a recording with a soft end, placed somewhere. */
function piece(n: string, o: { gain: number; at: { x: number; y: number; z: number }; near: number; from: number; hold: number; fade: number; low?: number; room?: number; delay?: number; rate?: number; bus?: 'world' | 'voice' }) {
  const b = tape[n]
  if (!b || ctx.state !== 'running') return false
  const s = ctx.createBufferSource(), g = ctx.createGain(), low = ctx.createBiquadFilter(), p = ctx.createPanner(), send = ctx.createGain()
  const t = ctx.currentTime + (o.delay ?? 0)
  s.buffer = b; s.playbackRate.value = o.rate ?? 1
  g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(o.gain, t + 0.012); g.gain.setValueAtTime(o.gain, t + o.hold); g.gain.linearRampToValueAtTime(0, t + o.hold + o.fade)
  low.type = 'lowpass'; low.frequency.value = o.low ?? 18000; low.Q.value = 0.4
  p.panningModel = 'HRTF'; p.refDistance = o.near; p.positionX.value = o.at.x; p.positionY.value = o.at.y; p.positionZ.value = o.at.z
  send.gain.value = o.room ?? 0.3
  s.connect(g).connect(low).connect(p).connect(audio.buses[o.bus ?? 'world'].input); p.connect(send).connect(audio.wet)
  s.start(t, o.from); s.stop(t + o.hold + o.fade + 0.02)
  return true
}

export type Sound = ReturnType<typeof soundscape>

export function soundscape() {
  audio.room({ seconds: 0.62, damp: 0.45, level: 0.5, early: 0.35 })
  let ready = false

  // --- things on the mains, one voice each
  const fridge = spot(new Vector3(FRIDGE.x, 0.35, FRIDGE.z), { near: 1.5, room: 0.22 })
  const fridgeOwn = ctx.createGain(); fridgeOwn.gain.value = 1; fridgeOwn.connect(fridge.in)
  const fridgeHum = humm([[49.6, 0.5], [99.3, 0.62], [148.8, 0.2], [198.4, 0.23], [297.7, 0.09], [396.6, 0.035]], fridgeOwn, 4)
  let fridgeTape: AudioBufferSourceNode | null = null
  const thrum = ctx.createGain(); thrum.gain.value = 1
  const thrumLfo = ctx.createOscillator(), thrumAmt = ctx.createGain()
  thrumLfo.frequency.value = 0.71; thrumAmt.gain.value = 0.1; thrumLfo.connect(thrumAmt).connect(fridge.in.gain); thrumLfo.start()
  const gas = ctx.createBufferSource(); gas.buffer = audio.noise('brown'); gas.loop = true
  const gasG = ctx.createGain(); gasG.gain.value = 0.55; const gasF = ctx.createBiquadFilter(); gasF.type = 'bandpass'; gasF.frequency.value = 260; gasF.Q.value = 0.7
  gas.connect(gasF).connect(gasG).connect(fridge.in); gas.start()

  const tube = spot(new Vector3().lerpVectors(TUBE.a, TUBE.b, 0.5), { near: 1, room: 0.12 })
  const buzzShape = ctx.createBiquadFilter(); buzzShape.type = 'bandpass'; buzzShape.frequency.value = 1900; buzzShape.Q.value = 0.5
  buzzShape.connect(tube.in)
  humm(Array.from({ length: 22 }, (_, i) => [100 * (i + 1), 0.16 / (1 + i * 0.16) * (i % 2 ? 1 : 0.6)] as [number, number]), buzzShape, 0)

  const fanAt = new Vector3().copy(FAN)
  const fanAir = spot(fanAt, { near: 1.6, room: 0.16 })
  const fanNoise = ctx.createBufferSource(); fanNoise.buffer = audio.noise('pink'); fanNoise.loop = true
  const fanTone = ctx.createBiquadFilter(); fanTone.type = 'lowpass'; fanTone.frequency.value = 700; fanTone.Q.value = 0.3
  fanNoise.connect(fanTone).connect(fanAir.in); fanNoise.start()
  const fanMotor = spot(fanAt, { near: 1.2, room: 0.1 })
  const motorHum = humm([[100, 0.5], [200, 0.22], [300, 0.1], [601, 0.03]], fanMotor.in)

  const set = spot(SCREEN.c, { near: 1.3, room: 0.18 })
  const box = ctx.createBiquadFilter(); box.type = 'bandpass'; box.frequency.value = 1150; box.Q.value = 0.42
  const boxy = ctx.createBiquadFilter(); boxy.type = 'peaking'; boxy.frequency.value = 760; boxy.Q.value = 1.4; boxy.gain.value = 6
  box.connect(boxy).connect(set.in)
  const talk = ctx.createGain(); talk.gain.value = 0.5; talk.connect(box)
  const stand = ctx.createGain(); stand.gain.value = 0.34; stand.connect(box)

  // --- the street: what needs electricity and what does not
  const doorAt = new Vector3(0.8, 1.3, -3.6)
  const mains = spot(doorAt, { near: 2.2, room: 0.1, low: 1500 })
  humm([[50, 0.35], [100, 0.4], [150.6, 0.2], [199, 0.18], [251, 0.08], [301.5, 0.07]], mains.in, 14)
  const pumps = ctx.createBufferSource(); pumps.buffer = audio.noise('pink'); pumps.loop = true
  const pumpsF = ctx.createBiquadFilter(); pumpsF.type = 'bandpass'; pumpsF.frequency.value = 480; pumpsF.Q.value = 0.6
  const pumpsG = ctx.createGain(); pumpsG.gain.value = 0.9
  pumps.connect(pumpsF).connect(pumpsG).connect(mains.in); pumps.start()
  const sets = spot(doorAt, { near: 2.2, room: 0.35, low: 1300 })
  const road = spot(doorAt, { near: 2.4, room: 0.12, low: 900 })
  const rumble = ctx.createBufferSource(); rumble.buffer = audio.noise('brown', 9); rumble.loop = true; rumble.connect(road.in); rumble.start()
  const wind = spot(doorAt, { near: 2.2, room: 0.05, low: 1400 })
  const gustN = ctx.createBufferSource(); gustN.buffer = audio.noise('pink', 7); gustN.loop = true
  const gustF = ctx.createBiquadFilter(); gustF.type = 'bandpass'; gustF.frequency.value = 420; gustF.Q.value = 0.5
  gustN.connect(gustF).connect(wind.in); gustN.start()
  const people = spot(new Vector3(0.6, 0.6, -7), { near: 3, room: 0.5, low: 1500, bus: 'voice' })

  const moped = (() => {
    const g = ctx.createGain(), low = ctx.createBiquadFilter(), pan = ctx.createPanner(), send = ctx.createGain(), beat = ctx.createGain()
    g.gain.value = 0; low.type = 'lowpass'; low.frequency.value = 620; low.Q.value = 1.2
    pan.panningModel = 'HRTF'; pan.refDistance = 7; pan.rolloffFactor = 1.3
    const voice = humm([[41, 0.5], [82, 0.6], [123, 0.42], [164, 0.3], [205, 0.22], [246, 0.18], [328, 0.12], [451, 0.08]], beat, 6)
    const lfo = ctx.createOscillator(), amt = ctx.createGain(); lfo.type = 'sawtooth'; lfo.frequency.value = 20.5; amt.gain.value = 0.5; lfo.connect(amt).connect(beat.gain); lfo.start()
    beat.connect(low).connect(g).connect(pan).connect(audio.buses.world.input)
    send.gain.value = 0.35; pan.connect(send).connect(audio.wet)
    return { gain: g, pan, voice }
  })()

  // --- the flame, at the hand
  // always there, never heard until the rest stops
  const crickets = spot(new Vector3(4, -5, -9), { near: 5, room: 0.1, low: 7000 })
  const flame = spot(PLATE_IN.clone(), { near: 0.5, room: 0.05, low: 700 })
  const flameN = ctx.createBufferSource(); flameN.buffer = audio.noise('brown', 5); flameN.loop = true; flameN.connect(flame.in); flameN.start()

  // --- small sounds made once
  const buf: Record<string, AudioBuffer> = {}
  const wood = (f: number, d: number, bright: number) => render(d * 6, (t) => Math.sin(6.283 * f * t) * Math.exp(-t / d) + Math.sin(6.283 * f * 2.71 * t) * 0.4 * Math.exp(-t / (d * 0.4)) + white() * bright * Math.exp(-t / 0.004))
  buf.trip = render(0.35, (t) => white() * Math.exp(-t / 0.0022) + Math.sin(6.283 * 210 * t) * 0.5 * Math.exp(-t / 0.018) + Math.sin(6.283 * 61 * t) * 0.7 * Math.exp(-t / 0.05))
  buf.relay = render(0.2, (t) => white() * Math.exp(-t / 0.0012) + Math.sin(6.283 * 1450 * t) * 0.35 * Math.exp(-t / 0.007) + (t > 0.021 ? white() * 0.4 * Math.exp(-(t - 0.021) / 0.001) : 0))
  buf.click = render(0.16, (t) => white() * Math.exp(-t / 0.0014) + Math.sin(6.283 * 890 * t) * 0.5 * Math.exp(-t / 0.009) + Math.sin(6.283 * 240 * t) * 0.5 * Math.exp(-t / 0.014))
  buf.tick = render(0.09, (t) => white() * 0.6 * Math.exp(-t / 0.0008) + Math.sin(6.283 * 2350 * t) * 0.5 * Math.exp(-t / 0.004) + Math.sin(6.283 * 610 * t) * 0.4 * Math.exp(-t / 0.008))
  buf.ping = render(0.8, (t) => Math.sin(6.283 * 2870 * t) * Math.exp(-t / 0.05) + Math.sin(6.283 * 4310 * t) * 0.6 * Math.exp(-t / 0.03) + white() * 0.5 * Math.exp(-t / 0.001))
  buf.thump = render(0.5, (t) => Math.sin(6.283 * (46 + 34 * Math.exp(-t / 0.03)) * t) * Math.exp(-t / 0.085) + white() * 0.16 * Math.exp(-t / 0.008) + Math.sin(6.283 * 133 * t) * 0.28 * Math.exp(-t / 0.04))
  buf.glass = render(0.9, (t) => Math.sin(6.283 * 2210 * t) * Math.exp(-t / 0.09) + Math.sin(6.283 * 3560 * t) * 0.7 * Math.exp(-t / 0.05) + Math.sin(6.283 * 5920 * t) * 0.35 * Math.exp(-t / 0.03))
  buf.steel = render(1.3, (t) => Math.sin(6.283 * 1180 * t) * Math.exp(-t / 0.16) + Math.sin(6.283 * 2790 * t) * 0.6 * Math.exp(-t / 0.13) + Math.sin(6.283 * 4630 * t) * 0.4 * Math.exp(-t / 0.08) + white() * 0.4 * Math.exp(-t / 0.002))
  buf.wood = wood(185, 0.02, 0.6)
  buf.foot = render(0.22, (t) => (Math.sin(6.283 * 74 * t) * Math.exp(-t / 0.028) + white() * 0.12 * Math.exp(-t / 0.018)) * Math.min(1, t / 0.004))
  buf.slap = render(0.12, (t) => white() * Math.exp(-t / 0.011) * Math.min(1, t / 0.002))
  buf.bark = render(0.3, (t) => { const f = 420 + 330 * Math.exp(-((t - 0.05) ** 2) / 0.0022); const ph = 6.283 * f * t; return (Math.sin(ph) + 0.7 * Math.sin(ph * 2.02) + 0.5 * Math.sin(ph * 3.05) + white() * 0.6) * Math.min(1, t / 0.012) * Math.exp(-Math.max(0, t - 0.06) / 0.045) })
  buf.gecko = render(0.06, (t) => Math.sin(6.283 * (2500 - t * 9000) * t) * Math.exp(-t / 0.009) + white() * 0.4 * Math.exp(-t / 0.004))
  buf.bat = render(0.25, (t) => Math.sin(6.283 * 720 * t) * Math.exp(-t / 0.013) + white() * 0.7 * Math.exp(-t / 0.003) + Math.sin(6.283 * 1650 * t) * 0.4 * Math.exp(-t / 0.008))
  buf.clap = render(0.09, (t) => white() * Math.exp(-t / 0.009) * Math.min(1, t / 0.001))
  buf.flare = render(1.3, (t) => white() * (Math.min(1, t / 0.018) * Math.exp(-t / 0.2) + 0.09 * Math.exp(-t / 0.7)) * (0.7 + 0.3 * Math.sin(t * 190 + Math.sin(t * 71) * 3)) + (Math.random() < 0.004 * Math.exp(-t / 0.3) ? white() * 3 : 0))
  buf.puff = render(0.7, (t) => white() * Math.min(1, t / 0.05) * Math.exp(-Math.max(0, t - 0.08) / 0.13))
  buf.whistle = render(3.4, (t) => {
    const e = Math.min(1, t / 0.5) ** 2 * (t > 2.4 ? Math.exp(-(t - 2.4) / 0.22) : 1)
    const ph = 6.283 * (2350 * t + 5 * Math.sin(t * 37)) + Math.sin(t * 190) * 0.8
    return e * (white() * 0.75 + Math.sin(ph) * 0.42 * Math.min(1, t) + Math.sin(ph * 1.51) * 0.16)
  })
  let ohh: AudioBuffer | null = null, yay: AudioBuffer | null = null, murmur: AudioBuffer | null = null, comms: AudioBuffer | null = null, arena: AudioBuffer | null = null

  const once = (b: AudioBuffer | null | undefined, o: Parameters<typeof audio.playBuffer>[1]) => { if (b && ctx.state === 'running') audio.playBuffer(b, o) }
  const loop = (b: AudioBuffer, to: AudioNode, gain = 1) => { const s = ctx.createBufferSource(), g = ctx.createGain(); s.buffer = b; s.loop = true; g.gain.value = gain; s.connect(g).connect(to); s.start(0, Math.random() * b.duration); return s }

  let turned = 0
  let fanOn = 0
  const at = (x: number, y: number, z: number) => ({ x, y, z })
  const top = at(FRIDGE.x, 1.45, FRIDGE.z), low = at(FRIDGE.x, 0.35, FRIDGE.z)

  const s = {
    buf,
    async warm() {
      const rate = ctx.sampleRate
      const tapes = fetchTapes()
      ;[ohh, yay, murmur, comms, arena] = await Promise.all([
        chorus(rate, { seconds: 4.2, voices: 34, seed: 5, attack: 0.14, late: 0.24, push: 0.35, each: [1.1, 2.3], mouth: [[0, 640, 1010, 2500], [0.25, 520, 860, 2450], [1, 400, 760, 2400]], tune: [[0, 0.98], [0.16, 1.2], [1, 0.72]] }),
        chorus(rate, { seconds: 5.2, voices: 40, seed: 12, attack: 0.09, late: 0.42, push: 0.95, each: [1.0, 2.6], mouth: [[0, 380, 2050, 2800], [0.2, 640, 1650, 2650], [0.5, 760, 1280, 2600], [1, 700, 1180, 2500]], tune: [[0, 1.25], [0.25, 1.75], [0.6, 1.65], [1, 1.15]] }),
        chatter(rate, 14, 9, 21, 0.95), chatter(rate, 11, 1, 77, 1.25),
        chorus(rate, { seconds: 7, voices: 26, seed: 31, attack: 0.9, late: 1.8, push: 0.5, each: [3, 6], mouth: [[0, 600, 1100, 2500], [1, 560, 1050, 2500]], tune: [[0, 1], [0.5, 1.12], [1, 1]] }),
      ])
      await tapes
      ready = true
      if (ctx.state === 'running') s.open()
    },
    /** Starts the voices that need rendered buffers. */
    open() {
      if (!ready || opened) return
      opened = true
      loop(comms!, talk); loop(arena!, stand); loop(murmur!, people.in, 1); loop(murmur!, sets.in, 0.5); loop(arena!, sets.in, 0.3)
      if (tape['fridge-hum']) { fridgeTape = loop(tape['fridge-hum'], fridge.in, 3.4); fridgeOwn.gain.value = 0.5 }
      if (tape['table-fan']) loop(tape['table-fan'], fanTone, 3)
      if (tape['street-balcony']) loop(tape['street-balcony'], road.in, 2.2)
      if (tape['night-crickets']) loop(tape['night-crickets'], crickets.in, 1)
    },

    /** Everything continuous, every frame, from the same numbers the picture uses. */
    frame(n: { fridge: number; tube: number; tv: number; street: number; fan: number; fanOn: number; dark: boolean; t: number; gust: number; outside: number; flame: number; lean: number; flameAt: Vector3 }) {
      if (ctx.state !== 'running') return
      s.open()
      fridge.to(n.fridge * 0.3, 0.05)
      thrumAmt.gain.setTargetAtTime(0.03 * n.fridge, ctx.currentTime, 0.05)
      tube.to(n.tube * 0.055, 0.02)
      set.to(n.tv * 1.15, 0.03)
      mains.to(n.street * 0.24 * (0.7 + 0.5 * n.outside), 0.12)
      sets.to(n.street * 0.17, 0.12)
      road.to((n.dark ? 0.16 : 0.62) * (0.7 + 0.5 * n.outside), 1.2)
      road.low.frequency.setTargetAtTime(500 + 900 * n.outside, ctx.currentTime, 0.2)
      const hush = n.dark ? clamp((n.t - 7) / 9) * (1 - 0.45 * clamp((n.t - 45) / 25)) : 0.12
      people.to(hush * 0.24 * (0.6 + 0.6 * n.outside), 0.8)
      crickets.to(n.dark ? clamp((n.t - 11) / 24) * (0.12 + 0.2 * n.outside) : 0, 1.5)
      wind.to(n.gust * (0.16 + 0.34 * n.outside), 0.12)
      gustF.frequency.setTargetAtTime(280 + 700 * n.gust, ctx.currentTime, 0.12)
      flame.to(n.flame * (0.05 + clamp(n.lean) * 0.9), 0.04)
      flame.low.frequency.setTargetAtTime(260 + 900 * clamp(n.lean), ctx.currentTime, 0.04)
      // the fan: a continuous wash when fast, and every single blade as it slows
      const w = n.fan
      fanAir.to(0.3 * clamp(w / 26) ** 1.7, 0.08)
      fanTone.frequency.setTargetAtTime(180 + 640 * clamp(w / 26), ctx.currentTime, 0.1)
      if (n.fanOn !== fanOn) { fanMotor.to(n.fanOn ? 0.045 : 0, n.fanOn ? 1.2 : 0.02); fanOn = n.fanOn; if (n.fanOn) motorHum.bend(1, 0.1) }
      const was = Math.floor(turned / 2.0944)
      turned += w * dtOf()
      const is = Math.floor(turned / 2.0944)
      if (is !== was && w > 0.35) {
        const slow = clamp(1 - w / 26)
        const len = clamp(1.15 / w, 0.05, 1.1)
        const b = audio.noise('pink')
        const g = 0.028 + 0.1 * slow * clamp(w / 5) + 0.012 * r()
        const src = ctx.createBufferSource(), f = ctx.createBiquadFilter(), e = ctx.createGain()
        src.buffer = b; f.type = 'bandpass'; f.Q.value = 0.9
        const now = ctx.currentTime
        const hz = 190 + 30 * w + (is % 3) * 26
        f.frequency.setValueAtTime(hz * 0.7, now); f.frequency.linearRampToValueAtTime(hz * 1.25, now + len * 0.4); f.frequency.linearRampToValueAtTime(hz * 0.6, now + len)
        e.gain.setValueAtTime(0, now); e.gain.linearRampToValueAtTime(g * 3.2, now + len * 0.42); e.gain.linearRampToValueAtTime(0, now + len)
        src.connect(f).connect(e).connect(bladeOut.in)
        src.start(now, Math.random() * 4, len + 0.02)
        // one blade is a little loose
        if (is % 3 === 0) once(buf.tick, { gain: 0.05 + 0.07 * slow, rate: 0.55, at: fanAt, near: 1.2, room: 0.2, lowpass: 2200, spread: 0.06 })
      }
    },

    // --- the cut, in order
    trip() { once(buf.trip, { gain: 0.24, at: at(-0.1, 1.4, ROOM.z0), room: 0.3 }); once(buf.trip, { gain: 0.5, at: at(0.6, -4, -14), near: 5, room: 0.7, lowpass: 900, rate: 0.62 }) },
    tubeDies() { tube.to(0, 0.006); once(buf.ping, { gain: 0.05, at: TUBE.a, room: 0.2, rate: 0.9 }) },
    screenDies() {
      once(buf.puff, { gain: 0.06, at: SCREEN.c, room: 0.1, highpass: 3000, rate: 1.6 })
      for (let i = 0; i < 4; i++) once(buf.tick, { gain: 0.03, at: SCREEN.c, delay: 0.5 + i * i * 0.5 + r() * 0.3, rate: 1.4 + r() * 0.5, room: 0.1 })
    },
    /** The half second. A compressor losing its footing: slower, heavier, and then a last knock that moves the bottles. */
    fridgeStops() {
      const now = ctx.currentTime
      fridgeHum.bend(0.8, 0.42); fridgeHum.bend(0.46, 0.16, 0.3)
      fridge.in.gain.cancelScheduledValues(now)
      fridge.in.gain.setTargetAtTime(0.4, now, 0.03); fridge.in.gain.setTargetAtTime(0.2, now + 0.2, 0.08); fridge.in.gain.setTargetAtTime(0, now + 0.44, 0.022)
      if (fridgeTape) { const r2 = fridgeTape.playbackRate; r2.setTargetAtTime(0.82, now, 0.14); r2.setTargetAtTime(0.5, now + 0.3, 0.05); r2.setValueAtTime(1, now + 1.5) }
      piece('fridge-stop', { gain: 2.65, at: low, near: 1.5, from: 4.43, hold: 0.8, fade: 0.25, room: 0.35, delay: 0.34 })
      const beats = [0.05, 0.135, 0.235, 0.355, 0.51]
      beats.forEach((d, i) => once(buf.thump, { gain: 0.21 + i * 0.075, at: low, near: 1.5, delay: d, rate: 1.15 - i * 0.07, room: 0.3 }))
      once(buf.glass, { gain: 0.05, at: top, near: 1.3, delay: 0.38, room: 0.3, rate: 0.94 })
      once(buf.glass, { gain: 0.09, at: top, near: 1.3, delay: 0.525, room: 0.35 }); once(buf.glass, { gain: 0.055, at: top, near: 1.3, delay: 0.565, room: 0.35, rate: 1.19 }); once(buf.glass, { gain: 0.03, at: top, near: 1.3, delay: 0.61, room: 0.35, rate: 1.17 })
      once(buf.steel, { gain: 0.03, at: top, near: 1.3, delay: 0.53, room: 0.35, rate: 1.3 })
      for (let i = 0; i < 5; i++) once(buf.tick, { gain: 0.045 - i * 0.006, at: low, delay: 1.9 + i * 0.9 + i * i * 0.55 + r() * 0.3, rate: 0.7 + r() * 0.5, room: 0.35 })
      fridgeHum.bend(1, 0.01, 1.5)
    },
    stabiliser() { once(buf.relay, { gain: 0.16, at: at(FRIDGE.x, 1.86, ROOM.z0 + 0.1), room: 0.25 }) },
    ohh() {
      const real = piece('crowd-ohh-01', { gain: 1.35, at: at(1.5, -1, -11), near: 5.5, from: 0.24, hold: 1.25, fade: 0.9, low: 2100, room: 0.7, bus: 'voice' })
      piece('crowd-ohh-03', { gain: 0.8, at: at(-15, 1, -14), near: 7, from: 0.02, hold: 1.1, fade: 0.8, low: 1100, room: 0.9, delay: 0.36, rate: 0.93, bus: 'voice' })
      const k = real ? 0.45 : 1
      once(ohh, { gain: 0.95 * k, at: at(1.5, -1, -11), near: 5.5, room: 0.75, lowpass: 2300, bus: 'voice' })
      once(ohh, { gain: 0.5, at: at(-14, 1, -14), near: 7, room: 0.9, lowpass: 1300, delay: 0.33, rate: 0.94, bus: 'voice' })
      once(ohh, { gain: 0.42, at: at(22, 2, -16), near: 7, room: 0.9, lowpass: 1100, delay: 0.52, rate: 1.05, bus: 'voice' })
    },
    dog(x: number, z: number, n: number, g = 0.5) {
      const i = 1 + Math.floor(r() * 7)
      if (piece('dog-far-0' + i, { gain: g * 1.5, at: at(x, -7, z), near: 6, from: 0, hold: 3, fade: 0.3, low: 3200, room: 0.5 })) return
      let d = 0; for (let i = 0; i < n; i++) { once(buf.bark, { gain: g * (0.7 + r() * 0.4), at: at(x, -7, z), near: 6, delay: d, rate: 0.9 + r() * 0.12, room: 0.8, lowpass: 1900 }); d += 0.24 + r() * 0.28 + (r() < 0.25 ? 0.6 : 0) }
    },
    gecko() { let d = 0; for (let i = 0; i < 6; i++) { once(buf.gecko, { gain: 0.12 - i * 0.008, at: at(-1.6, 2.5, 1.2), delay: d, room: 0.4, spread: 0.03 }); d += 0.17 + i * 0.018 } },
    cooker(g: number) { once(buf.whistle, { gain: g, at: at(9, 1.5, -13), near: 5, room: 0.6, lowpass: 4200, spread: 0.02 }) },
    kitchenCooker() { once(buf.whistle, { gain: 0.24, at: BULB, near: 1.4, room: 0.5, lowpass: 5200 }) },
    clock() { once(buf.tick, { gain: 0.055, at: at(0.1, 1.95, 2.45), near: 0.9, room: 0.35, spread: 0.02, rate: 0.9 }) },
    bat() { if (set.in.gain.value > 0.05) { const b = ctx.createBufferSource(); b.buffer = buf.bat; const g = ctx.createGain(); g.gain.value = 0.7; b.connect(g).connect(box); b.start() } },
    /** The stadium leans forward. */
    roar(v: number, seconds: number) { stand.gain.setTargetAtTime(0.3 + v, ctx.currentTime, seconds / 3) },

    // --- the return
    yay() {
      const real = piece('crowd-ohh-02', { gain: 1.02, at: at(2, -1, -11), near: 5.5, from: 0, hold: 3, fade: 0.8, low: 3600, room: 0.6, delay: 0.42, bus: 'voice' })
      piece('crowd-ohh-04', { gain: 0.72, at: at(-20, 0, -15), near: 7, from: 0, hold: 2.6, fade: 1, low: 1800, room: 0.9, bus: 'voice' })
      piece('crowd-ohh-03', { gain: 0.5, at: at(19, 2, -15), near: 7, from: 0, hold: 2.8, fade: 1, low: 1500, room: 0.9, delay: 0.75, rate: 1.05, bus: 'voice' })
      const k = real ? 0.25 : 0.7
      once(yay, { gain: 0.6 * k, at: at(-20, 0, -15), near: 7, room: 0.9, lowpass: 1700, bus: 'voice' })
      once(yay, { gain: k, at: at(2, -1, -11), near: 5.5, room: 0.7, lowpass: 3400, delay: 0.42, bus: 'voice' })
      once(yay, { gain: 0.45, at: at(18, 2, -15), near: 7, room: 0.9, lowpass: 1500, delay: 0.7, rate: 1.06, bus: 'voice' })
      for (let i = 0; i < 46; i++) once(buf.clap, { gain: 0.05 + r() * 0.09, at: at(-8 + r() * 18, -2 + r() * 6, -13), near: 5, delay: 0.7 + r() * 2.8, rate: 0.7 + r() * 0.5, room: 0.6, lowpass: 3000 })
      // somebody can whistle with two fingers
      const now = ctx.currentTime + 1.0
      const o = ctx.createOscillator(), g = ctx.createGain(), w = spot(new Vector3(-7, 1, -13), { near: 5, room: 0.9 })
      o.frequency.setValueAtTime(1500, now); o.frequency.exponentialRampToValueAtTime(2650, now + 0.16); o.frequency.setValueAtTime(2600, now + 0.3); o.frequency.exponentialRampToValueAtTime(1450, now + 0.52)
      g.gain.setValueAtTime(0, now); g.gain.linearRampToValueAtTime(0.11, now + 0.05); g.gain.setValueAtTime(0.11, now + 0.4); g.gain.linearRampToValueAtTime(0, now + 0.56)
      w.to(1, 0.01); o.connect(g).connect(w.in); o.start(now); o.stop(now + 0.6)
    },
    fridgeStarts() {
      fridgeHum.bend(0.6, 0.002); fridgeHum.bend(1, 0.5, 0.05)
      once(buf.relay, { gain: 0.15, at: low }); once(buf.thump, { gain: 0.95, at: low, near: 1.5, room: 0.35 }); once(buf.thump, { gain: 0.4, at: low, near: 1.5, delay: 0.09, rate: 1.2, room: 0.3 })
      for (let i = 0; i < 6; i++) once(i % 2 ? buf.glass : buf.steel, { gain: 0.075 - i * 0.01, at: top, near: 1.3, delay: 0.03 + i * 0.045 + r() * 0.01, rate: 1 + r() * 0.25, room: 0.3 })
    },
    starter(k: number) { once(buf.ping, { gain: 0.1 + 0.05 * k, at: TUBE.b, room: 0.3, spread: 0.05 }); once(buf.relay, { gain: 0.05, at: TUBE.a, rate: 1.4 }) },
    switchFlick() { once(buf.click, { gain: 0.3, at: at(-0.1, 1.36, ROOM.z0), room: 0.35, spread: 0.04 }) },

    // --- hands
    foot(p: Vector3, hard: number) { once(buf.foot, { gain: 0.26 * hard, at: at(p.x, 0, p.z), near: 1, room: 0.25, spread: 0.08 }); once(buf.slap, { gain: 0.03 * hard, at: at(p.x, 0, p.z), near: 1, delay: 0.012, lowpass: 2600, spread: 0.1, room: 0.2 }) },
    toe() { once(buf.wood, { gain: 0.55, at: at(-0.4, 0.3, 0.5), room: 0.3, rate: 0.7 }); once(buf.steel, { gain: 0.09, at: PLATE_IN, delay: 0.03, room: 0.3 }); once(buf.glass, { gain: 0.03, at: PLATE_IN, delay: 0.07, room: 0.3, rate: 0.7 }) },
    plateDown(p: Vector3, v = 1) { once(buf.steel, { gain: 0.085 * v, at: p, near: 0.7, room: 0.25, rate: 0.93, spread: 0.03 }); once(buf.wood, { gain: 0.24 * v, at: p, near: 0.7, room: 0.2 }) },
    plateUp(p: Vector3) { once(buf.steel, { gain: 0.03, at: p, near: 0.7, room: 0.2, rate: 1.12 }); once(buf.slap, { gain: 0.03, at: p, near: 0.7, lowpass: 1800 }) },
    boxRattle(p: Vector3, g = 1) { for (let i = 0; i < 6; i++) once(buf.tick, { gain: (0.02 + r() * 0.05) * g, at: p, near: 0.5, delay: r() * 0.12, rate: 0.7 + r() * 0.9, room: 0.08, lowpass: 5200 }) },
    flare(p: Vector3) {
      const n = 'match-strike-0' + [1, 2, 4, 5, 6][Math.floor(r() * 5)]
      const real = piece(n, { gain: 1.15, at: p, near: 0.5, from: 0.04, hold: 1.2, fade: 0.4, room: 0.14 })
      once(buf.flare, { gain: real ? 0.14 : 0.45, at: p, near: 0.5, room: 0.16, highpass: 500, spread: 0.06 }) },
    blow(p: Vector3) { once(buf.puff, { gain: 0.4, at: p, near: 0.5, room: 0.1, lowpass: 1500, highpass: 160, spread: 0.06 }) },
    catches(p: Vector3) { once(buf.puff, { gain: 0.09, at: p, near: 0.5, room: 0.05, lowpass: 900, rate: 0.8 }) },
    /** A tired four-stroke, somewhere between here and the end of the lane. `rev` 0 is silence. */
    scooter(p: Vector3, rev: number) {
      if (ctx.state !== 'running') return
      const now = ctx.currentTime
      moped.gain.gain.setTargetAtTime(rev > 0 ? 0.15 + rev * 0.2 : 0, now, 0.12)
      moped.pan.positionX.setTargetAtTime(p.x, now, 0.05); moped.pan.positionY.setTargetAtTime(p.y, now, 0.05); moped.pan.positionZ.setTargetAtTime(p.z, now, 0.05)
      moped.voice.bend(0.75 + rev * 0.9, 0.2)
    },
    scrape: audio.friction({ tone: [2100, 7600], grain: 0.028, density: [60, 210], gain: 0.55, kind: 'white', q: 0.8, room: 0.1 }),
  }
  let opened = false
  const bladeOut = spot(fanAt, { near: 1.7, room: 0.14 })
  bladeOut.in.gain.value = 1
  let lastAt = 0
  const dtOf = () => { const d = clamp(ctx.currentTime - lastAt, 0, 0.05); lastAt = ctx.currentTime; return d }
  return s
}
