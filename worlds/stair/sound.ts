// What the night sounds like from inside one body. Every number here comes from body.ts.
import * as THREE from 'three/webgpu'
import { audio, type Voice } from '@core/audio'
import { clamp, damp, random, smooth } from '@core/feel'
import { fixedClock } from '@core/stage'
import { everything, FLOORS, type Floor, type Raw } from './bake.ts'
import type { Body } from './body.ts'
import type { Place } from './place.ts'
import { file } from '@core/files'

const r = random('stair-live')
/** The house is up and the feet are down, so that when the house stops you notice. */
const ROOM = 1.7, FEET = 0.55

/** Wood that sticks, bends and lets go. Slow weight gives a long complaint, quick weight a short one. */
const CREAK = `registerProcessor('stair-creak', class extends AudioWorkletProcessor {
  static get parameterDescriptors() { return [
    { name: 'rate', defaultValue: 0, automationRate: 'k-rate' }, { name: 'level', defaultValue: 0, automationRate: 'k-rate' }, { name: 'pitch', defaultValue: 1, automationRate: 'k-rate' }] }
  constructor() { super(); this.x = 0; this.th = 1; this.hit = 0; this.lv = 0
    this.m = [[318, 24, .9], [489, 30, 1], [742, 34, .85], [1096, 30, .55], [1610, 26, .34], [2380, 20, .16], [3420, 14, .07]].map((a) => ({ f: a[0], q: a[1], a: a[2], y1: 0, y2: 0 })) }
  process(_i, outputs, p) {
    const o = outputs[0][0], rate = p.rate[0], level = p.level[0], pitch = p.pitch[0]
    const cs = this.m.map((m) => { const w = 2 * Math.PI * m.f * pitch / sampleRate, R = Math.exp(-w / (2 * m.q)); return [2 * R * Math.cos(w), -R * R, m.a * Math.sin(w)] })
    for (let i = 0; i < o.length; i++) {
      this.lv += (level - this.lv) * 0.002
      let e = 0
      if (rate > 0.5) {
        this.x += rate / sampleRate
        if (this.x > this.th) { this.hit = (0.45 + Math.random() * 0.55) * Math.min(1.4, this.th); this.x = 0; this.th = 0.72 + Math.random() * 0.56 + (Math.random() < 0.06 ? 1.1 : 0) }
      }
      e = this.hit * (0.8 + 0.4 * Math.random()); this.hit *= 0.86
      let y = 0
      for (let k = 0; k < this.m.length; k++) { const m = this.m[k], c = cs[k]; const v = e * c[2] + c[0] * m.y1 + c[1] * m.y2; m.y2 = m.y1; m.y1 = v; y += v }
      o[i] = Math.tanh(y * 1.6) * this.lv
    }
    return true
  } })`

type Take = { b: AudioBuffer; from: number }

