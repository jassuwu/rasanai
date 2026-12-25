/** Small, slow, careful signal code. Everything here runs once, in a worker, before the party starts. */
export type Wave = Float32Array
export type Stereo = [Wave, Wave]

export const TAU = Math.PI * 2
export const hz = (midi: number) => 440 * Math.pow(2, (midi - 69) / 12)

let seed = 1
export function reseed(n: number) { seed = n >>> 0 }
export function rnd() {
  seed = (seed + 0x6d2b79f5) >>> 0
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296
}
export const noise = () => rnd() * 2 - 1

export const mono = (sr: number, seconds: number) => new Float32Array(Math.ceil(sr * seconds))
export const pair = (sr: number, seconds: number): Stereo => [mono(sr, seconds), mono(sr, seconds)]

/** Corner smoothing for naive saws and pulses, so that high notes do not whistle. */
function blep(t: number, dt: number) {
  if (t < dt) { t /= dt; return t + t - t * t - 1 }
  if (t > 1 - dt) { t = (t - 1) / dt; return t * t + t + t + 1 }
  return 0
}
export class Saw {
  constructor(public p = rnd()) {}
  next(f: number, sr: number) { const d = f / sr; this.p += d; if (this.p >= 1) this.p -= 1; return 2 * this.p - 1 - blep(this.p, d) }
}
export class Pulse {
  constructor(public w = 0.5, public p = rnd()) {}
  next(f: number, sr: number) {
    const d = f / sr
    this.p += d; if (this.p >= 1) this.p -= 1
    let q = this.p - this.w; if (q < 0) q += 1
    return (this.p < this.w ? 1 : -1) + blep(this.p, d) - blep(q, d)
  }
}
export class Sine {
  constructor(public p = 0) {}
  next(f: number, sr: number, pm = 0) { this.p += f / sr; if (this.p >= 1) this.p -= 1; return Math.sin(TAU * this.p + pm) }
}

/** Zero-delay state variable filter: stable at any cutoff while it is being swept. */
export class Svf {
  a = 0; b = 0; low = 0; band = 0; high = 0
  step(x: number, f: number, q: number, sr: number) {
    const g = Math.tan(Math.PI * Math.min(f, sr * 0.46) / sr), k = 1 / q
    const d = 1 / (1 + g * (g + k))
    const v1 = d * (this.a + g * (x - this.b))
    const v2 = this.b + g * v1
    this.a = 2 * v1 - this.a; this.b = 2 * v2 - this.b
    this.low = v2; this.band = v1; this.high = x - k * v1 - v2
    return v2
  }
}
export class Pole { z = 0; step(x: number, f: number, sr: number) { this.z += (1 - Math.exp((-TAU * f) / sr)) * (x - this.z); return this.z } }

/** Attack, exponential decay to a level, release. Times in seconds. */
export function env(t: number, a: number, d: number, s: number, len: number, r: number) {
  const on = t < a ? t / a : s + (1 - s) * Math.exp(-(t - a) / d)
  if (t <= len) return on
  const top = len < a ? len / a : s + (1 - s) * Math.exp(-(len - a) / d)
  return top * Math.exp(-(t - len) / r)
}

/** Iron and tape: soft, a little lopsided, so it adds the even harmonics that read as warm. */
export const tape = (x: number, drive = 1, bias = 0.08) => (Math.tanh(x * drive + bias) - Math.tanh(bias)) / Math.tanh(drive)

export function each(w: Wave, f: (x: number, i: number) => number) { for (let i = 0; i < w.length; i++) w[i] = f(w[i], i); return w }
export function fade(w: Wave, sr: number, seconds = 0.01) { const n = Math.min(w.length, Math.floor(sr * seconds)); for (let i = 0; i < n; i++) w[w.length - 1 - i] *= i / n; return w }
export function level(s: Wave | Stereo, to = 0.9) {
  const c = Array.isArray(s) ? s : [s]
  let m = 1e-9
  for (const w of c) for (let i = 0; i < w.length; i++) m = Math.max(m, Math.abs(w[i]))
  for (const w of c) for (let i = 0; i < w.length; i++) w[i] *= to / m
  return s
}
export function filter(w: Wave, sr: number, type: 'low' | 'band' | 'high', f: number, q = 0.7) {
  const s = new Svf()
  return each(w, (x) => { s.step(x, f, q, sr); return type === 'low' ? s.low : type === 'band' ? s.band / q : s.high })
}

