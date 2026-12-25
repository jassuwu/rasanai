// Everything the ear hears that has to stay locked to the blades. Plain classes over Float32Arrays: the AudioWorklet
// runs them live, and study/voice.ts runs the same code offline.
import { BLADES, Rotor, SPEEDS, type RotorState } from './rotor.ts'

const TAU = Math.PI * 2
const SOUND = 343
const clamp = (x: number, a = 0, b = 1) => (x < a ? a : x > b ? b : x)
const smooth = (x: number) => { const k = clamp(x); return k * k * (3 - 2 * k) }
const mix = (a: number, b: number, k: number) => a + (b - a) * k

let seed = 0x2f6e2b1
/** White noise in -1..1. */
function white() {
  seed ^= seed << 13; seed ^= seed >>> 17; seed ^= seed << 5
  return seed / 2147483648
}

/** One pole. */
class Low {
  y = 0; private k: number
  constructor(private fs: number, hz: number) { this.k = 1 - Math.exp((-TAU * hz) / fs) }
  hz(v: number) { this.k = 1 - Math.exp((-TAU * v) / this.fs) }
  run(x: number) { return (this.y += (x - this.y) * this.k) }
}

/** State variable filter (trapezoidal): safe to sweep every sample. */
export class Svf {
  low = 0; band = 0; high = 0
  private a = 0; private b = 0; private g = 0; private k = 1; private h = 0
  constructor(private fs: number, hz: number, q: number) { this.set(hz, q) }
  set(hz: number, q: number) {
    this.g = Math.tan((Math.PI * Math.min(hz, this.fs * 0.45)) / this.fs)
    this.k = 1 / q
    this.h = 1 / (1 + this.g * (this.g + this.k))
  }
  run(x: number) {
    this.high = (x - (this.g + this.k) * this.a - this.b) * this.h
    this.band = this.g * this.high + this.a
    this.a = this.g * this.high + this.band
    this.low = this.g * this.band + this.b
    this.b = this.g * this.band + this.low
    return this
  }
  hit(v: number) { this.a += v }
}

class Delay {
  private d: Float32Array; private i = 0; private m: number
  constructor(power: number) { this.d = new Float32Array(1 << power); this.m = (1 << power) - 1 }
  push(x: number) { this.i = (this.i + 1) & this.m; this.d[this.i] = x }
  /** Cubic, so a moving tap bends pitch without dulling the top. */
  read(at: number) {
    const p = Math.max(1, at)
    const n = Math.floor(p), f = p - n
    const a = this.d[(this.i - n + 1) & this.m], b = this.d[(this.i - n) & this.m], c = this.d[(this.i - n - 1) & this.m], e = this.d[(this.i - n - 2) & this.m]
    const c1 = 0.5 * (c - a), c2 = a - 2.5 * b + 2 * c - 0.5 * e, c3 = 0.5 * (e - a) + 1.5 * (b - c)
    return ((c3 * f + c2) * f + c1) * f + b
  }
}

/** Where the mouth is, seen from the hub: metres right, up and toward the viewer. */
export interface Mouth { x: number; y: number; z: number }

/** The mouth in the fan's own frame, smoothed so nothing zips. */
export class Place {
  x = 0; y = 0; z = 0.9
  gap = 0.8; r = 0; angle = 0; near = 0; aim = 1
  constructor(private fs: number) {}
  step(m: Mouth, yaw: number, n: number) {
    const k = 1 - Math.exp(-n / (this.fs * 0.03))
    this.x += (m.x - this.x) * k; this.y += (m.y - this.y) * k; this.z += (m.z - this.z) * k
    const s = Math.sin(yaw), c = Math.cos(yaw)
    const along = this.x * s + this.z * c
    const side = this.x * c - this.z * s
    this.r = Math.hypot(side, this.y)
    this.angle = Math.atan2(this.y, side) / TAU
    /** Mouth to wires. The wires bulge 7 cm in front of the hub. */
    this.gap = Math.max(0.015, along - 0.07 * (1 - smooth(this.r / 0.24)))
    const inside = 1 - smooth((this.r - 0.17) / (0.1 + this.gap * 0.55))
    this.near = inside / (1 + Math.pow(this.gap / 0.3, 1.7))
    const spread = 0.15 + Math.max(0, along) * 0.24
    this.aim = along > 0 ? Math.exp(-((this.r / spread) ** 2)) : 0
  }
}

/** The shape of one blade passing one point: 0 is a gap, 1 is plastic. Leading edge quick, trailing edge slack. */
function blade(u: number, duty: number, blur: number) {
  return smooth(u / blur) * (1 - smooth((u - duty) / (blur * 1.6)))
}

// No two blades come out of the mould the same. This is most of the difference between a fan and a tremolo.
const HEFT = [1, 0.86, 1.05]
const CREEP = [0, 0.016, -0.011]

/**
 * A voice in front of moving blades. Each ear hears: the voice let through or cut by the passing blade, an echo off the
 * blade's sloping face (so its delay slides during every pass: comb and doppler), a fixed echo off the wire cage, and
 * a small resonance trapped between face and blade.
 */
