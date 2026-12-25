import * as THREE from 'three/webgpu'
import { audio, type Voice } from '@core/audio'
import { clamp, damp, smooth } from '@core/feel'
import type { Stage } from '@core/stage'
import { U } from './mood'
import { P } from './place'

const TAU = Math.PI * 2
const rate = audio.ctx.sampleRate
const rnd = Math.random

type Hit = (put: (i: number, v: number) => void, size: number) => void

/**
 * Seconds of rain made the way rain is: one impact at a time, thousands of them, folded so that the loop has no seam.
 * The impacts come from a bag of a hundred and twenty, each worked out once: nobody can tell two drops apart.
 */
function shower(seconds: number, perSecond: number, hit: Hit, tone?: { low?: number; high?: number }) {
  const n = Math.floor(seconds * rate)
  const b = audio.ctx.createBuffer(2, n, rate)
  const L = b.getChannelData(0), R = b.getChannelData(1)
  const bag: Float32Array[] = []
  const scratch = new Float32Array(rate >> 1)
  for (let k = 0; k < 120; k++) {
    let end = 0
    scratch.fill(0)
    // a few big drops, very many small ones
    hit((i, v) => { if (i < scratch.length) { scratch[i] += v; if (i > end) end = i } }, Math.pow((k + rnd()) / 120, 3.2))
    bag.push(scratch.slice(0, end + 1))
  }
  const count = Math.floor(seconds * perSecond)
  for (let e = 0; e < count; e++) {
    const g = bag[(rnd() * 120) | 0], pan = (rnd() * Math.PI) / 2, k = 0.75 + rnd() * 0.5
    const l = Math.cos(pan) * k, r = Math.sin(pan) * k
    let i = (rnd() * n) | 0, j = (i + Math.floor((rnd() - 0.5) * 26) + n) % n
    for (let q = 0; q < g.length; q++) { L[i] += g[q] * l; R[j] += g[q] * r; if (++i === n) i = 0; if (++j === n) j = 0 }
  }
  for (const d of [L, R]) {
    if (tone?.low) { let y = 0; const k = 1 - Math.exp((-TAU * tone.low) / rate); for (let p = 0; p < 2; p++) for (let i = 0; i < n; i++) { y += (d[i] - y) * k; if (p) d[i] = y } }
    if (tone?.high) { let y = 0; const k = 1 - Math.exp((-TAU * tone.high) / rate); for (let p = 0; p < 2; p++) for (let i = 0; i < n; i++) { y += (d[i] - y) * k; if (p) d[i] -= y } }
  }
  level(b, 0.12)
  return b
}

function level(b: AudioBuffer, rms: number) {
  let s = 0
  const d = b.getChannelData(0)
  for (let i = 0; i < d.length; i += 3) s += d[i] * d[i]
  const k = rms / Math.sqrt(s / (d.length / 3) + 1e-12)
  for (let c = 0; c < b.numberOfChannels; c++) { const x = b.getChannelData(c); for (let i = 0; i < x.length; i++) x[i] = Math.tanh(x[i] * k * 1.1) / 1.1 }
}

