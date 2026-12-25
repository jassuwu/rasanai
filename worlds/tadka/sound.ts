// What the kitchen sounds like. Frying comes from the bubble counts, every pop from its own seed, metal from its own modes.
// Recordings from the shared library give each of them a body; when and how loud is always the simulation's business.
import type { Vector3 } from 'three/webgpu'
import { audio, type Voice } from '@core/audio'
import { clamp, damp, random, smooth } from '@core/feel'
import { live } from './bubbles'
import { dal } from './dal'
import { pan, POT, R } from './dims'
import { byKind, events, totals } from './food'
import { oil } from './oil'
import { did, type Play } from './play'

const rnd = random('sound')
const ctx = audio.ctx

/** Writes a short mono buffer from a function of time. */
function cut(seconds: number, f: (t: number, i: number) => number, peak = 0.9): AudioBuffer {
  const n = Math.floor(seconds * ctx.sampleRate)
  const b = ctx.createBuffer(1, n, ctx.sampleRate)
  const d = b.getChannelData(0)
  let top = 1e-6
  for (let i = 0; i < n; i++) { d[i] = f(i / ctx.sampleRate, i); top = Math.max(top, Math.abs(d[i])) }
  const fade = Math.min(n, Math.floor(ctx.sampleRate * 0.004))
  for (let i = 0; i < n; i++) d[i] = (d[i] / top) * peak * Math.min(1, (n - i) / fade)
  return b
}
const white = () => rnd() * 2 - 1

/** A husk splitting: a click too short to have a pitch, then the seed's own tiny note, then a breath of steam. */
function popBuffer() {
  const f1 = rnd.range(1900, 3400), f2 = f1 * rnd.range(1.62, 2.4), body = rnd.range(420, 820)
  const t1 = rnd.range(0.0028, 0.0062), t2 = rnd.range(0.0012, 0.003), lateBy = rnd() < 0.35 ? rnd.range(0.004, 0.012) : 9
  let lp = 0
  return cut(0.09, (t) => {
    const w = white()
    lp += (w - lp) * 0.35
    const crack = t < 0.0005 ? w * 1.4 : 0
    const again = t > lateBy ? Math.exp(-(t - lateBy) / 0.0011) * w * 0.45 : 0
    return crack + again + Math.sin(6.283 * f1 * t * (1 - t * 2.2)) * Math.exp(-t / t1) * 0.85 + Math.sin(6.283 * f2 * t) * Math.exp(-t / t2) * 0.45
      + Math.sin(6.283 * body * t * (1 + t * 6)) * Math.exp(-t / 0.0085) * 0.38 + (w - lp) * Math.exp(-t / 0.011) * 0.13
  })
}
/** Struck metal is a handful of notes that do not belong to one another. */
function modes(list: [number, number, number][], seconds: number, strike = 0.0016) {
  const phase = list.map(() => rnd() * 6.283)
  return cut(seconds, (t) => {
    let s = white() * Math.exp(-t / strike) * 0.55
    for (let k = 0; k < list.length; k++) s += Math.sin(6.283 * list[k][0] * t + phase[k]) * Math.exp(-t / list[k][1]) * list[k][2]
    return s
  })
}

export interface Sound {
  start(): void
  update(dt: number, t: number, hands: Play, near: { x: number; z: number; k: number }, flame: number): void
  spark(caught: boolean): void
}