export class Chopper {
  private line: Delay[]; private dull: Low[]; private echo: Low[]; private back: Low[]; private cavity: number[] = [0, 0]
  private rough: Low; private jitter: Low; private hiss: Svf
  private env = 0
  l = 0; r = 0; room = 0
  constructor(private fs: number, private o: { duty?: number; dull?: number } = {}) {
    this.line = [new Delay(12), new Delay(12)]
    this.dull = [new Low(fs, 900), new Low(fs, 900)]
    this.echo = [new Low(fs, 5200), new Low(fs, 5200)]
    this.back = [new Low(fs, 1500), new Low(fs, 1500)]
    this.rough = new Low(fs, 70); this.jitter = new Low(fs, 420); this.hiss = new Svf(fs, 3400, 0.8)
  }
  /** `turn` is the rotor in revolutions, `speed` in revolutions per second. */
  run(x: number, turn: number, speed: number, p: Place) {
    const live = smooth(speed / 1.2)
    const wind = clamp(speed / 16.6)
    const near = p.near
    const depth = mix(0.36, 1, Math.sqrt(near)) * mix(0.25, 1, p.aim)
    // The mouth is a few centimetres wide, which close to the hub covers a big slice of the circle.
    const at = Math.max(0.05, p.r)
    const blur = clamp(0.026 / (TAU * at) * BLADES + 0.05, 0.07, 0.3)
    const duty = (this.o.duty ?? mix(0.62, 0.54, near)) - blur * 0.45
    this.env += (Math.abs(x) - this.env) * (Math.abs(x) > this.env ? 0.02 : 0.0006)
    const n1 = this.rough.run(white()) * 9
    const n2 = this.jitter.run(white()) * 5
    const h = this.hiss.run(white()).band * this.env
    let sum = 0
    for (let e = 0; e < 2; e++) {
      const side = e ? 1 : -1
      let t = (turn - p.angle - side * 0.019) * BLADES
      const i = ((Math.floor(t) % BLADES) + BLADES) % BLADES
      let u = t - Math.floor(t) - CREEP[i]
      if (u < 0) u += 1
      const b = blade(u, duty, blur) * HEFT[i] * live
      const slope = clamp(u / (duty + blur), 0, 1) - 0.5
      const gap = p.gap + side * 0.004
      const line = this.line[e]
      const flutter = n2 * wind * 0.000028 * this.fs
      // Face to cage, and face to the sloping blade behind it, there and back.
      const wires = (2 * gap * this.fs) / SOUND + 2
      const plastic = (2 * (gap + 0.045 - slope * 0.05) * this.fs) / SOUND + 2 + flutter
      line.push(x + this.cavity[e] * (0.16 + 0.3 * near))
      const off = this.echo[e].run(line.read(plastic))
      this.cavity[e] = off * b
      const cage = line.read(wires)
      const through = this.dull[e].run(x)
      const open = x * 0.62 + off * 0.62 - cage * 0.2
      const shut = through * 0.05 + x * 0.015
      const chopped = shut + (open - shut) * b * (1 + n1 * 0.16 * wind)
      const edge = blade(u, blur * 1.2, blur) * live
      const y = mix(x * 0.8 - cage * 0.16 * near + off * b * 0.22, chopped * (1.9 + 1.5 * near), depth * live) + h * edge * wind * (0.1 + near * 0.3)
      if (e) this.r = y; else this.l = y
      // What the gaps let past goes on into the bedroom, chopped the other way round.
      sum += this.back[e].run(x * (1 - b * depth))
    }
    this.room = sum * 0.5
  }
}

/** Mic conditioning: rumble filter, gate, a slow hand on the level, pitch. */
export class Ear {
  level = 0; loud = 0; pitch = 0; voiced = 0; gain = 2.5
  private hp: Svf; private lo: Low; private gate = 0; private floor = 0.004; private peak = 0.02
  private dec: Low; private ring = new Float32Array(1024); private w = 0; private count = 0; private hop = 0
  private frame = new Float32Array(640)
  private step: number
  constructor(private fs: number) {
    this.hp = new Svf(fs, 95, 0.7); this.lo = new Low(fs, 11000); this.dec = new Low(fs, 1500); this.step = Math.round(fs / 12000)
  }
  run(raw: number) {
    const x = this.lo.run(this.hp.run(raw).high)
    const a = Math.abs(x)
    this.level += (a - this.level) * (a > this.level ? 0.01 : 0.00022)
    // The room itself: falls fast, creeps up slowly, so a steady fan or street never opens the gate.
    // Anything with a pitch is a person, however long they hold it.
    this.floor += (this.level - this.floor) * (this.level < this.floor ? 0.00012 : 0.000006 * (1 - this.voiced))
    const over = this.level / (Math.max(this.floor, 0.0006) * 2.6 + 0.0022)
    const open = smooth((over - 0.85) / 0.9)
    this.gate += (open - this.gate) * (open > this.gate ? 0.012 : 0.0004)
    if (open > 0.6) {
      this.peak += (this.level - this.peak) * (this.level > this.peak ? 0.0004 : 0.00003)
      const want = clamp(0.2 / Math.max(this.peak, 0.004), 0.7, 24)
      this.gain += (want - this.gain) * 0.00009
    }
    const y = x * this.gate * this.gain
    this.loud += (Math.abs(y) - this.loud) * (Math.abs(y) > this.loud ? 0.012 : 0.0005)
    const d = this.dec.run(x)
    if (++this.count >= this.step) {
      this.count = 0
      this.ring[this.w = (this.w + 1) & 1023] = d
      if (++this.hop >= 240) { this.hop = 0; this.track() }
    }
    return y / (1 + Math.abs(y) * 0.45)
  }
  /** Normalised autocorrelation at 12 kHz: 75 to 520 Hz. */
  private track() {
    const n = 420, f = this.frame, rate = this.fs / this.step
    for (let i = 0; i < 600; i++) f[i] = this.ring[(this.w - 599 + i) & 1023]
    let best = 0, lag = 0, prev = 0, rising = false
    const lo = Math.floor(rate / 520), hi = Math.min(176, Math.ceil(rate / 75))
    let e0 = 0
    for (let i = 0; i < n; i++) e0 += f[i] * f[i]
    for (let L = lo; L <= hi; L++) {
      let s = 0, e = 0
      for (let i = 0; i < n; i++) { s += f[i] * f[i + L]; e += f[i + L] * f[i + L] }
      const c = s / Math.sqrt(e0 * e + 1e-12)
      // First strong peak wins, otherwise a voice reads an octave low.
      if (c < prev && rising && prev > 0.6 && prev > best * 1.08) { best = prev; lag = L - 1 }
      rising = c > prev
      prev = c
    }
    const ok = best > 0.7 && this.gate > 0.3
    this.voiced += ((ok ? 1 : 0) - this.voiced) * (ok ? 0.5 : 0.25)
    if (ok) { const hz = rate / lag; this.pitch = this.pitch && Math.abs(hz / this.pitch - 1) < 0.2 ? mix(this.pitch, hz, 0.35) : hz }
  }
}