/** A drop on tight wet cloth: a small drum with a soft skin. */
const onCanvas = (put: (i: number, v: number) => void, size: number) => {
  const f = (150 + rnd() * 330) * (1 - size * 0.35), f2 = f * (1.55 + rnd() * 0.2), n = Math.floor(rate * (0.014 + size * 0.035)), a = 0.05 + size
  const ph = rnd() * TAU
  let lp = 0
  for (let i = 0; i < n; i++) {
    const t = i / rate, k = i / n
    lp += ((rnd() * 2 - 1) - lp) * 0.32
    const env = Math.min(1, i / 9) * Math.pow(1 - k, 2.6)
    put(i, a * env * (Math.sin(TAU * f * t * (1 - k * 0.12) + ph) * 0.75 + Math.sin(TAU * f2 * t) * 0.35 * (1 - k) + lp * 1.5 * Math.exp(-t * 420)))
  }
}
/** A drop on standing water: a tick, then sometimes the bubble it pulled under, ringing. */
const onRoad = (put: (i: number, v: number) => void, size: number) => {
  const a = 0.06 + size
  const n = 40 + Math.floor(rnd() * 70)
  let y = 0
  for (let i = 0; i < n; i++) { const w = rnd() * 2 - 1; y += (w - y) * 0.6; put(i, (w - y * 0.7) * a * Math.pow(1 - i / n, 2) * 0.8) }
  if (rnd() < 0.42) {
    const f = 1700 + Math.pow(rnd(), 1.6) * 6800 * (1 - size * 0.6), wait = Math.floor(rate * (0.004 + rnd() * 0.012)), m = Math.floor(rate * (0.004 + 14 / f))
    for (let i = 0; i < m; i++) { const t = i / rate; put(wait + i, a * 0.5 * Math.sin(TAU * f * t * (1 + (i / m) * 0.09)) * Math.min(1, i / 6) * Math.exp((-i / m) * 4.6)) }
  }
}
/** Streams breaking on stone a metre away: lower, wetter, closer together. */
const offEdge = (put: (i: number, v: number) => void, size: number) => {
  const a = 0.08 + size
  const n = Math.floor(rate * (0.003 + rnd() * 0.009))
  let y = 0
  for (let i = 0; i < n; i++) { y += ((rnd() * 2 - 1) - y) * 0.36; put(i, y * a * Math.pow(1 - i / n, 1.7) * 2) }
  if (rnd() < 0.7) {
    const f = 480 + Math.pow(rnd(), 2) * 3300, wait = Math.floor(rate * rnd() * 0.016), m = Math.floor(rate * (0.006 + 11 / f))
    for (let i = 0; i < m; i++) { const t = i / rate; put(wait + i, a * 0.62 * Math.sin(TAU * f * t * (1 + (i / m) * 0.16)) * Math.min(1, i / 10) * Math.exp((-i / m) * 4.2)) }
  }
}
/** Water on skin: no ring in it at all, only the smack and the hiss of it running off. */
const onSkin = (put: (i: number, v: number) => void, size: number) => {
  const a = 0.07 + size, n = Math.floor(rate * (0.002 + rnd() * 0.012 + size * 0.008))
  let y = 0, z = 0
  const k = 0.12 + rnd() * 0.4
  for (let i = 0; i < n; i++) { y += ((rnd() * 2 - 1) - y) * k; z += (y - z) * 0.03; put(i, (y - z) * a * Math.min(1, i / 5) * Math.pow(1 - i / n, 1.5) * 2.4) }
}

const single = (seconds: number, hit: (put: (i: number, v: number) => void) => void, rms = 0) => {
  const b = audio.ctx.createBuffer(1, Math.floor(seconds * rate), rate), d = b.getChannelData(0)
  hit((i, v) => { if (i >= 0 && i < d.length) d[i] += v })
  let peak = 0
  for (const v of d) peak = Math.max(peak, Math.abs(v))
  for (let i = 0; i < d.length; i++) d[i] *= (rms || 0.8) / (peak || 1)
  return b
}

/** Far off, thunder is one crack heard down many roads: each arrives later, longer and with less of its top left. */
function thunder(distance: number) {
  const seconds = 7 + distance * 1.1
  const n = Math.floor(seconds * rate)
  const b = audio.ctx.createBuffer(2, n, rate)
  for (let c = 0; c < 2; c++) {
    const d = b.getChannelData(c)
    let br = 0, l1 = 0, l2 = 0
    const claps = Array.from({ length: 9 }, () => ({ at: Math.pow(rnd(), 1.4) * seconds * 0.62, a: 0.3 + rnd() * 0.7, w: 0.12 + rnd() * 0.9 }))
    claps[0].at = 0.15; claps[0].a = 0.75
    let e = 0, k = 0
    for (let i = 0; i < n; i++) {
      // the shape changes slowly, so it is worked out a few hundred times a second and not forty eight thousand
      if (i % 128 === 0) {
        const t = i / rate
        e = 0
        for (const q of claps) { const x = (t - q.at) / q.w; if (x > 0 && x < 14) e += q.a * x * Math.exp(1 - x * 1.25) }
        e *= Math.exp(-t / (seconds * 0.36)) * Math.min(1, (seconds - t) / 1.5)
        k = 1 - Math.exp((-TAU * ((200 / (1 + distance * 0.45)) * (0.5 + Math.exp(-t * 0.7)) + 34)) / rate)
      }
      br = (br + 0.03 * (rnd() * 2 - 1)) / 1.012
      l1 += (br * e - l1) * k; l2 += (l1 - l2) * k
      d[i] = l2
    }
  }
  level(b, 0.1)
  return b
}