export async function sound() {
  const { ctx } = audio
  audio.level('world', ROOM, 0.1)
  audio.level('foley', FEET, 0.1)
  audio.level('voice', FEET, 0.1)
  const steps = {} as Record<Floor, AudioBuffer[]>
  const slams = {} as Record<Floor, AudioBuffer[]>
  let creak: AudioWorkletNode | null = null
  const once: Record<string, AudioBuffer> = {}
  for (const f of FLOORS) { steps[f] = []; slams[f] = [] }
  steps.boards = steps.wood; slams.boards = slams.wood
  const keep = (name: string, raw: Raw) => {
    const b = ctx.createBuffer(raw.channels.length, raw.channels[0].length, raw.rate)
    raw.channels.forEach((d, c) => b.copyToChannel(d, c))
    const [kind, floor] = name.split(' ')
    if (kind === 'step') steps[floor as Floor].push(b); else if (kind === 'slam') slams[floor as Floor].push(b); else once[name] = b
  }
  // Nearly a second of arithmetic, done beside the page and not on it. `first` is enough for the stairs at home.
  let begun = () => {}
  const first = new Promise<void>((f) => (begun = f))
  const baked = new Promise<void>((all) => {
    const w = new Worker(new URL('./bake.worker.ts', import.meta.url), { type: 'module' })
    w.onmessage = (e: MessageEvent<[string, Raw]>) => { keep(...e.data); if (e.data[0] === 'lift') begun(); if (e.data[0] === 'score') { begun(); all() } }
    // no worker, no matter: then the page does it itself
    w.onerror = () => { w.terminate(); for (const f of FLOORS) { steps[f].length = 0; slams[f].length = 0 } for (const [k, raw] of everything(ctx.sampleRate)) keep(k, raw); begun(); all() }
    w.postMessage(ctx.sampleRate)
  })
  // Real feet over the made ones: the knock is ours and lands on time, the skin and the grit are somebody's.
  // They arrive when they arrive: nobody should wait at the door because a speaker is broken.
  const take = async (url: string): Promise<Take> => {
    const b = await ctx.decodeAudioData(await (await fetch(file(url))).arrayBuffer())
    const x = b.getChannelData(0)
    let top = 0, on = 0
    for (let j = 0; j < x.length; j++) top = Math.max(top, Math.abs(x[j]))
    while (on < x.length && Math.abs(x[on]) < top * 0.12) on++
    return { b, from: Math.max(0, on / b.sampleRate - 0.003) }
  }
  const takes = (family: string, n: number) => {
    const got: Take[] = []
    for (let i = 1; i <= n; i++) void take(`${import.meta.env.BASE_URL}lib/audio/${family}-${String(i).padStart(2, '0')}.ogg`).then((t) => got.push(t)).catch(() => {})
    return got
  }
  // One board, one voice: the third stair always says the same thing, and the seventh says something else.
  const boards: (Take | undefined)[] = []
  for (let i = 0; i < 7; i++) void take(`${import.meta.env.BASE_URL}worlds/stair/creaks/${i + 1}.m4a`).then((t) => { boards[i] = t }).catch(() => {})
  const stairs = takes('stair-step', 11), puddle = takes('wet-step', 13), breaths = takes('inhale', 2)
  const real: Partial<Record<Floor, [Take[], number, number]>> = { wood: [stairs, 0.8, 1], boards: [stairs, 0.8, 1], plank: [stairs, 0.75, 0.86], wet: [puddle, 0.42, 0.92], splash: [puddle, 1.1, 0.85] }
  void audio.load('fridge-hum', 'night-crickets', 'night-suburb', ...Array.from({ length: 10 }, (_, i) => 'water-drip-' + String(i + 1).padStart(2, '0')), ...Array.from({ length: 8 }, (_, i) => 'glass-set-0' + (i + 1))).catch(() => {})
  void (async () => {
    const url = URL.createObjectURL(new Blob([CREAK], { type: 'text/javascript' }))
    await ctx.audioWorklet.addModule(url)
    URL.revokeObjectURL(url)
    const node = new AudioWorkletNode(ctx, 'stair-creak', { numberOfInputs: 0, outputChannelCount: [1] })
    node.connect(audio.buses.foley.input)
    const send = ctx.createGain()
    send.gain.value = 0.5
    node.connect(send).connect(audio.wet)
    creak = node
  })().catch(() => {})

  // --- lungs: noise through a mouth
  const lungs = ctx.createGain()
  lungs.gain.value = 0
  const air = ctx.createBufferSource()
  air.buffer = audio.noise('pink', 6)
  air.loop = true
  const mouth = [[0.9, 5], [1, 7], [0.5, 8]].map(([g, q]) => {
    const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.Q.value = q
    const a = ctx.createGain(); a.gain.value = g
    air.connect(f).connect(a).connect(lungs)
    return f
  })
  lungs.connect(audio.buses.voice.input)
  { const s = ctx.createGain(); s.gain.value = 0.14; lungs.connect(s).connect(audio.wet) }
  air.start()

  // --- the stomach: a low tone that slides away under you
  const pit = ctx.createGain()
  pit.gain.value = 0
  const deep = ctx.createOscillator()
  const deep2 = ctx.createOscillator()
  const half = ctx.createGain()
  half.gain.value = 0.42
  // small speakers cannot play the drop itself, only its overtones
  deep2.type = 'triangle'
  deep.frequency.value = 72; deep2.frequency.value = 144
  deep.connect(pit); deep2.connect(half).connect(pit)
  pit.connect(audio.buses.voice.input)
  deep.start(); deep2.start()
  const rush = audio.hiss({ kind: 'pink', gain: 0, lowpass: 700, highpass: 120, room: 0 })
  const cloth = audio.friction({ kind: 'pink', tone: [900, 3800], grain: 0.05, density: [20, 60], gain: 0.16, room: 0.05 })
  const palm = { wood: audio.friction({ kind: 'pink', tone: [420, 2300], grain: 0.075, density: [22, 70], gain: 0.3, room: 0.2, q: 1.1 }), metal: audio.friction({ kind: 'pink', tone: [900, 3600], grain: 0.06, density: [22, 80], gain: 0.2, room: 0.4, q: 2.2 }), rope: audio.friction({ kind: 'white', tone: [600, 3000], grain: 0.03, density: [30, 120], gain: 0.2, room: 0.2 }) }

  let bed: ReturnType<Bed> | null = null
  let done = -1
  let here: Place | null = null
  /** 0..1: how much of the talking a recorded board is doing just now. */
  let spoken = 0
  let lung = 0
  let hold = 0
  let gasped = false
  let pulse = 0
  let heart = 0
  let lastLoad = [0, 0]
  let rate = 0
  let lastTake = -1
  let gulped: Voice | null = null
  const set = (p: AudioParam, v: number, s = 0.03) => p.setTargetAtTime(v, ctx.currentTime, s)
  const one = (b: AudioBuffer, o: Parameters<typeof audio.playBuffer>[1] = {}) => audio.playBuffer(b, o)
  const pickStep = (k: Floor) => { const l = steps[k]; let i = Math.floor(r() * l.length); if (l[i] === (pickStep as any).last) i = (i + 1) % l.length; (pickStep as any).last = l[i]; return l[i] }

  const gasp = (rate: number, gain: number) => { const k = breaths.find((t) => t.b.duration < 1.45); return k ? one(k.b, { offset: k.from, gain, rate, room: 0.12, bus: 'voice', highpass: 180 }) : null }

  await first
  const api = {
    once,
    /** Settles once every sound for every place is there. */
    baked,
    one,
    /** 0..1: how far the lungs are into a breath, for the chest to follow. */
    get breath() { return lung },
    enter(p: Place) {
      bed?.stop()
      here = p
      audio.room(p.room)
      bed = beds[p.name]?.(p, once, one) ?? null
    },
    leave() { bed?.stop(); bed = null },
    /** The door is open: the same hum, suddenly near. */
    fridge(open: boolean) { bed?.door?.(open) },
    /** The knock itself. Called a hair before the picture gets there. */
    contact(kind: Floor, c: { speed: number; surprise: number; careful: boolean; hold: number; side: number }, delay: number) {
      if (done === c.hold) return
      done = c.hold
      const pan = c.side * 0.12
      const wrong = Math.abs(c.surprise) > 0.05 && !c.careful
      if (wrong) {
        const early = c.surprise > 0
        one(slams[kind][early ? 0 : 1], { gain: early ? 0.8 : 1.05, delay, room: 0.75, spread: 0.02, pan })
        if (kind !== 'splash' && kind !== 'wet') one(once[kind === 'concrete' ? 'pipe' : kind === 'wood' ? 'keys' : 'rail'], { gain: 0.1, delay: delay + 0.03, room: 0.7, pan: 0.4 })
        one(once.rail, { gain: 0.3, delay: delay + 0.012, room: 0.5, pan: 0.25 })
        set(pit.gain, 0, 0.02)
        set(audio.buses.world.level.gain, 0.2, 0.01)
        audio.level('world', ROOM, 5)
        if (!fixedClock) try { navigator.vibrate?.(early ? [55] : [18, 14, 90]) } catch {}
        return
      }
      const hard = clamp((c.speed - 0.15) / 0.7)
      const g = c.careful ? 0.13 : 0.26 + hard * 0.42
      const top = c.careful ? 900 : 1500 + hard * 7000
      const live = real[kind]
      one(pickStep(kind), { gain: g * (live?.[0].length ? 0.62 : kind === 'concrete' ? 2.4 : kind === 'carpet' ? 1.8 : 1.4), delay, room: 0.42, lowpass: top, rate: 0.94 + r() * 0.12, pan })
      if (live?.[0].length) {
        let i = Math.floor(r() * live[0].length)
        if (i === lastTake) i = (i + 1) % live[0].length
        lastTake = i
        one(live[0][i].b, { offset: live[0][i].from, gain: g * live[1], delay, room: 0.34, lowpass: top * 1.4, rate: live[2] * (0.95 + r() * 0.1), pan })
      }
      // now and then a board has something to say, a moment after the weight is on it
      const loose = (here?.holds[c.hold]?.creak ?? 0) * (1 - 0.8 * clamp(Math.abs(c.side) * 1.2 - 0.15))
      const voice = boards[(c.hold * 3 + 1) % boards.length]
      if (loose > 0.55 && voice && (kind === 'wood' || kind === 'boards' || kind === 'plank')) {
        spoken = 1
        one(voice.b, { offset: voice.from, gain: (c.careful ? 0.12 : 0.17 + 0.2 * hard) * loose, delay: delay + 0.02 + 0.03 * r(), room: 0.4, rate: 0.84 + ((c.hold * 0.618) % 1) * 0.3, lowpass: 5200, pan })
      }
      if (!fixedClock) try { navigator.vibrate?.(c.careful ? 4 : 9) } catch {}
    },
    /** The answer to a press: at once, quiet, and the same for every step. */
    lift() { one(once.lift, { gain: 0.15, room: 0.12, spread: 0.08, lowpass: 5200 }) },
    grab(mat: 'wood' | 'metal' | 'rope', at: THREE.Vector3) {
      // fingers take a moment to close, and until they do there is nothing to hear
      one(once.slap, { gain: 0.42, at, near: 0.8, room: 0.5, spread: 0.06, delay: 0.085 })
      one(once[mat === 'metal' ? 'pipe' : 'rail'], { gain: mat === 'metal' ? 0.3 : 0.34, at, near: 0.8, room: 0.6, delay: 0.091 })
    },
    frame(b: Body, dt: number, t: number, hand: { speed: number; press: number; mat: 'wood' | 'metal' | 'rope' }) {
      bed?.tick(dt, t)
      // weight coming onto a board bends it, weight leaving lets it back
      const h = b.feet.map((f) => f.load)
      const path = b.path()
      let bend = 0, pitch = 1, loud = 0
      for (let i = 0; i < 2; i++) {
        const d = Math.abs(h[i] - lastLoad[i]) / Math.max(dt, 1e-3)
        const board = path[b.feet[i].hold]
        // every child knows it: close to the wall it hardly speaks
        const c = board.creak * (1 - 0.8 * clamp(Math.abs(b.side) * 1.2 - 0.15))
        const s = Math.min(d, 6) * c * (i === b.lead ? 1 : 0.6)
        if (s > bend) { bend = s; pitch = 0.72 + ((b.feet[i].hold * 0.618) % 1) * 0.75; loud = c }
      }
      lastLoad[0] = h[0]; lastLoad[1] = h[1]
      spoken = Math.max(0, spoken - dt * 1.4)
      rate = damp(rate, bend, bend > rate ? 30 : 7, dt)
      if (creak) {
        const P = creak.parameters
        set(P.get('rate')!, rate < 0.05 ? 0 : 26 + 62 * Math.min(rate, 2.4), 0.012)
        set(P.get('level')!, b.missing || rate < 0.05 ? 0 : 0.34 * loud * (1 - 0.7 * spoken) * smooth(rate, 0.05, 1.1) * (1 - 0.65 * smooth(b.alarm, 0.5, 0.95)), 0.015)
        set(P.get('pitch')!, pitch, 0.05)
      }
      for (const k of ['wood', 'metal', 'rope'] as const) palm[k].set(k === hand.mat && !b.missing ? clamp(hand.speed * 1.5) : 0, hand.press, 0.3)
      const sw = b.swinging && !b.missing ? Math.sin(Math.PI * Math.min(1, b.u)) : 0
      cloth.set(sw * 0.5 * (b.careful ? 0.4 : 1), 0.5, b.lead ? 0.15 : -0.15)

      // --- falling
      // the landing is called ahead of time, and from then on it owns the pit and the room
      const falling = b.missing && done !== b.at
      const fall = falling ? smooth(b.air / 0.14) : 0
      if (falling) {
        set(deep.frequency, 74 - 46 * smooth(b.air / 0.24), 0.012)
        set(deep2.frequency, 2 * (74 - 46 * smooth(b.air / 0.24)), 0.012)
        set(pit.gain, 0.24 * fall, 0.01)
        set(audio.buses.world.level.gain, 0.06, 0.03)
      } else set(pit.gain, 0, 0.02)
      rush.gain(fall * 0.22 * clamp(-b.hip.vy / 1.6), 0.02)

      // --- breath
      const quick = b.alarm
      const speed = 0.23 + quick * 0.42 + (b.swinging ? 0.05 : 0)
      if (b.missing && b.air > 0.07 && !gasped) { gasped = true; lung = 0; hold = 1.15; gulped = gasp(1.32, 0.62) }
      if (!b.missing && b.alarm < 0.5) gasped = false
      if (b.alarm > 0.98 && !gasped) { gasped = true; lung = 0; hold = 0.7; gulped = gasp(1.5, 0.4) }
      let v = 0
      if (hold > 0) {
        // in through the mouth, all at once, and then nothing
        const s = (gasped ? 1.15 : 0.7) - hold
        hold -= dt
        if (gulped && s > 0.3) { gulped.stop(0.05); gulped = null }
        v = s < 0.24 ? (gulped ? 0.2 : 0.55) * smooth(s / 0.03) * (1 - smooth((s - 0.12) / 0.12)) : 0
        const k = clamp(s / 0.2)
        set(mouth[0].frequency, 620 + 520 * k, 0.01); set(mouth[1].frequency, 1500 + 900 * k, 0.01); set(mouth[2].frequency, 3000 + 700 * k, 0.01)
        if (hold <= 0) lung = 0.5
      } else {
        lung = (lung + dt * speed) % 1
        const inward = lung < 0.42
        const k = inward ? lung / 0.42 : (lung - 0.42) / 0.58
        const shape = inward ? Math.sin(Math.PI * k) ** 1.2 : Math.sin(Math.PI * Math.min(1, k * 1.35)) ** 1.5 * (k < 0.74 ? 1 : 0)
        const shake = 1 - quick * 0.35 * (0.5 + 0.5 * Math.sin(t * 41 + Math.sin(t * 13)))
        v = shape * (0.02 + quick * 0.17) * (inward ? 0.75 : 1) * shake
        set(mouth[0].frequency, inward ? 780 : 480, 0.06); set(mouth[1].frequency, inward ? 1750 : 1150, 0.06); set(mouth[2].frequency, inward ? 3100 : 2300, 0.06)
      }
      set(lungs.gain, v, 0.012)

      // --- heart. It waits a moment, as hearts do, and then it does not.
      const beatRate = 1.05 + heart * 1.35
      heart = damp(heart, b.missing ? 0 : b.alarm, b.alarm > heart ? 3 : 0.5, dt)
      pulse += dt * beatRate
      if (pulse >= 1) {
        pulse -= 1
        const g = 0.42 * smooth(heart, 0.06, 0.7)
        if (g > 0.01) { one(once.lub, { gain: g, room: 0 }); one(once.dub, { gain: g * 0.62, room: 0, delay: 0.17 + 0.1 / beatRate }) }
      }
    },
    forget() { done = -1 },
  }
  return api
}
export type Sound = Awaited<ReturnType<typeof sound>>

