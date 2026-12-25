// A street full of throats, rendered once: many small voices, each a buzzing glottis behind a moving mouth.
import { random } from '@core/feel'

interface Say {
  seconds: number
  voices: number
  /** Formant targets over time, 0..1: [when, F1, F2, F3]. */
  mouth: [number, number, number, number][]
  /** Pitch over time as a multiple of each voice's own. */
  tune: [number, number][]
  attack: number
  /** Seconds over which people join in. */
  late: number
  /** 0 breathy murmur .. 1 shout */
  push: number
  each: [number, number]
  seed: number
}

export async function chorus(rate: number, o: Say): Promise<AudioBuffer> {
  const ctx = new OfflineAudioContext(2, Math.ceil(rate * o.seconds), rate)
  const r = random(o.seed)
  const n = 40
  const roll = 1.75 - o.push * 0.55
  const wave = ctx.createPeriodicWave(new Float32Array(n), Float32Array.from({ length: n }, (_, i) => (i ? 1 / i ** roll : 0)))
  const air = ctx.createBuffer(1, rate, rate)
  const d = air.getChannelData(0)
  for (let i = 0; i < d.length; i++) d[i] = r() * 2 - 1
  for (let v = 0; v < o.voices; v++) {
    const kind = r()
    const pitch = kind < 0.45 ? r.range(98, 138) : kind < 0.82 ? r.range(175, 235) : r.range(265, 350)
    const tract = kind < 0.45 ? r.range(0.94, 1.03) : kind < 0.82 ? r.range(1.08, 1.18) : r.range(1.25, 1.42)
    const at = Math.min(o.seconds * 0.6, Math.abs(r.normal()) * o.late)
    const long = Math.min(o.seconds - at - 0.05, r.range(...o.each))
    const osc = ctx.createOscillator()
    osc.setPeriodicWave(wave)
    const steps = 48
    const curve = new Float32Array(steps)
    let wob = 0
    const lift = r.range(0.92, 1.1), vib = r.range(4.4, 6), deep = r.range(0.002, 0.011)
    for (let i = 0; i < steps; i++) {
      const k = i / (steps - 1)
      wob = wob * 0.8 + r.normal() * 0.006
      curve[i] = pitch * line(o.tune, k) ** lift * (1 + wob + Math.sin(k * long * vib * 6.283) * deep * k)
    }
    osc.frequency.setValueCurveAtTime(curve, at, long)
    const breath = ctx.createBufferSource()
    breath.buffer = air; breath.loop = true
    const bg = ctx.createGain()
    bg.gain.value = 0.05 + (1 - o.push) * 0.1
    const src = ctx.createGain()
    osc.connect(src); breath.connect(bg).connect(src)
    const out = ctx.createGain()
    const level = r.range(0.35, 1) / Math.sqrt(o.voices)
    out.gain.setValueAtTime(0, at)
    out.gain.linearRampToValueAtTime(level, at + o.attack * r.range(0.6, 1.5))
    out.gain.setTargetAtTime(level * 0.72, at + long * 0.35, long * 0.2)
    out.gain.setTargetAtTime(0, at + long * r.range(0.62, 0.8), long * 0.09)
    for (let f = 0; f < 4; f++) {
      const b = ctx.createBiquadFilter()
      b.type = 'bandpass'
      const freq = new Float32Array(12)
      for (let i = 0; i < 12; i++) freq[i] = f < 3 ? line(o.mouth.map((m) => [m[0], m[f + 1]] as [number, number]), i / 11) * tract : 3500 * tract
      b.frequency.setValueCurveAtTime(freq, at, long)
      b.Q.value = [5.5, 8, 9, 9][f]
      const g = ctx.createGain()
      g.gain.value = [1, 0.62, 0.24 + o.push * 0.3, 0.1 + o.push * 0.2][f]
      src.connect(b).connect(g).connect(out)
    }
    const pan = ctx.createStereoPanner()
    pan.pan.value = r.range(-0.95, 0.95)
    const far = ctx.createBiquadFilter()
    far.type = 'lowpass'; far.frequency.value = r.range(900, 3600)
    out.connect(far).connect(pan).connect(ctx.destination)
    osc.start(at); osc.stop(at + long)
    breath.start(at, r() * 0.8); breath.stop(at + long)
  }
  return level(await ctx.startRendering())
}