/** Recorded places, laid under the rain that is worked out. */
const BEDS = ['rain-pavement', 'street-balcony', 'night-crickets', 'thunder-distant']

export function sound(st: Stage) {
  const S = 7
  /** Each of these is a few milliseconds of arithmetic. One is done per frame behind the title. */
  const jobs = {
    canvas: () => shower(S, 420, onCanvas, { low: 2400, high: 60 }), canvasThin: () => shower(9, 26, onCanvas, { low: 2600, high: 60 }),
    road: () => shower(S, 2600, onRoad, { high: 500 }), roadThin: () => shower(9, 90, onRoad, { high: 500 }),
    edge: () => shower(S, 1100, offEdge, { low: 7500, high: 170 }), edgeThin: () => shower(8, 34, offEdge, { low: 7500, high: 170 }),
    skin: () => shower(5, 900, onSkin, { low: 5200, high: 130 }),
    splats: () => Array.from({ length: 5 }, () => single(0.42, (put) => {
      // a palmful of water meeting a hand: a flat front, then rags of it
      let y = 0, z = 0; const n = Math.floor(rate * 0.055)
      for (let i = 0; i < n; i++) { y += ((rnd() * 2 - 1) - y) * 0.5; z += (y - z) * 0.05; put(i, (y - z) * Math.min(1, i / 22) * Math.pow(1 - i / n, 2.2) * 1.3) }
      for (let k = 0; k < 60; k++) { const at = Math.floor(rate * (0.012 + Math.pow(rnd(), 1.8) * 0.33)); onSkin((i, v) => put(at + i, v * 0.32 * (1 - at / rate / 0.42)), Math.pow(rnd(), 3)) }
    })),
    dumps: () => Array.from({ length: 3 }, () => single(1.7, (put) => {
      // the belly of the canvas letting go: air, a sheet of water, stone
      let y = 0, z = 0; const n = Math.floor(rate * 1.6)
      for (let i = 0; i < n; i++) {
        const t = i / rate
        const e = 0.25 * Math.exp(-Math.pow((t - 0.1) / 0.09, 2)) + 1.0 * (t > 0.24 ? Math.exp(-(t - 0.24) * 7) * Math.min(1, (t - 0.24) * 90) : 0) + 0.35 * (t > 0.3 ? Math.exp(-(t - 0.3) * 2.6) : 0)
        y += ((rnd() * 2 - 1) - y) * (0.62 - Math.min(0.42, t * 0.5)); z += (y - z) * 0.025
        put(i, (y - z) * e)
      }
      for (let i = 0; i < rate * 0.2; i++) { const t = i / rate; put(Math.floor(rate * 0.245) + i, Math.sin(TAU * 82 * t * (1 - t)) * Math.exp(-t * 26) * 0.9) }
      for (let k = 0; k < 240; k++) { const at = Math.floor(rate * (0.26 + Math.pow(rnd(), 1.6) * 1.2)); offEdge((i, v) => put(at + i, v * 0.3 * (1.6 - at / rate)), Math.pow(rnd(), 3)) }
    })),
    slaps: () => Array.from({ length: 3 }, () => single(0.4, (put) => {
      // wet cloth snapping flat
      let y = 0; const f = 92 + rnd() * 26
      for (let i = 0; i < rate * 0.36; i++) { const t = i / rate; y += ((rnd() * 2 - 1) - y) * 0.2; put(i, y * Math.exp(-t * 48) * 1.6 * Math.min(1, i / 30) + Math.sin(TAU * f * t * (1 - t * 0.6)) * Math.exp(-t * 15) * 0.8 * Math.min(1, i / 120)) }
    })),
    steps: () => Array.from({ length: 5 }, () => single(0.26, (put) => { let y = 0, z = 0; for (let i = 0; i < rate * 0.22; i++) { const t = i / rate; y += ((rnd() * 2 - 1) - y) * 0.34; z += (y - z) * 0.03; put(i, (y - z) * (Math.exp(-t * 60) + 0.35 * Math.exp(-Math.pow((t - 0.07) / 0.03, 2))) * Math.min(1, i / 40)) } })),
    taps: () => Array.from({ length: 6 }, () => single(0.12, (put) => onCanvas(put, 0.5 + rnd() * 0.5), 0.7)),
    near: () => thunder(2), mid: () => thunder(6), away: () => thunder(9),
  }
  type Made = { [K in keyof typeof jobs]: ReturnType<(typeof jobs)[K]> }
  const parts: Partial<Record<keyof Made, unknown>> = {}
  const todo = Object.keys(jobs) as (keyof Made)[]
  let made: Made | null = null
  /** Does one job. True when there is nothing left to do. */
  const work = () => { const k = todo.shift(); if (k) parts[k] = jobs[k](); if (!todo.length) made = parts as Made; return !todo.length }

  let v: Record<'wind' | 'canvas' | 'canvasThin' | 'road' | 'roadThin' | 'edge' | 'edgeThin' | 'skin' | 'far' | 'hush' | 'hum' | 'gutter' | 'tyres' | 'engine' | 'paving' | 'city' | 'insects' | 'storm', Voice> | null = null
  const g = { load: 0, edge: 0, back: 1 }
  const under = { x: 0, y: P.edgeY + 0.3, z: -0.1 }
  let gustFor = 9, gustOf = 0, tapped = -1
  let flashAt = -1, flashLeft = 0, neck = 38, barks = 9
  const one = (list: AudioBuffer[], o: Parameters<typeof audio.playBuffer>[1]) => audio.playBuffer(list[Math.floor(rnd() * list.length)], { ...o, rate: (o?.rate ?? 1) * (0.92 + rnd() * 0.16) })

  const self = {
    /** Heavy arithmetic, so it happens behind the title, a little at a time. */
    prepare() { void audio.load(...BEDS); const stop = st.tick(() => { if (!made && !work()) return; stop() }) },
    start() {
      while (!made) work()
      const loop = (b: AudioBuffer, o: object = {}) => audio.playBuffer(b, { loop: true, gain: 0, bus: 'world', ...o })
      audio.room({ seconds: 1.15, damp: 0.62, level: 0.24, early: 0.35 })
      v = {
        canvas: loop(made.canvas, { at: under, near: 1.2, room: 0.02 }), canvasThin: loop(made.canvasThin, { at: under, near: 1.2, room: 0.03 }),
        road: loop(made.road, { at: { x: 0, y: 0.3, z: -3.6 }, near: 3.6, room: 0.12 }), roadThin: loop(made.roadThin, { at: { x: -0.6, y: 0.2, z: -2.6 }, near: 2.6, room: 0.12 }),
        edge: loop(made.edge, { at: { x: 0, y: 0.25, z: -0.75 }, near: 1.8, room: 0.05 }), edgeThin: loop(made.edgeThin, { at: { x: 0.2, y: 0.25, z: -0.75 }, near: 1.8, room: 0.05 }),
        skin: loop(made.skin, { bus: 'foley', at: { x: 0.2, y: 1.3, z: -0.4 }, near: 0.9 }),
        far: audio.hiss({ kind: 'pink', bus: 'world', lowpass: 900, highpass: 90, room: 0.2 }), hush: audio.hiss({ kind: 'brown', bus: 'world', lowpass: 260, room: 0.1 }),
        hum: audio.hiss({ kind: 'brown', bus: 'world', lowpass: 130, highpass: 80, at: { x: -8, y: 1, z: -8.5 }, near: 5 }),
        gutter: loop(made.edgeThin, { at: { x: P.laneL + 0.1, y: 0.2, z: P.farZ + 0.3 }, near: 3.2, room: 0.4, lowpass: 3800, rate: 0.8 }),
        paving: audio.play('rain-pavement', { gain: 0, bus: 'world', room: 0.05 }), city: audio.play('street-balcony', { gain: 0, bus: 'world', lowpass: 1400 }),
        insects: audio.play('night-crickets', { gain: 0, bus: 'world', at: { x: 6, y: 1, z: -14 }, near: 9 }), storm: audio.play('thunder-distant', { gain: 0, bus: 'world', room: 0.2 }),
        wind: audio.hiss({ kind: 'pink', bus: 'world', lowpass: 420, highpass: 140, at: { x: 0, y: 1.6, z: -2 }, near: 2.5, room: 0.12 }),
        tyres: audio.hiss({ kind: 'white', bus: 'world', at: { x: 0, y: 0.2, z: -40 }, near: 4.5, lowpass: 5200, highpass: 700, room: 0.3 }),
        engine: audio.hiss({ kind: 'brown', bus: 'world', at: { x: 0, y: 0.4, z: -40 }, near: 4.5, lowpass: 170, room: 0.2 }),
      }
    },
    drip(at: { x: number; y: number; z: number }, gain = 0.3) { if (made && v) audio.pick('water-drip', { at, gain: gain * 3, near: 1, room: 0.2, bus: 'foley' }) },
    splat(k: number, at: { x: number; y: number; z: number }) { if (made && v) one(made.splats, { at, gain: 0.25 + 0.5 * k, near: 0.8, room: 0.06, bus: 'foley' }) },
    dump(k: number, x: number) { if (made && v) one(made.dumps, { at: { x, y: 0.4, z: -0.8 }, gain: 0.35 + 0.75 * k, near: 1.6, room: 0.22, rate: 1.1 - k * 0.2, bus: 'foley' }) },
    /** Canvas and old steel taking more weight than they like. */
    strain(x: number, seconds: number) {
      if (!made || !v) return
      for (let i = 0; i < 3; i++) audio.pick('fabric-rub', { at: { x: x + rnd() * 0.3, y: 2.3, z: 0.1 }, gain: 0.5 + i * 0.25, near: 1.2, rate: 0.5 + i * 0.07, delay: (i / 3) * seconds, lowpass: 1500, room: 0.12, bus: 'foley' })
    },
    slap(k: number, x: number) { if (made && v) one(made.slaps, { at: { x, y: 2.4, z: 0 }, gain: 0.7 * k, near: 1.1, room: 0.12, bus: 'foley' }) },
    /** Air first, then the cloth answering, then a handful of water thrown at the wall behind you. */
    gust(k: number) {
      if (!made || !v) return
      const rain = U.rain.value as number
      gustFor = 0
      gustOf = k
      for (let i = 0; i < 4; i++) one(made.slaps, { at: { x: -2 + rnd() * 4, y: 2.1, z: P.edgeZ }, gain: (0.1 + rnd() * 0.13) * k, near: 1.1, delay: 0.25 + i * 0.34 + rnd() * 0.2, rate: 1.5 + rnd() * 0.5, room: 0.15, bus: 'foley' })
      if (rain > 0.2) one(made.splats, { at: { x: P.eye.x - 0.8, y: 1, z: 1.1 }, gain: 0.3 * k * rain, near: 0.9, delay: 0.95, rate: 0.8, room: 0.1, bus: 'foley' })
    },
    /** Four paws arriving on a plastic chair. */
    hop(at: { x: number; y: number; z: number }, k: number) {
      if (!made || !v) return
      one(made.slaps, { at, gain: 0.34 * k, near: 1, rate: 1.7, lowpass: 1500, room: 0.12, bus: 'foley' })
      audio.pick('button-press', { at, gain: 0.5 * k, near: 1, rate: 0.55, delay: 0.03, lowpass: 2600, room: 0.12, bus: 'foley' })
    },
    step(at: THREE.Vector3, k: number) {
      if (!made || !v) return
      audio.pick('wet-step', { at, gain: 1.7 * k, near: 1.5, room: 0.25, bus: 'foley' })
      // running through standing water is mostly the water
      if (k > 0.8 && (U.pool.value as number) > 0.3) one(made.steps, { at, gain: 0.3 * k, near: 1.5, room: 0.25, bus: 'foley' })
    },
    traffic(at: THREE.Vector3, speed: number, wet: number) {
      if (!v) return
      v.tyres.move(at); v.engine.move(at)
      v.tyres.gain(clamp(speed / 8) * (0.05 + 0.3 * wet), 0.1); v.engine.gain(speed > 0.01 ? 0.5 : 0, 0.25)
      v.engine.rate(0.8 + speed * 0.06, 0.2)
    },
    /** 0 is over the next street, 2 is another town's weather. */
    thunder(far: number, wait = [2.1, 5.2, 8][far], bright = 1) {
      flashAt = [0.8, 0.45, 0.25][far] * (0.7 + rnd() * 0.3) * bright; flashLeft = 0
      if (made && v) audio.playBuffer([made.near, made.mid, made.away][far], { gain: [0.8, 0.48, 0.42][far], delay: wait, bus: 'world', room: 0.35 })
    },
    /** One drop on tight dry cloth, or on the road. */
    tap(at: { x: number; y: number; z: number }, big: number) {
      // each one is an event until there are too many to tell apart, and then the rain has its own voice
      if (!made || !v || st.time - tapped < 0.045 + (U.rain.value as number) * 0.5) return
      tapped = st.time
      one(made.taps, { at: { x: P.awnL + rnd() * (P.awnR - P.awnL), y: 2.6, z: 0.2 + rnd() * 0.6 }, gain: 0.16 + 0.3 * big, near: 1.1, room: 0.12, bus: 'foley' })
      audio.pick('water-drip', { at, gain: 0.35 + 0.5 * big, near: 1.4, rate: 0.7 + rnd() * 0.3, lowpass: 2600, room: 0.2, bus: 'foley' })
    },
    /** 1 while a drip has just found your neck. */
    neck: 0,
    update(dt: number, _time: number, load: number, handAt: THREE.Vector3, blocked: number, total: number, dry: boolean) {
      self.neck = 0
      const rain = U.rain.value as number
      // lightning first, thunder when it gets here. One soft bloom, never a strobe.
      if (flashAt > 0) { flashLeft += dt; U.flash.value = flashAt * smooth(flashLeft, 0, 0.09) * Math.exp(-Math.max(0, flashLeft - 0.09) * 5.5); if (flashLeft > 1.6) { flashAt = -1; U.flash.value = 0 } }
      // a dry street has room for a dog three roads away
      if (dry && v) barks -= dt
      if (barks < 0) { barks = 22 + rnd() * 40; audio.pick('dog-far', { at: { x: -16 + rnd() * 8, y: 1, z: -22 }, near: 12, gain: 0.32, room: 0.5, bus: 'world' }) }
      if (rain > 0.3) neck -= dt
      if (neck < 0) { neck = 45 + rnd() * 50; self.neck = 1; self.drip({ x: P.eye.x - 0.1, y: P.eye.y - 0.1, z: P.eye.z + 0.12 }, 0.55) }
      if (!v) return
      g.load = damp(g.load, load, 24, dt); g.edge = damp(g.edge, total, 6, dt)
      gustFor += dt
      const air = gustOf * smooth(gustFor, 0, 0.7) * smooth(gustFor, 4.2, 1.2)
      v.wind.gain(air * (0.16 + 0.1 * rain) + (dry ? 0.012 : 0), 0.15); v.wind.lowpass(420 + air * 900, 0.2)
      const heavy = smooth(rain, 0.22, 0.95), light = smooth(rain, 0.0, 0.18) * (1 - heavy * 0.75)
      const e = clamp(g.edge / 115)
      // a quiet street is heard close; under the roar everything steps back so that nothing has to shout
      const back = 1 - 0.52 * smooth(rain, 0.05, 0.6)
      if (Math.abs(back - g.back) > 0.01) { g.back = back; audio.level('world', back, 0.4); audio.level('foley', 0.25 + 0.75 * back, 0.4) }
      v.canvas.gain(heavy * 0.62, 0.2); v.canvasThin.gain(light * 0.62, 0.2)
      v.road.gain(heavy * 0.32, 0.3); v.paving.gain(smooth(rain, 0.03, 0.8) * 1.15, 0.6); v.roadThin.gain(light * 0.4, 0.3)
      v.edge.gain(smooth(e, 0.08, 1) * 0.72 * (1 - blocked * 0.3) * (1 + air * 0.5), 0.12); v.edgeThin.gain(smooth(e, 0.004, 0.1) * (1 - e * 0.5) * 0.6, 0.12)
      v.far.gain(rain * 0.09, 0.5); v.city.gain(dry ? 0.5 : 0.2, 2); v.insects.gain(smooth(rain, 0.1, 0) * (dry ? 0.35 : 0.12), 3); v.storm.gain(smooth(rain, 0.45, 0.8) * 0.7, 3); v.hush.gain(0.05 + rain * 0.09, 0.8); v.hum.gain(dry ? 0.1 : 0.05, 1)
      v.gutter.gain(clamp(U.pool.value as number) * 0.3 * (0.35 + rain), 0.5)
      v.skin.gain(Math.pow(clamp(g.load / 1.1), 0.7) * 0.85, 0.03); v.skin.lowpass(1800 + g.load * 4200, 0.05); v.skin.move(handAt)
    },
  }
  return self
}
export type Sound = ReturnType<typeof sound>
