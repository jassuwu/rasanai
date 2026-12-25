import * as THREE from 'three/webgpu'
import { audio, type PlayOptions, type Voice } from '@core/audio'
import { clamp, damp, drift, random, smooth } from '@core/feel'
import { slices } from './breath.ts'
import type { Rail } from './rail.ts'
import type { Them } from './them.ts'
import type { You } from './you.ts'

/**
 * Everything you hear, driven by the numbers that move the picture. The train is a bed that never repeats, made of
 * its own speed. The breath by your ear is the one near thing, and the longer you stay the more of the room it fills.
 */
const at = (n: string) => `${import.meta.env.BASE_URL}worlds/shoulder/${n}.m4a`
const LINES = { sorry: at('oh-sorry'), five: at('five-more-minutes'), stop: at('should-have-woken-me') }

export function sound(rail: Rail, you: You, her: Them, places: { mouth: THREE.Vector3; shoulder: THREE.Vector3; hand: THREE.Vector3 }) {
  const { ctx, buses } = audio, r = random('rolling stock'), rate = ctx.sampleRate
  void audio.load(...Object.values(LINES))
  audio.room({ seconds: 0.42, damp: 0.62, level: 0.55, early: 0.35 })

  // ---------- small workshop. What it makes is worked out while the title is up, a piece at a time: nothing of it can be heard before.
  const later: (() => void)[] = []
  const buffer = (seconds: number, f: (t: number, i: number) => number, ch = 1) => {
    const n = Math.floor(seconds * rate), b = ctx.createBuffer(ch, n, rate)
    later.push(() => { for (let c = 0; c < ch; c++) { const d = b.getChannelData(c); for (let i = 0; i < n; i++) d[i] = f(i / rate, i) } })
    return b
  }
  /** One-pole noise with a corner frequency, kept as state. */
  const dull = (hz: number) => { let y = 0; const k = 1 - Math.exp((-2 * Math.PI * hz) / rate); return () => (y += (r() * 2 - 1 - y) * k) }
  const filter = (type: BiquadFilterType, hz: number, q = 0.6) => { const f = ctx.createBiquadFilter(); f.type = type; f.frequency.value = hz; f.Q.value = q; return f }
  const gain = (v = 0) => { const g = ctx.createGain(); g.gain.value = v; return g }
  const set = (p: AudioParam, v: number, s = 0.05) => p.setTargetAtTime(v, ctx.currentTime, s)
  /** All of them run over the same two stretches of noise, each from somewhere else. Behind their filters nobody can tell. */
  const loop = (kind: 'pink' | 'brown', speed = 1) => { const long = kind === 'pink' ? 10 : 9, s = ctx.createBufferSource(); s.buffer = audio.noise(kind, long); s.loop = true; s.playbackRate.value = speed; s.start(0, r() * long); return s }
  /** A steady layer: noise through filters into a level that is set each frame. */
  const layer = (kind: 'pink' | 'brown', chain: AudioNode[], out: AudioNode, speed = 1) => {
    const g = gain(0)
    let tail: AudioNode = loop(kind, speed)
    for (const c of chain) { tail.connect(c); tail = c }
    tail.connect(g).connect(out)
    return g.gain
  }

  // ---------- the train
  const world = buses.world.input
  const far = filter('lowpass', 5200, 0.3), train = gain(1)
  train.connect(far).connect(world)
  const roomy = gain(0.12); train.connect(roomy).connect(audio.wet)
  const rumbleF = filter('lowpass', 92, 0.7), rollF = filter('bandpass', 310, 0.55), railF = filter('bandpass', 1150, 1.1), airF = filter('bandpass', 1700, 0.35)
  const rumble = layer('brown', [rumbleF, filter('highpass', 28)], train)
  const roll = layer('brown', [rollF], train, 1.13)
  const sing = layer('pink', [railF], train, 0.9)
  const air = layer('pink', [airF], train)
  const outside = layer('pink', [filter('lowpass', 900, 0.4)], train, 0.8)
  // Traction motor: two saws a hair apart behind a very shut door.
  const motorF = filter('lowpass', 420, 0.8), motor = gain(0), saws = [0, 1].map(() => { const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = 60; o.connect(motorF); o.start(); return o })
  motorF.connect(motor).connect(train)
  // The tubes. You only notice when the train stops.
  const tube = ctx.createOscillator(), tubeG = gain(0); tube.type = 'sawtooth'; tube.frequency.value = 100
  tube.connect(filter('bandpass', 1400, 0.7)).connect(tubeG).connect(train); tube.start()

  // Two real carriages behind the made one, for the hundred small resonances nobody would think to write. A night
  // train gives the floor, shut down below its own rail joints so they never argue with ours. A metro gives the walls.
  const floor = audio.play('train-night-interior', { bus: 'world', loop: true, gain: 0, lowpass: 420, highpass: 38, room: 0 })
  const walls = audio.play('metro-taipei', { bus: 'world', loop: true, gain: 0, lowpass: 1100, highpass: 160, room: 0 })

  /** A wheel meeting a joint, heard through a floor, a seat and a coat. */
  const clacks = Array.from({ length: 6 }, () => {
    const a = dull(420), b = dull(1500), f = 58 + r() * 16, ring = 640 + r() * 420, ph = r() * 6
    return buffer(0.42, (t) => {
      const on = 1 - Math.exp(-t * 900)
      return on * (Math.sin(2 * Math.PI * (f + 34 * Math.exp(-t * 38)) * t) * Math.exp(-t * 17) * 0.72
        + a() * Math.exp(-t * 34) * 3.1 + b() * Math.exp(-t * 95) * 0.85
        + Math.sin(2 * Math.PI * ring * t + ph) * Math.exp(-t * 42) * 0.035 + Math.sin(2 * Math.PI * ring * 2.37 * t) * Math.exp(-t * 70) * 0.018)
    })
  })
  const thuds = Array.from({ length: 3 }, () => { const a = dull(260), b = dull(900); return buffer(0.8, (t) => (1 - Math.exp(-t * 500)) * (Math.sin(2 * Math.PI * (38 + 40 * Math.exp(-t * 22)) * t) * Math.exp(-t * 9) * 0.9 + a() * Math.exp(-t * 15) * 3 + b() * Math.exp(-t * 28) * 0.9)) })
  /** Loose panels, a luggage rack, a hook on a rail. */
  const rattle = buffer(1.1, (() => { const n = dull(3400), hits = Array.from({ length: 15 }, () => [Math.pow(r(), 1.6) * 0.75, 900 + r() * 2200, 0.3 + r() * 0.7]); return (t: number) => { let s = 0; for (const [h, f, k] of hits) if (t > h) { const u = t - h; s += Math.exp(-u * 120) * k * (n() * 0.9 + Math.sin(2 * Math.PI * f * u) * 0.12) } return s * Math.exp(-t * 2.2) } })())
  let side = 0
  rail.on('clack', (k) => {
    side = (side + 1) % 4
    const hollow = rail.mix.bridge, shut = rail.mix.tunnel
    audio.playBuffer(clacks[Math.floor(r() * clacks.length)], {
      bus: 'world', gain: (0.23 + k * 0.2) * (0.45 + 0.55 * rail.power) * (1 + shut * 0.35 + hollow * 0.2), rate: (side % 2 ? 1.06 : 0.97) * (1 - hollow * 0.16), spread: 0.04,
      pan: side < 2 ? 0.5 : -0.35, lowpass: (side < 2 ? 1300 : 2300) + shut * 900, room: 0.16 + hollow * 0.4 + shut * 0.4,
    })
  })
  rail.on('jolt', (k) => {
    audio.playBuffer(thuds[Math.floor(r() * 3)], { bus: 'world', gain: 0.4 * k, spread: 0.08, room: 0.3 })
    audio.playBuffer(rattle, { bus: 'world', gain: 0.24 * k, spread: 0.12, pan: -0.3, room: 0.35, delay: 0.03, lowpass: 5000 })
  })
  // A relay lets go somewhere under the floor, and a little later the tubes tick awake one after another.
  rail.on('dark', () => audio.playBuffer(clacks[0], { bus: 'world', gain: 0.3, rate: 0.72, lowpass: 700, pan: -0.4, room: 0.5 }))
  rail.on('light', () => { audio.playBuffer(clacks[1], { bus: 'world', gain: 0.2, rate: 0.8, lowpass: 900, pan: -0.4, room: 0.5 }); for (let i = 0; i < 6; i++) audio.playBuffer(tick, { bus: 'world', gain: 0.05, delay: 0.25 + i * 0.36 + r() * 0.1, pan: -0.7 + i * 0.16, spread: 0.12, room: 0.7, lowpass: 5200 }) })
  const tick = buffer(0.12, (() => { const n = dull(5200); return (t: number) => (Math.sin(2 * Math.PI * 2350 * t) * 0.35 + n()) * Math.exp(-t * 90) })())
  rail.on('brake', () => audio.playBuffer(squeal, { bus: 'world', gain: 0.055, delay: 7.4 + r(), spread: 0.05, room: 0.5, lowpass: 3600, fade: 0.7 }))
  const squeal = buffer(3.6, (() => { const n = dull(30), m = dull(700); let ph = 0; return (t: number) => { const f = 1480 * (1 - t * 0.035) + n() * 160; ph += (2 * Math.PI * f) / rate; const e = smooth(t, 0, 0.9) * (1 - smooth(t, 2.7, 3.5)); return e * (Math.sin(ph) * 0.4 + Math.sin(ph * 1.503) * 0.16 + Math.sin(ph * 2.01) * 0.08) * (0.5 + m() * 2.4) } })())

  // Doors, at the far end of the car
  const doorAt = { x: -3.2, y: 1.1, z: -1.8 }
  const psst = buffer(1.5, (() => { const n = dull(6500), m = dull(700); return (t: number) => (n() * 1.1 * Math.exp(-t * 7) + m() * 1.6 * smooth(t, 0.12, 0.3) * (1 - smooth(t, 0.8, 1.05))) * (1 - Math.exp(-t * 300)) + (t > 0.98 ? m() * 6 * Math.exp(-(t - 0.98) * 34) : 0) })())
  const bell = (notes: number[], gap: number) => buffer(gap * notes.length + 1.5, (t) => { let s = 0; for (let i = 0; i < notes.length; i++) { const u = t - i * gap; if (u > 0) s += (1 - Math.exp(-u * 240)) * Math.exp(-u * 3.1) * (Math.sin(2 * Math.PI * notes[i] * u) + 0.22 * Math.sin(2 * Math.PI * notes[i] * 2.01 * u) * Math.exp(-u * 5) + 0.08 * Math.sin(2 * Math.PI * notes[i] * 3.98 * u) * Math.exp(-u * 12)) } return s * 0.3 })
  const chime = bell([659.3, 523.3], 0.42), closing = bell([783.9, 783.9, 783.9], 0.3)
  rail.on('doors', () => { audio.playBuffer(psst, { bus: 'world', at: doorAt, near: 1.4, gain: 0.5, room: 0.5, spread: 0.03 }) })
  rail.on('close', () => {
    audio.playBuffer(closing, { bus: 'world', at: doorAt, near: 1.4, gain: 0.17, room: 0.6, lowpass: 2600 })
    audio.playBuffer(psst, { bus: 'world', at: doorAt, near: 1.4, gain: 0.55, room: 0.5, rate: 1.05, delay: 0.1 })
  })

  /**
   * The announcement. Nobody has ever understood one: a voice made only of its tune and its vowels, through a small
   * speaker in the ceiling, at the other end of the car.
   */
  const VOWELS = [[730, 1090, 2440], [530, 1840, 2480], [390, 1990, 2550], [570, 840, 2410], [440, 1020, 2240], [500, 1500, 2500]]
  async function announce(seed: number) {
    const rr = random('announcement ' + seed), words = 2 + Math.floor(rr() * 2)
    const syl: { t: number; d: number; v: number[]; f: number; s: boolean }[] = []
    let t = 0.05
    for (let w = 0; w < words + 2; w++) {
      const n = 2 + Math.floor(rr() * 3)
      for (let i = 0; i < n; i++) { const d = 0.11 + rr() * 0.09 + (i === n - 1 ? 0.07 : 0); syl.push({ t, d, v: VOWELS[Math.floor(rr() * 6)], f: 196 * (1.12 - 0.2 * (w / (words + 2))) * (1 + (i === 0 ? 0.12 : 0) + (rr() - 0.5) * 0.1), s: rr() < 0.35 }); t += d + 0.02 }
      t += w === 1 ? 0.38 : 0.09
    }
    const off = new OfflineAudioContext(1, Math.ceil((t + 0.5) * rate), rate), src = off.createOscillator(), vib = off.createOscillator(), vg = off.createGain(), amp = off.createGain(), out = off.createGain()
    src.type = 'sawtooth'; vib.frequency.value = 5.1; vg.gain.value = 2.4; vib.connect(vg).connect(src.frequency)
    amp.gain.value = 0
    const nb = off.createBufferSource(), ng = off.createGain(), nf = off.createBiquadFilter(); nb.buffer = audio.noise('white', 6); nf.type = 'bandpass'; nf.frequency.value = 2900; ng.gain.value = 0
    nb.connect(nf).connect(ng).connect(out)
    src.connect(amp)
    ;[0, 1, 2].forEach((i) => {
      const f = off.createBiquadFilter(), g = off.createGain(); f.type = 'bandpass'; f.Q.value = [7, 9, 10][i]; g.gain.value = [1, 0.55, 0.22][i]
      for (const s of syl) f.frequency.setTargetAtTime(s.v[i] * 1.1, s.t, 0.03)
      amp.connect(f).connect(g).connect(out)
    })
    for (const s of syl) { src.frequency.setTargetAtTime(s.f, s.t, 0.035); amp.gain.setTargetAtTime(0.8, s.t + 0.015, 0.014); amp.gain.setTargetAtTime(0.02, s.t + s.d * 0.8, 0.022); if (s.s) { ng.gain.setTargetAtTime(0.12, s.t - 0.04, 0.01); ng.gain.setTargetAtTime(0, s.t + 0.02, 0.012) } }
    const hp = off.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 380
    const lp = off.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 1900
    const crush = off.createWaveShaper(); crush.curve = Float32Array.from({ length: 257 }, (_, i) => Math.tanh((i / 128 - 1) * 2.6))
    out.connect(hp).connect(crush).connect(lp).connect(off.destination)
    src.start(); vib.start(); nb.start()
    return off.startRendering()
  }
  const calls: AudioBuffer[] = []
  void Promise.all([1, 2, 3].map(announce)).then((b) => calls.push(...b))
  let said = 0
  const speak = (delay: number) => {
    const o = { bus: 'world' as const, at: { x: -1.7, y: 2.15, z: -0.9 }, near: 1.1 }
    audio.playBuffer(chime, { ...o, gain: 0.1, room: 0.9, lowpass: 2400, delay })
    if (calls.length) audio.playBuffer(calls[said++ % calls.length], { ...o, gain: 0.15, room: 0.95, lowpass: 1500, delay: delay + 1.5 })
  }
  rail.on('brake', () => speak(1.2))
  rail.on('leave', () => { if (r() < 0.7) speak(4.5) })
  rail.on('enter', () => { if (rail.place === 'tunnel') audio.playBuffer(whump, { bus: 'world', gain: 0.55, room: 0.4 }) })
  const whump = buffer(1.6, (() => { const a = dull(140); return (t: number) => a() * 5 * smooth(t, 0, 0.16) * Math.exp(-t * 3.2) })())

  // ---------- them, at your ear
  const near = gain(1), ear = ctx.createPanner()
  ear.panningModel = 'HRTF'; ear.distanceModel = 'inverse'; ear.refDistance = 0.26; ear.rolloffFactor = 0.7
  near.connect(ear).connect(buses.voice.input)
  const nose = filter('bandpass', 1500, 0.5), nose2 = filter('peaking', 2700, 1.6), chest = filter('lowpass', 520, 0.5), mouthF = filter('bandpass', 720, 0.45)
  nose2.gain.value = 7
  const inG = layer('pink', [nose, nose2, filter('lowpass', 5200)], near)
  const outG = layer('pink', [mouthF, filter('lowpass', 2600)], near, 0.86)
  const lowG = layer('brown', [chest], near)
  // The very top of a deep breath catches on something. Nobody would call it a snore.
  const flutter = ctx.createOscillator(), flutterG = gain(0), purr = gain(0)
  flutter.type = 'sawtooth'; flutter.frequency.value = 27; flutter.connect(flutterG).connect(purr.gain); flutter.start()
  loop('pink', 0.7).connect(filter('bandpass', 460, 1.3)).connect(purr).connect(near)

  // A real sleeper's breath, cut into ins and outs and let go by this one's ribs. The layers above fill in between.
  const lungs: { ins: AudioBuffer[]; outs: AudioBuffer[] } = { ins: [], outs: [] }
  let drawing: Voice | null = null
  const breathe = (l: AudioBuffer[], seconds: number, gain: number, lowpass: number) => {
    if (!l.length) return
    const b = l[Math.floor(r() * l.length)]
    drawing?.stop(0.25)
    drawing = audio.playBuffer(b, { bus: 'voice', at: places.mouth, near: 0.26, gain, rate: clamp(b.duration / seconds, 0.86, 1.25), highpass: 260, lowpass, room: 0.025 })
  }

  const voice = (url: string, o: { offset?: number; seconds?: number; gain?: number; rate?: number; delay?: number; lowpass?: number; fade?: number } = {}) =>
    audio.play(url, { bus: 'voice', at: places.mouth, near: 0.34, gain: 0.8, room: 0.07, spread: 0.02, ...o })
  const mm = (k: number) => voice(LINES.five, { offset: 0, seconds: 0.76, gain: 0.2 + 0.3 * k, rate: 0.9 + r() * 0.16, lowpass: 1700 + k * 1400 })

  // ---------- cloth
  const coat = audio.friction({ kind: 'pink', tone: [420, 2500], grain: 0.085, density: [16, 60], gain: 0.34, room: 0.03, q: 0.5 })
  const tweed = audio.friction({ kind: 'brown', tone: [260, 1500], grain: 0.12, density: [12, 38], gain: 0.75, room: 0.03, q: 0.45 })
  const strands = audio.friction({ kind: 'white', tone: [3200, 7600], grain: 0.03, density: [14, 60], gain: 0.05, room: 0, q: 0.9 })
  const fizz = audio.friction({ kind: 'white', tone: [4200, 9800], grain: 0.006, density: [30, 150], gain: 0.07, room: 0, q: 2.4 })
  const crush = Array.from({ length: 3 }, () => { const a = dull(900), b = dull(2600); return buffer(0.75, (t) => (a() * 2.4 * Math.exp(-t * 8) + b() * 0.7 * Math.exp(-t * 11)) * (1 - Math.exp(-t * 110)) * (0.75 + 0.25 * Math.sin(t * 70))) })
  /** Cloth against cloth. The recorded rub lies over the made one and gives it a weave. */
  const cloth = (o: PlayOptions) => { audio.playBuffer(pick(crush), o); const v = audio.pick('fabric-rub', { ...o, gain: (o.gain ?? 1) * 0.7, fade: Math.max(0.03, o.fade ?? 0) }); setTimeout(() => v.stop(0.7), 450 + (o.delay ?? 0) * 1000) }
  /** A head, a scarf and a coat arriving on a coat: heard mostly through your own bones. */
  const weight = Array.from({ length: 3 }, () => { const a = dull(170); return buffer(0.55, (t) => (1 - Math.exp(-t * 260)) * (Math.sin(2 * Math.PI * (52 + 46 * Math.exp(-t * 30)) * t) * Math.exp(-t * 14) * 0.95 + a() * 3.6 * Math.exp(-t * 17))) })
  const puff = Array.from({ length: 2 }, () => { const a = dull(1500), b = dull(420); return buffer(1.2, (t) => (a() * 1.3 + b() * 2) * smooth(t, 0, 0.09) * Math.exp(-t * 3.6)) })
  const pick = <T>(l: T[]) => l[Math.floor(r() * l.length)]
  const sh = { get at() { return places.shoulder } }
  her.on('land', (k) => {
    audio.playBuffer(pick(weight), { gain: 0.56 * k, pan: 0.22, room: 0.02 })
    cloth({ gain: 0.42 * k, at: sh.at, near: 0.3, room: 0.03, spread: 0.06 })
    audio.playBuffer(pick(puff), { bus: 'voice', gain: 0.32 * k, at: places.mouth, near: 0.3, delay: 0.09, room: 0.03, spread: 0.05 })
  })
  her.on('fall', () => cloth({ gain: 0.09, at: sh.at, near: 0.35, rate: 0.75, fade: 0.2, room: 0.03 }))
  her.on('catch', (k) => {
    cloth({ gain: 0.12 * k, at: sh.at, near: 0.4, rate: 1.1, room: 0.04 })
    audio.playBuffer(pick(puff), { bus: 'voice', gain: 0.1 * k, at: places.mouth, near: 0.35, rate: 1.5, room: 0.04 })
  })
  her.on('drop', () => { audio.playBuffer(pick(weight), { gain: 0.3, pan: 0.22, rate: 1.1, room: 0.02 }); cloth({ gain: 0.2, at: sh.at, near: 0.3, room: 0.03 }); audio.playBuffer(pick(puff), { bus: 'voice', gain: 0.2, at: places.mouth, near: 0.3, delay: 0.25, room: 0.03 }) })
  her.on('heavier', () => { cloth({ gain: 0.26, at: sh.at, near: 0.3, rate: 0.62, fade: 0.25, room: 0.02 }); audio.playBuffer(pick(weight), { gain: 0.26, pan: 0.22, rate: 0.8, delay: 0.35, room: 0.02 }); audio.playBuffer(pick(puff), { bus: 'voice', gain: 0.34, at: places.mouth, near: 0.3, rate: 0.7, delay: 0.5, room: 0.03 }) })
  her.on('murmur', (k) => { mm(k); cloth({ gain: 0.12, at: sh.at, near: 0.3, rate: 0.85, delay: 0.3, fade: 0.1, room: 0.02 }) })
  her.on('stir', () => { cloth({ gain: 0.16, at: sh.at, near: 0.3, rate: 0.9, room: 0.02 }); audio.playBuffer(pick(puff), { bus: 'voice', gain: 0.16, at: places.mouth, near: 0.3, rate: 1.4, room: 0.03 }) })
  her.on('mumble', () => voice(LINES.five, { gain: 0.62, lowpass: 3000 }))
  let left = false, spent = false
  her.on('stop', () => { left = true })
  her.on('wake', (k) => {
    cloth({ gain: 0.42, at: sh.at, near: 0.35, rate: 1.05, room: 0.05 })
    audio.playBuffer(pick(puff), { bus: 'voice', gain: 0.2, at: places.mouth, near: 0.3, rate: 1.7, room: 0.05 })
    // Whether they apologise for sleeping or for the stop is only known a moment after this event.
    setTimeout(() => { if (audio.live) { if (left) { voice(LINES.stop, { gain: 0.85, delay: 1.7 }); her.speak([1.9, 2.4, 2.9, 4.1]) } else {
      // A short sleep gets one syllable. The whole apology is for having really been gone, and is not said twice running.
      const whole = her.asleepFor > 25 && !spent, seconds = whole ? undefined : her.asleepFor < 10 || r() < 0.4 ? 0.62 : 1.86
      spent = whole
      const late = 0.5 + 0.3 * (1 - k)
      her.speak([late, late + 0.4, ...(whole || seconds! > 1 ? [late + 1.25, late + 1.75] : []), ...(whole ? [late + 2.25, late + 3.1] : [])])
      voice(LINES.sorry, { gain: whole ? 0.85 : 0.7, seconds, delay: late, rate: whole ? 1 : 0.95 + r() * 0.08 })
    } } left = false }, 30)
  })
  her.on('wipe', () => { for (const d of [0.05, 0.36]) cloth({ gain: 0.1, at: places.mouth, near: 0.3, rate: 1.5, delay: d, room: 0.03 }) })
  her.on('hand', () => cloth({ gain: 0.13, at: places.hand, near: 0.3, rate: 0.7, fade: 0.3, delay: 2.4, room: 0.02 }))

  // ---------- you, from the inside
  const inside = filter('lowpass', 760, 0.5); inside.connect(buses.voice.input)
  const mineIn = layer('pink', [filter('bandpass', 620, 0.6)], inside, 1.1), mineOut = layer('brown', [filter('bandpass', 340, 0.6)], inside)
  you.on.exhale.push((k) => { if (k > 0.55) audio.playBuffer(pick(puff), { bus: 'voice', gain: 0.4 * k, rate: 0.8, lowpass: 1300, room: 0.02 }) })

  const last = { air: 0, hers: 0, x: 0, y: 0, phase: 0, breathing: 0 }
  let hush = 0, grit = 0
  return {
    async make() {
      const rest = () => new Promise((ok) => setTimeout(ok, 30))
      for (const f of later) { f(); await rest() }
      await slices(ctx, lungs, rest).catch(() => {})
    },
    step(dt: number, t: number) {
      const p = rail.power, v = rail.speed / 17, m = rail.mix, tunnel = m.tunnel, bridge = m.bridge, platform = m.station
      // Attention: after a while the train is only what the breath is not.
      hush = damp(hush, you.drawn * 0.5 + (1 - p) * 0.5 + (her.state === 'falling' ? 0.75 : 0), her.state === 'falling' ? 5 : 0.5, dt)
      // Without current nothing hums and nothing blows. What is left is wheels, and somebody asleep.
      const live = 0.55 + 0.45 * p
      set(train.gain, (1 - hush * 0.42) * live)
      set(far.frequency, (3400 + tunnel * 3800 + rail.doors * 5000) * (1 - hush * 0.45), 0.12)
      const wob = 1 + drift(t * 0.7, 61) * 0.22
      set(rumble, (0.13 * Math.pow(v, 0.8) + 0.014) * wob * (1 + tunnel * 0.7)); set(rumbleF.frequency, 62 + v * 48 + tunnel * 60)
      set(roll, 0.17 * Math.pow(v, 1.5) * (1 + drift(t * 1.3, 62) * 0.2) * (1 + tunnel * 1.1 - bridge * 0.2)); set(rollF.frequency, 190 + v * 170 + tunnel * 170 - bridge * 60)
      set(sing, 0.03 * v * v * (1 + tunnel * 1.6 + Math.abs(rail.curve) * 3.2)); set(railF.frequency, 820 + v * 420 + rail.curve * 160)
      set(air, 0.017 * (0.25 + 0.75 * p) + 0.008 * v + tunnel * 0.055 * v + rail.doors * 0.05)
      set(outside, rail.doors * 0.17 + platform * 0.02 + bridge * 0.03)
      const pitch = 24 + rail.speed * 9.4
      saws[0].frequency.setTargetAtTime(pitch, ctx.currentTime, 0.08); saws[1].frequency.setTargetAtTime(pitch * 1.507 + 0.8, ctx.currentTime, 0.08)
      set(motor.gain, v > 0.01 ? p * 0.011 * smooth(v, 0, 0.25) * (1 - smooth(v, 0.6, 1.1) * 0.72) : 0, 0.15); set(motorF.frequency, 210 + v * 260)
      const loud = Math.pow(v, 1.2) * (1 - hush * 0.42) * live
      floor.gain(0.15 * loud * (1 + tunnel * 0.5), 0.2); floor.rate(0.86 + v * 0.16, 0.3)
      walls.gain(0.14 * loud * (1 + tunnel * 1.3), 0.2); walls.rate(0.8 + v * 0.18, 0.3); walls.lowpass(900 + tunnel * 1700, 0.3)
      set(tubeG.gain, (0.0022 + 0.0016 * (1 - v)) * smooth(p, 0.3, 1)); set(roomy.gain, 0.08 + tunnel * 0.24 + bridge * 0.1)

      // Breath is the speed of the air, not a clip of it.
      const flow = (her.air - last.hers) / Math.max(dt, 1e-3); last.hers = her.air
      const nearK = 0.35 + 0.65 * clamp(her.lean), deep = her.depth, gentle = (her.state === 'waking' ? 1.5 : 1) * (1.3 - 0.3 * p)
      set(inG, Math.pow(clamp(flow * 0.95), 1.3) * 0.12 * nearK * gentle * (0.75 + deep * 0.4), 0.03)
      set(outG, Math.pow(clamp(-flow * 0.95), 1.2) * 0.2 * nearK * gentle * (0.7 + deep * 0.5), 0.045)
      set(lowG, Math.pow(clamp(-flow), 1.1) * 0.16 * nearK, 0.05)
      set(nose.frequency, 1250 + clamp(flow) * 520 + deep * -160, 0.05)
      set(flutterG.gain, flow > 0 && her.air > 0.45 && deep > 0.55 ? 0.05 * smooth(her.air, 0.45, 0.9) * smooth(deep, 0.55, 0.95) * (0.55 + 0.45 * drift(t * 0.11, 63)) : 0, 0.05)
      const phase = her.breathing % 1, pace = Math.max(0.1, (her.breathing - last.breathing) / Math.max(dt, 1e-3)); last.breathing = her.breathing
      if (phase < last.phase) breathe(lungs.ins, 0.42 / pace, (0.8 + deep * 0.35) * nearK * gentle, 3600 + (1 - deep) * 1600)
      else if (phase >= 0.4 && last.phase < 0.4) breathe(lungs.outs, 0.4 / pace, (0.85 + deep * 0.45) * nearK * gentle, 2600)
      last.phase = phase; drawing?.move(places.mouth)
      if (ear.positionX) { set(ear.positionX, places.mouth.x, 0.04); set(ear.positionY, places.mouth.y, 0.04); set(ear.positionZ, places.mouth.z, 0.04) }

      const mine = (you.air - last.air) / Math.max(dt, 1e-3); last.air = you.air
      set(mineIn, Math.pow(clamp(mine * 0.55), 1.4) * 0.1 * (1 + you.gasp * 3), 0.04); set(mineOut, Math.pow(clamp(-mine * 0.55), 1.3) * 0.12 * (1 + you.gasp * 4), 0.05)

      // Cloth: only what actually slides
      const s = you.shoulder, slide = Math.hypot(s.x - last.x, s.y - last.y) / Math.max(dt, 1e-3); last.x = s.x; last.y = s.y
      const touching = clamp(her.lean * 1.4 - 0.4)
      grit = damp(grit, clamp(slide * 2.6 + you.rough * 0.75), 14, dt)
      coat.set(grit * 0.9, clamp(0.25 + you.rough), 0.15)
      tweed.set(clamp(grit * 0.9 + her.frown * 0.05) * touching, 0.75, 0.4)
      strands.set(clamp(grit * 1.2) * touching, 0.6, 0.65)
      fizz.set(her.numb * (0.32 + 0.5 * clamp(you.rough * 3) + 0.12 * drift(t * 0.4, 64)), her.numb * 0.8, 0.3)
    },
  }
}
