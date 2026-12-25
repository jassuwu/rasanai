import type { Vector3 } from 'three/webgpu'
import { audio } from '@core/audio'
import { clamp } from '@core/feel'
import { samples } from '@core/samples.gen'
import { STOREY, type Place } from './car.ts'
import { file } from '@core/files'

const { ctx } = audio
const r = (a: number, b: number) => a + Math.random() * (b - a)
const to = (p: AudioParam, v: number, s = 0.04) => p.setTargetAtTime(v, ctx.currentTime, s)

function gain(v = 0, dest?: AudioNode | AudioParam) { const g = ctx.createGain(); g.gain.value = v; if (dest) g.connect(dest as AudioNode); return g }
function filter(type: BiquadFilterType, f: number, q = 0.7, dest?: AudioNode) { const b = ctx.createBiquadFilter(); b.type = type; b.frequency.value = f; b.Q.value = q; if (dest) b.connect(dest); return b }
function noise(kind: 'white' | 'pink' | 'brown', dest: AudioNode, rate = 1) { const s = ctx.createBufferSource(); s.buffer = audio.noise(kind); s.loop = true; s.playbackRate.value = rate; s.connect(dest); s.start(0, Math.random() * 4); return s }
function osc(type: OscillatorType, f: number, dest: AudioNode) { const o = ctx.createOscillator(); o.type = type; o.frequency.value = f; o.connect(dest); o.start(); return o }
function placed(at: { x: number; y: number; z: number }, dest: AudioNode, near = 0.8) {
  const p = ctx.createPanner()
  p.panningModel = 'HRTF'; p.distanceModel = 'inverse'; p.refDistance = near
  p.positionX.value = at.x; p.positionY.value = at.y; p.positionZ.value = at.z
  p.connect(dest)
  return p
}
/** A recording that never stops, fed into one of our own chains. */
function recorded(name: string, dest: AudioNode) {
  const url = samples[name]?.url
  if (!url) return
  fetch(file(url)).then((x) => x.arrayBuffer()).then((b) => ctx.decodeAudioData(b)).then((b) => {
    const s = ctx.createBufferSource()
    s.buffer = b; s.loop = true
    s.connect(dest)
    s.start(0, Math.random() * b.duration)
  }).catch((e) => console.warn('lift: no ' + name, e))
}
const move = (p: PannerNode, at: { x: number; y: number; z: number }) => { to(p.positionX, at.x); to(p.positionY, at.y); to(p.positionZ, at.z) }

/** A grain of noise with a shape: the ground note of clicks, cloth, breath and shoes. */
function puff(dest: AudioNode, o: { f: number; q?: number; g: number; a?: number; d: number; at?: number; kind?: 'white' | 'pink' | 'brown'; type?: BiquadFilterType; to?: number }) {
  const t = ctx.currentTime + (o.at ?? 0)
  const s = ctx.createBufferSource()
  s.buffer = audio.noise(o.kind ?? 'pink')
  const f = filter(o.type ?? 'bandpass', o.f, o.q ?? 0.8), g = gain(0, dest)
  if (o.to) { f.frequency.setValueAtTime(o.f, t); f.frequency.exponentialRampToValueAtTime(o.to, t + (o.a ?? 0.002) + o.d) }
  g.gain.setValueAtTime(0, t)
  g.gain.linearRampToValueAtTime(o.g, t + (o.a ?? 0.002))
  g.gain.exponentialRampToValueAtTime(o.g * 0.001 + 1e-6, t + (o.a ?? 0.002) + o.d)
  s.connect(f).connect(g)
  s.start(t, Math.random() * 5, (o.a ?? 0.002) + o.d + 0.05)
}
function tone(dest: AudioNode, f: number, g: number, d: number, at = 0, a = 0.002, type: OscillatorType = 'sine', bend = 1) {
  const t = ctx.currentTime + at
  const o = ctx.createOscillator(), v = gain(0, dest)
  o.type = type
  o.frequency.setValueAtTime(f, t)
  if (bend !== 1) o.frequency.exponentialRampToValueAtTime(f * bend, t + d)
  v.gain.setValueAtTime(0, t)
  v.gain.linearRampToValueAtTime(g, t + a)
  v.gain.exponentialRampToValueAtTime(1e-5, t + a + d)
  o.connect(v)
  o.start(t)
  o.stop(t + a + d + 0.05)
}