const AA = [760, 1180, 2550, 3400, 4300]
const OO = [330, 830, 2300, 3250, 4100]
const WIDE = [78, 92, 130, 190, 260]
const LOUD_A = [1, 0.62, 0.3, 0.17, 0.08]
const LOUD_O = [1, 0.36, 0.055, 0.03, 0.012]
/** The wires that answer: which multiple of the note, how loudly, and on which side. */
const WIRES: [number, number, number][] = [[2, 0.5, -0.5], [3, 0.42, 0.55], [4.01, 0.4, -0.7], [5.02, 0.3, 0.75], [8.03, 0.34, 0.1]]
/** Seconds a wire goes on by itself. */
const RINGS = 0.32
/** How loud the singer goes into the blades. */
const SUNG = 0.42
/** Seconds to fill the lungs again. */
const GASP = 0.55

/** For people without a microphone: a throat, not an oscillator. Runs out of breath like one, breathes in, and goes on for as long as it is asked to. */
export class Singer {
  on = false; height = 0.4; vowel = 0; level = 0; hz = 150; phase = 0; lungs = 1
  private f: Svf[]; private breathy: Svf; private glide = 150; private tilt: Low; private a = 0; private since = 0
  private jit: Low; private shim: Low; private lastShape = 0; private v = 0; private voiceHp: Svf; private gasp = 0; private lips: Svf
  constructor(private fs: number) {
    this.lips = new Svf(fs, 1250, 1.1)
    this.f = AA.map((hz, i) => new Svf(fs, hz, hz / WIDE[i]))
    this.breathy = new Svf(fs, 1700, 0.6); this.tilt = new Low(fs, 3200); this.jit = new Low(fs, 14); this.shim = new Low(fs, 22)
    this.voiceHp = new Svf(fs, 70, 0.7)
  }
  /** Once per block. */
  shape() {
    this.v += (this.vowel - this.v) * 0.05
    const k = smooth(this.v)
    for (let i = 0; i < 5; i++) { const hz = AA[i] * Math.pow(OO[i] / AA[i], k); this.f[i].set(hz, hz / WIDE[i]) }
  }
  run() {
    const dt = 1 / this.fs
    if (this.on && this.lungs < 0.1 && !this.gasp) this.gasp = GASP
    if (this.gasp) this.gasp = this.on ? Math.max(0, this.gasp - dt) : 0
    const voicing = this.on && !this.gasp
    this.since = voicing ? this.since + dt : 0
    this.lungs = clamp(this.lungs + (this.gasp ? dt / (GASP * 0.95) : this.on ? -dt / 11 : dt / 1.6))
    const push = voicing ? Math.min(1, this.lungs * 5) : 0
    this.a += (push - this.a) * (voicing ? 1 / (0.045 * this.fs) : 1 / (0.09 * this.fs))
    this.level = this.a
    // Air going the other way, through an open mouth.
    const drawn = this.gasp ? Math.sin(Math.PI * Math.pow(1 - this.gasp / GASP, 1.4)) : 0
    const inhale = this.lips.run(white() * drawn * drawn).band * 0.3
    if (this.a < 0.0005) return inhale
    const target = 92 * Math.pow(3.6, clamp(this.height))
    // Voices scoop up into a note.
    this.glide += (target * (1 - 0.07 * Math.exp(-this.since * 11)) - this.glide) * (1 / (0.05 * this.fs))
    const vib = Math.sin(this.since * TAU * 5.3) * 0.011 * smooth((this.since - 0.7) / 1.2)
    const tired = 1 - smooth(this.lungs * 5)
    this.hz = this.glide * (1 + vib + this.jit.run(white()) * (0.12 + tired * 0.35) - tired * 0.05)
    this.phase += this.hz * dt
    const p = this.phase - Math.floor(this.phase)
    // Glottal flow: opens slowly, snaps shut. The snap is where the brightness comes from.
    const open = 0.62
    const flow = p < open * 0.72 ? 0.5 - 0.5 * Math.cos((Math.PI * p) / (open * 0.72)) : p < open ? Math.cos(((p - open * 0.72) / (open * 0.28)) * Math.PI * 0.5) : 0
    const d = (flow - this.lastShape) * (this.fs / this.hz) * 0.11
    this.lastShape = flow
    const air = white() * (0.05 + 0.3 * (1 - this.a) + tired * 0.35) * (0.35 + flow)
    const src = this.tilt.run(d * (1 - tired * 0.5)) * (1 + this.shim.run(white()) * 0.9) + air * 0.32
    const k = smooth(this.v)
    let y = 0
    for (let i = 0; i < 5; i++) y += this.f[i].run(src).band * mix(LOUD_A[i], LOUD_O[i], k) * (i & 1 ? -1 : 1) * 0.42
    y += this.breathy.run(air).band * 0.06
    return this.voiceHp.run(y).high * this.a * mix(0.62, 0.8, k) + inhale
  }
}

