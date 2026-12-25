// Snow is loud under your feet because everything else in it is quiet. The boots are synthesised sample by sample from
// the same numbers that move them: how fast the sole sinks, how packed it is, how much weight is on it.
import { audio } from '@core/audio'
import { clamp } from '@core/feel'

const WORKLET = `
class Snow extends AudioWorkletProcessor {
  constructor() {
    super()
    const v = () => ({ speed: 0, load: 0, pack: 0, hard: 0, gain: 1, ts: 0, tl: 0, tp: 0, th: 0, e: 0, d: 0.99, f1: 0.3, f2: 0.5, b1: 0, l1: 0, b2: 0, l2: 0, b3: 0, l3: 0, b4: 0, l4: 0, q1: 0, q2: 0,
      clump: 1, ct: 0, cg: 1, crack: 0, cd: 0.99, chips: 0, next: 0, sp: 0, se: 0, sn: 0, jit: 1, thump: 0, tb: 0, tl2: 0, knock: 0, hp: 0, hx: 0, pl: 0.7, pr: 0.7, plast: 0, sqz: 0, body: 0, bl: 0 })
    this.v = [v(), v(), v()]
    this.v[0].pl = 0.82; this.v[0].pr = 0.57; this.v[1].pl = 0.57; this.v[1].pr = 0.82
    this.port.onmessage = (m) => {
      const x = m.data, s = this.v[x.i]
      if (x.crack) { s.crack = x.crack; s.cd = x.dry ? 0.9955 : 0.9972; s.chips = (x.dry ? 14 : 5) + Math.floor(Math.random() * 6); s.next = 30; if (x.dry) s.thump = 0.9 }
      else if (x.touch) { s.thump = x.touch; s.knock = x.knock || 0 }
      else { s.ts = x.s; s.tl = x.l; s.tp = x.p; s.th = x.h; s.gain = x.g === undefined ? 1 : x.g }
    }
  }
  process(_, out) {
    const L = out[0][0], R = out[0][1] || L, n = L.length, sr = sampleRate
    for (const s of this.v) {
      for (let i = 0; i < n; i++) {
        s.speed += (s.ts - s.speed) * 0.004; s.load += (s.tl - s.load) * 0.004; s.pack += (s.tp - s.pack) * 0.004; s.hard += (s.th - s.hard) * 0.004
        const r = Math.random(), w = Math.random() * 2 - 1
        // bonds breaking: a storm of tiny fractures, a few of them large
        // They come in avalanches: a slab gives, everything holds, the next one gives.
        if (--s.ct <= 0) { s.ct = sr * (0.006 + 0.03 * Math.random() * Math.random() + 0.008 * Math.random()); const u = Math.random(); s.cg = u < 0.34 ? 0.08 : u < 0.8 ? 0.7 : 1.9 }
        s.clump += (s.cg - s.clump) * 0.02
        const rate = (s.speed * 2100 + s.speed * s.speed * 1700) * (0.5 + s.load * 0.6) * s.clump
        if (r * sr < rate) {
          const a = Math.min(7, Math.pow(Math.random() + 1e-4, -0.5)) * (0.07 + 0.12 * s.load) * (0.6 + 0.4 * s.clump) * (0.5 + 0.6 * Math.min(1, s.speed * 2.5))
          if (a > s.e) { s.e = a; s.d = 1 - 1 / (sr * (0.00035 + Math.random() * Math.random() * 0.0042)) }
          const k = Math.random()
          s.f1 = 2 * Math.sin(Math.PI * (620 + 1500 * k * k + 500 * s.pack) / sr); s.f2 = 2 * Math.sin(Math.PI * (2100 + 3300 * Math.random()) / sr)
        }
        s.e *= s.d
        let x = w * s.e
        // the crust: one snap, then its slabs settling
        if (s.crack > 1e-4) { x += w * s.crack * 2.1; s.crack *= s.cd; s.cd = Math.max(0.986, s.cd - 0.00002) }
        if (s.chips > 0 && --s.next <= 0) { s.chips--; s.next = sr * (0.006 + Math.random() * 0.03); s.e = Math.max(s.e, 0.25 + Math.random() * 0.4); s.d = 1 - 1 / (sr * (0.0006 + Math.random() * 0.002)) }
        s.l1 += s.f1 * s.b1; s.b1 += s.f1 * (x - s.l1 - 0.62 * s.b1)
        s.l2 += s.f2 * s.b2; s.b2 += s.f2 * (x - s.l2 - 0.8 * s.b2)
        // squeak: packed crystals sticking and slipping past each other as the weight comes down
        const target = Math.max(0, s.pack - 0.5) * 6.5 * Math.min(1, s.speed * 26) * Math.max(0, 1 - s.speed * 1.7) * s.load * (1 - s.hard * 0.35)
        s.sqz += (target - s.sqz) * 0.0022
        const f = (150 + 250 * s.pack - 160 * s.speed) * s.jit
        s.sp += f / sr
        let y = 0
        if (s.sp >= 1) { s.sp -= 1; s.jit = 0.93 + Math.random() * 0.14; y = Math.random() < 0.94 ? 0.7 + Math.random() * 0.5 : 0.1 }
        s.se = s.se * 0.9 + y
        const z = (s.se + w * 0.16) * s.sqz
        const g3 = 2 * Math.sin(Math.PI * (1280 + 420 * s.pack) / sr), g4 = 2 * Math.sin(Math.PI * (2550 + 500 * s.pack) / sr)
        s.l3 += g3 * s.b3; s.b3 += g3 * (z - s.l3 - 0.2 * s.b3)
        s.l4 += g4 * s.b4; s.b4 += g4 * (z - s.l4 - 0.24 * s.b4)
        // the body arriving
        s.thump *= 0.99925
        const g5 = 0.0135
        s.tl2 += g5 * s.tb; s.tb += g5 * ((w * 0.9 + 0.25) * s.thump - s.tl2 - 0.5 * s.tb)
        // ice or boards under a thin cover answer back
        s.knock *= 0.9986
        const g6 = 0.034
        s.bl += g6 * s.body; s.body += g6 * (w * s.knock - s.bl - 0.09 * s.body)
        const o = (s.b1 * 1.15 + s.b2 * 0.62 + (s.b3 * 0.5 + s.b4 * 0.24) * 0.9 + s.tb * 1.5 + s.body * 1.1) * s.gain
        s.hp += (o - s.hp) * 0.004
        const c = Math.tanh((o - s.hp) * 0.9)
        L[i] += c * s.pl; R[i] += c * s.pr
      }
    }
    return true
  }
}
registerProcessor('snow-steps', Snow)`

