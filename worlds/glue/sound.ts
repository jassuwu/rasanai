// Sound made from the same numbers as the motion. Every bond that lets go is one tick, placed inside its own frame.
import { audio } from '@core/audio'
import { clamp } from '@core/feel'

const worklet = /* js */ `
class Peel extends AudioWorkletProcessor {
  constructor() {
    super()
    this.v = []
    this.free = []
    for (let i = 0; i < 72; i++) this.v.push({ on: false, wait: 0, a: 0, d: 0, x: 0, y: 0, c: 0, s: 0, x2: 0, y2: 0, c2: 0, s2: 0, d2: 0, n: 0, nd: 0, l: 1, r: 1, lp: 0, k: 1 })
    this.hiss = 0; this.hissTo = 0; this.creak = 0; this.creakTo = 0; this.pan = 0
    this.b1 = 0; this.b2 = 0; this.c1 = 0; this.c2 = 0; this.ph = 0; this.gate = 0
    this.wet = 0; this.wetTo = 0; this.w1 = 0; this.w2 = 0; this.pop = 0; this.popd = 0; this.popp = 0; this.popf = 0
    this.port.onmessage = (e) => {
      const m = e.data
      if (m.hiss !== undefined) this.hissTo = m.hiss
      if (m.creak !== undefined) this.creakTo = m.creak
      if (m.wet !== undefined) this.wetTo = m.wet
      if (m.pan !== undefined) this.pan = m.pan
      const q = m.ticks
      if (q) for (let i = 0; i < q.length; i += 4) this.tick(q[i], q[i + 1], q[i + 2], q[i + 3])
    }
  }
  tick(wait, amp, tone, body) {
    let v = null, quiet = 1e9
    for (const q of this.v) { if (!q.on) { v = q; break } if (q.a < quiet) { quiet = q.a; v = q } }
    const f = tone * (0.75 + Math.random() * 0.6), g = f * (1.6 + Math.random() * 0.9)
    v.on = true; v.wait = Math.floor(wait * sampleRate); v.a = amp
    const w = 2 * Math.PI * Math.min(0.45, f / sampleRate), w2 = 2 * Math.PI * Math.min(0.46, g / sampleRate)
    v.c = Math.cos(w); v.s = Math.sin(w); v.x = Math.random() - 0.5; v.y = Math.random() < 0.5 ? 1 : -1
    v.c2 = Math.cos(w2); v.s2 = Math.sin(w2); v.x2 = 0; v.y2 = 0.7
    // Bigger pieces ring lower and longer; all of it is over in a few thousandths.
    v.d = Math.exp(-1 / (sampleRate * (0.00035 + body * 0.0045))); v.d2 = Math.exp(-1 / (sampleRate * (0.0002 + body * 0.0009)))
    v.n = 1; v.nd = Math.exp(-1 / (sampleRate * (0.00012 + body * 0.0014)))
    const p = Math.max(-1, Math.min(1, this.pan + (Math.random() - 0.5) * 0.5)); v.l = Math.sqrt(0.5 - p * 0.5); v.r = Math.sqrt(0.5 + p * 0.5)
    v.lp = 0; v.k = Math.min(1, 0.25 + tone / 9000)
  }
  process(_, [out]) {
    const L = out[0], R = out[1] || out[0], n = L.length
    for (const v of this.v) {
      if (!v.on) continue
      for (let i = 0; i < n; i++) {
        if (v.wait > 0) { v.wait--; continue }
        const x = (v.x * v.c - v.y * v.s) * v.d, y = (v.x * v.s + v.y * v.c) * v.d
        const x2 = (v.x2 * v.c2 - v.y2 * v.s2) * v.d2, y2 = (v.x2 * v.s2 + v.y2 * v.c2) * v.d2
        v.x = x; v.y = y; v.x2 = x2; v.y2 = y2; v.n *= v.nd
        v.lp += ((Math.random() * 2 - 1) * v.n * 1.3 - v.lp) * v.k
        const s = (y * 0.55 + y2 * 0.4 + v.lp) * v.a
        L[i] += s * v.l; R[i] += s * v.r
      }
      if (v.wait <= 0 && Math.abs(v.x) + Math.abs(v.y) < 0.002 && v.n < 0.002) v.on = false
    }
    const pl = Math.sqrt(0.5 - this.pan * 0.4), pr = Math.sqrt(0.5 + this.pan * 0.4)
    for (let i = 0; i < n; i++) {
      this.hiss += (this.hissTo - this.hiss) * 0.004; this.creak += (this.creakTo - this.creak) * 0.0015; this.wet += (this.wetTo - this.wet) * 0.002
      let s = 0
      const w = Math.random() * 2 - 1
      if (this.hiss > 1e-5) { this.b1 += (w - this.b1) * 0.62; this.b2 += (this.b1 - this.b2) * 0.22; s += (this.b1 - this.b2) * this.hiss }
      if (this.creak > 1e-5) {
        // A film under tension: tiny irregular slips, low and dry.
        this.gate -= 1
        if (this.gate <= 0) { this.gate = sampleRate * (0.004 + Math.random() * 0.02); this.c1 += (Math.random() - 0.3) * this.creak }
        this.c1 *= 0.985; this.c2 += (this.c1 * w - this.c2) * 0.3; s += this.c2 * 1.6
      }
      if (this.wet > 1e-5) {
        this.w1 += (w - this.w1) * 0.12; this.w2 += (this.w1 - this.w2) * 0.03; s += (this.w1 - this.w2) * this.wet * 1.4
        if (Math.random() < this.wet * 0.0016) { this.pop = this.wet * (0.3 + Math.random()); this.popf = 2 * Math.PI * (260 + Math.random() * 700) / sampleRate; this.popp = 0; this.popd = Math.exp(-1 / (sampleRate * 0.006)) }
        this.pop *= this.popd; this.popp += this.popf; this.popf *= 1.0006; s += Math.sin(this.popp) * this.pop * 0.5
      }
      L[i] += s * pl; R[i] += s * pr
    }
    return true
  }
}
registerProcessor('glue-peel', Peel)
`

