import type * as THREE from 'three/webgpu'
import { audio, type Voice } from '@core/audio'
import { clamp, random } from '@core/feel'
import { SCRATCH } from './scratch'

type Mode = [hz: number, seconds: number, gain: number]

/** Something struck: a few modes that die at their own pace, and the dry knock that started them. */
function struck(modes: Mode[], o: { seconds: number; knock?: number; knockHz?: number; knockMs?: number; seed?: string; detune?: number }): AudioBuffer {
  const { ctx } = audio, sr = ctx.sampleRate, n = Math.floor(sr * o.seconds)
  const b = ctx.createBuffer(1, n, sr), d = b.getChannelData(0), r = random(o.seed ?? 'knock')
  for (const [hz, s, g] of modes) {
    const f = hz * (1 + (r() - 0.5) * (o.detune ?? 0.01)), ph = r() * 6.28, w = (f / sr) * Math.PI * 2, k = 6.9 / (s * sr)
    for (let i = 0; i < n; i++) d[i] += Math.sin(i * w + ph) * g * Math.exp(-i * k) * Math.min(1, i / 20)
  }
  if (o.knock) {
    let lp = 0
    const c = Math.min(1, ((o.knockHz ?? 3000) / sr) * 6.28), k = 6.9 / (((o.knockMs ?? 12) / 1000) * sr)
    for (let i = 0; i < n; i++) { lp += ((r() * 2 - 1) - lp) * c; d[i] += lp * o.knock * Math.exp(-i * k) }
  }
  let peak = 1e-6
  for (let i = 0; i < n; i++) peak = Math.max(peak, Math.abs(d[i]))
  for (let i = 0; i < n; i++) d[i] *= (0.9 / peak) * Math.min(1, (n - i) / 200)
  return b
}
/** Air and fibre: noise with a shape. */
function puff(seconds: number, lo: number, hi: number, shape: (k: number) => number, seed = 'puff', crackle = 0): AudioBuffer {
  const { ctx } = audio, sr = ctx.sampleRate, n = Math.floor(sr * seconds)
  const b = ctx.createBuffer(1, n, sr), d = b.getChannelData(0), r = random(seed)
  let a = 0, c = 0, hold = 1
  const kl = Math.min(1, (hi / sr) * 6.28), kh = Math.min(1, (lo / sr) * 6.28)
  for (let i = 0; i < n; i++) {
    a += ((r() * 2 - 1) - a) * kl; c += (a - c) * kh
    if (crackle && r() < 0.004) hold = 1 - crackle + r() * crackle * 2.4
    d[i] = (a - c) * shape(i / n) * hold
  }
  let peak = 1e-6
  for (let i = 0; i < n; i++) peak = Math.max(peak, Math.abs(d[i]))
  for (let i = 0; i < n; i++) d[i] *= 0.9 / peak
  return b
}

export interface Pen { v: number; p: number; kind: string; turn: number; pan: number }