/** Remembers the last thing said, and gives it back a little slower. Never leaves this object. */
export class Memory {
  playing = false; level = 0; said = 0
  private ring: Float32Array; private w = 0; private from = 0; private length = 0; private run0 = 0; private quiet = 0; private open = false; private long = 0
  private take: Float32Array; private takeLength = 0; private at = 0; private fade = 0; private wow = 0
  private older: Float32Array | null = null
  constructor(private fs: number) { this.ring = new Float32Array(fs * 9); this.take = new Float32Array(fs * 9) }
  /** Seconds since the last word ended, or 0 while someone is speaking or nothing is waiting. */
  get waiting() { return !this.open && this.length ? this.quiet : 0 }
  get speaking() { return this.open }
  hear(x: number, loud: number) {
    const n = this.ring.length
    this.ring[this.w] = x
    this.w = this.w + 1 === n ? 0 : this.w + 1
    if (loud > 0.03) {
      if (!this.open) { this.open = true; this.long = 0; this.from = this.w; this.length = 0 }
      this.quiet = 0
    } else this.quiet += 1 / this.fs
    if (this.open) {
      this.long++
      if (this.quiet > 0.65) {
        this.open = false
        const words = this.long - this.quiet * this.fs
        // A cough or a click of the mouse is not something said.
        if (words > this.fs * 0.28) { this.length = Math.min(n - this.fs * 0.2, words + this.fs * 0.3); this.said++ } else this.length = 0
      }
    }
  }
  begin() {
    if (!this.length || this.playing) return false
    const n = this.ring.length
    const lead = Math.floor(this.fs * 0.12)
    const end = this.w - Math.floor((this.quiet - 0.25) * this.fs)
    const len = Math.floor(Math.min(this.length + lead, n - this.quiet * this.fs))
    if (len < this.fs * 0.2) { this.length = 0; return false }
    let peak = 0.01
    for (let i = 0; i < len; i++) { const v = this.ring[(((end - len + i) % n) + n) % n]; this.take[i] = v; peak = Math.max(peak, Math.abs(v)) }
    for (let i = 0; i < len; i++) this.take[i] *= 0.7 / peak
    this.takeLength = len
    this.at = 0; this.playing = true; this.length = 0; this.fade = 0
    return true
  }
  hush() { if (this.playing && this.at < this.takeLength - this.fs * 0.1) this.at = this.takeLength + 1 }
  next() {
    if (!this.playing && this.fade < 0.001) return (this.level = 0)
    this.wow += 1 / this.fs
    this.at += 0.79 * (1 + 0.012 * Math.sin(this.wow * 3.1) + 0.006 * Math.sin(this.wow * 7.7))
    const on = this.at < this.takeLength - this.fs * 0.06
    this.fade += ((on ? 1 : 0) - this.fade) * (1 / (0.03 * this.fs))
    if (!on && this.fade < 0.01) { this.playing = false; this.fade = 0; return (this.level = 0) }
    const i = Math.min(this.takeLength - 2, Math.floor(this.at)), f = clamp(this.at - i)
    const y = mix(this.take[i], this.take[i + 1], f) * this.fade
    this.level += (Math.abs(y) - this.level) * (Math.abs(y) > this.level ? 0.01 : 0.0004)
    return y
  }
}

/**
 * Feedback between loudspeaker and microphone. A howl is one lonely tone that will not leave; a voice has a ladder of
 * harmonics. A whistle also looks lonely, so before deciding it turns the fan down for a moment and listens: only
 * a howl gets quieter when we do.
 */
export class Howl {
  gain = 1; caught = 0; cap = 1; state: 'idle' | 'probe' | 'held' = 'idle'
  private re = new Float32Array(1024); private im = new Float32Array(1024); private buf = new Float32Array(1024); private win = new Float32Array(1024)
  private n = 0; private bin = 0; private streak = 0; private before = 0; private timer = 0; private spare = 0; private want = 1
  constructor(private fs: number) { for (let i = 0; i < 1024; i++) this.win[i] = 0.5 - 0.5 * Math.cos((TAU * i) / 1023) }
  run(raw: number) {
    this.buf[this.n++] = raw
    if (this.n === 1024) { this.n = 0; this.look() }
    this.gain += (this.want * this.cap - this.gain) * (this.want * this.cap < this.gain ? 0.004 : 0.00004)
    return this.gain
  }
  private look() {
    const { re, im, buf, win } = this
    for (let i = 0; i < 1024; i++) { re[i] = buf[i] * win[i]; im[i] = 0 }
    fft(re, im)
    let top = 0, at = 0, total = 1e-9
    for (let i = 4; i < 400; i++) { const p = re[i] * re[i] + im[i] * im[i]; total += p; if (p > top) { top = p; at = i } }
    const around = (c: number) => { let s = 0; for (let i = Math.max(1, c - 2); i <= Math.min(511, c + 2); i++) s += re[i] * re[i] + im[i] * im[i]; return s }
    const peak = around(at)
    const ladder = at * 2 < 500 ? around(at * 2) : 0
    const half = at > 12 ? around(Math.round(at / 2)) : 0
    const loud = Math.sqrt(top) / 256 > 0.012
    const lonely = loud && at > 6 && peak / total > 0.8 && ladder < peak * 0.012 && half < peak * 0.012
    const dt = 1024 / this.fs
    this.spare = Math.max(0, this.spare - dt)
    if (this.state === 'idle') {
      this.streak = lonely && Math.abs(at - this.bin) <= 1 ? this.streak + 1 : lonely ? 1 : 0
      this.bin = at
      if (this.streak >= 5 && !this.spare) { this.state = 'probe'; this.before = peak; this.timer = 0; this.want = 0.16; this.streak = 0 }
    } else if (this.state === 'probe') {
      this.timer += dt
      if (this.timer > 0.13) {
        if (around(this.bin) < this.before * 0.4) { this.caught++; this.cap = Math.max(0.2, this.cap * 0.6); this.state = 'held'; this.timer = 0; this.want = 0.16 }
        else { this.state = 'idle'; this.want = 1; this.spare = 4 }
      }
    } else {
      this.timer += dt
      if (this.timer > 0.5) { this.want = 1; this.state = 'idle'; this.bin = 0 }
    }
  }
}