export async function sound(): Promise<Sound> {
  let fry: AudioWorkletNode | null = null
  await ctx.audioWorklet.addModule('/worlds/tadka/fry.js').then(() => {
    fry = new AudioWorkletNode(ctx, 'fry', { numberOfInputs: 0, outputChannelCount: [2] })
    const out = ctx.createGain(), send = ctx.createGain()
    out.gain.value = 0.95; send.gain.value = 0.13
    fry.connect(out).connect(audio.buses.foley.input)
    fry.connect(send).connect(audio.wet)
  }, (e) => console.warn('no frying: ' + e))

  const family = (name: string, n: number) => Array.from({ length: n }, (_, i) => `${name}-${String(i + 1).padStart(2, '0')}`)
  void audio.load(...family('oil-pop', 14), ...family('frying-drop', 4), ...family('stove-click', 4), ...family('rice-hand', 8), 'oil-sizzle', 'gas-flame', 'pot-bubbling', 'kitchen-roomtone').catch((e) => console.warn(String(e)))

  const pops = Array.from({ length: 16 }, popBuffer)
  const iron: [number, number, number][] = [[388, 0.19, 0.7], [861, 0.15, 0.75], [1427, 0.11, 0.6], [2236, 0.07, 0.42], [3191, 0.045, 0.3], [4630, 0.025, 0.22]]
  const clanks = Array.from({ length: 4 }, () => modes(iron.map(([f, d, a]) => [f * rnd.range(0.985, 1.015), d * rnd.range(0.8, 1.2), a * rnd.range(0.5, 1.2)]), 0.7, 0.003))
  const tinks = Array.from({ length: 8 }, () => modes([[rnd.range(3100, 4300), 0.016, 0.6], [rnd.range(5200, 7400), 0.012, 0.6], [rnd.range(1300, 1700), 0.009, 0.35]], 0.09, 0.0005))
  const taps = Array.from({ length: 6 }, () => modes([[rnd.range(1500, 2300), 0.006, 0.7], [rnd.range(4200, 6000), 0.003, 0.5]], 0.05, 0.0006))
  const brass: [number, number, number][] = [[612, 0.62, 0.6], [1377, 0.75, 0.75], [2290, 0.5, 0.55], [3470, 0.36, 0.42], [5105, 0.2, 0.3], [7220, 0.1, 0.2]]
  const lids = Array.from({ length: 5 }, () => modes(brass.map(([f, d, a]) => [f * rnd.range(0.99, 1.01), d * rnd.range(0.7, 1.1), a * rnd.range(0.4, 1.2)]), 1.5, 0.002))
  const plops = Array.from({ length: 5 }, () => { const f = rnd.range(520, 900); return cut(0.06, (t) => Math.sin(6.283 * f * t * (1 + t * 14)) * Math.exp(-t / 0.011) + white() * Math.exp(-t / 0.0022) * 0.3) })
  const tick = cut(0.05, (t) => white() * Math.exp(-t / 0.0007) + Math.sin(6.283 * 2350 * t) * Math.exp(-t / 0.003) * 0.7 + (t > 0.006 ? white() * Math.exp(-(t - 0.006) / 0.0008) * 0.6 : 0))
  const whoomp = cut(0.9, (() => { let a = 0, b = 0; return (t: number) => { a += (white() - a) * 0.05; b += (a - b) * 0.05; const e = Math.min(1, t / 0.035) * Math.exp(-Math.max(0, t - 0.035) / 0.16); return (a - b * 0.2) * e * 3 + Math.sin(6.283 * (74 - t * 34) * t) * Math.exp(-t / 0.12) * 0.32 * Math.min(1, t / 0.02) } })())
  const puff = cut(0.3, (() => { let a = 0; return (t: number) => { a += (white() - a) * 0.12; return a * Math.exp(-t / 0.05) * Math.min(1, t / 0.006) } })())

  audio.room({ seconds: 0.85, damp: 0.45, level: 0.55, early: 0.6, pre: 0.006 })
  const rub = audio.friction({ tone: [420, 3100], grain: 0.045, density: [30, 120], gain: 0, q: 2.6, kind: 'brown', room: 0.2 })
  const mail: Record<string, number> = {}

  const hood = { x: 0.35, y: 1.25, z: -0.3 }, wall = { x: 1.9, y: 0.55, z: -0.6 }, yard = { x: -0.5, y: 0.6, z: -1.9 }
  let fan: Voice | null = null, hum: Voice | null = null, radio: Voice | null = null, outside: Voice | null = null, cooker: Voice | null = null
  let frying: Voice | null = null, gasp: Voice | null = null, simmer: Voice | null = null
  let rushed = -9, roarWas = 0
  let hush = 0, sizzleWas = 0, bubbles = 0, spatter = 0, nextWhistle = 21, whistles = 0, crackle = 0
  let started = false, popping = 0

  function bed() {
    // The exhaust fan: air first, then the motor, then the blade that has been touching the frame since last summer.
    fan = audio.hiss({ kind: 'brown', gain: 0, at: hood, near: 0.8, lowpass: 900, room: 0.3, bus: 'world' })
    hum = audio.hiss({ kind: 'pink', gain: 0, at: hood, near: 0.8, lowpass: 2600, highpass: 500, room: 0.3, bus: 'world' })
    fan.gain(0.13, 3); hum.gain(0.034, 3)
    // Leaves in hot oil are a wall of noise. Everything in the pan stands back a step so that a single seed can stand forward.
    audio.level('foley', 0.48, 0.1)
    const motor = ctx.createGain(), low = ctx.createBiquadFilter()
    low.type = 'lowpass'; low.frequency.value = 420
    for (const [f, g] of [[49.6, 0.022], [99.3, 0.03], [148.9, 0.009], [297.8, 0.004]]) {
      const o = ctx.createOscillator(), a = ctx.createGain(), l = ctx.createOscillator(), d = ctx.createGain()
      o.frequency.value = f; o.type = 'triangle'; a.gain.value = g; l.frequency.value = 0.21 + rnd() * 0.4; d.gain.value = f * 0.003
      l.connect(d).connect(o.frequency); o.connect(a).connect(motor); o.start(); l.start()
    }
    const blade = ctx.createOscillator(), depth = ctx.createGain()
    blade.frequency.value = 17.3; depth.gain.value = 0.3; motor.gain.value = 0
    motor.gain.setTargetAtTime(0.4, ctx.currentTime, 1.2)
    blade.connect(depth).connect(motor.gain); blade.start()
    motor.connect(low).connect(audio.buses.world.input)
    audio.play('kitchen-roomtone', { gain: 0, bus: 'world', room: 0 }).gain(0.1, 4)
    frying = audio.play('oil-sizzle', { gain: 0, at: { x: 0, y: 0.05, z: 0 }, near: 0.5, room: 0.14, highpass: 260 })
    gasp = audio.play('gas-flame', { gain: 0, at: { x: 0, y: 0, z: 0 }, near: 0.5, room: 0.1 })
    simmer = audio.play('pot-bubbling', { gain: 0, at: { x: POT.x * 1.6, y: 0.1, z: POT.z }, near: 0.5, room: 0.16 })
    outside = audio.hiss({ kind: 'pink', gain: 0, at: yard, near: 1, lowpass: 700, room: 0.1, bus: 'world' })
    outside.gain(0.05, 4)
    radio = audio.play('/worlds/tadka/radio.mp3', { loop: true, gain: 0, at: wall, near: 0.75, lowpass: 1250, highpass: 240, room: 0.55, bus: 'world', offset: 2 })
    radio.gain(0.32, 6)
    cooker = audio.hiss({ kind: 'white', gain: 0, at: { x: 1.8, y: 0.3, z: 0.2 }, near: 0.7, lowpass: 2100, highpass: 700, room: 0.6, bus: 'world' })
  }

  /** Three whistles from the flat next door. Everyone in the building counts them. */
  function whistle(t: number) {
    if (t < nextWhistle || !cooker) return
    const long = rnd.range(1.5, 2.6)
    const at = ctx.currentTime
    cooker.gain(0.42, 0.18)
    setTimeoutAudio(long, () => cooker?.gain(0.035, 0.7))
    const g = ctx.createGain(), f = ctx.createBiquadFilter(), p = ctx.createPanner(), send = ctx.createGain()
    f.type = 'lowpass'; f.frequency.value = 2300; send.gain.value = 0.7
    p.panningModel = 'HRTF'; p.refDistance = 0.7; p.positionX.value = 1.8; p.positionY.value = 0.3; p.positionZ.value = 0.2
    g.gain.setValueAtTime(0, at); g.gain.linearRampToValueAtTime(0.055, at + 0.3); g.gain.setTargetAtTime(0.045, at + 0.4, 0.4); g.gain.setTargetAtTime(0, at + long - 0.15, 0.13)
    for (const [k, a] of [[1, 1], [1.503, 0.35], [2.02, 0.22]]) {
      const o = ctx.createOscillator(), v = ctx.createGain(), w = ctx.createOscillator(), d = ctx.createGain()
      const base = 1480 * k
      o.type = 'sine'; o.frequency.setValueAtTime(base * 0.86, at); o.frequency.exponentialRampToValueAtTime(base, at + 0.34); o.frequency.setTargetAtTime(base * 0.8, at + long - 0.2, 0.16)
      v.gain.value = a; w.frequency.value = 23 + rnd() * 9; d.gain.value = base * 0.011
      w.connect(d).connect(o.frequency); o.connect(v).connect(g); o.start(at); w.start(at); o.stop(at + long + 1); w.stop(at + long + 1)
    }
    g.connect(f).connect(p).connect(audio.buses.world.input); p.connect(send).connect(audio.wet)
    whistles++
    nextWhistle = t + (whistles % 3 === 0 ? rnd.range(70, 110) : rnd.range(6, 11))
  }
  const due: { at: number; f: () => void }[] = []
  const setTimeoutAudio = (s: number, f: () => void) => { due.push({ at: ctx.currentTime + s, f }) }

  const where = { x: 0, y: 0, z: 0 }
  const spot = (x: number, y: number, z: number) => { where.x = x; where.y = y; where.z = z; return where }

  return {
    start() { if (started) return; started = true; bed() },
    spark(caught) {
      audio.pick('stove-click', { gain: 2.4, at: spot(0.02, 0.03, 0.02), near: 0.5, room: 0.3 })
      audio.playBuffer(tick, { gain: 0.16, at: spot(0.02, 0.03, 0.02), near: 0.4, spread: 0.06, room: 0.3 })
      if (caught) { audio.playBuffer(whoomp, { gain: 0.62, at: spot(0, 0.02, 0), near: 0.5, delay: 0.035, room: 0.28 }) }
    },
    update(dt, t, hands, near, flame) {
      for (let i = due.length - 1; i >= 0; i--) if (ctx.currentTime >= due[i].at) { due[i].f(); due.splice(i, 1) }
      if (started) whistle(t)

      // --- frying, straight from the counts
      const born = totals.bubbles / Math.max(dt, 1e-3)
      bubbles = damp(bubbles, born, 14, dt)
      spatter = damp(spatter, clamp(totals.violent * 0.6), totals.violent ? 30 : 5, dt)
      const leaf = byKind.patta.reduce((s, b) => s + (b.alive && b.inOil > 0.1 ? b.water * clamp((oil.t - 98) / 70) : 0), 0)
      crackle = damp(crackle, clamp(leaf * 0.24), 12, dt)
      const side = clamp((pan.pos.x + (totals.bubbles ? totals.steamX * 0.5 : 0)) * 2.4, -0.7, 0.7)
      if (fry) {
        mail.bubbles = bubbles + live.bursts * 2
        mail.size = clamp(live.bursts ? (live.burstSize / live.bursts) * 1000 : 0.55, 0.3, 1.5)
        mail.wet = clamp(crackle + spatter * 0.5)
        mail.roar = dal.roar * (hands.lidOn ? 0.32 : 1)
        mail.fizz = near.k; mail.pan = near.k > 0.05 && bubbles < 60 ? clamp(near.x / R) : side
        mail.rustle = did.rustle; mail.gas = flame
        mail.spill = clamp(hands.pouring * clamp(oil.spilled * 2e6) + did.canPour * 0.8)
        fry.port.postMessage(mail)
      }

      // The recording is the crowd, the grains are the faces in it.
      const crowd = clamp(Math.sqrt(bubbles / 1100))
      frying?.gain(crowd ** 1.3 * 0.62 + crackle * 0.2, 0.06)
      frying?.lowpass(2600 + 11000 * crowd, 0.1)
      gasp?.gain(flame * 0.3, 0.15)
      const lid = hands.lidOn ? 1 : 0
      simmer?.gain((0.05 + dal.roar * 0.75 + clamp(dal.energy) * 0.12) * (lid ? 0.4 : 1), 0.12)
      simmer?.lowpass(lid ? 700 : 9000, 0.2)
      if (dal.roar > 0.12 && roarWas <= 0.12) audio.pick('frying-drop', { gain: 0.95, rate: 0.84, at: spot(POT.x * 1.6, 0.12, POT.z), near: 0.5, room: 0.3 })
      roarWas = dal.roar

      // --- attention: when somebody is waiting for the first seed, the rest of the house steps back
      const waiting = smooth(oil.t, 128, 160) * (totals.popsWaiting > 0 || near.k > 0.02 ? 1 : 0.35) * hands.attention.pan * (bubbles < 260 ? 1 : 0.3)
      hush = damp(hush, Math.max(waiting, smooth(dal.roar, 0.1, 0.5)), waiting > hush ? 0.55 : 0.8, dt)
      audio.level('world', 1 - 0.62 * hush, 0.12)
      const quiet = hands.lidOn ? 1 : 0
      if (Math.abs(quiet - sizzleWas) > 0.5) { sizzleWas = quiet }

      // --- one-shots
      popping *= Math.exp(-dt * 2.4)
      for (const e of events) {
        const pw = e.power
        if (e.what === 'pop') {
          // The first one owns the kitchen. In the thick of it each is only one of many.
          const alone = 1 / (1 + popping++ * 0.17)
          // A mustard seed is a very small popcorn, so the recording runs fast.
          audio.pick('oil-pop', { gain: (1.05 + 1.9 * pw ** 0.8) * alone, rate: 1.72 - pw * 0.3, spread: 0.12, at: spot(e.x * 3.2, e.y, e.z * 2), near: 0.42, room: 0.16 })
          audio.playBuffer(rnd.pick(pops), { gain: (0.3 + 0.7 * pw ** 0.8) * alone, rate: 1.16 - pw * 0.17, spread: 0.13, at: spot(e.x * 3.2, e.y, e.z * 2), near: 0.42, room: 0.16 })
        }
        else if (e.what === 'spit' && pw > 0.25) audio.playBuffer(rnd.pick(pops), { gain: 0.09 + 0.36 * pw, rate: 0.62 + rnd() * 0.5, spread: 0.1, at: spot(e.x * 3, e.y, e.z * 2), near: 0.42, room: 0.14, lowpass: 7000 })
        else if (e.what === 'tink' && pw > 0.2) audio.playBuffer(rnd.pick(tinks), { gain: clamp(pw * 0.09, 0.012, 0.13) * (e.kind === 'patta' ? 0.15 : 1), spread: 0.1, at: spot(e.x * 3, e.y, e.z * 2), near: 0.4, room: 0.2 })
        else if (e.what === 'land' && pw > 0.2) audio.playBuffer(rnd.pick(taps), { gain: clamp(pw * 0.08, 0.012, 0.12) * (e.kind === 'patta' ? 0.2 : 1), spread: 0.14, at: spot(e.x * 2.4, e.y, e.z * 2), near: 0.4, room: 0.22 })
        else if (e.what === 'drop' && e.kind === 'patta' && oil.t > 118 && t - rushed > 0.3) { rushed = t; audio.pick('frying-drop', { gain: 0.3 + 0.35 * smooth(oil.t, 118, 190), rate: 1.22, seconds: 1.7, at: spot(e.x * 3, e.y, e.z * 2), near: 0.42, room: 0.16 }) }
        else if (e.what === 'drop' && rnd() < 0.7) audio.playBuffer(rnd.pick(plops), { gain: clamp(pw * (e.kind === 'mirch' ? 0.16 : 0.055), 0.01, 0.2), rate: e.kind === 'rai' ? 1.7 : 1, spread: 0.2, at: spot(e.x * 3, e.y, e.z * 2), near: 0.4, room: 0.12 })
      }
      const px = pan.pos.x, pz = pan.pos.z
      if (did.clank > 0.02) audio.playBuffer(rnd.pick(clanks), { gain: did.clank * 1.1, spread: 0.02, at: spot(px * 2, 0.04, pz), near: 0.5, room: 0.3 })
      if (did.gripped) audio.playBuffer(rnd.pick(clanks), { gain: 0.05, rate: 1.5, at: spot(px - 0.2, 0.06, pz + 0.2), near: 0.5, lowpass: 1800 })
      if (did.lidHit) {
        audio.playBuffer(rnd.pick(lids), { gain: did.lidHit * 1.7, at: spot(POT.x * 1.8, 0.14, POT.z), near: 0.5, room: 0.34 })
        // It rocks itself to rest, each knock sooner than the last.
        let d = 0.13, at = 0.12, g = did.lidHit * 0.8
        for (let i = 0; i < 9; i++) { audio.playBuffer(rnd.pick(lids), { gain: g, delay: at, spread: 0.02, rate: 1.04, at: spot(POT.x * 1.8, 0.14, POT.z), near: 0.5, room: 0.3, lowpass: 6500 }); at += d; d *= 0.8; g *= 0.74 }
      }
      if (did.knob) { audio.playBuffer(tick, { gain: 0.12, rate: 0.6, at: spot(0.06, 0.01, 0.17), near: 0.4 }); if (hands.flame <= 0.01) audio.playBuffer(puff, { gain: 0.22, at: spot(0, 0.02, 0), near: 0.5 }) }
      if (did.dipped) {
        const powder = did.dipped === 'haldi' || did.dipped === 'lalmirch', whole = did.dipped === 'patta' || did.dipped === 'mirch' || did.dipped === 'lasun'
        if (!whole) audio.pick('rice-hand', { gain: powder ? 0.05 : 0.13, rate: powder ? 0.8 : 1.5, seconds: 0.55, fade: 0.03, lowpass: powder ? 1500 : 12000, highpass: 300, at: spot(0.5, 0, 0.1), near: 0.5, room: 0.1 })
        else audio.playBuffer(rnd.pick(taps), { gain: 0.05, rate: 0.7, at: spot(0.5, 0, 0), near: 0.5 })
      }
      rub.set(did.scrape, 0.75, px * 2)
      rub.gain(did.scrape > 0.01 ? 0.3 : 0, 0.06)
      did.knob = 0; did.dipped = null
    },
  }
}
export type { Vector3 }
