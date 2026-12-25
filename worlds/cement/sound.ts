import type { Vector3 } from 'three/webgpu'
import { audio, type Voice } from '@core/audio'
import { clamp, drift, lerp } from '@core/feel'
import type { Kind, Touch } from './tools.ts'

const { ctx } = audio
/** What the hand does, brought up over the street. */
const close = ctx.createGain()
close.gain.value = 1.65
close.connect(audio.buses.foley.input)
const out = () => close

/** Wet grit: thousands of tiny impacts, thicker when wet, sharper when firm. Made once, then read at any speed. */
function gritty(seconds: number, wet: number, seed: number) {
  const n = Math.floor(ctx.sampleRate * seconds), b = ctx.createBuffer(1, n, ctx.sampleRate), d = b.getChannelData(0)
  let s = seed
  const rnd = () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296 }
  const hits = seconds * lerp(1500, 620, wet)
  for (let k = 0; k < hits; k++) {
    const at = Math.floor(rnd() * n), big = rnd() ** 7, f = lerp(5200, 900, clamp(big * 1.5 + wet * 0.55)) * (0.5 + rnd()), len = ctx.sampleRate * lerp(0.0012, 0.008, big + wet * 0.35)
    const a = (0.12 + big * 0.9) * (rnd() < 0.5 ? -1 : 1), w = (f * 6.283) / ctx.sampleRate, ph = rnd() * 6
    for (let i = 0; i < len * 5; i++) d[(at + i) % n] += a * Math.sin(ph + i * w) * Math.exp(-i / len) * (1 - Math.exp(-i / 6))
  }
  let peak = 0
  for (const v of d) peak = Math.max(peak, Math.abs(v))
  for (let i = 0; i < n; i++) d[i] /= peak
  return b
}

function loop(buffer: AudioBuffer, type: BiquadFilterType, hz: number, q: number) {
  const src = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain(), p = ctx.createStereoPanner(), send = ctx.createGain()
  src.buffer = buffer; src.loop = true
  f.type = type; f.frequency.value = hz; f.Q.value = q
  g.gain.value = 0; send.gain.value = 0.06
  src.connect(f).connect(g).connect(p).connect(out()); p.connect(send).connect(audio.wet)
  src.start(0, Math.random() * buffer.duration)
  return { src, f, g, p }
}
const to = (p: AudioParam, v: number, s = 0.03) => p.setTargetAtTime(v, ctx.currentTime, s)

/** A short shaped burst of noise through a moving filter. */
function puff(o: { kind?: 'white' | 'pink' | 'brown'; from: number; to: number; q?: number; gain: number; attack?: number; seconds: number; pan?: number; delay?: number; type?: BiquadFilterType; at?: Vector3 }) {
  const t = ctx.currentTime + (o.delay ?? 0), src = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain(), p = ctx.createStereoPanner()
  src.buffer = audio.noise(o.kind ?? 'pink')
  f.type = o.type ?? 'bandpass'; f.Q.value = o.q ?? 1.2
  f.frequency.setValueAtTime(o.from, t); f.frequency.exponentialRampToValueAtTime(o.to, t + o.seconds)
  const a = o.attack ?? 0.004
  g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(o.gain, t + a); g.gain.exponentialRampToValueAtTime(0.0004, t + o.seconds)
  p.pan.value = clamp(o.pan ?? 0, -1, 1)
  src.connect(f).connect(g).connect(p).connect(out())
  const s = ctx.createGain(); s.gain.value = 0.1; p.connect(s).connect(audio.wet)
  src.start(t, Math.random() * 4, o.seconds + 0.05)
  src.onended = () => p.disconnect()
}

/** Something small and hard, struck: a few damped modes. */
function tick(hz: number, gain: number, pan: number, o: { ring?: number; delay?: number; modes?: number[] } = {}) {
  const t = ctx.currentTime + (o.delay ?? 0), p = ctx.createStereoPanner(), src = ctx.createBufferSource(), hit = ctx.createGain()
  src.buffer = audio.noise('white')
  hit.gain.setValueAtTime(gain * 9, t); hit.gain.exponentialRampToValueAtTime(0.0001, t + 0.006)
  src.connect(hit)
  for (const m of o.modes ?? [1, 1.71, 2.63, 4.1]) {
    const f = ctx.createBiquadFilter(), g = ctx.createGain()
    f.type = 'bandpass'; f.frequency.value = Math.min(16000, hz * m * (0.98 + Math.random() * 0.04)); f.Q.value = (o.ring ?? 12) * (1 + m * 0.4)
    g.gain.value = 1 / m
    hit.connect(f).connect(g).connect(p)
  }
  p.pan.value = clamp(pan, -1, 1)
  p.connect(out())
  const s = ctx.createGain(); s.gain.value = 0.14; p.connect(s).connect(audio.wet)
  src.start(t, Math.random() * 4, 0.02)
  setTimeout(() => p.disconnect(), 900 + (o.delay ?? 0) * 1000)
}