function fft(re: Float32Array, im: Float32Array) {
  const n = re.length
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1
    for (; j & bit; bit >>= 1) j ^= bit
    j ^= bit
    if (i < j) { let t = re[i]; re[i] = re[j]; re[j] = t; t = im[i]; im[i] = im[j]; im[j] = t }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const a = -TAU / len, wr = Math.cos(a), wi = Math.sin(a)
    for (let i = 0; i < n; i += len) {
      let cr = 1, ci = 0
      for (let k = 0; k < len / 2; k++) {
        const p = i + k, q = p + len / 2
        const xr = re[q] * cr - im[q] * ci, xi = re[q] * ci + im[q] * cr
        re[q] = re[p] - xr; im[q] = im[p] - xi; re[p] += xr; im[p] += xi
        const t = cr * wr - ci * wi; ci = cr * wi + ci * wr; cr = t
      }
    }
  }
}

/** A struck thing: a few ringing modes and a tick of noise. */
class Struck {
  private m: Svf[]; private tick = 0; private tone: Svf; private e = 0
  constructor(fs: number, private modes: [number, number, number][], private snap = 0.5, tone = 3000, private decay = 0.996) {
    this.m = modes.map(([hz, ring]) => new Svf(fs, hz, Math.PI * hz * ring)); this.tone = new Svf(fs, tone, 0.9)
  }
  hit(v: number) { for (let i = 0; i < this.m.length; i++) this.m[i].hit(v * this.modes[i][2] * (0.75 + 0.25 * white())); this.tick = v; this.e = 1 }
  run() {
    if (this.e < 1e-5) return 0
    this.e *= 0.99985
    this.tick *= this.decay
    let y = this.tone.run(white() * this.tick).band * this.snap
    for (let i = 0; i < this.m.length; i++) y += this.m[i].run(0).band
    return y
  }
}

/** Wind, blades, motor, bearings, rattle. All of it read off the rotor. */
export class Air {
  l = 0; r = 0; flap = 0
  private pink: number[][] = [[0, 0, 0], [0, 0, 0]]
  private rush: Svf[]; private body: Svf[]; private roar: Low[]; private roar2: Low[]; private gust: Low; private gust2: Low; private ear: Svf[]
  private lamp = 0; private hum = 0; private buzz: Svf; private tickA: Struck; private rattle: Struck; private scrape: Svf
  private key: Struck; private latch: Struck; private knob: Struck; private queue: { at: number; what: Struck; v: number }[] = []
  private last = 0; private lastB = 0; private t = 0; private shaken = 0; private flutter = 0; private cloth: Svf; private flapRate = 11; private clothE = 0
  private creak: Svf; private creakE = 0; private lastYaw = 0
  private bells: Struck[]; private glass: Struck; private swish = 0; private swishTone: Svf
  constructor(private fs: number) {
    // Two small brass cups on top of a clock, not quite the same size, and a tumbler two thirds full.
    this.bells = [1, 1.071].map((k) => new Struck(fs, [[2130 * k, 0.3, 0.5], [3610 * k, 0.24, 0.42], [5480 * k, 0.15, 0.3], [7650 * k, 0.09, 0.18]], 0.3, 6200, 0.97))
    this.glass = new Struck(fs, [[1870, 0.34, 0.6], [1893, 0.3, 0.4], [4010, 0.16, 0.34], [6840, 0.08, 0.2]], 0.3, 5200, 0.97)
    this.swishTone = new Svf(fs, 1900, 0.6)
    this.rush = [new Svf(fs, 900, 0.55), new Svf(fs, 900, 0.55)]
    this.body = [new Svf(fs, 260, 0.7), new Svf(fs, 260, 0.7)]
    this.ear = [new Svf(fs, 2600, 0.6), new Svf(fs, 2600, 0.6)]
    this.roar = [new Low(fs, 130), new Low(fs, 130)]; this.roar2 = [new Low(fs, 210), new Low(fs, 210)]
    this.gust = new Low(fs, 2.2); this.gust2 = new Low(fs, 17)
    this.buzz = new Svf(fs, 620, 1.1); this.scrape = new Svf(fs, 2900, 3); this.cloth = new Svf(fs, 1500, 0.8); this.creak = new Svf(fs, 860, 26)
    this.tickA = new Struck(fs, [[1830, 0.006, 0.5], [3370, 0.004, 0.4], [640, 0.012, 0.35]], 0.25, 3600, 0.985)
    this.rattle = new Struck(fs, [[590, 0.05, 0.3], [1420, 0.045, 0.34], [2310, 0.03, 0.26], [4020, 0.02, 0.2]], 0.2, 5200, 0.98)
    this.key = new Struck(fs, [[148, 0.035, 1], [231, 0.028, 0.8], [540, 0.014, 0.6], [1260, 0.007, 0.5], [2850, 0.003, 0.4]], 1.4, 2400, 0.985)
    this.latch = new Struck(fs, [[310, 0.018, 0.5], [890, 0.012, 0.6], [2140, 0.02, 0.32], [3920, 0.014, 0.22]], 0.9, 4200, 0.98)
    this.knob = new Struck(fs, [[196, 0.03, 0.8], [720, 0.02, 0.6], [1710, 0.012, 0.5], [3100, 0.009, 0.3]], 0.8, 3200, 0.985)
  }
  /** Two clunks, because it is two parts: the key landing, then the old key let go by the latch bar. */
  press(release: boolean) { this.at(0, this.key, 0.8); this.at(0.021, this.latch, 0.5); if (release) { this.at(0.052, this.latch, 0.85); this.at(0.066, this.key, 0.32) } }
  pull(out: boolean) { this.at(0, this.latch, 0.3); this.at(out ? 0.07 : 0.04, this.knob, out ? 0.7 : 0.95); this.at(out ? 0.09 : 0.055, this.latch, 0.3) }
  touch(v: number) { this.at(0, this.latch, v * 0.2) }
  /** Somebody pokes at what is standing around. */
  poke(what: string) {
    if (what === 'clock') for (let i = 0; i < 13; i++) this.at(i * 0.043 + Math.abs(white()) * 0.004, this.bells[i & 1], 0.5 * (1 - i * 0.03))
    else if (what === 'glass') this.at(0, this.glass, 0.8)
    else this.swish = what === 'paper' ? 0.8 : 1
    if (what !== 'clock' && what !== 'glass') this.swishTone.set(what === 'paper' ? 3400 : 1500, what === 'paper' ? 0.8 : 0.5)
  }
  private at(delay: number, what: Struck, v: number) { this.queue.push({ at: this.t + delay, what, v }) }