export interface Hum { v: number; a: number; motor: number; y: number; open: number; doorSpeed: number; lamps: number; stalled: number; inside: boolean; place: Place; floor: number }

const VOICE = import.meta.env.BASE_URL + 'worlds/lift/'

export function sound() {
  audio.room({ seconds: 0.34, damp: 0.62, pre: 0.002, early: 0.8, level: 0.55 })
  const car = gain(1)
  const carTone = filter('lowpass', 18000, 0.4, audio.buses.world.input)
  car.connect(carTone)
  // a one-shot that is not here yet is not played at all, so fetch them before the doors open
  void audio.load('lift-door-03', VOICE + 'laugh.m4a', VOICE + 'throat.m4a', 'crowd-ohh-02', ...Object.keys(samples).filter((n) => /^(button-press|fabric-rub|power-down)-/.test(n))).catch(() => {})
  const send = (n: AudioNode, k: number) => { const g = gain(k, audio.wet); n.connect(g); return g }

  // ---------- the machine: far above, felt through the floor ----------
  const deep = gain(0, car)
  noise('brown', filter('lowpass', 85, 0.9, deep))
  const mains = gain(0, car)
  const mf = filter('lowpass', 420, 0.8, mains)
  const partials = [49, 98.3, 147.2, 196.7].map((f, i) => osc(i ? 'sine' : 'triangle', f, gain([0.5, 0.34, 0.16, 0.1][i], mf)))
  const whine = gain(0, car)
  const wf = filter('bandpass', 420, 9, whine), wf2 = filter('bandpass', 1180, 14, gain(0.35, whine))
  noise('pink', wf); noise('pink', wf2)
  const gear = osc('triangle', 210, gain(0.05, whine))
  // air going past the car
  const air = gain(0, car)
  const af = filter('bandpass', 600, 0.6, air)
  noise('pink', af)
  // the fan, which has been about to stop since the inspection
  const fan = gain(0.05, car)
  const ff = filter('lowpass', 900, 0.5, fan)
  noise('pink', ff)
  const wobble = osc('sine', 7.3, gain(0.009, fan.gain))
  void wobble
  // a real one, underneath ours: it has the building in it
  const real = gain(0, car)
  const realTone = filter('lowpass', 900, 0.5, real)
  recorded('lift-hum', realTone)
  // the tubes
  const tubes = gain(0, placed({ x: 0.6, y: 2.3, z: 0.4 }, car, 0.5))
  const tf = filter('highpass', 180, 0.7, tubes)
  osc('sawtooth', 100, gain(0.5, filter('bandpass', 1500, 1.6, tf)))
  osc('sine', 200, gain(0.08, tf))
  // rope: two old things rubbing
  const creak = audio.friction({ tone: [170, 620], grain: 0.13, density: [5, 26], gain: 0, q: 6, kind: 'pink', bus: 'world', room: 0.3 })
  // doors
  const door = gain(0, car)
  const df = filter('bandpass', 260, 0.9, door)
  noise('brown', df, 1.6)
  const doorWhir = gain(0, door)
  const dw = filter('bandpass', 760, 7, doorWhir)
  noise('pink', dw)

  // ---------- what is on the other side ----------
  const outside = gain(0, audio.buses.world.input)
  const veil = filter('lowpass', 300, 0.5, outside)
  const wetOut = send(outside, 0.25)
  void wetOut
  const beds: Partial<Record<Place, GainNode>> = {}
  const bed = (p: Place) => (beds[p] ??= gain(0, veil))
  { const g = bed('office'); noise('pink', filter('lowpass', 520, 0.4, gain(0.25, g))); recorded('talk-through-wall', gain(0.5, g)) }
  { const g = bed('corridor'); noise('pink', filter('lowpass', 380, 0.4, gain(0.2, g))) }
  { const g = bed('lobby'); noise('brown', filter('lowpass', 260, 0.4, gain(0.6, g))); noise('pink', filter('bandpass', 900, 0.4, gain(0.05, g))) }
  { const g = bed('carpark'); noise('brown', filter('lowpass', 140, 0.6, gain(0.8, g))) }
  { const g = bed('works'); noise('pink', filter('bandpass', 340, 0.5, gain(0.12, g))) }
  { // waves: slow swells of the same noise, never in step
    const g = bed('beach')
    for (const [f, w, k] of [[480, 0.093, 0.9], [1500, 0.071, 0.42], [3400, 0.119, 0.16]]) {
      const s = gain(k * 0.55, g)
      noise('pink', filter('bandpass', f, 0.5, s))
      osc('sine', w, gain(k * 0.4, s.gain))
    }
  }
  const party = bed('party')
  recorded('party-house', gain(0.5, party))
  let beat = 0, beatAt = 0

  let drip = 0, joint = 0, buzzAt = 0
  let ducked = 0, held = false
  const leak = new Map<string, { p: PannerNode; g: GainNode; n: number; at: number; seed: number }>()

  const api = {
    /** every frame, from the same numbers as the picture */
    update(dt: number, h: Hum) {
      if (!audio.live) return
      const s = clamp(Math.abs(h.motor) / 1.9), v = clamp(Math.abs(h.v) / 1.9)
      const stalled = h.stalled > 0
      const calm = 1 - ducked * 0.75
      to(deep.gain, (0.1 + s * 0.75 + Math.min(0.5, Math.abs(h.a) * 0.22)) * (stalled ? 0.12 : 1) * calm)
      to(mains.gain, (stalled ? 0 : 0.012 + s * 0.095) * calm, stalled ? 0.12 : 0.05)
      partials.forEach((o, i) => to(o.frequency, [49, 98.3, 147.2, 196.7][i] * (0.82 + s * 0.18)))
      to(whine.gain, s * 0.22 * calm)
      to(wf.frequency, 190 + 330 * s); to(wf2.frequency, 520 + 860 * s); to(gear.frequency, 70 + 190 * s)
      to(real.gain, (stalled ? 0.02 : 0.35 + s * 0.65) * calm, stalled ? 0.15 : 0.1); to(realTone.frequency, 500 + 2600 * s)
      to(air.gain, v * v * 0.09 * calm); to(af.frequency, 320 + 520 * v)
      to(fan.gain, (stalled ? 0 : 0.055) * (0.4 + 0.6 * calm), stalled ? 0.5 : 0.2)
      to(tubes.gain, (h.lamps > 0.08 ? 0.018 : 0) * calm, 0.02)
      creak.set(clamp(Math.abs(h.a) * 0.34 + (stalled ? 0.05 : 0)), clamp(Math.abs(h.a) * 0.5)); creak.gain(0.16)
      const dv = Math.abs(h.doorSpeed)
      to(door.gain, clamp(dv * 1.1) * 0.55, 0.03); to(df.frequency, 170 + dv * 260); to(doorWhir.gain, clamp(dv) * 0.5); to(dw.frequency, 480 + dv * 520)
      // rail joints go by at the speed they go by
      joint += Math.abs(h.v) * dt
      if (joint > 2.4) { joint -= 2.4; const p = placed({ x: Math.random() < 0.5 ? -1.2 : 1.2, y: 0.4, z: 0.9 }, car, 0.8); puff(p, { f: 210, q: 2, g: 0.055 * v, d: 0.07, kind: 'brown' }); puff(p, { f: 1300, q: 3, g: 0.01 * v, d: 0.02 }) }
      to(carTone.frequency, h.inside ? 18000 - ducked * 17300 : 380 + h.open * 9000, 0.06)

      // through the doors, and a little through the shaft
      for (const k in beds) {
        const here = k === h.place ? 1 : 0
        const near = k === 'party' ? 0.5 * Math.exp(-(((h.y - 7 * STOREY) / 4.4) ** 2)) : 0
        to(beds[k as Place]!.gain, Math.max(here * (h.inside ? h.open : 1), near) * (k === 'party' ? 0.6 : 0.85), 0.08)
      }
      to(outside.gain, h.inside ? 0.25 + h.open * 0.75 : 0.9, 0.05)
      to(veil.frequency, h.inside ? 130 * (120 ** Math.pow(h.open, 0.75)) : 15000, 0.05)
      const t = ctx.currentTime
      if (beatAt < t) beatAt = t + 0.05
      while (beatAt < t + 0.12) {
        const at = beatAt - t
        const near = party.gain.value > 0.003
        if (near) {
          const n = beat % 32
          if (n % 4 === 0) { tone(party, 118, 0.85, 0.2, at, 0.002, 'sine', 0.38); puff(party, { f: 2400, g: 0.12, d: 0.012, at, kind: 'white' }) }
          if (n % 4 === 2) puff(party, { f: 8200, q: 0.6, g: 0.16, d: 0.05, at, kind: 'white', type: 'highpass' })
          if (n % 8 === 4) { puff(party, { f: 1700, q: 0.7, g: 0.3, d: 0.13, at, kind: 'white' }) }
          const bass = [43.6, 43.6, 0, 43.6, 0, 51.9, 0, 43.6, 58.3, 58.3, 0, 58.3, 0, 65.4, 0, 51.9][n % 16]
          if (bass) tone(party, bass * 2, 0.26, 0.17, at, 0.006, 'triangle')
          if (n === 0 || n === 11 || n === 22) for (const f of n === 22 ? [311, 392, 466] : [349, 415, 523]) tone(party, f, 0.045, 0.34, at, 0.01, 'sawtooth')
          if (Math.random() < 0.09) puff(party, { f: r(420, 900), q: 4, g: 0.12, a: 0.06, d: 0.2, at, to: r(400, 1100) })
        }
        beat++
        beatAt += 0.125
      }
      if (h.place === 'carpark' && h.open > 0.3 && t > drip) { drip = t + r(0.9, 2.8); const p = placed({ x: r(-3, 3), y: 0, z: r(-9, -3) }, outside, 2); tone(p, r(900, 1500), 0.12, 0.07, 0, 0.001, 'sine', 1.5); send(p, 0.8) }
      ducked = held ? Math.min(1, ducked + dt * 7) : Math.max(0, ducked - dt * 1.5)
    },

    /** Two strangers' eyes have met: everything else steps back. */
    meet(warm: boolean) {
      held = true
      if (warm) return
      const out = gain(0.8, audio.buses.foley.input)
      tone(out, 54, 0.34, 0.17, 0, 0.012, 'sine', 0.72)
      tone(out, 47, 0.2, 0.2, 0.17, 0.014, 'sine', 0.75)
      // the breath you did not mean to take
      puff(out, { f: 1500, q: 0.7, g: 0.02, a: 0.11, d: 0.09, to: 2300 })
    },
    part() { held = false; this.cloth({ x: 0, y: 1.3, z: 0.9 }, 0.35) },

    ding(up: boolean, at: { x: number; y: number; z: number }) {
      const p = placed(at, audio.buses.foley.input, 1.1)
      send(p, 0.35)
      const strike = (f: number, d: number, g: number) => {
        for (const [m, k, l] of [[1, 1, 1.5], [2.756, 0.34, 0.6], [5.404, 0.1, 0.2], [1.003, 0.4, 1.7]]) tone(p, f * m, g * k, l, d, 0.0015)
        puff(p, { f: 3800, q: 1.4, g: g * 0.35, d: 0.012, at: d, kind: 'white' })
      }
      strike(up ? 1046 : 932, 0, 0.12)
      if (!up) strike(740, 0.34, 0.1)
    },
    doorsMeet(hard: number) {
      const p = placed({ x: 0, y: 1.1, z: -0.05 }, audio.buses.foley.input, 0.9)
      send(p, 0.3)
      puff(p, { f: 120, q: 1.1, g: 0.8 * hard, d: 0.12, kind: 'brown', type: 'lowpass' })
      puff(p, { f: 420, q: 2.4, g: 0.22 * hard, d: 0.05 }); puff(p, { f: 1900, q: 1.5, g: 0.05 * hard, d: 0.02, at: 0.012 })
    },
    doorsStart() { audio.play('lift-door-03', { at: { x: 0, y: 1.4, z: -0.1 }, near: 0.9, gain: 0.3, room: 0.2, spread: 0.03 }); const p = placed({ x: 0.3, y: 2.2, z: -0.1 }, audio.buses.foley.input, 0.9); puff(p, { f: 900, q: 4, g: 0.11, d: 0.03 }); puff(p, { f: 240, q: 1.5, g: 0.28, d: 0.07, at: 0.03, kind: 'brown' }) },
    brake(hard: number) {
      const p = placed({ x: 0, y: 3.2, z: 0.9 }, audio.buses.world.input, 1.6)
      send(p, 0.6)
      puff(p, { f: 95, q: 0.8, g: 1.3 * hard, d: 0.2, kind: 'brown', type: 'lowpass' }); puff(p, { f: 520, q: 3, g: 0.16 * hard, d: 0.06, at: 0.01 })
      if (hard > 0.9) { audio.pick('power-down', { at: { x: 0.4, y: 2.4, z: 0.6 }, gain: 0.32, room: 0.3, bus: 'world' }); for (let i = 0; i < 5; i++) puff(p, { f: r(700, 1700), q: 7, g: 0.1, d: r(0.04, 0.12), at: 0.02 + i * r(0.03, 0.06) }); tone(p, 61, 0.35, 0.7, 0.02, 0.004, 'triangle', 0.9) }
    },
    click(at: { x: number; y: number; z: number }, up = false) {
      const p = placed(at, audio.buses.foley.input, 0.5)
      if (!up) audio.pick('button-press', { at, near: 0.5, gain: 0.9, room: 0.1 })
      puff(p, { f: up ? 3100 : 2300, q: 2.2, g: up ? 0.12 : 0.2, d: 0.014, kind: 'white' }); puff(p, { f: up ? 900 : 560, q: 2.6, g: up ? 0.1 : 0.26, d: 0.028, at: 0.002 })
      if (!up) tone(p, 1240, 0.02, 0.07, 0.02)
    },
    relay() { const p = placed({ x: 0.6, y: 2.32, z: 0.3 }, audio.buses.foley.input, 0.5); puff(p, { f: r(2600, 4200), q: 5, g: 0.028, d: 0.012, kind: 'white' }) },
    step(at: Vector3, hard: number, hall: boolean) {
      if (audio.has(hall ? 'step-tile' : 'step-carpet')) { audio.pick(hall ? 'step-tile' : 'step-carpet', { at, gain: 0.5 * hard, room: 0.15 }); return }
      const p = placed({ x: at.x, y: 0.05, z: at.z }, audio.buses.foley.input, 0.9)
      puff(p, { f: r(95, 135), q: 1, g: 0.42 * hard, d: 0.075, kind: 'brown', type: 'lowpass' })
      puff(p, { f: r(420, 700), q: 0.8, g: 0.07 * hard, a: 0.006, d: 0.06, at: 0.008 })
      puff(p, { f: r(300, 520), q: 0.8, g: 0.04 * hard, a: 0.012, d: 0.05, at: 0.085 })
    },
    cloth(at: { x: number; y: number; z: number }, k: number) {
      const p = placed(at, audio.buses.foley.input, 0.6)
      if (k > 0.3) audio.pick('fabric-rub', { at, near: 0.6, gain: 0.2 * k, rate: 1.2, fade: 0.12, spread: 0.12 })
      for (let i = 0; i < 3; i++) puff(p, { f: r(1100, 3200), q: 0.7, g: r(0.02, 0.055) * k, a: r(0.03, 0.09), d: r(0.08, 0.2), at: i * r(0.04, 0.1), to: r(900, 2200) })
    },
    paper(at: { x: number; y: number; z: number }) { const p = placed(at, audio.buses.foley.input, 0.6); for (let i = 0; i < 4; i++) puff(p, { f: r(2600, 6000), q: 0.8, g: 0.03, d: 0.03, at: i * r(0.01, 0.05), kind: 'white' }) },

    throat(at: { x: number; y: number; z: number }, deepness: number) { audio.play(VOICE + 'throat.m4a', { at, near: 0.9, gain: 0.75, room: 0.3, bus: 'voice', rate: deepness > 0.5 ? 1 : 1.24, spread: 0.05 }) },
    /** It starts in the nose. `all` is somebody joining in, who has missed the beginning. */
    laugh(at: { x: number; y: number; z: number }, deepness: number, all = false) {
      if (!all) { const p = placed(at, audio.buses.voice.input, 0.8); send(p, 0.35); puff(p, { f: 1300, q: 1.2, g: 0.12, a: 0.012, d: 0.14 }); puff(p, { f: 2500, q: 1, g: 0.045, a: 0.02, d: 0.1 }) }
      audio.play(VOICE + 'laugh.m4a', { at, near: 0.9, gain: all ? 0.55 : 0.75, room: 0.35, bus: 'voice', rate: (deepness > 0.5 ? 1 : 1.25) * (all ? 1.06 : 0.98), spread: 0.04, delay: all ? r(0, 0.35) : 0.3, offset: all ? 0.18 : 0 })
    },
    /** The one thing that happens on a floor while you stand on it. `n` counts the moments of it. */
    happen(place: Place, n: number) {
      if (!audio.live) return
      const on = (x: number, y: number, z: number, room: number, near = 1.6) => { const o = placed({ x, y, z }, audio.buses.world.input, near); send(o, room); return o }
      const clunk = (o: AudioNode, k: number) => { puff(o, { f: 1700, q: 3, g: 0.34 * k, d: 0.016, kind: 'white' }); puff(o, { f: 260, q: 1.6, g: 0.5 * k, d: 0.06, at: 0.004, kind: 'brown' }) }
      if (place === 'corridor') {
        // shoes on carpet, the other side of a door
        if (n === 0) { const o = filter('lowpass', 620, 0.6, on(-0.4, 0.3, -4.6, 0.3)); for (let i = 0; i < 4; i++) { puff(o, { f: r(100, 140), q: 1, g: 0.8, d: 0.09, at: 0.15 + i * 0.46, kind: 'brown', type: 'lowpass' }); puff(o, { f: 480, q: 0.8, g: 0.12, d: 0.07, at: 0.16 + i * 0.46 }) } } else clunk(on(-0.6, 1.2, -4.4, 0.4), 0.7)
      } else if (place === 'office') {
        if (n < 3) clunk(on(0, 2.6, [-6.9, -4.5, -2.1][n], 0.7), 0.9)
        else { const o = on(0, 2.6, -4, 0.7); clunk(o, 1.1); for (let i = 0; i < 6; i++) puff(o, { f: r(2200, 5200), q: 7, g: 0.12, d: 0.02, at: 0.05 + i * r(0.03, 0.05), kind: 'white' }) }
      } else if (place === 'lobby') {
        const o = placed({ x: -6, y: 0.6, z: -7.5 }, audio.buses.world.input, 2.4), t = ctx.currentTime, f = filter('lowpass', 240, 0.5, o), g = gain(0, f), q = noise('pink', g), low = noise('brown', gain(0.7, g))
        send(o, 0.3)
        o.positionX.setValueAtTime(-7, t); o.positionX.linearRampToValueAtTime(7, t + 3.5)
        g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(1.5, t + 1.7); g.gain.linearRampToValueAtTime(0, t + 3.8)
        f.frequency.setValueAtTime(240, t); f.frequency.linearRampToValueAtTime(950, t + 1.7); f.frequency.linearRampToValueAtTime(200, t + 3.8)
        q.stop(t + 4); low.stop(t + 4)
      } else if (place === 'carpark') {
        const o = on(0.6, 2.5, -8, 1, 2.6)
        if (n < 3) { for (let i = 0; i < 3 + n; i++) puff(o, { f: r(2400, 4200), q: 9, g: 0.3, d: 0.03, at: i * r(0.02, 0.05), kind: 'white' }); tone(o, 2100, 0.03, 0.16) }
        if (n === 2) { tone(o, 100, 0.09, 3.5, 0.1, 0.2, 'sawtooth'); tone(o, 200, 0.05, 3.4, 0.1, 0.2) }
        if (n === 3) clunk(o, 1.2)
      } else if (place === 'works') {
        const o = on(0.4, 1.2, -4.2, 0.5)
        puff(o, { f: 220, q: 0.6, g: 1.1, a: 0.9, d: 2.6, to: 420, kind: 'brown' }); puff(o, { f: 700, q: 0.8, g: 0.24, a: 0.8, d: 2.2, to: 380 })
        for (let i = 0; i < 26; i++) { const k = i / 26; puff(o, { f: r(1800, 5600), q: 1.2, g: r(0.03, 0.12) * Math.sin(k * Math.PI), a: 0.008, d: r(0.02, 0.07), at: 0.35 + k * 2.6 + r(0, 0.08), kind: 'white' }) }
        for (let i = 0; i < 4; i++) tone(on(0.2, 2.8, -4.9, 0.4), r(1500, 1900), 0.018, 0.12, 0.9 + i * 0.98)
      } else if (place === 'party') audio.play('crowd-ohh-02', { at: { x: 0.6, y: 1.5, z: -3.2 }, near: 1.4, gain: 0.3, room: 0.3, bus: 'voice' })
      else if (place === 'beach') {
        const o = on(0, 0.1, -6, 0.15, 3)
        puff(o, { f: 380, q: 0.5, g: 1, a: 2.2, d: 2.6, to: 1100 }); puff(o, { f: 2600, q: 0.4, g: 0.3, a: 3.4, d: 5.5, to: 5200, kind: 'white' })
        for (let i = 0; i < 30; i++) puff(o, { f: r(3000, 8000), q: 2, g: r(0.01, 0.04), d: 0.02, at: 4.6 + (i / 30) ** 0.7 * 4, kind: 'white' })
      }
    },
    buzz(at: { x: number; y: number; z: number }) {
      const t = ctx.currentTime
      if (t < buzzAt) return
      buzzAt = t + 9
      const p = placed(at, audio.buses.foley.input, 0.5)
      for (const d of [0, 0.55]) { tone(p, 152, 0.05, 0.34, d, 0.02, 'sawtooth'); puff(p, { f: 300, q: 2, g: 0.05, a: 0.02, d: 0.34, at: d }) }
    },
    /** A stranger's music, minus everything that made it music. */
    leak(id: string, at: { x: number; y: number; z: number } | null, bars: number) {
      let l = leak.get(id)
      if (!at) { if (l) { to(l.g.gain, 0, 0.2); leak.delete(id) } return }
      if (!audio.live) return
      if (!l) { const p = placed(at, car, 0.42), g = gain(0.5, p); leak.set(id, (l = { p, g, n: 0, at: ctx.currentTime + 0.1, seed: bars })) }
      move(l.p, at)
      const t = ctx.currentTime
      if (l.at < t) l.at = t + 0.03
      while (l.at < t + 0.12) {
        const n = l.n++ % 32, d = l.at - t
        if (n % 2 === 0) puff(l.g, { f: 7600, q: 0.9, g: n % 4 === 0 ? 0.05 : 0.085, d: n % 8 === 6 ? 0.09 : 0.022, at: d, kind: 'white' })
        if (n % 8 === 4) puff(l.g, { f: 3300, q: 0.8, g: 0.12, d: 0.055, at: d, kind: 'white' })
        if (n % 8 === 0 || n === 11) puff(l.g, { f: 1500, q: 2.5, g: 0.05, d: 0.016, at: d })
        const f = [1318, 0, 1174, 1318, 0, 0, 1568, 0, 1174, 0, 1046, 0, 1174, 0, 0, 880][(n + (n > 15 ? l.seed % 5 : 0)) % 16]
        if (f && n % 3 !== 2) tone(l.g, f * 2, 0.007, 0.09, d, 0.004, 'square')
        l.at += 0.117
      }
    },
  }
  return api
}
export type Sound = ReturnType<typeof sound>