export function sound(at: { tube: THREE.Vector3; bell: THREE.Vector3; street: THREE.Vector3 }) {
  audio.room({ seconds: 0.55, damp: 0.62, level: 0.55, pre: 0.006, early: 0.45 })
  let node: AudioWorkletNode | null = null
  let pan: StereoPannerNode | null = null
  let lastKind = ''
  const url = URL.createObjectURL(new Blob([SCRATCH], { type: 'text/javascript' }))
  const ready = audio.ctx.audioWorklet.addModule(url).then(() => {
    node = new AudioWorkletNode(audio.ctx, 'scratch', { numberOfInputs: 0, outputChannelCount: [1] })
    pan = audio.ctx.createStereoPanner()
    const level = audio.ctx.createGain()
    level.gain.value = 1.5
    node.connect(level).connect(pan).connect(audio.buses.foley.input)
    const send = audio.ctx.createGain()
    send.gain.value = 0.1
    pan.connect(send).connect(audio.wet)
  }).catch(() => {})

  // made once, played for ever
  const steel = [0, 1, 2].map((i) => struck([[1720, 0.26, 0.6], [2890, 0.34, 0.8], [4730, 0.2, 0.55], [7010, 0.12, 0.3], [640, 0.05, 0.7]], { seconds: 0.5, knock: 0.9, knockHz: 5000, knockMs: 7, seed: 's' + i, detune: 0.06 }))
  const clay = [0, 1, 2].map((i) => struck([[1240, 0.07, 0.8], [2610, 0.055, 0.6], [4380, 0.035, 0.4], [420, 0.05, 0.7]], { seconds: 0.25, knock: 1, knockHz: 3600, knockMs: 8, seed: 'c' + i, detune: 0.07 }))
  const tin = [0, 1].map((i) => struck([[580, 0.12, 0.8], [1330, 0.1, 0.7], [2450, 0.09, 0.5], [3900, 0.05, 0.3]], { seconds: 0.35, knock: 0.9, knockHz: 4200, knockMs: 9, seed: 't' + i, detune: 0.05 }))
  const click = [0, 1].map((i) => struck([[2350, 0.016, 0.7], [4100, 0.012, 0.7], [1150, 0.02, 0.5]], { seconds: 0.09, knock: 1.4, knockHz: 7500, knockMs: 4, seed: 'k' + i, detune: 0.1 }))
  const pop = struck([[720, 0.03, 0.9], [1500, 0.02, 0.5]], { seconds: 0.12, knock: 1.1, knockHz: 4500, knockMs: 6, seed: 'pop' })
  const ding = struck([[2093, 2.6, 0.9], [2101, 2.3, 0.5], [5392, 1.1, 0.42], [5421, 0.9, 0.3], [9310, 0.4, 0.2], [1046, 0.3, 0.1]], { seconds: 3.4, knock: 0.35, knockHz: 6500, knockMs: 5, seed: 'ding', detune: 0.0006 })
  const pane = [0, 1].map((i) => struck([[310, 0.06, 0.9], [905, 0.045, 0.7], [2180, 0.025, 0.45], [4100, 0.012, 0.3]], { seconds: 0.2, knock: 0.9, knockHz: 4200, knockMs: 5, seed: 'g' + i, detune: 0.05 }))
  const tumbler = struck([[2470, 0.4, 0.7], [4080, 0.24, 0.5], [6320, 0.12, 0.25], [820, 0.05, 0.5]], { seconds: 0.6, knock: 0.5, knockHz: 5200, knockMs: 5, seed: 'chai' })
  const roll = struck([[230, 0.045, 1], [540, 0.03, 0.6], [1300, 0.012, 0.3]], { seconds: 0.18, knock: 1, knockHz: 1900, knockMs: 9, seed: 'roll' })
  const flop = puff(0.3, 70, 900, (k) => Math.min(1, k * 30) * Math.exp(-k * 9), 'flop')
  const thud = struck([[92, 0.09, 1], [176, 0.07, 0.7], [390, 0.04, 0.4]], { seconds: 0.25, knock: 0.8, knockHz: 900, knockMs: 16, seed: 'thud' })
  const rips = [0, 1, 2, 3].map((i) => puff(0.055, 900, 9000, (k) => Math.min(1, k * 40) * Math.exp(-k * 7), 'rip' + i, 0.8))
  const flutter = puff(0.55, 300, 3800, (k) => Math.sin(k * Math.PI) ** 0.6 * (0.55 + 0.45 * Math.sin(k * 74)), 'flutter', 0.6)
  const rustle = audio.friction({ kind: 'white', tone: [700, 5200], grain: 0.028, density: [14, 120], gain: 0.4, room: 0.12, q: 0.5 })
  const glide = audio.friction({ kind: 'pink', tone: [300, 1500], grain: 0.05, density: [20, 60], gain: 0.05, room: 0.08 })

  const one = (b: AudioBuffer | AudioBuffer[], gain: number, o: Parameters<typeof audio.playBuffer>[1] = {}) => {
    if (!audio.live) return
    audio.playBuffer(Array.isArray(b) ? b[Math.floor(Math.random() * b.length)] : b, { gain, spread: 0.05, room: 0.16, ...o })
  }

  let bed: Voice[] = []
  let nextPass = 7, lfo = 0
  return {
    ready,
    pen(s: Pen) {
      if (!node || !pan) return
      node.port.postMessage(s.kind === lastKind ? { v: s.v, p: s.p, turn: s.turn } : { v: s.v, p: s.p, turn: s.turn, kind: s.kind })
      lastKind = s.kind
      pan.pan.setTargetAtTime(clamp(s.pan, -0.6, 0.6), audio.ctx.currentTime, 0.02)
    },
    tap(gain: number) { node?.port.postMessage({ tap: gain }) },
    paper(speed: number, where = 0) { rustle.set(clamp(speed / 1.3), clamp(0.35 + speed * 0.4), where) },
    slide(speed: number) { glide.set(clamp(speed), 0.6) },
    cap(open: boolean, where = 0) { one(open ? pop : click, open ? 0.2 : 0.24, { pan: where }) },
    click(where = 0) { one(click, 0.16, { pan: where, rate: 1.15 }) },
    clack(which: 'steel' | 'clay' | 'tin' | 'pad', hard: number, where = 0) {
      const b = which === 'steel' ? steel : which === 'clay' ? clay : which === 'tin' ? tin : pop
      one(b, 0.1 + 0.2 * hard, { pan: where })
      // it settles against its neighbours
      one(click, 0.03 + 0.05 * hard, { pan: where, delay: 0.06 + Math.random() * 0.03, rate: 0.8 })
      if (which !== 'pad') one(b, 0.03 + 0.05 * hard, { pan: where, delay: 0.1 + Math.random() * 0.05, rate: 1.12 })
    },
    /** A pen's end on the counter, or on something that stands there. */
    knock(on: 'counter' | 'tape' | 'tea', where = 0) { one(on === 'tea' ? tumbler : on === 'tape' ? roll : pane, on === 'tea' ? 0.22 : 0.36, { pan: where, delay: 0.02, room: 0.2 }) },
    rattle(which: 'steel' | 'clay' | 'tin', where = 0) {
      for (let i = 0; i < 3; i++) one(click, 0.035 + Math.random() * 0.03, { pan: where, delay: i * 0.045 + Math.random() * 0.03, rate: 0.7 + Math.random() * 0.4 })
      one(which === 'steel' ? steel : which === 'clay' ? clay : tin, 0.045, { pan: where, delay: 0.05 })
    },
    bell(gain = 0.3) { one(ding, gain, { at: at.bell, near: 0.7, room: 0.4, spread: 0 }) },
    land(where = 0) { one(flop, 0.34, { pan: where, room: 0.2 }) },
    thud(gain = 0.4) { one(thud, gain, { room: 0.2 }) },
    rip(where = 0) { one(rips, 0.34, { pan: where, room: 0.22, spread: 0.18 }) },
    flutter(where = 0) { one(flutter, 0.2, { pan: where, room: 0.3 }) },
    start() {
      const hum = audio.ctx.createOscillator(), hum2 = audio.ctx.createOscillator(), g = audio.ctx.createGain(), f = audio.ctx.createBiquadFilter()
      const place = audio.ctx.createPanner()
      hum.type = 'sawtooth'; hum.frequency.value = 100; hum2.type = 'sawtooth'; hum2.frequency.value = 100.13
      f.type = 'bandpass'; f.frequency.value = 460; f.Q.value = 0.7
      g.gain.value = 0
      g.gain.setTargetAtTime(0.011, audio.ctx.currentTime, 1.5)
      place.panningModel = 'HRTF'; place.refDistance = 1
      place.positionX.value = at.tube.x; place.positionY.value = at.tube.y; place.positionZ.value = at.tube.z
      hum.connect(f); hum2.connect(f); f.connect(g).connect(place).connect(audio.buses.world.input)
      hum.start(); hum2.start()
      bed = [
        audio.hiss({ kind: 'brown', gain: 0.042, fade: 3, bus: 'world', lowpass: 460, highpass: 170, room: 0.3, at: at.street, near: 2 }),
        audio.hiss({ kind: 'pink', gain: 0.03, fade: 3, bus: 'world', lowpass: 1900, highpass: 260, room: 0.35, at: at.street, near: 2 }),
        // a ceiling fan somewhere above
        audio.hiss({ kind: 'pink', gain: 0.018, fade: 3, bus: 'world', lowpass: 650, highpass: 140, room: 0.2 }),
      ]
      if (audio.has('street-balcony')) bed.push(audio.play('street-balcony', { loop: true, gain: 0.13, fade: 4, bus: 'world', lowpass: 1700, highpass: 170, at: at.street, near: 2, room: 0.3 }))
    },
    /** The street goes on without you. */
    update(dt: number) {
      if (!bed.length) return
      lfo += dt
      bed[2].gain(0.014 + 0.007 * Math.sin(lfo * 7.4), 0.05)
      nextPass -= dt
      if (nextPass < 0) { nextPass = 9 + Math.random() * 16; scooter(at.street) }
    },
  }
}

