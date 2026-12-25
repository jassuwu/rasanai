import * as THREE from 'three/webgpu'
import { audio, type Voice } from '@core/audio'
import { clamp, damp, random, smooth, wander } from '@core/feel'
import type { Stage } from '@core/stage'
import { CABINET, GLASS, HX } from './place'
import type { Reception } from './reception'
import type { Feel } from './touch'
import type { Tube } from './tube'
import { file } from '@core/files'

const { ctx } = audio
const r = random('sound')

/** Something hit: a few decaying resonances and the scrape of the hit itself. `modes` are [hz, seconds, level]. */
function struck(seconds: number, modes: [number, number, number][], o: { noise?: number; bite?: number; tone?: number; twice?: number } = {}) {
  const n = Math.floor(ctx.sampleRate * seconds)
  const b = ctx.createBuffer(1, n, ctx.sampleRate)
  const d = b.getChannelData(0)
  const hit = (start: number, level: number) => {
    const phase = modes.map(() => Math.random() * 0.6)
    let lp = 0
    for (let i = start; i < n; i++) {
      const t = (i - start) / ctx.sampleRate
      let v = 0
      for (let k = 0; k < modes.length; k++) v += Math.sin(6.28318 * modes[k][0] * t + phase[k]) * Math.exp(-t / modes[k][1]) * modes[k][2]
      lp += ((Math.random() * 2 - 1) - lp) * (o.tone ?? 0.6)
      v += lp * (o.noise ?? 0.3) * Math.exp(-t / (o.bite ?? 0.003))
      d[i] += v * level * Math.min(1, t * 9000)
    }
  }
  hit(0, 1)
  if (o.twice) hit(Math.floor(o.twice * ctx.sampleRate), 0.6)
  let peak = 0
  for (let i = 0; i < n; i++) peak = Math.max(peak, Math.abs(d[i]))
  for (let i = 0; i < n; i++) d[i] *= (0.9 / peak) * Math.min(1, (n - i) / 200)
  return b
}

/** One small discharge: a step in the air a few samples wide, and the ring of whatever it left from. */
function grain(size: number) {
  const n = Math.floor(ctx.sampleRate * (0.0016 + size * 0.009))
  const b = ctx.createBuffer(1, n, ctx.sampleRate)
  const d = b.getChannelData(0)
  const f = 2600 + Math.random() * 6500 * (1 - size * 0.5)
  const f2 = 900 + Math.random() * 1500
  let hp = 0
  let peak = 0
  for (let i = 0; i < n; i++) {
    const t = i / ctx.sampleRate
    const w = Math.random() * 2 - 1
    const v = (i < 3 ? (i === 0 ? 1 : -0.7) : 0) + w * Math.exp(-t * (2600 - size * 1900)) * 0.7 + Math.sin(6.283 * f * t) * Math.exp(-t * 1300) * 0.5 + Math.sin(6.283 * f2 * t) * Math.exp(-t * 700) * size * 0.8
    d[i] = v - hp
    hp += (v - hp) * 0.14
    peak = Math.max(peak, Math.abs(d[i]))
  }
  for (let i = 0; i < n; i++) d[i] *= 0.9 / peak
  return b
}

export interface Sound { step(dt: number, t: number): void }

