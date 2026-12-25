import type { Camera, Vector3 } from 'three/webgpu'
import { clamp } from './feel.ts'
import { samples } from './samples.gen.ts'
import { file } from './files.ts'

export type BusName = 'world' | 'foley' | 'voice' | 'music'

export interface PlayOptions {
  gain?: number
  /** 1 is as recorded. `spread` 0.05 varies each hit by up to 5 percent. */
  rate?: number
  spread?: number
  pan?: number
  /** Places it in the scene. The listener follows the camera. */
  at?: Vector3 | { x: number; y: number; z: number }
  /** Metres at which it is as loud as recorded. */
  near?: number
  loop?: boolean
  fade?: number
  offset?: number
  seconds?: number
  delay?: number
  bus?: BusName
  /** 0..1 into the room reverb. */
  room?: number
  lowpass?: number
  highpass?: number
}

export interface Voice {
  gain(v: number, seconds?: number): void
  rate(v: number, seconds?: number): void
  lowpass(hz: number, seconds?: number): void
  move(p: { x: number; y: number; z: number }): void
  stop(fade?: number): void
  readonly playing: boolean
  output: AudioNode
}

export interface Room { seconds: number; damp?: number; pre?: number; early?: number; level?: number }

const ctx = new AudioContext({ latencyHint: 'interactive' })
const master = ctx.createGain()
const glue = ctx.createDynamicsCompressor()
const limiter = ctx.createDynamicsCompressor()
glue.threshold.value = -20; glue.ratio.value = 2; glue.attack.value = 0.02; glue.release.value = 0.25; glue.knee.value = 12
limiter.threshold.value = -2; limiter.ratio.value = 20; limiter.attack.value = 0.002; limiter.release.value = 0.12; limiter.knee.value = 0
master.connect(glue).connect(limiter).connect(ctx.destination)
master.gain.value = 0

const wet = ctx.createGain()
const pre = ctx.createDelay(0.2)
let convolver = ctx.createConvolver()
wet.connect(pre).connect(convolver).connect(master)

const buses = Object.fromEntries((['world', 'foley', 'voice', 'music'] as const).map((name) => {
  const input = ctx.createGain()
  const tone = ctx.createBiquadFilter()
  tone.type = 'lowpass'
  tone.frequency.value = 20000
  tone.Q.value = 0.4
  const level = ctx.createGain()
  input.connect(tone).connect(level).connect(master)
  return [name, { input, tone, level }]
})) as Record<BusName, { input: GainNode; tone: BiquadFilterNode; level: GainNode }>

const cache = new Map<string, Promise<AudioBuffer>>()
const last = new Map<string, number>()
let muted = false
let live = false

function load(url: string): Promise<AudioBuffer> {
  let p = cache.get(url)
  if (!p) {
    p = fetch(file(url)).then((r) => { if (!r.ok) throw new Error('no sound at ' + url); return r.arrayBuffer() }).then((b) => ctx.decodeAudioData(b))
    cache.set(url, p)
  }
  return p
}

function ramp(p: AudioParam, v: number, seconds = 0.05) {
  const t = ctx.currentTime
  p.cancelScheduledValues(t)
  p.setTargetAtTime(v, t, Math.max(0.001, seconds / 3))
}

const noises = new Map<string, AudioBuffer>()
/** Seamless seconds of noise. Pink and brown are the ones that sound like the world. */
function noise(kind: 'white' | 'pink' | 'brown' = 'pink', seconds = 6): AudioBuffer {
  const key = kind + seconds
  const have = noises.get(key)
  if (have) return have
  const n = Math.floor(ctx.sampleRate * seconds)
  const tail = Math.floor(ctx.sampleRate * 0.2)
  const b = ctx.createBuffer(2, n, ctx.sampleRate)
  for (let c = 0; c < 2; c++) {
    const x = new Float32Array(n + tail)
    let b0 = 0, b1 = 0, b2 = 0, br = 0, peak = 0
    for (let i = 0; i < x.length; i++) {
      const w = Math.random() * 2 - 1
      if (kind === 'white') x[i] = w
      else if (kind === 'pink') {
        b0 = 0.99765 * b0 + w * 0.099046; b1 = 0.963 * b1 + w * 0.2965164; b2 = 0.57 * b2 + w * 1.0526913
        x[i] = b0 + b1 + b2 + w * 0.1848
      } else { br = (br + 0.02 * w) / 1.02; x[i] = br }
      peak = Math.max(peak, Math.abs(x[i]))
    }
    const d = b.getChannelData(c)
    for (let i = 0; i < n; i++) d[i] = (x[i] / peak) * 0.9
    for (let i = 0; i < tail; i++) { const k = i / tail; d[i] = (d[i] * Math.sqrt(k) + (x[n + i] / peak) * 0.9 * Math.sqrt(1 - k)) }
  }
  noises.set(key, b)
  return b
}