type Bed = (p: Place, b: Record<string, AudioBuffer>, one: (b: AudioBuffer, o?: any) => Voice) => { stop(): void; tick(dt: number, t: number): void; door?(open: boolean): void }
const gather = (...v: Voice[]) => () => { for (const x of v) x.stop(1.2) }
/** Things that happen when they feel like it. */
const now = (every: [number, number], f: () => void, first = r.range(...every)) => { let left = first; return (dt: number) => { left -= dt; if (left <= 0) { left = r.range(...every); f() } } }

const beds: Record<string, Bed> = {
  home(p, b, one) {
    const S = p.sources
    const fridge = audio.play('fridge-hum', { loop: true, gain: 0, bus: 'world', at: S.fridge, near: 1.1, lowpass: 420, room: 0.4 })
    fridge.gain(0.34, 3)
    const night = audio.hiss({ kind: 'brown', bus: 'world', at: S.window, near: 1.4, lowpass: 420, room: 0.1 })
    night.gain(0.16, 3)
    const field = audio.play('night-suburb', { loop: true, gain: 0, bus: 'world', at: S.window, near: 0.9, lowpass: 4200, highpass: 500, room: 0.05 })
    field.gain(0.12, 4)
    let left = 0.4, tock = false, cycle = 0
    const car = now([19, 46], () => {
      const v = audio.hiss({ kind: 'brown', bus: 'world', at: S.window, near: 2, lowpass: 170, room: 0.2 })
      v.gain(0.5, 4); v.lowpass(380, 4)
      setTimeout(() => { v.gain(0, 5); v.lowpass(120, 5) }, 4200); setTimeout(() => v.stop(0.5), 11000)
    }, 9)
    const settle = now([14, 38], () => one(b.rail, { gain: 0.05, bus: 'world', at: { x: r.range(-2, 3), y: r.range(1, 5), z: r.range(-3, 2) }, room: 0.9, lowpass: 900, rate: 0.6 }))
    return {
      stop: gather(fridge, night, field),
      door(open) { fridge.gain(open ? 0.75 : 0.34, 0.25); fridge.lowpass(open ? 1500 : 420, 0.25) },
      tick(dt) {
        left -= dt
        if (left <= 0) { left += 1; tock = !tock; one(tock ? b.tick : b.tock, { gain: 0.16, bus: 'world', at: S.clock, near: 1.3, room: 0.75, spread: 0.006 }) }
        cycle += dt; car(dt); settle(dt)
      },
    }
  },
  stairwell(p, b, one) {
    const S = p.sources
    const tube = one(b.tube, { loop: true, gain: 0, bus: 'world', at: S.exit, near: 0.7, highpass: 90, lowpass: 5200, room: 0.35 })
    tube.gain(0.13, 0.6)
    const shaft = audio.hiss({ kind: 'brown', bus: 'world', lowpass: 150, room: 0.5 })
    shaft.gain(0.13, 2)
    const door = now([16, 34], () => { one(b.pipe, { gain: 0.09, bus: 'world', at: { x: 0, y: -14, z: 0 }, near: 5, room: 1, lowpass: 700, rate: 0.5 }) }, 7)
    let flick = 0
    return { stop: gather(tube, shaft), tick(dt) { door(dt); flick -= dt; if (flick < 0) { flick = r.range(0.08, 0.6); tube.gain(r.range(0.08, 0.15), 0.03) } } }
  },
  temple(p, b, one) {
    const field = audio.play('night-crickets', { loop: true, gain: 0, bus: 'world', room: 0.12, lowpass: 7000 })
    field.gain(0.36, 3)
    const night = audio.hiss({ kind: 'pink', bus: 'world', lowpass: 900, room: 0.1 })
    night.gain(0.05, 3)
    const drips = now([0.12, 0.9], () => audio.pick('water-drip', { gain: r.range(0.02, 0.2), bus: 'world', at: { x: r.range(-4, 4), y: p.holds[0].y - r.range(0, 4), z: -r.range(0, 8) }, near: 1.5, rate: r.range(0.7, 1.7), room: 0.3 }))
    const far = now([22, 40], () => one(b.bell, { gain: 0.1, bus: 'world', at: { x: 30, y: 4, z: -50 }, near: 26, lowpass: 1500, room: 0.8 }), 4)
    return { stop: gather(field, night), tick(dt) { drips(dt); far(dt) } }
  },
  cinema(p, b, one) {
    const S = p.sources
    const film = one(b.score, { loop: true, gain: 0, bus: 'world', at: S.screen, near: 7, lowpass: 1500, highpass: 90, room: 0.5 })
    film.gain(0.13, 2)
    const room = audio.hiss({ kind: 'brown', bus: 'world', lowpass: 260, room: 0.2 })
    room.gain(0.07, 2)
    const reel = one(b.tube, { loop: true, gain: 0, bus: 'world', at: { x: 0, y: p.holds[0].y + 2, z: 6 }, near: 1.5, highpass: 700, lowpass: 2600, rate: 0.24, room: 0.1 })
    reel.gain(0.05, 2)
    const seat = now([9, 24], () => one(b.rail, { gain: 0.05, bus: 'world', at: { x: r.range(-5, 5), y: 1, z: -r.range(3, 10) }, near: 2, room: 0.5, rate: 0.55, lowpass: 700 }))
    return { stop: gather(film, room, reel), tick(dt) { seat(dt) } }
  },
  cellar(p, b, one) {
    const S = p.sources
    const boiler = one(b.fridge, { loop: true, gain: 0, bus: 'world', at: S.boiler, near: 1.6, lowpass: 300, rate: 0.8, room: 0.6 })
    boiler.gain(0.2, 2)
    const roar = audio.hiss({ kind: 'brown', bus: 'world', at: S.boiler, near: 1.6, lowpass: 380, room: 0.4 })
    roar.gain(0.16, 2)
    const drips = now([1.6, 3.4], () => audio.pick('water-drip', { gain: 0.22, bus: 'world', at: S.drip, near: 1.2, spread: 0.06, room: 0.8, rate: 0.8 }))
    const pipe = now([7, 19], () => one(b.pipe, { gain: 0.05, bus: 'world', at: S.boiler, near: 2, room: 0.8, rate: r.range(0.8, 1.2) }))
    return { stop: gather(boiler, roar), tick(dt) { drips(dt); pipe(dt) } }
  },
}