  /** Slow numbers, once per block. */
  private g = 0; private w = 0; private near = 0; private aim = 0; private motor = 0; private onto = 0
  begin(r: Rotor, p: Place) {
    this.w = clamp(Math.abs(r.speed) / 16.6, 0, 1.1)
    this.g = Math.pow(this.w, 1.9)
    this.near = p.near; this.aim = p.aim
    this.onto = r.key > 0 ? (0.2 + r.effort * 0.75 + (r.key === 1 ? 0.12 : 0)) * r.mains * r.mains : 0
    for (let e = 0; e < 2; e++) {
      this.rush[e].set(420 + 1500 * this.w + 1100 * p.near * this.w, 0.55)
      this.body[e].set(170 + 190 * this.w, 0.75)
      this.ear[e].set(1500 + 2600 * this.w * p.aim, 0.6)
    }
    // Every reversal of the head loads the crank the other way.
    if (Math.sign(r.yawSpeed) !== Math.sign(this.lastYaw) && Math.abs(r.yaw) > 0.3 && r.swinging) this.creakE = 1
    this.lastYaw = r.yawSpeed
  }
  run(turn: number, speed: number, yaw: number, shake: number, p: Place) {
    this.t += 1 / this.fs
    for (let i = this.queue.length - 1; i >= 0; i--) if (this.queue[i].at <= this.t) { this.queue[i].what.hit(this.queue[i].v); this.queue.splice(i, 1) }
    const gust = 1 + this.gust.run(white()) * 34
    const quick = this.gust2.run(white()) * 11
    const close = this.near * this.aim
    const press = clamp(gust * 0.55 + quick * 0.5 + 0.45, 0, 2.4)
    const spin = turn * BLADES
    const humPhase = (this.lamp += 50 / this.fs) * TAU
    this.motor += (this.onto - this.motor) * (this.onto > this.motor ? 0.004 : 0.0022)
    const raw = Math.sin(humPhase * 2) + 0.5 * Math.sin(humPhase * 4 + 0.6) + 0.34 * Math.sin(humPhase * 6 + 1.9)
    const bent = Math.tanh(raw * (1 + this.motor * 1.6)) + 0.22 * Math.sin(humPhase)
    this.buzz.run(bent)
    const hum = (bent * 0.026 + this.buzz.band * 0.05) * this.motor
    const pass = Math.sin(spin * TAU) + 0.42 * Math.sin(spin * TAU * 2 + 0.7) + 0.2 * Math.sin(spin * TAU * 3 + 2) + 0.35 * Math.sin(turn * TAU)
    // Bearings: two dry spots, heard only when the wind is not covering them.
    const a = Math.floor(turn), b = Math.floor(turn + 0.38)
    const bare = 0.012 + 0.03 * Math.exp(-this.w * 7) * clamp(Math.abs(speed) * 1.5)
    if (a !== this.last) { this.last = a; this.tickA.hit(bare * (1 + white() * 0.4)); if (this.w > 0.86) { const k = (this.w - 0.86) * 7 * Math.abs(white()); this.glass.hit(0.02 * k); this.bells[a & 1].hit(0.005 * k) } const s = Math.abs(shake) * 420; if (s > 0.25) this.rattle.hit(clamp(s - 0.2, 0, 1.4) * 0.05) }
    if (b !== this.lastB) { this.lastB = b; this.tickA.hit(bare * 0.5); if (Math.abs(shake) * 420 > 0.6) this.rattle.hit(0.03) }
    const rub = this.scrape.run(white()).band * Math.pow(0.5 + 0.5 * Math.sin(turn * TAU + 1), 6) * 0.006 * clamp(Math.abs(speed)) * Math.exp(-this.w * 3)
    // Ribbon and hem, snapping.
    this.flutter += ((9 + 13 * this.w) * (1 + quick * 0.5)) / this.fs
    if (this.flutter > 1) { this.flutter -= 1; this.clothE = this.flap * (0.4 + 0.6 * Math.abs(white())) }
    this.clothE *= 0.9985
    const cloth = this.cloth.run(white()).band * this.clothE * 0.05
    this.swish *= 0.99989
    const swish = this.swish > 1e-4 ? this.swishTone.run(white()).band * this.swish * this.swish * (0.6 + 0.4 * quick) * 0.6 : 0
    const table = (this.bells[0].run() + this.bells[1].run()) * 0.16 + this.glass.run() * 0.24 + swish
    this.creakE *= 0.99988
    const creak = this.creak.run(white() * this.creakE * (Math.sin(this.t * 190) > 0.2 ? 1 : 0.1)).band * 0.035 * this.creakE
    const solid = hum + pass * 0.02 * this.g + this.tickA.run() + this.rattle.run() + rub + creak + (this.key.run() + this.latch.run() + this.knob.run()) * 0.2
    for (let e = 0; e < 2; e++) {
      const n = white()
      const q = this.pink[e]
      q[0] = 0.99765 * q[0] + n * 0.099046; q[1] = 0.963 * q[1] + n * 0.2965164; q[2] = 0.57 * q[2] + n * 1.0526913
      const pk = (q[0] + q[1] + q[2] + n * 0.1848) * 0.22
      const side = e ? 1 : -1
      const u = (turn - p.angle - side * 0.03) * BLADES
      const beat = 0.5 + 0.5 * Math.cos((u - Math.floor(u)) * TAU)
      const beaten = 1 + (beat - 0.5) * (0.5 + 1.1 * this.near)
      const rush = this.rush[e].run(pk).low * 0.42 + this.body[e].run(pk).band * 0.6
      // Wind over the ear itself: low, lumpy, and only when the jet is on you.
      const roar = this.roar2[e].run(this.roar[e].run(n)) * press * press * (0.25 + 0.75 * beat)
      const whip = this.ear[e].run(n).band * 0.05 * press
      const y = (rush * beaten * (0.2 + 0.3 * this.near) + (roar * 3 + whip) * close * 1.15 + roar * 0.35 * this.aim) * this.g
      const v = y + table + solid * (1 - 0.16 * side * Math.sin(yaw)) + cloth * (e ? 0.8 : 1)
      if (e) this.r = v; else this.l = v
    }
  }
}

