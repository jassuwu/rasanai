import { audio } from '@core/audio'
import { samples } from '@core/samples.gen'
import { clamp, damp, drift } from '@core/feel'
import type { Arm } from './arm'
import type { Activity } from './sim/grains'
import { file } from '@core/files'

/**
 * Every tick is one grain touching another: an impulse into a small, short, dull resonance. A few a second are single
 * grains on jute. Thousands a second are the silky rush. The rates come from the simulation.
 *
 * Under the ticks runs a real hand in real rice, cut into overlapping tenths of a second and played by the same counts:
 * the recording gives the body that no bank of resonances has, the counts keep it tied to what the hand is doing.
 */
const worklet = /* js */ `
class Bank {
  constructor(n, lo, hi, dLo, dHi) {
    this.n = n; this.lo = lo; this.hi = hi; this.dLo = dLo; this.dHi = dHi
    this.a1 = new Float32Array(n); this.a2 = new Float32Array(n); this.y1 = new Float32Array(n); this.y2 = new Float32Array(n)
    this.g = new Float32Array(n); this.l = new Float32Array(n); this.r = new Float32Array(n); this.x = new Float32Array(n)
    for (let i = 0; i < n; i++) this.tune(i, 1)
    this.next = 0
  }
  tune(i, k) {
    const f = this.lo * Math.pow(this.hi / this.lo, Math.random()) * k
    const d = this.dLo + (this.dHi - this.dLo) * Math.random() * Math.random()
    const r = Math.exp(-1 / (d * sampleRate)), w = 2 * Math.PI * Math.min(f, sampleRate * 0.45) / sampleRate
    this.a1[i] = 2 * r * Math.cos(w); this.a2[i] = -r * r; this.g[i] = Math.sin(w) * (1 - r) * 9
    const p = Math.random() * 1.2 - 0.6
    this.l[i] = Math.cos((p + 1) * Math.PI / 4); this.r[i] = Math.sin((p + 1) * Math.PI / 4)
  }
  hit(a) { const i = (Math.random() * this.n) | 0; this.x[i] += Math.random() < 0.5 ? a : -a }
  run(out) {
    let l = 0, r = 0
    for (let i = 0; i < this.n; i++) {
      const y = this.a1[i] * this.y1[i] + this.a2[i] * this.y2[i] + this.x[i] * this.g[i]
      this.y2[i] = this.y1[i]; this.y1[i] = y; this.x[i] = 0
      l += y * this.l[i]; r += y * this.r[i]
    }
    out[0] += l; out[1] += r
  }
}
class Take {
  constructor() { this.tape = null; this.cuts = []; this.v = []; for (let i = 0; i < 5; i++) this.v.push({ p: 0, n: 1, t: 1, g: 0, r: 1, l: 0.7, k: 0.7 }) }
  load(tape, cuts) { this.tape = tape; this.cuts = cuts; this.v.forEach((v, i) => { this.next(v, 1); v.t = Math.floor(v.n * i / 5) }) }
  next(v, rate) {
    const c = this.cuts[(Math.random() * this.cuts.length) | 0]
    v.n = Math.floor(sampleRate * (0.085 + Math.random() * 0.06)); v.t = 0
    v.r = rate * (0.94 + Math.random() * 0.12); v.p = c.at + Math.random() * sampleRate * 0.02; v.g = c.gain * (0.75 + Math.random() * 0.5)
    const p = Math.random() * 0.9 - 0.45
    v.l = Math.cos((p + 1) * Math.PI / 4); v.k = Math.sin((p + 1) * Math.PI / 4)
  }
  run(out, level, rate) {
    if (!this.tape) return
    for (let i = 0; i < 5; i++) {
      const v = this.v[i]
      if (v.t >= v.n) this.next(v, rate)
      const j = v.p | 0, f = v.p - j
      if (level > 0.0004) {
        const w = Math.sin(Math.PI * v.t / v.n), y = ((this.tape[j] || 0) * (1 - f) + (this.tape[j + 1] || 0) * f) * w * w * v.g * level
        out[0] += y * v.l; out[1] += y * v.k
      }
      v.p += v.r; v.t++
    }
  }
}
class Rice extends AudioWorkletProcessor {
  constructor() {
    super()
    this.dry = new Bank(34, 2300, 9800, 0.00022, 0.0012)
    this.soft = new Bank(22, 480, 2600, 0.0006, 0.0028)
    this.take = new Take()
    this.want = { dry: 0, soft: 0, hard: 0.3, pan: 0, flow: 0, rate: 1 }
    this.now = { dry: 0, soft: 0, hard: 0.3, pan: 0, flow: 0, rate: 1 }
    this.port.onmessage = (e) => { if (e.data.tape) this.take.load(e.data.tape, e.data.cuts); else Object.assign(this.want, e.data) }
    this.o = new Float32Array(2)
    this.dc = [0, 0, 0, 0]
    this.wob = 1; this.wobTo = 1; this.t = 0
  }
  process(_, outputs) {
    const L = outputs[0][0], R = outputs[0][1] || L
    const k = 1 - Math.exp(-L.length / (sampleRate * 0.018))
    for (const n of ['dry', 'soft', 'hard', 'pan', 'flow', 'rate']) this.now[n] += (this.want[n] - this.now[n]) * k
    const { dry, soft, hard, pan, flow, rate } = this.now
    if (Math.random() < 0.25) { this.dry.tune(this.dry.next = (this.dry.next + 1) % this.dry.n, 1); this.soft.tune((this.soft.next = (this.soft.next + 1) % this.soft.n), 1) }
    const fire = (bank, rate, level) => {
      if (rate < 0.4) return
      const m = rate / sampleRate
      let n = 0
      if (m < 4) { const lim = Math.exp(-m); let p = Math.random(); while (p > lim) { n++; p *= Math.random() } } else n = Math.round(m)
      // Louder as they thicken, but far slower than their number: they mask one another.
      const a = level * Math.pow(Math.max(1, rate / 90), -0.24)
      for (let i = 0; i < n; i++) { const q = Math.random(); bank.hit(a * (0.12 + q * q * q * q * 1.6)) }
    }
    for (let i = 0; i < L.length; i++) {
      if (--this.t < 0) { this.t = sampleRate * (0.006 + Math.random() * 0.03); this.wobTo = 0.55 + Math.random() * 0.9 }
      this.wob += (this.wobTo - this.wob) * 0.004
      fire(this.dry, dry * this.wob, 0.34 + hard * 0.5)
      fire(this.soft, soft * this.wob, 0.46 + hard * 0.3)
      this.o[0] = this.o[1] = 0
      this.dry.run(this.o); this.soft.run(this.o); this.take.run(this.o, flow * (0.7 + 0.3 * this.wob), rate)
      const l = this.o[0] * (1 - Math.max(0, pan) * 0.5), r = this.o[1] * (1 + Math.min(0, pan) * 0.5)
      L[i] = Math.tanh(l * 0.8); R[i] = Math.tanh(r * 0.8)
    }
    return true
  }
}
registerProcessor('rice-grains', Rice)
`