export function sounds() {
  audio.room({ seconds: 0.5, damp: 0.75, level: 0.32, early: 0.35, pre: 0.012 })
  const wetGrit = gritty(3.1, 1, 5), dryGrit = gritty(2.7, 0, 9)
  const slop = loop(wetGrit, 'lowpass', 900, 0.8), sand = loop(dryGrit, 'bandpass', 2600, 0.6), body = loop(audio.noise('brown'), 'bandpass', 160, 0.9), suckle = loop(audio.noise('pink'), 'bandpass', 480, 3.2)
  // Under the made grit, a real hand turning grain, and for the evening a real scrape.
  const grain = audio.friction({ sample: 'rice-hand-06', tone: [260, 1900], density: [16, 60], grain: 0.09, gain: 0, q: 0.5 }), scrape = audio.friction({ sample: 'scrape-concrete-02', tone: [900, 5200], density: [20, 80], grain: 0.07, gain: 0, q: 0.5 })
  let v = 0, f = 0, born = 0, theirs = 0, theirPan = 0
  const across = loop(gritty(2.3, 0.6, 21), 'bandpass', 1500, 0.7)
  const near: Voice[] = []
  let wind: Voice | null = null, leaves: Voice | null = null, traffic: Voice | null = null
  let nextBird = 2.5, nextFar = 14, nextTick = 0

  return {
    /** The street. Called on the click that comes in. */
    start(hour: number) {
      const night = hour < 5.5 || hour > 19
      wind = audio.hiss({ kind: 'pink', bus: 'world', lowpass: 900, highpass: 160, gain: 0.02, room: 0 })
      traffic = audio.hiss({ kind: 'brown', bus: 'world', lowpass: 210, gain: 0.05, room: 0 })
      const bed = night ? 'night-suburb' : 'morning-birds-street'
      near.push(audio.play(bed, { loop: true, gain: night ? 0.34 : 0.42, fade: 2.5, bus: 'world', room: 0 }))
      leaves = audio.play('wind-trees-soft', { loop: true, gain: 0.12, fade: 3, bus: 'world', room: 0 })
    },
    bite(soft: number, kind: Kind, pan: number) {
      born = 1
      // The skin goes, then the grit under it, then a little water closes round the stick.
      puff({ kind: 'pink', from: lerp(1900, 620, soft), to: lerp(700, 170, soft), q: 1.4, gain: 0.34, seconds: 0.085, attack: 0.002, pan })
      puff({ kind: 'white', from: 4200, to: 2100, q: 0.8, gain: 0.05 + 0.07 * (1 - soft), seconds: 0.05, attack: 0.001, pan })
      if (soft > 0.25) puff({ kind: 'brown', from: 260, to: 90, q: 2, gain: 0.5 * soft, seconds: 0.17, attack: 0.012, delay: 0.03, pan })
      if (soft < 0.3) tick(kind === 'coin' ? 3900 : 1300, 0.05, pan, { ring: kind === 'coin' ? 60 : 9 })
    },
    touch(soft: number, kind: Kind, pan: number) {
      puff({ kind: 'pink', from: 1100, to: 420, q: 1, gain: 0.05 + 0.05 * (1 - soft), seconds: 0.04, pan })
      if (soft < 0.12) tick(kind === 'coin' ? 4200 : kind === 'stick' ? 1700 : 700, 0.07, pan, { ring: kind === 'coin' ? 80 : 7 })
    },
    lift(depth: number, soft: number, palm: boolean, pan: number) {
      const k = clamp(depth / 9) * soft
      if (k < 0.02) { puff({ kind: 'pink', from: 1800, to: 2600, gain: 0.03, seconds: 0.05, pan }); return }
      const big = palm ? 1.6 : 1
      // Air finds its way in from below: a rising throat, then the lips part.
      puff({ kind: 'brown', from: 95 / big, to: 420 / big, q: 5, gain: 0.9 * k, seconds: 0.11 * big + 0.05 * soft, attack: 0.045, pan })
      puff({ kind: 'pink', from: 380 / big, to: 1500 / big, q: 3.4, gain: 0.34 * k, seconds: 0.075 * big, attack: 0.03, delay: 0.035 * big, pan })
      puff({ kind: 'white', from: 2600, to: 900, q: 1.2, gain: 0.07 * k, seconds: 0.045, delay: 0.095 * big, pan })
      for (let i = 0; i < 3 * soft; i++) puff({ kind: 'pink', from: 900 + Math.random() * 900, to: 380, q: 5, gain: 0.05 * k, seconds: 0.03, delay: 0.14 + Math.random() * 0.2, pan })
    },
    knock(size: number, soft: number, pan: number) { tick(lerp(2900, 1100, clamp(size / 7)) * lerp(1, 0.75, soft), 0.05 + size * 0.008, pan, { ring: lerp(10, 5, soft) }) },
    /** Somebody else's scratching, across the slab. */
    other(pan: number, amount: number) { theirs = Math.min(1, theirs + clamp(amount / 30000)); theirPan = pan },
    take(kind: Kind) { if (kind === 'coin') audio.pick('coin', { gain: 0.18, seconds: 0.45, room: 0.1 }); else puff({ kind: 'white', from: 1500, to: 3200, gain: 0.05, seconds: 0.09, attack: 0.02 }) },
    step(hard: number, grass: boolean) {
      const side = Math.random() * 0.3 - 0.15
      puff({ kind: 'brown', from: grass ? 220 : 170, to: 70, q: 0.9, gain: 0.5 * hard, seconds: 0.1, pan: side })
      puff({ kind: 'pink', from: grass ? 2600 : 1500, to: grass ? 1500 : 700, q: 0.7, gain: (grass ? 0.1 : 0.06) * hard, seconds: grass ? 0.16 : 0.06, delay: 0.012, pan: side })
    },
    wings(k: number, pan: number) { for (let i = 0; i < 9; i++) puff({ kind: 'pink', from: 700, to: 300, q: 0.9, gain: 0.1 * k * (1 - i / 12), seconds: 0.03, delay: i * 0.047, pan }) },
    hop(pan: number, soft: number) { puff({ kind: 'pink', from: lerp(2600, 900, soft), to: 600, q: 2, gain: 0.05, seconds: 0.025, pan }); tick(2300, 0.012, pan, { ring: 6 }) },
    chirp,
    /** One small sound of it going hard: a pore closing, a grain letting go. */
    set(loud: number) { const p = Math.random() * 1.4 - 0.7; tick(1800 + Math.random() ** 2 * 5200, 0.018 * loud, p, { ring: 5 + Math.random() * 16 }); if (Math.random() < 0.25) puff({ kind: 'pink', from: 5200, to: 3000, q: 3, gain: 0.012 * loud, seconds: 0.03, pan: p, delay: 0.02 }) },
    /** Midnight. Nobody hears it, except the ones who waited. */
    gone() {
      puff({ kind: 'brown', from: 70, to: 38, q: 1.4, gain: 1.1, seconds: 1.4, attack: 0.05 })
      for (let i = 0; i < 26; i++) tick(1400 + Math.random() * 4200, 0.03 * (1 - i / 30), Math.random() * 1.6 - 0.8, { ring: 8 + Math.random() * 20, delay: Math.random() ** 2 * 1.5 })
    },
    tick(dt: number, t: Touch, pan: number, o: { hour: number; kneel: number; time: number }) {
      if (!audio.live) return
      born = Math.max(0, born - dt * 5)
      v += (clamp(t.speed / 420) - v) * (1 - Math.exp(-dt * 26))
      f += (clamp(t.flow / 90000) - f) * (1 - Math.exp(-dt * 26))
      const deep = clamp(t.depth / 11), s = t.soft, on = t.phase === 2 ? 1 : 0
      const go = on * Math.pow(v, 0.62)
      // A palm does not travel, it displaces: that is a slow wet squeeze.
      const push = t.palm || t.kind === 'leaf' ? on * Math.sqrt(f) : 0
      // Slow is thick and low, fast is bright; deep is loud and dull, shallow is only sand.
      to(slop.g.gain, go * (0.25 + deep) * s * 1.15 * (0.5 + f) + push * s * 0.7, push ? 0.07 : 0.03); to(slop.f.frequency, lerp(420, 2100, v) * lerp(1.25, 0.7, deep)); to(slop.src.playbackRate, 0.55 + v * 0.8, 0.05)
      to(sand.g.gain, go * (0.1 + 0.42 * (1 - s) + 0.16 * (1 - deep)) * 0.62); to(sand.f.frequency, lerp(1500, 4600, v) * lerp(0.8, 1.35, 1 - s)); to(sand.src.playbackRate, 0.6 + v * 0.75, 0.05)
      to(body.g.gain, go * deep * (0.4 + 0.5 * s) * 0.95 + push * 0.5, push ? 0.07 : 0.03); to(body.f.frequency, lerp(120, 300, v))
      to(suckle.g.gain, on * deep * s * s * (0.05 + 0.13 * v * (1 - v)) * (0.6 + 0.4 * drift(o.time * 9, 3))); to(suckle.f.frequency, 380 + 260 * drift(o.time * 6, 7))
      for (const l of [slop, sand, body, suckle]) to(l.p.pan, clamp(pan, -0.8, 0.8) * 0.7, 0.05)

      grain.set(on * v, clamp(0.25 + deep), pan); grain.gain((0.2 + 0.75 * s) * 1.6, 0.05)
      scrape.set(on * v, clamp(0.3 + deep), pan); scrape.gain((1 - s) ** 2 * 1.7, 0.05)

      theirs *= Math.exp(-dt * 7)
      to(across.g.gain, theirs * 0.16, 0.05); to(across.p.pan, clamp(theirPan, -0.8, 0.8), 0.08)

      const night = o.hour < 5.5 || o.hour > 19.2
      const gust = 0.5 + 0.5 * drift(o.time * 0.11, 40)
      leaves?.gain(0.05 + 0.3 * gust * gust, 0.6); wind?.gain(0.008 + 0.03 * gust * gust, 0.6); wind?.lowpass(700 + 1700 * gust, 0.6)
      traffic?.gain((night ? 0.03 : 0.05) + 0.02 * drift(o.time * 0.05, 9), 1)
      nextBird -= dt
      if (nextBird < 0) { nextBird = 3 + Math.random() * (night ? 60 : 12); if (!night) { const n = 1 + Math.floor(Math.random() * 5), x = Math.random() * 1.6 - 0.8, far = 0.25 + Math.random() * 0.75; for (let i = 0; i < n; i++) chirp(x, 0.035 * far, i * (0.16 + Math.random() * 0.14), 1 - far * 0.6) } }
      nextFar -= dt
      if (nextFar < 0) { nextFar = 26 + Math.random() * 40; if (Math.random() < 0.4) audio.pick('dog-far', { gain: 0.09, pan: Math.random() * 1.4 - 0.7, lowpass: 2200, room: 0.5, bus: 'world' }); else gate() }
      nextTick -= dt
    },
  }
}