export interface Report extends RotorState {
  /** Audio clock at which all of this was true. */
  at: number
  key: number; swinging: boolean
  /** Voice in front of the blades, 0..1. */
  voice: number
  /** Whatever is singing or being remembered: pitch of the strobe, its phase in cycles, and how solid it is. */
  strobe: number; phase: number; solid: number
  echo: number; caught: number; mic: number; lungs: number; said: number; pressure: number
}

/** The whole instrument: one blade angle, five things hung on it. */
export class Engine {
  rotor = new Rotor()
  mouth: Mouth = { x: 0, y: 0, z: 0.9 }
  singer: Singer; memory: Memory; howl: Howl; air: Air
  private ear: Ear; private place: Place; private inside: Place; private chop: Chopper; private ghost: Chopper
  private phase = 0; private strobe = 100; private solid = 0; private echoLow: Low; private echoHigh: Svf; private wait = 3.4
  private micLevel = 0; private under = 1
  /** 0..1, how far a long note has got into the wires, and the wires themselves: ninety-six of them, some always in tune with you. */
  held = 0; private heldNow = 0; private strings: Svf[]; private pluck = [0, 0, 0, 0, 0]; private tuned = 0; private voiceEnv = 0; private wireEnv = 0; private wireGain = 0; private quick: number; private slow: number
  report: Report = { turn: 0, speed: 0, yaw: 0, yawSpeed: 0, shake: 0, mains: 1, effort: 0, at: 0, key: 0, swinging: false, voice: 0, strobe: 100, phase: 0, solid: 0, echo: 0, caught: 0, mic: 0, lungs: 1, said: 0, pressure: 0 }
  constructor(private fs: number) {
    this.ear = new Ear(fs); this.singer = new Singer(fs); this.memory = new Memory(fs); this.howl = new Howl(fs); this.air = new Air(fs)
    this.place = new Place(fs); this.inside = new Place(fs)
    this.chop = new Chopper(fs); this.ghost = new Chopper(fs, { duty: 0.56 })
    this.strings = WIRES.map(() => new Svf(fs, 400, 200)); this.quick = 1 / (0.012 * fs); this.slow = 1 / (0.7 * fs)
    this.echoLow = new Low(fs, 2300); this.echoHigh = new Svf(fs, 210, 0.7)
  }
  press(key: number) { this.air.press(this.rotor.key > 0 || key > 0); this.rotor.key = key }
  knob(out: boolean) { this.air.pull(out); this.rotor.swinging = out }