function chain(o: PlayOptions) {
  const level = ctx.createGain()
  const low = ctx.createBiquadFilter()
  low.type = 'lowpass'
  low.frequency.value = o.lowpass ?? 20000
  low.Q.value = 0.5
  let tail: AudioNode = level
  level.connect(low)
  tail = low
  if (o.highpass) {
    const h = ctx.createBiquadFilter()
    h.type = 'highpass'; h.frequency.value = o.highpass; h.Q.value = 0.5
    tail.connect(h); tail = h
  }
  let place: PannerNode | null = null
  if (o.at) {
    place = ctx.createPanner()
    place.panningModel = 'HRTF'
    place.distanceModel = 'inverse'
    place.refDistance = o.near ?? 1
    place.positionX.value = o.at.x; place.positionY.value = o.at.y; place.positionZ.value = o.at.z
    tail.connect(place); tail = place
  } else if (o.pan) {
    const p = ctx.createStereoPanner()
    p.pan.value = clamp(o.pan, -1, 1)
    tail.connect(p); tail = p
  }
  tail.connect(buses[o.bus ?? 'foley'].input)
  let send: GainNode | null = null
  if (o.room !== 0) {
    send = ctx.createGain()
    send.gain.value = o.room ?? 0.25
    tail.connect(send).connect(wet)
  }
  return { level, low, place, tail, send }
}

function playBuffer(buffer: AudioBuffer, o: PlayOptions = {}): Voice {
  const src = ctx.createBufferSource()
  src.buffer = buffer
  src.loop = o.loop ?? false
  src.playbackRate.value = (o.rate ?? 1) * (1 + (Math.random() * 2 - 1) * (o.spread ?? 0))
  const c = chain(o)
  src.connect(c.level)
  const t = ctx.currentTime + (o.delay ?? 0)
  const g = o.gain ?? 1
  // The value itself is set too: gain() called right after play() starts from it and drops the schedule.
  if (o.fade) { c.level.gain.value = 0; c.level.gain.setValueAtTime(0, t); c.level.gain.linearRampToValueAtTime(g, t + o.fade) } else c.level.gain.value = g
  if (o.seconds && !src.loop) src.start(t, o.offset ?? 0, o.seconds)
  else src.start(t, o.offset ?? (src.loop ? Math.random() * buffer.duration * 0.8 : 0))
  let playing = true
  src.onended = () => { playing = false; c.tail.disconnect(); c.send?.disconnect() }
  return {
    get playing() { return playing },
    output: c.tail,
    gain: (v, s) => ramp(c.level.gain, v, s),
    rate: (v, s) => ramp(src.playbackRate, v, s),
    lowpass: (v, s) => ramp(c.low.frequency, v, s),
    move(p) { if (c.place) { ramp(c.place.positionX, p.x); ramp(c.place.positionY, p.y); ramp(c.place.positionZ, p.z) } },
    stop(fade = 0.08) { if (!playing) return; ramp(c.level.gain, 0, fade); src.stop(ctx.currentTime + fade * 1.6 + 0.02) },
  }
}

const silent: Voice = { gain() {}, rate() {}, lowpass() {}, move() {}, stop() {}, playing: false, output: ctx.createGain() }