const TAKES = ['rice-hand-01', 'rice-hand-02', 'rice-hand-03', 'rice-hand-04', 'rice-hand-05', 'rice-hand-06', 'rice-hand-07', 'rice-hand-08']

/** The recordings end to end, and where the hand is actually moving in them, each cut brought to one loudness. */
async function tape(ctx: BaseAudioContext) {
  const parts = await Promise.all(TAKES.map(async (n) => {
    const b = await ctx.decodeAudioData(await (await fetch(file(samples[n].url))).arrayBuffer())
    const x = b.getChannelData(0)
    // Below the grains there is only the phone being handled. Two gentle poles take it away.
    const k = Math.exp(-2 * Math.PI * 300 / b.sampleRate)
    for (let n = 0; n < 2; n++) for (let i = 0, was = 0, y = 0; i < x.length; i++) { y = k * (y + x[i] - was); was = x[i]; x[i] = y }
    return x
  }))
  const all = new Float32Array(parts.reduce((n, p) => n + p.length, 0) + ctx.sampleRate)
  const cuts: { at: number; gain: number }[] = []
  const hop = Math.floor(ctx.sampleRate * 0.03), long = Math.floor(ctx.sampleRate * 0.17)
  let o = 0
  for (const p of parts) {
    all.set(p, o)
    for (let i = 0; i + long < p.length; i += hop) {
      let e = 0, peak = 0
      for (let j = i; j < i + long; j++) { e += p[j] * p[j]; peak = Math.max(peak, Math.abs(p[j])) }
      const rms = Math.sqrt(e / long)
      // The quiet ends are mostly the room, and the knocks are one grain, not a flow of them.
      if (rms > 0.02 && peak < rms * 13) cuts.push({ at: o + i, gain: 0.13 / rms })
    }
    o += p.length
  }
  return { tape: all, cuts }
}