export type Sound = Awaited<ReturnType<typeof sound>>

export async function sound() {
  const { ctx } = audio
  let node: AudioWorkletNode | null = null
  try {
    const url = URL.createObjectURL(new Blob([WORKLET], { type: 'text/javascript' }))
    await ctx.audioWorklet.addModule(url)
    URL.revokeObjectURL(url)
    node = new AudioWorkletNode(ctx, 'snow-steps', { numberOfInputs: 0, outputChannelCount: [2] })
    const warm = ctx.createBiquadFilter()
    warm.type = 'lowpass'; warm.frequency.value = 7800; warm.Q.value = 0.4
    const level = ctx.createGain()
    level.gain.value = 0.62
    node.connect(warm).connect(level).connect(audio.buses.foley.input)
  } catch { node = null }
  audio.room({ seconds: 0.22, damp: 0.85, level: 0.05, early: 0.2 })
  const post = (m: any) => node?.port.postMessage(m)

  const buffer = (seconds: number, f: (t: number, i: number, c: number) => number) => {
    const n = Math.floor(ctx.sampleRate * seconds), b = ctx.createBuffer(2, n, ctx.sampleRate)
    for (let c = 0; c < 2; c++) { const d = b.getChannelData(c); for (let i = 0; i < n; i++) d[i] = f(i / ctx.sampleRate, i, c) }
    return b
  }
  // Lake ice sings when the cold tightens it: high sounds run ahead of low ones through the sheet, so every crack
  // arrives far away as a falling note.
  const songs = [0, 1, 2].map((k) => {
    const low = 95 + k * 34, len = 1.7 + k * 0.5
    let p = 0, q = 0, y = 0
    return buffer(len, (t, i) => {
      if (i === 0) { p = 0; q = 0; y = 0 }
      const f = low + (2100 + k * 500) * Math.exp(-t * (15 - k * 3)) + 320 * Math.exp(-t * 3.2)
      p += (6.28318 * f) / ctx.sampleRate; q += (6.28318 * f * 1.483) / ctx.sampleRate
      const env = Math.min(1, t * 500) * (0.75 * Math.exp(-t * 5.5) + 0.25 * Math.exp(-t * 1.9))
      const v = (Math.sin(p + 0.5 * Math.sin(q)) * 0.75 + Math.sin(q) * 0.22) * env + (Math.random() * 2 - 1) * Math.exp(-t * 60) * 0.3
      y += (v - y) * 0.5
      return y * 0.6 * Math.min(1, (len - t) * 4)
    })
  })
  // A bough lets go: a slither, then a soft weight, then a long hiss of powder coming down after it.
  const loads = [0, 1].map((k) => {
    let a = 0, b = 0, c2 = 0
    return buffer(2.6, (t, i) => {
      if (i === 0) a = b = c2 = 0
      const w = Math.random() * 2 - 1
      a += (w - a) * 0.22; b += (w - b) * 0.021; c2 += (a - c2) * 0.06
      const hit = 0.46 + k * 0.12
      const slide = Math.exp(-(((t - hit + 0.1) / 0.17) ** 2)) * 0.3
      const thud = t > hit ? Math.exp(-(t - hit) * 13) * 3.6 : 0
      const fall = t > hit - 0.1 ? Math.exp(-(t - hit + 0.1) * 2.3) * 0.24 * (0.75 + 0.25 * Math.sin(t * 37 + Math.sin(t * 11) * 3)) : 0
      return (a - c2) * (slide + fall) + b * thud
    })
  })

  const clack = (() => { let y = 0, z = 0; return buffer(0.16, (t, i) => { if (i === 0) y = z = 0; const w = Math.random() * 2 - 1; y += (w - y) * 0.3; z += (y - z) * 0.05; return ((y - z) * Math.exp(-t * 190) * 2 + Math.sin(6.283 * 410 * t) * Math.exp(-t * 85) * 0.4 + Math.sin(6.283 * 985 * t) * Math.exp(-t * 130) * 0.25) * 0.8 }) })()
  const slam = (() => { let a = 0, b = 0, c2 = 0; return buffer(0.5, (t, i) => { if (i === 0) a = b = c2 = 0; const w = Math.random() * 2 - 1; a += (w - a) * 0.12; b += (a - b) * 0.012; c2 += (w - c2) * 0.4; return ((a - b) * Math.exp(-t * 34) * 2.6 + Math.sin(6.283 * (92 - 20 * t) * t) * Math.exp(-t * 17) * 0.75 + Math.sin(6.283 * 214 * t) * Math.exp(-t * 30) * 0.4 + c2 * Math.exp(-t * 240) * 0.5) * Math.min(1, t * 1200) }) })()
  const hinge = audio.friction({ tone: [210, 620], grain: 0.06, density: [14, 46], gain: 0.3, room: 0.3, kind: 'brown', q: 9 })
  // Somebody else's boot, from over there: the same crust and squeak with the detail lost on the way.
  const strides = [0, 1, 2].map((k) => {
    let e = 0, d = 0.99, y = 0, ph = 0, clump = 1, ct = 0
    return buffer(0.42, (t, i) => {
      if (i === 0) { e = y = ph = 0; ct = 0 }
      if (--ct < 0) { ct = ctx.sampleRate * (0.008 + Math.random() * 0.03); clump = Math.random() < 0.35 ? 0.1 : 0.6 + Math.random() }
      const env = Math.exp(-(((t - 0.12) / 0.11) ** 2)), w = Math.random() * 2 - 1
      if (Math.random() * ctx.sampleRate < 1100 * env * clump) { e = Math.min(3, Math.pow(Math.random() + 1e-3, -0.45)) * 0.3; d = 1 - 1 / (ctx.sampleRate * (0.0005 + Math.random() * 0.003)) }
      e *= d
      ph += (310 + k * 35 + 90 * t) / ctx.sampleRate
      const squeak = (ph % 1 < 0.12 ? 1 : 0) * Math.exp(-(((t - 0.27) / 0.05) ** 2)) * 0.5
      const crust = t < 0.02 ? w * Math.exp(-t * 260) * 1.4 : 0
      y += (w * e + squeak + crust - y) * 0.45
      return y * 0.7 * Math.min(1, (0.42 - t) * 20)
    })
  })
  // A sleeve going past your ear, and the air it moves.
  const sleeve = (() => { let a = 0, b = 0, g = 0; return buffer(0.34, (t, i) => {
    if (i === 0) a = b = g = 0
    const w = Math.random() * 2 - 1, go = Math.exp(-(((t - 0.13) / 0.045) ** 2)), rub = Math.exp(-(((t - 0.07) / 0.06) ** 2))
    a += (w - a) * (0.05 + 0.2 * go); b += (a - b) * 0.03
    if (Math.random() < 0.02 * rub) g = 0.5 + Math.random() * 0.5
    g *= 0.985
    return ((a - b) * go * 1.5 + w * g * rub * 0.16) * Math.min(1, (0.34 - t) * 12)
  }) })()
  // A snowball ending: a soft fist, a slap of packed snow, then the pieces coming down one by one.
  const splats = [0, 1, 2].map((k) => {
    let a = 0, b = 0, c = 0, e = 0, d = 0.99
    return buffer(0.85, (t, i) => {
      if (i === 0) a = b = c = e = 0
      const w = Math.random() * 2 - 1
      b += (w - b) * 0.02; c += (b - c) * 0.02
      a += (w - a) * (0.5 * Math.exp(-t * 26) + 0.09)
      if (Math.random() * ctx.sampleRate < 1500 * Math.exp(-t * (6.5 + k))) { e = Math.min(2.4, Math.pow(Math.random() + 1e-3, -0.4)) * 0.3; d = 1 - 1 / (ctx.sampleRate * (0.0004 + Math.random() * 0.0024)) }
      e *= d
      return ((b - c) * Math.exp(-t * 34) * 9 + a * Math.min(1, t * 2500) * Math.exp(-t * (27 + 5 * k)) * 1.5 + (w * e) * 0.36 * Math.exp(-t * 2.4)) * Math.min(1, (0.85 - t) * 8) * 0.75
    })
  })
  let air: ReturnType<typeof audio.hiss> | null = null, lungs: ReturnType<typeof audio.hiss> | null = null
  const cloth = audio.friction({ tone: [1500, 5200], grain: 0.045, density: [26, 80], gain: 0.05, room: 0, kind: 'pink' })
  const glove = audio.friction({ tone: [700, 3600], grain: 0.05, density: [30, 120], gain: 0.34, room: 0, kind: 'white', q: 0.9 })

  return {
    begin() {
      // Not silence: the sound of a very large quiet place with no edges.
      air = audio.hiss({ kind: 'pink', gain: 0, lowpass: 900, highpass: 120, bus: 'world', room: 0 })
      air.gain(0.009, 3)
      lungs = audio.hiss({ kind: 'pink', gain: 0, lowpass: 1500, highpass: 320, bus: 'world', room: 0 })
    },
    /** i: 0 left boot, 1 right boot, 2 hand. */
    snow(i: number, speed: number, load: number, pack: number, hard: number, gain = 1) { post({ i, s: speed, l: load, p: pack, h: hard, g: gain }) },
    crack(i: number, force: number, dry = false) { post({ i, crack: force, dry }) },
    touch(i: number, weight: number, knock = 0) { post({ i, touch: weight, knock }) },
    cloth: (speed: number, pan: number) => cloth.set(clamp(speed), 0.7, pan),
    glove: (speed: number, press: number) => glove.set(clamp(speed), press),
    /** flow: -1 breathing in .. 1 breathing out. */
    breath(flow: number, effort: number) {
      if (!lungs) return
      const v = Math.abs(flow)
      lungs.gain(v * v * (0.012 + 0.05 * effort) * (flow > 0 ? 1 : 0.6), 0.09)
      lungs.lowpass(flow > 0 ? 900 + 500 * v : 1700 + 1100 * v, 0.1)
    },
    /** A wooden latch lifted, and the door coming off its frame of frost. */
    latch() {
      for (const [d, r, g] of [[0, 1, 0.5], [0.09, 0.8, 0.7], [0.36, 0.42, 0.9]]) audio.playBuffer(clack, { gain: g, rate: r, delay: d, bus: 'foley', room: 0.4 })
    },
    /** The same door falling to behind you: the leaf against its frame, then the latch dropping. */
    shut(at: { x: number; y: number; z: number }) {
      audio.playBuffer(slam, { at, near: 6, gain: 1, bus: 'world', lowpass: 5200, room: 0.3 })
      for (const [d, r, g] of [[0.13, 0.8, 0.8], [0.21, 1.02, 0.45]]) audio.playBuffer(clack, { at, near: 6, gain: g, rate: r, delay: d, bus: 'world', room: 0.3 })
    },
    /** Hinge, by how fast it turns. */
    creak(speed: number) { hinge.set(clamp(speed * 0.55), 0.5) },
    /** 0 behind a closed door, 1 out in it. */
    outside(v: number) { air?.lowpass(300 + 700 * v, 0.8); air?.gain(0.004 + 0.006 * v, 1) },
    /** Something small against the underside of the ice. */
    tock(g: number) { audio.playBuffer(clack, { gain: g * 0.5, rate: 0.62, bus: 'foley', lowpass: 1400, room: 0.3 }) },
    swish(g: number) { audio.playBuffer(sleeve, { gain: 0.34 * g, rate: 0.94 + Math.random() * 0.12, bus: 'foley', room: 0 }) },
    splat(at: { x: number; y: number; z: number }, gain = 1) { audio.playBuffer(splats[Math.floor(Math.random() * splats.length)], { at, near: 4, gain: gain * 0.6, rate: 0.9 + Math.random() * 0.22, lowpass: 6500, room: 0.15, bus: 'world' }) },
    wind(v: number) { air?.gain(0.006 + v * 0.02, 1.2) },
    ice(at: { x: number; y: number; z: number }, gain = 1) {
      const far = 0.4 + Math.random() * 0.5
      audio.playBuffer(songs[Math.floor(Math.random() * songs.length)], { at, near: 9, gain: gain * far, rate: 0.72 + Math.random() * 0.5, lowpass: 2600, room: 0.5, bus: 'world' })
    },
    /** Another person's step. */
    stride(at: { x: number; y: number; z: number }, gain = 1) { audio.playBuffer(strides[Math.floor(Math.random() * strides.length)], { at, near: 2.2, gain: gain * 0.5, spread: 0.08, lowpass: 3400, room: 0.12, bus: 'world' }) },
    fall(at: { x: number; y: number; z: number }, gain = 1) { audio.playBuffer(loads[Math.floor(Math.random() * loads.length)], { at, near: 5, gain: gain * 0.9, rate: 0.85 + Math.random() * 0.25, lowpass: 5200, room: 0.15, bus: 'world' }) },
    get ready() { return !!node },
  }
}