export function sound(st: Stage, feel: Feel, crt: Tube, air: Reception, clock: THREE.Vector3): Sound {
  audio.room({ seconds: 0.42, damp: 0.72, early: 0.4, level: 0.5, pre: 0.006 })
  audio.level('foley', 1.3)
  const speaker = new THREE.Vector3(GLASS.x + 0.2, GLASS.y - 0.09, GLASS.z + 0.02)
  const set = new THREE.Vector3(GLASS.x, GLASS.y, GLASS.z - 0.1)

  // --- the house
  const bed = audio.hiss({ kind: 'brown', gain: 0.05, lowpass: 420, bus: 'world', room: 0, fade: 3 })
  const airTone = audio.hiss({ kind: 'pink', gain: 0.006, lowpass: 2600, bus: 'world', room: 0, fade: 3 })
  // through two walls and a floor: a fridge, and whoever went up first
  void audio.load('fridge-hum', ...[1, 2, 3, 4, 5, 6, 7, 8].map((n) => `snore-0${n}`), ...[1, 2, 3, 4, 5, 6, 7, 8].map((n) => `switch-click-0${n}`))
  // no fade here: a fade followed at once by a gain starts from full volume
  const fridge = audio.play('fridge-hum', { gain: 0, lowpass: 380, bus: 'world', room: 0.35, pan: 0.5 })

  const tick = [0, 1, 2].map(() => struck(0.09, [[2350, 0.007, 0.5], [3820, 0.004, 0.4], [5400, 0.002, 0.25], [690, 0.012, 0.3], [330, 0.018, 0.22]], { noise: 0.5, bite: 0.0012 }))
  const tock = [0, 1, 2].map(() => struck(0.1, [[1840, 0.008, 0.5], [3110, 0.005, 0.35], [560, 0.014, 0.34], [285, 0.022, 0.26]], { noise: 0.4, bite: 0.0014 }))
  const creaks = [0, 1, 2].map((i) => struck(0.4, [[140 + i * 30, 0.05, 0.6], [410 + i * 70, 0.03, 0.4], [820, 0.012, 0.2]], { noise: 0.2, bite: 0.01, tone: 0.2, twice: 0.05 + i * 0.03 }))

  // --- the set
  const out = ctx.createGain()
  const pan = ctx.createPanner()
  pan.panningModel = 'HRTF'; pan.distanceModel = 'inverse'; pan.refDistance = 0.8
  pan.positionX.value = speaker.x; pan.positionY.value = speaker.y; pan.positionZ.value = speaker.z
  out.connect(pan).connect(audio.buses.world.input)
  const send = ctx.createGain(); send.gain.value = 0.22; pan.connect(send).connect(audio.wet)
  // three inches of paper cone behind a plastic grille
  const cone = ctx.createGain()
  const lowCut = ctx.createBiquadFilter(); lowCut.type = 'highpass'; lowCut.frequency.value = 210
  const honk = ctx.createBiquadFilter(); honk.type = 'peaking'; honk.frequency.value = 1150; honk.gain.value = 5; honk.Q.value = 0.9
  const highCut = ctx.createBiquadFilter(); highCut.type = 'lowpass'; highCut.frequency.value = 5400; highCut.Q.value = 0.8
  cone.connect(lowCut).connect(honk).connect(highCut).connect(out)
  cone.gain.value = 0
  const snow = ctx.createBufferSource(); snow.buffer = audio.noise('white', 7); snow.loop = true
  const snowGain = ctx.createGain(); snowGain.gain.value = 0.3; snow.connect(snowGain).connect(cone); snow.start()

  // line whistle: the one half the grown-ups cannot hear, and the buzz of the frame scan which everybody can
  const whine = ctx.createGain(); whine.gain.value = 0
  const line = ctx.createOscillator(); line.frequency.value = 15625
  const line2 = ctx.createOscillator(); line2.frequency.value = 15625 * 0.7503
  const line2g = ctx.createGain(); line2g.gain.value = 0.14
  line.connect(whine); line2.connect(line2g).connect(whine); line.start(); line2.start()
  whine.connect(pan)
  const buzz = ctx.createGain(); buzz.gain.value = 0
  const comb = ctx.createOscillator(); comb.type = 'sawtooth'; comb.frequency.value = 50
  const combF = ctx.createBiquadFilter(); combF.type = 'bandpass'; combF.frequency.value = 720; combF.Q.value = 0.7
  comb.connect(combF).connect(buzz).connect(out); comb.start()

  // degaussing coil: mains through a loose winding
  const coil = ctx.createGain(); coil.gain.value = 0
  const mains = ctx.createOscillator(); mains.type = 'sawtooth'; mains.frequency.value = 100
  const mains2 = ctx.createOscillator(); mains2.type = 'square'; mains2.frequency.value = 50
  const coilF = ctx.createBiquadFilter(); coilF.type = 'lowpass'; coilF.frequency.value = 460; coilF.Q.value = 2.5
  const m2 = ctx.createGain(); m2.gain.value = 0.5
  mains.connect(coilF); mains2.connect(m2).connect(coilF); coilF.connect(coil).connect(out); mains.start(); mains2.start()

  // something between the stations: strings in another town, on a warped tape
  const ghost = ctx.createGain(); ghost.gain.value = 0
  const tape = ctx.createDelay(0.1); tape.delayTime.value = 0.03
  const ghostF = ctx.createBiquadFilter(); ghostF.type = 'bandpass'; ghostF.frequency.value = 900; ghostF.Q.value = 0.6
  tape.connect(ghostF).connect(ghost).connect(cone)
  const strings = [0, 1, 2, 3].map((i) => {
    const g = ctx.createGain(); g.gain.value = 0
    const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 1500
    const os = [-7, 0, 6].map((c) => { const o = ctx.createOscillator(); o.type = 'sawtooth'; o.detune.value = c + i; o.connect(f); o.start(); return o })
    f.connect(g).connect(tape)
    return { g, os }
  })
  const chords = [[146.8, 220, 277.2, 349.2], [138.6, 207.7, 277.2, 329.6], [123.5, 185, 246.9, 293.7], [110, 185, 220, 277.2], [116.5, 174.6, 233.1, 293.7], [110, 164.8, 196, 277.2]]
  let chord = -1
  // and somebody talking, too far off to make out a word
  const talkGain = ctx.createGain(); talkGain.gain.value = 0
  const talkF = ctx.createBiquadFilter(); talkF.type = 'bandpass'; talkF.frequency.value = 1300; talkF.Q.value = 0.9
  talkF.connect(talkGain).connect(cone)
  void fetch(file('/lib/audio/talk-through-wall.loop.ogg')).then((f) => f.arrayBuffer()).then((b) => ctx.decodeAudioData(b)).then((b) => {
    const talk = ctx.createBufferSource()
    talk.buffer = b; talk.loop = true; talk.playbackRate.value = 1.06
    talk.connect(talkF); talk.connect(tape); talk.start(0, Math.random() * b.duration)
  }, () => {})
  // the card's own tone, a long way down
  const tone = ctx.createOscillator(); tone.frequency.value = 1000
  const toneG = ctx.createGain(); toneG.gain.value = 0
  tone.connect(toneG).connect(cone); tone.start()

  // --- skin and glass
  const grains = Array.from({ length: 40 }, (_, i) => grain((i / 39) ** 1.6))
  const fizz = audio.hiss({ kind: 'white', gain: 0, highpass: 5200, bus: 'foley', room: 0.04 })
  const rub = audio.friction({ kind: 'pink', tone: [700, 5200], grain: 0.045, density: [26, 120], gain: 0.34, q: 0.8, room: 0.05 })
  const pads = [0, 1, 2].map(() => struck(0.14, [[172, 0.02, 0.9], [960, 0.006, 0.28], [2140, 0.003, 0.18]], { noise: 0.25, bite: 0.003, tone: 0.3 }))
  const snap = [0, 1, 2].map(() => struck(0.06, [[3400, 0.0016, 0.5], [6900, 0.001, 0.4], [1250, 0.004, 0.35]], { noise: 1, bite: 0.0011, tone: 1 }))
  const detent = [0, 1, 2].map(() => struck(0.16, [[310, 0.018, 0.7], [870, 0.01, 0.6], [2080, 0.006, 0.42], [3420, 0.003, 0.3]], { noise: 0.6, bite: 0.002, twice: 0.021 }))
  const toggle = [0, 1].map(() => struck(0.14, [[430, 0.014, 0.6], [1480, 0.007, 0.7], [2960, 0.004, 0.4]], { noise: 0.7, bite: 0.0016, twice: 0.009 }))
  const thump = struck(0.42, [[52, 0.09, 1], [96, 0.05, 0.5], [210, 0.02, 0.25]], { noise: 0.12, bite: 0.012, tone: 0.1 })
  const cooling = [0, 1, 2, 3, 4].map((i) => struck(0.12, [[1500 + i * 420, 0.006, 0.6], [2900 + i * 310, 0.003, 0.4], [240 + i * 22, 0.016, 0.42]], { noise: 0.35, bite: 0.0009 }))

  const set01 = (p: AudioParam, v: number, tc = 0.02) => p.setTargetAtTime(v, ctx.currentTime, tc)
  const play = (b: AudioBuffer, o: Parameters<typeof audio.playBuffer>[1]): Voice => audio.playBuffer(b, o)
  const any = <T>(l: T[]) => l[(Math.random() * l.length) | 0]

  let beat = 0
  let side = 0
  let nextCreak = 14
  let nextBreath = 6
  let nextDog = 48
  let nextCool = 0
  let was = crt.power
  let wasOn = true
  let fizzing = 0
  let quiet = 0
  let surge = 0
  void st

  return {
    step(dt, t) {
      const on = crt.power === 'on' || crt.power === 'warming'

      // --- house
      beat += dt
      if (beat > 0.6) {
        beat -= 0.6
        side = 1 - side
        play(any(side ? tick : tock), { at: clock, gain: 0.25 * (0.92 + 0.16 * Math.random()), near: 0.6, room: 0.3, bus: 'world', spread: 0.012 })
      }
      fridge.gain(0.16 * smooth(wander(t * 0.02, 41), -0.25, 0.1), 1.5)
      nextBreath -= dt
      if (nextBreath < 0) {
        nextBreath = 4.4 + 0.5 * Math.random()
        const deep = smooth(wander(t * 0.013 + 3, 46), -0.05, 0.3)
        if (deep > 0.05) audio.pick('snore', { gain: 0.075 * deep, lowpass: 300, room: 0.8, pan: -0.35, bus: 'world', rate: 0.86 })
      }
      nextDog -= dt
      if (nextDog < 0) { nextDog = 70 + 110 * Math.random(); audio.pick('dog-far', { gain: 0.03, lowpass: 760, room: 0.7, pan: 0.8, bus: 'world' }) }
      nextCreak -= dt
      if (nextCreak < 0) { nextCreak = 16 + 30 * Math.random(); play(any(creaks), { gain: 0.05 + 0.05 * Math.random(), pan: Math.random() * 1.6 - 0.8, room: 0.9, lowpass: 700, bus: 'world', rate: 0.6 + Math.random() * 0.4 }) }

      // --- the set
      const vol = feel.volume
      const loud = on ? vol * vol * 3 * smooth(crt.voltage, 0.55, 1) : 0
      const got = Math.max(air.card, air.ghost)
      set01(cone.gain, loud, on ? 0.05 : 0.012)
      // a change of channel: the snow chokes, bursts, and in the middle of it half a word or half a bar of something
      const jolt = air.jolt
      const choke = jolt > 0.75 ? 0.25 : 1 + 0.7 * jolt
      set01(snowGain.gain, 0.3 * (1 - got * 0.62) * (1 + 0.1 * wander(t * 2.1, 42)) * choke, jolt > 0 ? 0.008 : 0.02)
      const scrap = jolt > 0 && jolt < 0.85 ? 1 : 0
      set01(talkGain.gain, 1.5 * Math.max(air.ghost * (air.ghostIs === 'map' ? 0.8 : 0.2), scrap * 0.8), scrap ? 0.01 : 0.09)
      set01(whine.gain, 0.013 * crt.voltage, 0.03)
      set01(line.frequency, 11000 + 4625 * smooth(crt.voltage, 0, 0.9), 0.05)
      set01(line2.frequency, (11000 + 4625 * smooth(crt.voltage, 0, 0.9)) * 0.7503, 0.05)
      set01(buzz.gain, 0.02 * crt.voltage * (0.7 + 0.5 * got), 0.03)
      set01(coil.gain, crt.degauss * 0.2 * (1 + 0.25 * Math.sin(t * 43)), 0.012)
      set01(toneG.gain, air.card * air.card * 0.022)
      set01(ghost.gain, Math.max(air.ghost * (air.ghostIs === 'film' ? 0.95 : 0.4) * (0.6 + 0.4 * wander(t * 0.9, 43)), scrap * 0.8), scrap ? 0.01 : 0.12)
      set01(tape.delayTime, 0.03 + 0.0028 * Math.sin(t * 3.6) + 0.0016 * wander(t * 1.2, 44), 0.05)
      set01(ghostF.frequency, 800 + 420 * wander(t * 0.33, 45), 0.2)
      const now = Math.floor(t / 3.4) % chords.length
      if (now !== chord) {
        chord = now
        strings.forEach((s, i) => { for (const o of s.os) o.frequency.setTargetAtTime(chords[now][i] * 2, ctx.currentTime, 0.12); s.g.gain.setTargetAtTime(0.03 + 0.02 * Math.random(), ctx.currentTime, 0.6) })
      }

      if (crt.power !== was) {
        if (crt.power === 'folding') {
          play(thump, { at: set, gain: 0.2, near: 0.7, rate: 1.25, room: 0.3 })
          surge = 1
          nextCool = 1.6
        }
        if (crt.power === 'warming') { play(thump, { at: set, gain: 0.26, near: 0.7, room: 0.35 }); surge = 0.75 }
        was = crt.power
      }
      // the whole face crackles as its charge comes or goes
      surge *= Math.exp(-dt * (on ? 1.7 : 4.2))
      if (surge > 0.03 && Math.random() < surge * dt * 95) play(any(grains), { gain: 0.05 + 0.13 * Math.random() * surge, pan: Math.random() * 1.2 - 0.6, rate: 0.7 + Math.random() * 0.7, room: 0.08 })
      if (on !== wasOn) wasOn = on
      if (!on && crt.since > 1.2) {
        nextCool -= dt
        if (nextCool < 0) {
          nextCool = (0.5 + crt.since * 0.11) * (0.35 + 1.3 * Math.random())
          if (crt.since < 110) play(any(cooling), { at: { x: set.x + Math.random() * 0.4 - 0.2, y: set.y + 0.1, z: set.z }, gain: (0.1 + 0.16 * Math.random()) * Math.exp(-crt.since / 70), near: 0.6, rate: 0.8 + 0.5 * Math.random(), room: 0.22 })
        }
      }

      // --- knobs
      if (feel.clicked) play(any(detent), { at: speaker, gain: 0.3, near: 0.7, spread: 0.05, room: 0.25 })
      if (feel.switched) audio.pick('switch-click', { at: speaker, gain: 0.34, near: 0.7, rate: feel.switched > 0 ? 0.94 : 0.84, room: 0.2 })
      if (feel.switched) play(any(toggle), { at: speaker, gain: 0.2, near: 0.7, rate: feel.switched > 0 ? 1.06 : 0.94, room: 0.22 })
      if (feel.scrape > 0.05 && Math.random() < feel.scrape * dt * 50) play(any(grains), { at: speaker, gain: 0.015 * loud * 4 * Math.random() + 0.006, rate: 0.5 + 0.4 * Math.random(), room: 0.1 })

      // --- skin and glass
      for (const c of feel.crackles) {
        const i = clamp(Math.floor((c.power ** 1.3) * 39 + r.range(-4, 4)), 0, 39)
        play(grains[i], { gain: 0.07 + 0.66 * c.power ** 1.6, pan: c.pan, rate: 0.78 + 0.62 * Math.random(), delay: Math.random() * 0.014, room: 0.05 })
      }
      const charged = feel.over === 'glass' ? smooth(feel.gap, 0.045, 0.004) * feel.local : 0
      fizzing = damp(fizzing, charged * (feel.touching ? 0.5 : 1), 12, dt)
      fizz.gain(fizzing * fizzing * 0.045 * (0.75 + 0.5 * Math.random()), 0.03)
      rub.set(clamp(feel.slide / 0.42), feel.press * (0.35 + 0.65 * (1 - feel.local)), (feel.x / HX) * 0.4)
      if (feel.landed > 0) play(any(pads), { gain: 0.09 + 0.33 * feel.landed, pan: (feel.x / HX) * 0.4, rate: 0.9 + 0.2 * Math.random(), room: 0.12 })
      if (feel.spark > 0) {
        play(any(snap), { gain: 0.27 + 0.19 * feel.spark, pan: (feel.x / HX) * 0.4, rate: 0.85 + 0.3 * Math.random(), room: 0.3 })
        play(grains[39], { gain: 0.23, pan: (feel.x / HX) * 0.4, rate: 0.5, room: 0.2 })
      }

      // when the arm starts to notice, the rest of the house steps back
      const listening = clamp(feel.near * feel.local * (on ? 0.3 : 1))
      quiet = damp(quiet, listening, listening > quiet ? 5 : 2, dt)
      audio.muffle('world', quiet * 0.34, 0.1)
      audio.level('world', 1.55 * (1 - quiet * 0.35), 0.1)
      void bed; void airTone; void CABINET
    },
  }
}