// --- a plain FFT convolution, for putting drums in rooms
function fft(re: Float64Array, im: Float64Array, inv: boolean) {
  const n = re.length
  for (let i = 1, j = 0; i < n; i++) { let b = n >> 1; for (; j & b; b >>= 1) j ^= b; j ^= b; if (i < j) { const a = re[i]; re[i] = re[j]; re[j] = a; const c = im[i]; im[i] = im[j]; im[j] = c } }
  for (let len = 2; len <= n; len <<= 1) {
    const a = (TAU / len) * (inv ? -1 : 1), wr = Math.cos(a), wi = Math.sin(a), h = len >> 1
    for (let i = 0; i < n; i += len) {
      let cr = 1, ci = 0
      for (let k = 0; k < h; k++) {
        const x = i + k, y = x + h
        const tr = re[y] * cr - im[y] * ci, ti = re[y] * ci + im[y] * cr
        re[y] = re[x] - tr; im[y] = im[x] - ti; re[x] += tr; im[x] += ti
        const t = cr * wr - ci * wi; ci = cr * wi + ci * wr; cr = t
      }
    }
  }
  if (inv) for (let i = 0; i < n; i++) { re[i] /= n; im[i] /= n }
}
export function convolve(x: Wave, h: Wave, length = x.length + h.length) {
  let n = 1; while (n < x.length + h.length) n <<= 1
  const ar = new Float64Array(n), ai = new Float64Array(n), br = new Float64Array(n), bi = new Float64Array(n)
  ar.set(x); br.set(h)
  fft(ar, ai, false); fft(br, bi, false)
  for (let i = 0; i < n; i++) { const r = ar[i] * br[i] - ai[i] * bi[i]; ai[i] = ar[i] * bi[i] + ai[i] * br[i]; ar[i] = r }
  fft(ar, ai, true)
  const out = new Float32Array(length)
  for (let i = 0; i < length; i++) out[i] = ar[i]
  return out
}

/** A real-sounding room out of noise: early slaps, then a tail whose top dies first. */
export function room(sr: number, seconds: number, o: { bright?: number; early?: number; pre?: number; low?: number } = {}): Stereo {
  const out = pair(sr, seconds)
  for (const w of out) {
    const lp = new Pole(), hp = new Pole()
    const pre = Math.floor(sr * (o.pre ?? 0.003))
    for (let i = pre; i < w.length; i++) {
      const t = (i - pre) / sr, k = t / seconds
      const x = lp.step(noise(), (o.bright ?? 7000) * Math.exp(-k * 2.4) + 260, sr)
      const y = x - hp.step(x, o.low ?? 140, sr)
      w[i] = y * Math.exp(-6.2 * k) * Math.min(1, t / 0.004)
    }
    for (let e = 0; e < 9; e++) { const at = pre + Math.floor(sr * (0.002 + Math.pow(rnd(), 1.5) * 0.045)); if (at < w.length) w[at] += (rnd() < 0.5 ? -1 : 1) * (o.early ?? 0.5) * (1 - e / 10) }
    let sum = 0
    for (const v of w) sum += v * v
    const g = 1 / Math.sqrt(sum)
    for (let i = 0; i < w.length; i++) w[i] *= g
  }
  return out
}
export function inRoom(x: Wave, ir: Stereo, dry: number, wet: number): Stereo {
  const n = x.length + ir[0].length
  const l = convolve(x, ir[0], n), r = convolve(x, ir[1], n)
  for (let i = 0; i < n; i++) { const d = i < x.length ? x[i] * dry : 0; l[i] = l[i] * wet + d; r[i] = r[i] * wet + d }
  return [l, r]
}
/** Two slow taps, a hair apart: the string-machine chorus. */
export function ensemble(x: Wave, sr: number, depth = 0.0028, rate = 0.55, mix = 0.7): Stereo {
  const out = pair(sr, x.length / sr)
  for (let c = 0; c < 2; c++) for (let i = 0; i < x.length; i++) {
    const t = i / sr
    let y = x[i] * (1 - mix * 0.5)
    for (let k = 0; k < 2; k++) {
      const d = (0.007 + 0.004 * k + depth * Math.sin(TAU * (rate * (1 + k * 0.7)) * t + c * 2.2 + k * 1.3)) * sr
      const a = i - d, j = Math.floor(a), f = a - j
      if (j >= 0) y += (x[j] * (1 - f) + (x[j + 1] ?? 0) * f) * mix * 0.5
    }
    out[c][i] = y
  }
  return out
}
