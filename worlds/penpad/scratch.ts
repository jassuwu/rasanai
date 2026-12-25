// A point dragged over paper lying on glass. The paper is a height profile; the pen reads it at the speed it moves,
// so fast lines are bright and slow ones are dark without anybody deciding that. The rest is what the pen, the pad and
// the counter do with the shaking.
export const SCRATCH = /* js */ `
const TWO = Math.PI * 2
class Res {
  constructor() { this.a = 0; this.b = 0; this.k1 = 0; this.k2 = 0; this.g = 0; this.f = 0 }
  set(f, q, g) { const w = TWO * Math.min(f, sampleRate * 0.45) / sampleRate, r = Math.exp(-w / (2 * q)); this.k1 = 2 * r * Math.cos(w); this.k2 = -r * r; this.g = g * (1 - r) * 2.2; return this }
  run(x) { const y = x * this.g + this.k1 * this.a + this.k2 * this.b; this.b = this.a; this.a = y; return y }
}
// [freq, q, gain] ringing of the pen itself, brightness of what comes straight off the paper, body, level, squeak.
// ease: how much it holds back as it gets faster, or a quick scribble is four times as loud as handwriting
const KINDS = {
  ball: { m: [[930, 3, 0.8], [2150, 4, 0.5], [3900, 5, 0.16]], air: 0.10, cut: 2600, body: 0.8, level: 0.9, ease: 0.25, coarse: 0.7, squeak: 0 },
  dry: { m: [[1700, 4, 0.5], [3300, 6, 0.8], [5900, 6, 0.6]], air: 0.34, cut: 9000, body: 0.45, level: 0.3, ease: 0.9, coarse: 0.5, squeak: 0 },
  gel: { m: [[1500, 3, 0.3], [4200, 3, 0.3]], air: 0.16, cut: 5200, body: 0.3, level: 0.6, ease: 0.4, coarse: 0.35, squeak: 0 },
  felt: { m: [[1250, 2, 0.8], [2700, 3, 0.45]], air: 0.12, cut: 3600, body: 0.35, level: 0.62, ease: 0.2, coarse: 0.3, squeak: 0.35 },
  marker: { m: [[760, 2.4, 1], [1750, 3, 0.7]], air: 0.07, cut: 2500, body: 0.5, level: 0.5, ease: 0, coarse: 0.35, squeak: 1 },
  nib: { m: [[2600, 6, 0.4], [4700, 14, 0.7], [7600, 12, 0.35]], air: 0.24, cut: 8800, body: 0.25, level: 0.4, ease: 0.75, coarse: 0.3, squeak: 0 },
  lead: { m: [[1150, 2.5, 0.8], [2500, 3, 0.7], [4300, 4, 0.3]], air: 0.24, cut: 6200, body: 0.4, level: 0.27, ease: 0.6, coarse: 1, squeak: 0 },
  side: { m: [[620, 1.6, 1], [1500, 2, 0.8]], air: 0.16, cut: 3300, body: 0.45, level: 0.12, ease: 0.3, coarse: 1, squeak: 0 },
  glitter: { m: [[1500, 3, 0.3], [4200, 3, 0.4]], air: 0.2, cut: 6000, body: 0.3, level: 0.46, ease: 0.5, coarse: 0.45, squeak: 0 },
}
const body = new Float32Array(1024), jolt = new Float32Array(1024), line = new Float32Array(1024), edge = new Float32Array(1024)
class Scratch extends AudioWorkletProcessor {
  constructor() {
    super()
    const n = this.n = 1 << 15
    this.fine = new Float32Array(n + 1); this.coarse = new Float32Array(n + 1)
    let lp = 0, c = 0
    for (let i = 0; i < n; i++) {
      const w = Math.random() * 2 - 1
      lp += (w - lp) * 0.55
      // fibres stand up now and then
      this.fine[i] = lp * (0.55 + 0.45 * Math.random()) + (Math.random() < 0.012 ? (Math.random() * 2 - 1) * 1.6 : 0)
      c += ((Math.random() * 2 - 1) - c) * 0.3
      this.coarse[i] = c
    }
    this.fine[n] = this.fine[0]; this.coarse[n] = this.coarse[0]
    this.mix = {}; for (const k in KINDS) this.mix[k] = 0
    this.bank = {}; for (const k in KINDS) this.bank[k] = KINDS[k].m.map((m) => new Res().set(m[0], m[1], m[2]))
    this.low = {}; for (const k in KINDS) this.low[k] = 0
    this.glass = [[196, 9, 1], [412, 11, 0.8], [735, 14, 0.5], [1290, 16, 0.3], [2210, 20, 0.12]].map((m) => new Res().set(...m))
    this.block = [[118, 3, 1], [260, 3, 0.7]].map((m) => new Res().set(...m))
    this.live = []; this.idle = 0
    this.t = { v: 0, p: 0, kind: 'ball', flow: 1, turn: 0 }
    this.v = 0; this.p = 0; this.pos = 0; this.pf = 0; this.pc = 0; this.hit = 0; this.stick = 0; this.slip = 0; this.sqp = 0; this.sqa = 0; this.wander = 0
    this.port.onmessage = (e) => {
      const m = e.data
      if (m.tap) { this.hit += m.tap; return }
      Object.assign(this.t, m)
    }
  }
  process(_, outs) {
    const out = outs[0][0], t = this.t, dt = 1 / sampleRate, n = this.n, len = out.length
    if (t.v < 0.5 && this.v < 0.5 && this.hit === 0) { if (this.idle > 90) return true; this.idle++ } else this.idle = 0
    const live = this.live
    live.length = 0
    for (const k in KINDS) {
      this.mix[k] += ((k === t.kind ? 1 : 0) - this.mix[k]) * 0.19
      if (this.mix[k] > 0.004) live.push(k); else this.low[k] = 0
    }
    // slow things once a block, fast things every sample
    this.p += (t.p - this.p) * 0.22
    const push = Math.pow(Math.min(1, this.v / 420), 0.35) * (0.3 + 0.9 * this.p)
    let hit = this.hit
    body.fill(0, 0, len); jolt.fill(0, 0, len); line.fill(0, 0, len); edge.fill(0, 0, len)
    for (let i = 0; i < len; i++) {
      this.v += (t.v - this.v) * 0.0009
      this.pos += this.v * 100 * dt
      if (this.pos >= n) this.pos -= n
      const a = this.pos | 0, h = this.fine[a] + (this.fine[a + 1] - this.fine[a]) * (this.pos - a)
      const cp = this.pos * 0.11, ca = cp | 0, c = this.coarse[ca] + (this.coarse[ca + 1] - this.coarse[ca]) * (cp - ca)
      line[i] = (h - this.pf) * 0.9 * push; edge[i] = (c - this.pc) * 2.4 * push
      this.pf = h; this.pc = c
      jolt[i] = hit * (Math.random() * 1.2 - 0.6)
      hit *= 0.985
      out[i] = 0
    }
    this.hit = hit < 1e-5 ? 0 : hit
    for (const k of live) {
      const K = KINDS[k], w = this.mix[k], held = Math.pow(0.4286 * (1 + this.v / 150), -K.ease), lv = w * K.level * held, bw = w * K.body, b0 = this.bank[k], cut = Math.min(1, TWO * K.cut * dt), dry = k === 'dry'
      let low = this.low[k]
      for (let i = 0; i < len; i++) {
        let e = line[i] + edge[i] * K.coarse
        if (dry) {
          // it catches, holds, lets go
          this.stick -= dt * (30 + this.v * 0.35)
          if (this.stick < 0) { this.stick = 0.4 + Math.random() * 1.6; this.slip = 0.6 + Math.random() * 1.1 }
          this.slip *= 0.9993
          e *= 0.35 + this.slip
        }
        const x = e + jolt[i] * 0.5
        let y = 0
        for (let q = 0; q < b0.length; q++) y += b0[q].run(x)
        low += (e - low) * cut
        out[i] += (y + low * K.air * 5) * lv
        body[i] += (e * 0.5 * held + jolt[i]) * bw
      }
      this.low[k] = low
      if (K.squeak) {
        // wet fibre on smooth paper sings on quick turns
        const want = K.squeak * w * Math.max(0, t.turn - 0.25) * Math.min(1, this.v / 260)
        this.wander = this.wander * 0.96 + (Math.random() - 0.5) * 0.22
        const f = (1900 + this.v * 1.1 + this.wander * 160) * dt
        for (let i = 0; i < len; i++) {
          this.sqa += (want - this.sqa) * 0.0007
          this.sqp += f; if (this.sqp > 1) this.sqp -= 1
          out[i] += (Math.sin(this.sqp * TWO) + 0.35 * Math.sin(this.sqp * 2 * TWO + 0.6)) * this.sqa * 0.028 * (0.7 + Math.abs(line[i]) * 6)
        }
      }
    }
    for (let i = 0; i < len; i++) {
      const x = body[i]
      let g = 0
      for (let q = 0; q < 5; q++) g += this.glass[q].run(x)
      const bl = this.block[0].run(x) + this.block[1].run(x)
      const y = out[i] * 1.5 + g * 0.34 + bl * 0.5
      out[i] = y / (1 + Math.abs(y) * 0.45)
    }
    return true
  }
}
registerProcessor('scratch', Scratch)
`