export const audio = {
  ctx, master, buses, wet, noise,
  /** True once the visitor has clicked and sound may start. */
  get live() { return live },
  get muted() { return muted },

  async load(...names: string[]) { await Promise.all(names.map((n) => load(samples[n]?.url ?? n))) },
  /** A recording from the library, or any url. Missing names are silent, so a scene never breaks over a sound. */
  play(name: string, o: PlayOptions = {}): Voice {
    const s = samples[name]
    const url = s?.url ?? (name.includes('/') ? name : null)
    if (!url) { if (import.meta.env.DEV) console.warn('[audio] no sample called ' + name); return silent }
    const loop = o.loop ?? s?.loop ?? false
    let voice: Voice | null = null
    let stopped = false
    const calls: ((v: Voice) => void)[] = []
    const asked = ctx.currentTime
    load(url).then((b) => {
      if (stopped) return
      // A one-shot that arrives late is worse than one that never comes.
      if (!loop && ctx.currentTime - asked > 0.4) return
      voice = playBuffer(b, { ...o, loop })
      for (const c of calls) c(voice)
    }, (e) => console.warn(String(e)))
    const later = (f: (v: Voice) => void) => { if (voice) f(voice); else calls.push(f) }
    return {
      get playing() { return voice?.playing ?? !stopped },
      get output() { return voice?.output ?? silent.output },
      gain: (v, sec) => later((x) => x.gain(v, sec)), rate: (v, sec) => later((x) => x.rate(v, sec)),
      lowpass: (v, sec) => later((x) => x.lowpass(v, sec)), move: (p) => later((x) => x.move(p)),
      stop(f) { stopped = true; voice?.stop(f) },
    }
  },
  playBuffer,
  /** One of a family, never the same one twice in a row, never quite the same pitch. */
  pick(family: string, o: PlayOptions = {}): Voice {
    const names = familyOf(family)
    if (!names.length) return audio.play(family, o)
    let i = Math.floor(Math.random() * names.length)
    if (names.length > 1 && i === last.get(family)) i = (i + 1) % names.length
    last.set(family, i)
    return audio.play(names[i], { spread: 0.05, ...o })
  },
  has: (name: string) => name in samples || familyOf(name).length > 0,

  /** Continuous noise shaped by hand: wind, breath, rubbing, hiss. */
  hiss(o: PlayOptions & { kind?: 'white' | 'pink' | 'brown' } = {}): Voice {
    return playBuffer(noise(o.kind), { loop: true, gain: 0, ...o })
  },
  /**
   * Contact between two materials. Call `set(speed, pressure)` every frame. Grains come faster and brighter with
   * speed, which is what makes a rub sound attached to the hand.
   */
  friction(o: { sample?: string; tone?: [number, number]; grain?: number; density?: [number, number]; gain?: number; bus?: BusName; room?: number; kind?: 'white' | 'pink' | 'brown'; q?: number } = {}) {
    let body: AudioBuffer | null = noise(o.kind ?? 'pink')
    if (o.sample) { const s = samples[o.sample]; if (s) load(s.url).then((b) => { body = b }, () => {}) }
    const out = ctx.createGain()
    out.gain.value = o.gain ?? 0.5
    out.connect(buses[o.bus ?? 'foley'].input)
    if (o.room !== 0) { const s = ctx.createGain(); s.gain.value = o.room ?? 0.12; out.connect(s).connect(wet) }
    let next = 0
    let speed = 0
    let pressure = 0
    let pan = 0
    const [lo, hi] = o.tone ?? [500, 5000]
    const [dLo, dHi] = o.density ?? [18, 90]
    const length = o.grain ?? 0.06
    function pump() {
      if (!body || speed < 0.004 || pressure < 0.01) { next = 0; return }
      const now = ctx.currentTime
      if (next < now) next = now
      while (next < now + 0.05) {
        const k = clamp(speed)
        const src = ctx.createBufferSource()
        const g = ctx.createGain()
        const f = ctx.createBiquadFilter()
        const p = ctx.createStereoPanner()
        src.buffer = body
        src.playbackRate.value = 0.85 + k * 0.35 + Math.random() * 0.16
        f.type = 'bandpass'
        f.frequency.value = lo * Math.pow(hi / lo, k * 0.8 + Math.random() * 0.2)
        f.Q.value = o.q ?? 0.7
        p.pan.value = clamp(pan + (Math.random() - 0.5) * 0.3, -1, 1)
        const peak = Math.pow(k, 0.7) * (0.35 + 0.65 * pressure) * (0.5 + Math.random() * 0.5)
        const d = length * (0.7 + Math.random() * 0.8)
        g.gain.setValueAtTime(0, next)
        g.gain.linearRampToValueAtTime(peak, next + d * 0.35)
        g.gain.linearRampToValueAtTime(0, next + d)
        src.connect(f).connect(g).connect(p).connect(out)
        src.start(next, Math.random() * Math.max(0.01, body.duration - d - 0.1), d + 0.02)
        next += 1 / (dLo + (dHi - dLo) * k)
      }
    }
    const timer = setInterval(pump, 20)
    return {
      set(s: number, p = 1, where = 0) { speed = s; pressure = p; pan = where },
      gain: (v: number, s?: number) => ramp(out.gain, v, s),
      stop() { clearInterval(timer); ramp(out.gain, 0, 0.1) },
    }
  },

  /** The space you are in. Car 0.15 s, tiled bathroom 1.4 s, stairwell 2.2 s, open field 0.3 s with level 0.1. */
  room(r: Room) {
    const n = Math.floor(ctx.sampleRate * Math.max(0.05, r.seconds))
    const b = ctx.createBuffer(2, n, ctx.sampleRate)
    const damping = r.damp ?? 0.5
    for (let c = 0; c < 2; c++) {
      const d = b.getChannelData(c)
      let lp = 0
      for (let i = 0; i < n; i++) {
        const t = i / n
        const k = clamp(1 - damping * (0.35 + t * 0.6), 0.02, 1)
        lp += ((Math.random() * 2 - 1) - lp) * k
        d[i] = lp * Math.pow(10, -3 * t) * Math.min(1, i / (ctx.sampleRate * 0.004))
      }
      const count = 7
      for (let e = 0; e < count; e++) {
        const at = Math.floor(ctx.sampleRate * (0.004 + Math.pow(Math.random(), 1.4) * Math.min(0.07, r.seconds * 0.2)))
        if (at < n) d[at] += (Math.random() < 0.5 ? -1 : 1) * (r.early ?? 0.5) * (1 - e / count)
      }
    }
    const nextConvolver = ctx.createConvolver()
    nextConvolver.buffer = b
    const old = convolver
    pre.disconnect()
    pre.connect(nextConvolver).connect(master)
    convolver = nextConvolver
    setTimeout(() => old.disconnect(), 60)
    pre.delayTime.value = r.pre ?? 0.008
    ramp(wet.gain, r.level ?? 0.8, 0.05)
  },
  /** Closes a bus behind a door: 0 open, 1 the far side of a wall. */
  muffle(bus: BusName, amount: number, seconds = 0.15) {
    ramp(buses[bus].tone.frequency, 20000 * Math.pow(160 / 20000, clamp(amount)), seconds)
  },
  level(bus: BusName, v: number, seconds = 0.3) { ramp(buses[bus].level.gain, v, seconds) },

  /** Call each frame so that placed sounds stay where they are while the head turns. */
  listen(camera: Camera) {
    const l = ctx.listener
    const m = camera.matrixWorld.elements
    if (l.positionX) {
      const t = ctx.currentTime + 0.03
      l.positionX.linearRampToValueAtTime(m[12], t); l.positionY.linearRampToValueAtTime(m[13], t); l.positionZ.linearRampToValueAtTime(m[14], t)
      l.forwardX.linearRampToValueAtTime(-m[8], t); l.forwardY.linearRampToValueAtTime(-m[9], t); l.forwardZ.linearRampToValueAtTime(-m[10], t)
      l.upX.linearRampToValueAtTime(m[4], t); l.upY.linearRampToValueAtTime(m[5], t); l.upZ.linearRampToValueAtTime(m[6], t)
    } else {
      ;(l as any).setPosition(m[12], m[13], m[14]);
      (l as any).setOrientation(-m[8], -m[9], -m[10], m[4], m[5], m[6])
    }
  },

  /** Must be called from a click. */
  async start(seconds = 1.2) {
    if (ctx.state !== 'running') await ctx.resume().catch(() => {})
    live = true
    if (!muted) ramp(master.gain, 1, seconds)
  },
  mute(v: boolean) { muted = v; ramp(master.gain, v || !live ? 0 : 1, 0.15) },
}

function familyOf(family: string) {
  let list = families.get(family)
  if (!list) {
    list = Object.keys(samples).filter((n) => samples[n].family === family || n.replace(/-\d+$/, '') === family)
    families.set(family, list)
  }
  return list
}
const families = new Map<string, string[]>()

document.addEventListener('visibilitychange', () => {
  if (!live) return
  ramp(master.gain, document.hidden || muted ? 0 : 1, 0.3)
})
audio.room({ seconds: 0.6 })
;(window as any).__audio = audio