  /** outs: fan left/right, voice left/right, room send left/right. */
  process(mic: Float32Array | null, outs: Float32Array[], n: number, at: number) {
    const [al, ar, vl, vr, sl, sr] = outs
    const { rotor, place, chop, ear, memory, singer } = this
    const turn0 = rotor.turn, speed0 = rotor.speed, yaw = rotor.yaw, shake0 = rotor.shake
    rotor.step(n / this.fs)
    place.step(this.mouth, rotor.yaw, n)
    // The remembered voice comes from the far side of the blades, not from your mouth.
    this.inside.x = 0.05; this.inside.y = -0.06; this.inside.z = 0.16
    this.inside.step(this.inside, 0, n)
    this.air.begin(rotor, place)
    singer.shape()
    const away = place.gap > 0.55
    if (memory.playing) rotor.mainsTarget = 0.8
    else if (memory.waiting > this.wait - 1 && away && rotor.speed > 5) rotor.mainsTarget = 0.86
    else rotor.mainsTarget = 1
    if (memory.waiting > this.wait && away && rotor.speed > 5 && !singer.on) { if (memory.begin()) this.wait = 3 + Math.abs(white()) * 2 }
    if (memory.speaking) memory.hush()
    const pitchHz = singer.level > 0.05 ? singer.hz : ear.pitch
    const solid = Math.max(singer.level, ear.voiced * clamp(ear.loud * 9), memory.playing ? clamp(memory.level * 5) * 0.5 : 0)
    this.solid += (solid - this.solid) * (solid > this.solid ? 0.12 : 0.03)
    if (pitchHz > 60) this.strobe = pitchHz
    // The wind steps back a little for whoever is talking.
    this.under += (1 - 0.3 * clamp(Math.max(ear.loud * 5, singer.level)) - this.under) * 0.03
    const under = this.under
    this.heldNow += (this.held - this.heldNow) * 0.004
    if (this.heldNow > 0.01 && this.strobe > 60) {
      // They follow a wandering note slowly, like strings somebody is tuning.
      this.tuned = this.tuned && Math.abs(Math.log2(this.strobe / this.tuned)) < 0.4 ? this.tuned + (this.strobe - this.tuned) * 0.02 : this.strobe
      for (let j = 0; j < WIRES.length; j++) { const hz = Math.min(6000, this.tuned * WIRES[j][0]); const q = Math.PI * hz * RINGS; this.strings[j].set(hz, q); this.pluck[j] = (WIRES[j][1] * 13) / q }
    }
    // High notes carry further, so the singer leans on them less.
    const high = singer.hz > 140 ? Math.pow(140 / singer.hz, 0.55) : 1
    for (let i = 0; i < n; i++) {
      const k = (i + 1) / n
      const turn = turn0 + (rotor.turn - turn0) * k
      const speed = speed0 + (rotor.speed - speed0) * k
      const raw = mic ? mic[i] : 0
      const lid = mic ? this.howl.run(raw) : 1
      const heard = mic ? ear.run(raw) : 0
      const sung = singer.run() * high
      memory.hear(heard + sung, Math.max(ear.loud, singer.level * 0.2 * (singer.on ? 1 : 0)))
      // The singer never tires of singing loudly. A person does, so it is brought down to where a person's voice sits.
      chop.run((heard + sung * SUNG) * lid, turn, speed, place)
      let l = chop.l, r = chop.r, room = chop.room * (0.35 + 0.9 * (1 - place.near)) * lid
      const past = memory.next()
      if (past || memory.playing) {
        this.ghost.run(this.echoHigh.run(this.echoLow.run(past)).high * 1.7, turn, speed, this.inside)
        l += this.ghost.l * 0.15; r += this.ghost.r * 0.15; room += this.ghost.room * 0.45
      }
      if (this.heldNow > 0.001) {
        const into = (heard + sung * SUNG) * lid * this.heldNow
        let wl = 0, wr = 0
        for (let j = 0; j < 5; j++) { const y = this.strings[j].run(into).band * this.pluck[j]; wl += y * (1 - WIRES[j][2]); wr += y * (1 + WIRES[j][2]) }
        // How hard they ring depends on how exactly the note meets them. Held to a share of the voice, they are heard under it and never over it.
        const v = Math.abs(l) + Math.abs(r), w = Math.abs(wl) + Math.abs(wr)
        this.voiceEnv += (v - this.voiceEnv) * (v > this.voiceEnv ? this.quick : this.slow); this.wireEnv += (w - this.wireEnv) * (w > this.wireEnv ? this.quick : this.slow)
        this.wireGain += (Math.min(1, (0.45 * this.voiceEnv) / (this.wireEnv + 1e-6)) - this.wireGain) * this.quick
        wl *= this.wireGain; wr *= this.wireGain
        l += wl; r += wr; room += (wl + wr) * 0.12
      }
      this.phase += this.strobe / this.fs
      this.micLevel += (Math.abs(raw) - this.micLevel) * 0.0008
      const air = this.air
      air.run(turn, speed, yaw, shake0, place)
      al[i] = air.l * under; ar[i] = air.r * under
      vl[i] = Math.tanh(l * 1.15) * 0.75; vr[i] = Math.tanh(r * 1.15) * 0.75
      sl[i] = room; sr[i] = room
    }
    const o = this.report
    rotor.read(o)
    o.at = at + n / this.fs; o.key = rotor.key; o.swinging = rotor.swinging
    o.voice = clamp(Math.max(ear.loud * 5, singer.level * 0.8)); o.strobe = this.strobe
    o.phase = singer.level > 0.05 ? singer.phase : this.phase
    o.solid = this.solid; o.echo = memory.playing ? clamp(memory.level * 5) + 0.001 : 0; o.caught = this.howl.caught; o.mic = this.micLevel; o.lungs = singer.lungs
    o.said = memory.said; o.pressure = place.near * place.aim
    return o
  }
}
export { SPEEDS }
