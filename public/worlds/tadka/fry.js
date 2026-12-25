// Frying, one bubble at a time. The main thread says how many were born and how big; every one of them becomes a grain.
class Fry extends AudioWorkletProcessor {
  constructor() {
    super()
    this.N = 150
    const f = (n = this.N) => new Float32Array(n)
    this.amp = f(); this.dec = f(); this.ph = f(); this.inc = f(); this.mix = f(); this.l = f(); this.r = f(); this.b1 = f(); this.b2 = f(); this.a1 = f(); this.a2 = f(); this.g = f(); this.chirp = f(); this.wait = f(); this.top = f()
    this.next = 0
    // Smoothed state. Each layer is a rate per second, plus what its grains are like.
    this.to = { bubbles: 0, size: 0.6, wet: 0, roar: 0, fizz: 0, rustle: 0, pan: 0, gas: 0, spill: 0 }
    this.s = { ...this.to }
    this.pink = [0, 0, 0, 0]
    this.gl = 0; this.gr = 0; this.gb = 0; this.rb = 0; this.rl = 0; this.wob = 0
    this.seed = 22222
    this.port.onmessage = (e) => { const d = e.data; for (const k in d) if (k in this.to) this.to[k] = d[k] }
  }
  rnd() { this.seed = (Math.imul(this.seed, 1664525) + 1013904223) | 0; return (this.seed >>> 0) / 4294967296 }
  grain(f, tau, amp, tone, pan, chirp, delay) {
    const i = this.next; this.next = (i + 1) % this.N
    const sr = sampleRate
    f = Math.min(f, sr * 0.42)
    this.amp[i] = amp; this.dec[i] = Math.exp(-1 / (tau * sr)); this.ph[i] = this.rnd() * 6.283; this.inc[i] = (6.2832 * f) / sr; this.chirp[i] = 1 + chirp / sr; this.top[i] = this.inc[i] * 2.2; this.mix[i] = tone
    const p = Math.max(-1, Math.min(1, pan)), a = ((p + 1) * Math.PI) / 4
    this.l[i] = Math.cos(a); this.r[i] = Math.sin(a)
    // Noise through a two-pole resonator at the same pitch.
    const q = Math.exp((-3.1416 * f * 0.55) / sr)
    this.a1[i] = 2 * q * Math.cos((6.2832 * f) / sr); this.a2[i] = -q * q; this.g[i] = (1 - q) * 2.2; this.b1[i] = 0; this.b2[i] = 0
    this.wait[i] = delay
  }
  process(_, out) {
    const L = out[0][0], R = out[0][1] || out[0][0]
    const n = L.length, dt = n / sampleRate, s = this.s, t = this.to
    const k = 1 - Math.exp(-dt / 0.028), slow = 1 - Math.exp(-dt / 0.09)
    s.bubbles += (t.bubbles - s.bubbles) * k; s.size += (t.size - s.size) * slow; s.wet += (t.wet - s.wet) * k; s.roar += (t.roar - s.roar) * slow
    s.fizz += (t.fizz - s.fizz) * k; s.rustle += (t.rustle - s.rustle) * k; s.pan += (t.pan - s.pan) * slow; s.gas += (t.gas - s.gas) * slow; s.spill += (t.spill - s.spill) * slow
    const some = (rate) => { const x = rate * dt; return Math.floor(x) + (this.rnd() < x % 1 ? 1 : 0) }
    const at = () => Math.floor(this.rnd() * n)
    // Small bubbles tick high, big ones knock. Loud ones are rare: that is what makes it crackle instead of hiss.
    let c = Math.min(10, some(Math.min(s.bubbles, 2600)))
    while (c-- > 0) {
      const u = this.rnd(), big = Math.pow(this.rnd(), 3)
      const mm = Math.max(0.18, s.size * (0.45 + this.rnd() * 1.2))
      const f = Math.min(11500, 3300 / mm) * (0.8 + this.rnd() * 0.5)
      this.grain(f, 0.0007 + 0.0016 * mm * (0.4 + this.rnd()), (0.034 + 0.24 * big * u) * (0.75 + 0.5 * mm), 0.25 + 0.35 * this.rnd(), s.pan + (this.rnd() - 0.5) * 0.7, 0, at())
    }
    // Water under a leaf: short shots with a body.
    c = Math.min(3, some(s.wet * 85))
    while (c-- > 0) {
      const p = Math.pow(this.rnd(), 2.2)
      const pan = s.pan + (this.rnd() - 0.5) * 0.9
      this.grain(900 + 3600 * this.rnd(), 0.0016 + 0.005 * this.rnd(), 0.05 + 0.5 * p, 0.35, pan, 0, at())
      if (p > 0.35) this.grain(5200 + 4500 * this.rnd(), 0.0009, 0.3 * p, 0.1, pan, 0, at())
    }
    // One seed about to go: a thread of very small bubbles.
    c = some(s.fizz * 210)
    while (c-- > 0) this.grain(6800 + 3900 * this.rnd(), 0.0006 + 0.0008 * this.rnd(), 0.02 + 0.045 * this.rnd() * s.fizz, 0.45, s.pan * 0.6 + (this.rnd() - 0.5) * 0.12, 0, at())
    // Fingers in seeds.
    c = Math.min(8, some(s.rustle * 520))
    while (c-- > 0) this.grain(2300 + 5200 * this.rnd(), 0.0006 + 0.0013 * this.rnd(), 0.018 + 0.075 * Math.pow(this.rnd(), 3), 0.2, 0.32 + (this.rnd() - 0.5) * 0.3, 0, at())
    // Oil into dal: everything at once, and knocks from below.
    c = Math.min(9, some(s.roar * 2100))
    while (c-- > 0) { const b = this.rnd(); this.grain(700 + 6500 * b * b, 0.001 + 0.004 * this.rnd(), 0.03 + 0.2 * Math.pow(this.rnd(), 4), 0.3, -0.42 + (this.rnd() - 0.5) * 0.9, 0, at()) }
    c = Math.min(3, some(s.roar * 150))
    while (c-- > 0) this.grain(150 + 420 * this.rnd(), 0.012 + 0.024 * this.rnd(), 0.07 + 0.12 * this.rnd(), 0.92, -0.4 + (this.rnd() - 0.5) * 0.5, 7 + 14 * this.rnd(), at())
    // A thread of oil: soft low notes that slide up.
    c = Math.min(2, some(s.spill * 60))
    while (c-- > 0) this.grain(280 + 620 * this.rnd(), 0.009 + 0.02 * this.rnd(), 0.02 + 0.03 * this.rnd(), 0.95, s.pan + (this.rnd() - 0.5) * 0.2, 10 + 16 * this.rnd(), at())

    L.fill(0); if (R !== L) R.fill(0)
    for (let i = 0; i < this.N; i++) {
      let a = this.amp[i]
      if (a < 6e-5) continue
      const dec = this.dec[i], m = this.mix[i], l = this.l[i], r = this.r[i], a1 = this.a1[i], a2 = this.a2[i], g = this.g[i], ch = this.chirp[i], top = this.top[i]
      let y1 = this.b1[i], y2 = this.b2[i], ph = this.ph[i], inc = this.inc[i]
      for (let j = Math.floor(this.wait[i]); j < n; j++) {
        const y = g * (this.rnd() * 2 - 1) + a1 * y1 + a2 * y2
        y2 = y1; y1 = y
        ph += inc; if (inc < top) inc *= ch
        const x = a * (y * (1 - m) * 2.4 + Math.sin(ph) * m)
        L[j] += x * l; R[j] += x * r
        a *= dec
      }
      this.wait[i] = 0; this.amp[i] = a; this.b1[i] = y1; this.b2[i] = y2; this.ph[i] = ph; this.inc[i] = inc
    }
    // Far too many small bubbles to count: the bed under the crackle. Grows with the square root, like any crowd.
    const bed = 0.021 * Math.sqrt(s.bubbles / 60) + 0.055 * s.roar, low = 0.17 * s.roar, gas = s.gas
    this.wob += dt * (7 + 3 * Math.sin(this.wob * 0.13))
    const flut = 1 + 0.13 * Math.sin(this.wob * 6.1) + 0.09 * Math.sin(this.wob * 14.3)
    for (let j = 0; j < n; j++) {
      const w1 = this.rnd() * 2 - 1, w2 = this.rnd() * 2 - 1
      this.gl += (w1 - this.gl) * 0.42; this.gr += (w2 - this.gr) * 0.42
      const hl = w1 - this.gl, hr = w2 - this.gr
      this.gb += (w1 - this.gb) * 0.05; this.rb += (this.gb - this.rb) * 0.012; this.rl += (w2 - this.rl) * 0.022
      // Gas: a breath with a flutter in it, and a low push from the ring.
      const g1 = (this.gb - this.rb) * 0.085 * gas * flut + this.rl * 0.11 * gas * flut + hl * 0.0045 * gas
      const r1 = this.rl * low
      L[j] += hl * bed + g1 + r1; R[j] += hr * bed + g1 * 0.92 + r1 * 0.8
    }
    return true
  }
}
registerProcessor('fry', Fry)