export interface PeelFrame { breaks: { energy: number }[]; tore: number; force: number; speed: number; strain: number; snaps: number; wet: number; pan: number; dt: number }

export async function makeSound() {
  const { ctx } = audio
  audio.room({ seconds: 1.1, damp: 0.62, early: 0.35, level: 0.55 })
  let node: AudioWorkletNode | null = null
  const near = ctx.createGain()
  near.gain.value = 1.45
  const top = ctx.createBiquadFilter(); top.type = 'highshelf'; top.frequency.value = 6000; top.gain.value = 1.5
  const low = ctx.createBiquadFilter(); low.type = 'peaking'; low.frequency.value = 900; low.Q.value = 0.7; low.gain.value = 3
  // The ear at a slow peel leans in: small ticks come forward, a yank stays where it was.
  const lean = ctx.createDynamicsCompressor()
  lean.threshold.value = -26; lean.knee.value = 10; lean.ratio.value = 3.2; lean.attack.value = 0.0015; lean.release.value = 0.09
  // A whole hand of film tearing at once is loud, but it never clips.
  const cap = ctx.createWaveShaper(), curve = new Float32Array(1025)
  for (let i = 0; i < 1025; i++) curve[i] = 0.55 * Math.tanh((i / 512 - 1) / 0.55)
  cap.curve = curve; cap.oversample = '2x'
  near.connect(low).connect(top).connect(lean).connect(cap).connect(audio.buses.foley.input)
  const send = ctx.createGain(); send.gain.value = 0.045; near.connect(send).connect(audio.wet)
  try {
    const url = URL.createObjectURL(new Blob([worklet], { type: 'text/javascript' }))
    await ctx.audioWorklet.addModule(url)
    URL.revokeObjectURL(url)
    node = new AudioWorkletNode(ctx, 'glue-peel', { numberOfInputs: 0, outputChannelCount: [2] })
    node.connect(near)
  } catch (e) { console.warn('peel sound', e) }

  let rate = 0, since = 9
  /** One frame of peeling, heard. */
  function peel(f: PeelFrame) {
    if (!node || !audio.live) return
    const n = f.breaks.length
    rate += (n / f.dt - rate) * (1 - Math.exp(-f.dt * 18))
    since = n ? 0 : since + f.dt
    const ticks: number[] = []
    // Dozens can go in one frame. The ear wants the loudest few and the rush of the rest.
    const heard = Math.min(n, 12)
    for (let i = 0; i < heard; i++) {
      const e = f.breaks[Math.floor((i * n) / heard)].energy
      const rare = Math.random() ** 3
      ticks.push(Math.random() * f.dt * 1.2, 0.03 + 0.075 * e * (0.3 + rare * 2.4) / Math.sqrt(1 + n * 0.12), 2300 + Math.random() * 4200 - Math.min(1200, n * 30), 0.06 + rare * 0.5 * Math.min(1.5, e))
    }
    if (n > 16) ticks.push(Math.random() * 0.006, Math.min(0.34, 0.045 + n * 0.0035), 620 + Math.random() * 380, 0.9 + Math.min(1.4, n * 0.014))
    for (let i = 0; i < Math.min(5, f.tore); i++) {
      ticks.push(Math.random() * f.dt, 0.16 + Math.random() * 0.2, 1500 + Math.random() * 1900, 0.5 + Math.random() * 0.6, Math.random() * f.dt, 0.1 + Math.random() * 0.1, 4200 + Math.random() * 3000, 0.16)
    }
    for (let i = 0; i < Math.min(4, f.snaps); i++) ticks.push(Math.random() * f.dt, 0.012 + Math.random() * 0.02, 5200 + Math.random() * 3500, 0.02)
    node.port.postMessage({
      ticks: ticks.length ? new Float32Array(ticks) : undefined,
      hiss: clamp(rate / 5200, 0, 0.09) + Math.min(3, f.tore) * 0.07, creak: clamp(f.strain - 0.12, 0, 1) * 0.24, wet: f.wet, pan: f.pan,
    })
  }

  let beds: { stop(f?: number): void }[] = []
  /** The room: other people being quiet, badly. */
  function begin() {
    if (beds.length) return
    const air = audio.hiss({ kind: 'brown', gain: 0.05, lowpass: 420, highpass: 55, bus: 'world', room: 0, fade: 3 })
    const hush = audio.hiss({ kind: 'pink', gain: 0.006, lowpass: 2600, highpass: 300, bus: 'world', room: 0.1, fade: 3 })
    beds = [air, hush]
    voices = [audio.play('classroom-murmur', { loop: true, gain: 0.2, lowpass: 1100, highpass: 90, bus: 'world', room: 0.8, pan: 0.35, fade: 4 }), audio.play('schoolyard-far', { loop: true, gain: 0.05, lowpass: 1500, highpass: 90, bus: 'world', room: 0.6, pan: -0.5, fade: 5 })]
    beds.push(...voices)
  }
  let voices: ReturnType<typeof audio.play>[] = []
  let rung = false
  /** The last bell, two corridors away. Everyone is glad, then everyone is gone. */
  function bell() {
    if (rung || !voices.length) return
    rung = true
    audio.playBuffer(ringing(ctx), { gain: 0.2, lowpass: 1500, bus: 'world', room: 1, pan: 0.4 })
    const at = (s: number, f: () => void) => { late.push({ in: s, f }) }
    at(3.2, () => { voices[0].gain(0.42, 1.6); voices[0].lowpass(1900, 1.6); voices[1].gain(0.1, 3) })
    at(11, () => { voices[0].gain(0.06, 14); voices[0].lowpass(500, 14); voices[1].gain(0.16, 9) })
    at(32, () => { voices[0].gain(0, 16); voices[1].gain(0.03, 30) })
  }
  const late: { in: number; f: () => void }[] = []
  function step(dt: number) { for (let i = late.length - 1; i >= 0; i--) if ((late[i].in -= dt) <= 0) late.splice(i, 1)[0].f() }
  return { peel, begin, bell, step, get rung() { return rung } }
}

/** An electric gong bell: a hammer at fourteen a second on a steel cup. */
function ringing(ctx: AudioContext) {
  const rate = ctx.sampleRate, n = Math.floor(rate * 6.5), b = ctx.createBuffer(1, n, rate), d = b.getChannelData(0)
  const parts = [[1, 1, 1.4], [2.71, 0.7, 0.9], [2.76, 0.4, 0.8], [5.2, 0.42, 0.4], [8.3, 0.22, 0.22]].map(([f, a, t]) => ({ w: (2 * Math.PI * 612 * f) / rate, a, d: Math.exp(-1 / (rate * t)), p: Math.random() * 6, e: 0 }))
  let next = 0
  for (let i = 0; i < n; i++) {
    if (i >= next && i < rate * 3.4) { const k = 0.7 + Math.random() * 0.3; for (const q of parts) q.e = Math.min(1.4, q.e + k * 0.3); next = i + rate * (0.069 + Math.random() * 0.006) }
    let s = 0
    for (const q of parts) { q.p += q.w; q.e *= q.d; s += Math.sin(q.p) * q.e * q.a }
    d[i] = s * 0.22
  }
  return b
}