export async function sound() {
  const { ctx } = audio
  audio.room({ seconds: 0.42, damp: 0.72, level: 0.55, early: 0.35, pre: 0.006 })
  const url = URL.createObjectURL(new Blob([worklet], { type: 'text/javascript' }))
  await ctx.audioWorklet.addModule(url)
  URL.revokeObjectURL(url)
  const node = new AudioWorkletNode(ctx, 'rice-grains', { numberOfInputs: 0, outputChannelCount: [2] })
  const tone = ctx.createBiquadFilter(); tone.type = 'lowpass'; tone.frequency.value = 14000; tone.Q.value = 0.3
  const low = ctx.createBiquadFilter(); low.type = 'highpass'; low.frequency.value = 170
  const level = ctx.createGain(); level.gain.value = 0.9
  const send = ctx.createGain(); send.gain.value = 0.1
  node.connect(low).connect(tone).connect(level).connect(audio.buses.foley.input)
  level.connect(send).connect(audio.wet)
  tape(ctx).then((t) => node.port.postMessage(t, [t.tape.buffer]), (e) => console.warn('rice recordings', e))
  const set = (p: AudioParam, v: number, s = 0.03) => p.setTargetAtTime(v, ctx.currentTime, s)

  let begun = false
  let weight: ReturnType<typeof audio.hiss> | null = null
  let fanAir: ReturnType<typeof audio.hiss> | null = null, hum: GainNode | null = null
  let road: ReturnType<typeof audio.play> | null = null, rumble: ReturnType<typeof audio.hiss> | null = null
  let turn = 0, dry = 0, soft = 0, body = 0, flow = 0
  let nextBird = 9, nextDrop = 14, nextSlide = 0, slip = 0

  /** Struck metal: inharmonic partials, each dying in its own time. */
  function ring(o: { f: number[]; d: number[]; a?: number[]; gain: number; at?: { x: number; y: number; z: number }; lowpass?: number; room?: number; when?: number; click?: number; bus?: 'world' | 'foley' }) {
    const t = ctx.currentTime + (o.when ?? 0) + 0.005
    const out = ctx.createGain(); out.gain.value = o.gain
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = o.lowpass ?? 9000
    out.connect(lp)
    let tail: AudioNode = lp
    if (o.at) { const p = ctx.createPanner(); p.panningModel = 'HRTF'; p.refDistance = 1; p.positionX.value = o.at.x; p.positionY.value = o.at.y; p.positionZ.value = o.at.z; lp.connect(p); tail = p }
    tail.connect(audio.buses[o.bus ?? 'foley'].input)
    const w = ctx.createGain(); w.gain.value = o.room ?? 0.2; tail.connect(w).connect(audio.wet)
    const longest = Math.max(...o.d)
    o.f.forEach((f, i) => {
      for (const split of [-1, 1]) {
        const s = ctx.createOscillator(), g = ctx.createGain()
        s.frequency.value = f * (1 + split * (0.0007 + Math.random() * 0.0012))
        g.gain.setValueAtTime(0, t)
        g.gain.linearRampToValueAtTime((o.a?.[i] ?? 1 / (i + 1)) * 0.5, t + 0.0012)
        g.gain.exponentialRampToValueAtTime(0.0001, t + o.d[i])
        s.connect(g).connect(out); s.start(t); s.stop(t + o.d[i] + 0.02)
      }
    })
    if (o.click) {
      const b = ctx.createBufferSource(); b.buffer = audio.noise('white')
      const g = ctx.createGain(), f = ctx.createBiquadFilter()
      f.type = 'bandpass'; f.frequency.value = o.f[0] * 1.6; f.Q.value = 0.8
      g.gain.setValueAtTime(o.click, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.012)
      b.connect(f).connect(g).connect(out); b.start(t, Math.random() * 4, 0.03)
    }
    setTimeout(() => { tail.disconnect(); w.disconnect() }, ((o.when ?? 0) + longest + 1.5) * 1000)
  }

  const api = {
    ring,
    begin() {
      if (begun) return
      begun = true
      // Beyond the door: a street heard through heat and cloth.
      road = audio.play('street-balcony', { gain: 0, lowpass: 900, highpass: 90, bus: 'world', at: { x: 0.3, y: 0.4, z: -3.2 }, near: 1.6, room: 0.35 })
      rumble = audio.hiss({ kind: 'brown', gain: 0, lowpass: 140, highpass: 45, bus: 'world', room: 0.1 })
      road.gain(0.3, 3); rumble.gain(0.05, 3)
      fanAir = audio.play('table-fan', { gain: 0.02, rate: 0.62, lowpass: 900, highpass: 70, bus: 'world', at: { x: 0.05, y: 1.5, z: -1 }, near: 1.4, room: 0.3 })
      hum = ctx.createGain(); hum.gain.value = 0
      for (const [f, a] of [[100, 0.5], [200, 0.22], [300, 0.07]]) { const s = ctx.createOscillator(), g = ctx.createGain(); s.frequency.value = f; g.gain.value = a; s.connect(g).connect(hum); s.start() }
      hum.connect(audio.buses.world.input); set(hum.gain, 0.006, 2)
      weight = audio.hiss({ kind: 'brown', gain: 0, lowpass: 210, highpass: 38, room: 0.04 })
    },
    /** A bicycle bell, two pulls of the lever, moving past the door. */
    bell(from: number) {
      for (const [k, start] of [[0, 0], [1, 0.52]] as const) for (let i = 0; i < 5; i++) {
        const when = start + i * 0.062 + Math.random() * 0.008
        ring({ f: [2140, 2168, 4980, 7300], d: [0.85, 0.7, 0.35, 0.16], a: [0.7, 0.5, 0.3, 0.14], gain: 0.05 * (1 - i * 0.12) * (k ? 0.85 : 1), at: { x: -from * (1.4 - when * 1.2), y: 0.4, z: -4 }, lowpass: 4200, room: 0.5, when, click: 0.3, bus: 'world' })
      }
    },
    /** Fingertip on metal, through a hand's depth of rice. */
    found() {
      ring({ f: [612, 1490, 2730], d: [0.12, 0.07, 0.04], a: [0.8, 0.5, 0.3], gain: 0.16, lowpass: 1500, room: 0.02, click: 0.9 })
      ring({ f: [588, 1440], d: [0.09, 0.05], gain: 0.07, lowpass: 1200, room: 0.02, when: 0.085, click: 0.6 })
    },
    /** Brass turned over in the open palm. */
    chime(bright = 1) { ring({ f: [1830, 2960, 4410, 6120], d: [0.9, 0.6, 0.4, 0.2], a: [0.5, 0.42, 0.26, 0.16], gain: 0.05 * bright, room: 0.3, click: 0.3 }) },
    update(dt: number, t: number, arm: Arm, a: Activity, settled: number, giving: number) {
      if (!begun) return
      // --- grains, counted
      // The last few dozen are the heap easing into place, too soft for anyone to hear.
      const hits = Math.max(0, a.hits - 90) * (1 - settled * 0.85)
      let wantDry = 24000 * (1 - Math.exp(-(hits + a.skinSpeed * 3) / 3600))
      const under = clamp(arm.depth / 0.22)
      const moving = Math.abs(arm.sink) + arm.slideSpeed * 0.9
      // The heap closing round a hand that has stopped: small slides, one after another, further and further apart.
      if (giving > 0.05 && t > nextSlide) { nextSlide = t + 0.1 + Math.random() * (0.65 - giving * 0.4); slip = 0.35 + Math.random() * 0.65 }
      slip *= Math.exp(-dt * 5.5)
      const creep = Math.min(1, giving * 1.4) * (0.22 + slip) * (1 - clamp(moving * 4))
      const wantSoft = Math.min(30000, moving * (0.15 + under) * 42000) + creep * 7000
      wantDry += creep * 3200
      dry = damp(dry, wantDry, wantDry > dry ? 40 : 16, dt)
      soft = damp(soft, wantSoft, wantSoft > soft ? 34 : 14, dt)
      body = damp(body, clamp(moving * 3.2) * under, 14, dt)
      const wantFlow = 0.46 * Math.pow(clamp(hits / 11000 + moving * (0.3 + under) * 1.3 + creep * 0.16), 0.7)
      flow = damp(flow, wantFlow, wantFlow > flow ? 38 : 13, dt)
      node.port.postMessage({ flow, rate: 1.04 - 0.36 * under, dry: dry * (1 - flow * 0.5), soft: soft * (1 - flow * 0.6), hard: clamp(a.hits ? a.hitSpeed / a.hits * 1.6 : 0), pan: clamp(arm.wrist.x * 2.5, -1, 1) })
      set(tone.frequency, 11500 * Math.pow(0.22, smoothTo(under)))
      set(level.gain, 1.12 + under * 0.5)
      weight?.gain(body * 0.4 + arm.strain * 0.03 + arm.broke * 0.26, arm.broke > 0.7 ? 0.012 : 0.05)
      // --- the shop
      turn += dt * 5.2
      fanAir?.gain(0.09 + 0.05 * Math.max(0, Math.sin(turn * 4)) + 0.02 * Math.sin(turn), 0.03)
      road?.gain(0.3 + 0.1 * drift(t * 0.13, 71), 0.4)
      road?.lowpass(900 + 300 * drift(t * 0.09, 72), 0.5)
      if (t > nextBird) { nextBird = t + 7 + Math.random() * 16; api.sparrow() }
      if (t > nextDrop) { nextDrop = t + 18 + Math.random() * 30; ring({ f: [1210, 2870, 4200], d: [0.5, 0.3, 0.14], gain: 0.008, at: { x: -0.3, y: 0.5, z: -1.3 }, room: 0.5, bus: 'world' }) }
    },
    sparrow() {
      const n = 2 + Math.floor(Math.random() * 4), x = Math.random() * 4 - 2
      for (let i = 0; i < n; i++) {
        const at = ctx.currentTime + i * (0.16 + Math.random() * 0.1), s = ctx.createOscillator(), g = ctx.createGain(), p = ctx.createPanner(), w = ctx.createGain(), lp = ctx.createBiquadFilter()
        const f = 3300 + Math.random() * 900
        s.type = 'triangle'
        s.frequency.setValueAtTime(f * 0.86, at); s.frequency.exponentialRampToValueAtTime(f * 1.22, at + 0.025); s.frequency.exponentialRampToValueAtTime(f * 0.8, at + 0.075)
        g.gain.setValueAtTime(0, at); g.gain.linearRampToValueAtTime(0.02, at + 0.012); g.gain.exponentialRampToValueAtTime(0.0001, at + 0.085)
        lp.type = 'lowpass'; lp.frequency.value = 4600
        p.positionX.value = x; p.positionY.value = 2.2; p.positionZ.value = -5
        w.gain.value = 0.7
        s.connect(g).connect(lp).connect(p).connect(audio.buses.world.input); p.connect(w).connect(audio.wet)
        s.start(at); s.stop(at + 0.1)
      }
    },
  }
  return api
}
const smoothTo = (x: number) => x * x * (3 - 2 * x)
export type Sound = Awaited<ReturnType<typeof sound>>