/** Something with a small engine goes by outside, muffled by two parked cars. */
function scooter(at: THREE.Vector3) {
  if (!audio.live) return
  const { ctx } = audio, t = ctx.currentTime, s = 4 + Math.random() * 3, dir = Math.random() < 0.5 ? -1 : 1, f0 = 62 + Math.random() * 40
  const o = ctx.createOscillator(), o2 = ctx.createOscillator(), g = ctx.createGain(), lp = ctx.createBiquadFilter(), hp = ctx.createBiquadFilter(), p = ctx.createPanner(), wob = ctx.createOscillator(), wg = ctx.createGain()
  o.type = 'sawtooth'; o2.type = 'square'
  for (const [x, m] of [[o, 1], [o2, 0.502]] as const) { x.frequency.setValueAtTime(f0 * m * 1.1, t); x.frequency.linearRampToValueAtTime(f0 * m * 1.06, t + s * 0.45); x.frequency.linearRampToValueAtTime(f0 * m * 0.93, t + s * 0.6); x.frequency.linearRampToValueAtTime(f0 * m * 0.86, t + s) }
  wob.frequency.value = 11 + Math.random() * 6; wg.gain.value = 2.4; wob.connect(wg); wg.connect(o.frequency)
  lp.type = 'lowpass'; lp.Q.value = 0.8
  hp.type = 'highpass'; hp.frequency.value = 150; hp.Q.value = 0.7
  lp.frequency.setValueAtTime(180, t); lp.frequency.linearRampToValueAtTime(620, t + s * 0.5); lp.frequency.linearRampToValueAtTime(170, t + s)
  g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.036, t + s * 0.5); g.gain.linearRampToValueAtTime(0, t + s)
  p.panningModel = 'HRTF'; p.refDistance = 2
  p.positionY.value = at.y; p.positionZ.value = at.z
  p.positionX.setValueAtTime(at.x - dir * 6, t); p.positionX.linearRampToValueAtTime(at.x + dir * 6, t + s)
  o.connect(lp); o2.connect(lp); lp.connect(hp).connect(g).connect(p).connect(audio.buses.world.input)
  const send = ctx.createGain(); send.gain.value = 0.4; p.connect(send).connect(audio.wet)
  for (const x of [o, o2, wob]) { x.start(t); x.stop(t + s + 0.1) }
  o.onended = () => { p.disconnect(); send.disconnect() }
}
export type Sound = ReturnType<typeof sound>