/** Talk with no words in it: syllables that open and shut, phrases that fall at the end. */
export async function chatter(rate: number, seconds: number, voices: number, seed: number, pace = 1): Promise<AudioBuffer> {
  const ctx = new OfflineAudioContext(2, Math.ceil(rate * seconds), rate)
  const r = random(seed)
  const n = 36
  const wave = ctx.createPeriodicWave(new Float32Array(n), Float32Array.from({ length: n }, (_, i) => (i ? 1 / i ** 1.35 : 0)))
  const vowels = [[720, 1250, 2550], [430, 1950, 2600], [320, 2250, 2950], [460, 860, 2450], [340, 900, 2300], [560, 1500, 2500]]
  for (let v = 0; v < voices; v++) {
    const kind = r()
    const pitch = kind < 0.55 ? r.range(105, 150) : r.range(185, 250)
    const tract = kind < 0.55 ? 1 : 1.15
    const osc = ctx.createOscillator()
    osc.setPeriodicWave(wave)
    const out = ctx.createGain()
    out.gain.value = 0
    const bank = [0, 1, 2].map((f) => { const b = ctx.createBiquadFilter(); b.type = 'bandpass'; b.Q.value = [6, 9, 10][f]; const g = ctx.createGain(); g.gain.value = [1, 0.55, 0.28][f]; osc.connect(b).connect(g).connect(out); return b })
    let t = r.range(0.05, voices > 1 ? 2.5 : 0.4)
    while (t < seconds - 0.6) {
      const count = r.int(4, 13)
      const tone = r.range(0.9, 1.15)
      for (let i = 0; i < count && t < seconds - 0.3; i++) {
        const len = r.range(0.09, 0.23) / pace
        const k = i / count
        osc.frequency.setTargetAtTime(pitch * tone * (1.12 - 0.26 * k + r.range(-0.05, 0.08)), t, 0.03)
        const w = r.pick(vowels)
        bank.forEach((b, f) => b.frequency.setTargetAtTime(w[f] * tract, t, 0.022))
        out.gain.setTargetAtTime(r.range(0.35, 1) * (1 - k * 0.35), t, 0.014)
        out.gain.setTargetAtTime(r.chance(0.35) ? 0 : 0.12, t + len * 0.72, 0.018)
        t += len
      }
      out.gain.setTargetAtTime(0, t, 0.03)
      t += r.range(0.25, voices > 1 ? 2.8 : 0.9)
    }
    const pan = ctx.createStereoPanner()
    pan.pan.value = voices > 1 ? r.range(-0.9, 0.9) : 0
    out.connect(pan).connect(ctx.destination)
    osc.start(); osc.stop(seconds)
  }
  return level(await ctx.startRendering())
}

function line(p: [number, number][], k: number) {
  for (let i = 1; i < p.length; i++) if (k <= p[i][0]) { const a = p[i - 1], b = p[i]; const f = (k - a[0]) / Math.max(1e-6, b[0] - a[0]); return a[1] + (b[1] - a[1]) * f * f * (3 - 2 * f) }
  return p[p.length - 1][1]
}
/** Brings a render to a known peak, so that gains elsewhere mean something. */
export function level(b: AudioBuffer, peak = 0.7) {
  let m = 0
  for (let c = 0; c < b.numberOfChannels; c++) { const d = b.getChannelData(c); for (let i = 0; i < d.length; i += 3) m = Math.max(m, Math.abs(d[i])) }
  for (let c = 0; c < b.numberOfChannels; c++) { const d = b.getChannelData(c); for (let i = 0; i < d.length; i++) d[i] *= peak / (m || 1) }
  return b
}