export type Sounds = ReturnType<typeof sounds>

/** Sparrow: a quick fall and rise with a rough edge, never twice the same. */
function chirp(pan: number, gain: number, delay = 0, far = 0.4) {
  const t = ctx.currentTime + delay, a = ctx.createOscillator(), m = ctx.createOscillator(), mg = ctx.createGain(), g = ctx.createGain(), p = ctx.createStereoPanner(), lp = ctx.createBiquadFilter()
  const f = 3300 + Math.random() * 1500, d = 0.05 + Math.random() * 0.06
  a.frequency.setValueAtTime(f * 1.3, t); a.frequency.exponentialRampToValueAtTime(f * 0.86, t + d * 0.45); a.frequency.exponentialRampToValueAtTime(f * 1.16, t + d)
  m.frequency.value = 90 + Math.random() * 110; mg.gain.value = 260 + Math.random() * 380
  m.connect(mg).connect(a.frequency)
  g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(gain, t + 0.008); g.gain.setValueAtTime(gain * 0.8, t + d * 0.6); g.gain.exponentialRampToValueAtTime(0.0002, t + d + 0.02)
  lp.type = 'lowpass'; lp.frequency.value = lerp(11000, 4200, far)
  p.pan.value = pan
  a.connect(g).connect(lp).connect(p).connect(audio.buses.world.input)
  const s = ctx.createGain(); s.gain.value = 0.35 + far; p.connect(s).connect(audio.wet)
  a.start(t); m.start(t); a.stop(t + d + 0.05); m.stop(t + d + 0.05)
  a.onended = () => p.disconnect()
}

/** Somebody's iron gate, some doors away. */
function gate() {
  const pan = Math.random() * 1.2 - 0.8
  const t0 = 0.9 + Math.random() * 0.8
  for (let i = 0; i < 5; i++) puff({ kind: 'pink', from: 900 + i * 60, to: 1050 + i * 70, q: 22, gain: 0.02, seconds: 0.18, attack: 0.05, delay: i * 0.13, pan })
  tick(420, 0.03, pan, { ring: 40, delay: t0, modes: [1, 1.47, 2.09, 2.9, 4.3] })
  tick(610, 0.014, pan, { ring: 46, delay: t0 + 0.14, modes: [1, 1.6, 2.4] })
}
