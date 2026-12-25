import type * as THREE from 'three/webgpu'
import { audio } from '@core/audio'
import { clamp, damp, drift, smooth } from '@core/feel'

/**
 * The room hears itself through one filter and the breath goes round it. As the pressure climbs the room is taken away
 * from the top down until only a thread of ringing is left.
 */
const V = '/worlds/sneeze/'
const VOICES = [1, 2, 3, 4, 5, 6].map((i) => `${V}bless-${i}.m4a`)

// two people recorded these six; a few percent either way and they are six people
const PITCH = [1.03, 0.97, 1.09, 0.89, 0.93, 1.05]

interface P { x: number; y: number; z: number }

export function sound() {
  const { ctx } = audio
  audio.room({ seconds: 2.7, damp: 0.55, pre: 0.022, early: 0.28, level: 0.85 })
  audio.load('sneeze-05', 'sneeze-04', 'sniff-01', 'sniff-02', 'sniff-03', 'sniff-04', 'sniff-05', ...VOICES, V + 'throat.m4a', V + 'sigh.m4a', V + 'laugh.m4a').catch(() => {})

  // --- the air of a big quiet room: boiler, street through old glass, the ceiling
  const bed = audio.hiss({ kind: 'brown', bus: 'world', gain: 0, lowpass: 210, highpass: 48, room: 0 })
  const air = audio.hiss({ kind: 'pink', bus: 'world', gain: 0, lowpass: 1500, highpass: 300, room: 0.1 })
  const street = audio.hiss({ kind: 'brown', bus: 'world', gain: 0, lowpass: 420, highpass: 90, at: { x: 7, y: 4, z: -9 }, near: 6, room: 0.5 })

  // --- breath: noise through a throat. Three resonances that open together as the mouth does.
  const breath = ctx.createGain(); breath.gain.value = 0
  const pan = ctx.createStereoPanner()
  const src = ctx.createBufferSource(); src.buffer = audio.noise('white', 7); src.loop = true
  const pink = ctx.createBufferSource(); pink.buffer = audio.noise('pink', 5); pink.loop = true
  const mixIn = ctx.createGain(); const pg = ctx.createGain(); pg.gain.value = 1.8; const wg = ctx.createGain(); wg.gain.value = 0.32
  src.connect(wg).connect(mixIn); pink.connect(pg).connect(mixIn)
  const shape = [[520, 2.2, 0.9], [1180, 3.2, 0.7], [2650, 3.6, 0.42], [4700, 1.4, 0.2]].map(([f, q, g]) => {
    const b = ctx.createBiquadFilter(); b.type = 'bandpass'; b.frequency.value = f; b.Q.value = q
    const a = ctx.createGain(); a.gain.value = g
    mixIn.connect(b).connect(a).connect(breath)
    return { b, a, f, g }
  })
  // the voice that slips into the top of a gasp: a rough pulse, never a note
  const cords = ctx.createGain(); cords.gain.value = 0
  const pulse = ctx.createOscillator(); pulse.setPeriodicWave(ctx.createPeriodicWave(new Float32Array(24).map((_, i) => (i ? 1 / Math.pow(i, 1.25) : 0)), new Float32Array(24)))
  pulse.frequency.value = 170
  const rough = ctx.createGain(); rough.gain.value = 22
  const jit = ctx.createBufferSource(); jit.buffer = audio.noise('brown', 6); jit.loop = true
  jit.connect(rough).connect(pulse.detune)
  const vf = [[700, 5, 1], [1220, 7, 0.6], [2600, 8, 0.22]].map(([f, q, g]) => { const b = ctx.createBiquadFilter(); b.type = 'bandpass'; b.frequency.value = f; b.Q.value = q; const a = ctx.createGain(); a.gain.value = g; pulse.connect(b).connect(a).connect(cords); return b })
  const soften = ctx.createBiquadFilter(); soften.type = 'lowpass'; soften.frequency.value = 3200
  cords.connect(soften).connect(pan)
  breath.connect(pan)
  pan.connect(audio.buses.voice.input)
  const send = ctx.createGain(); send.gain.value = 0.05; pan.connect(send).connect(audio.wet)
  src.start(); pink.start(); pulse.start(); jit.start()

  // --- ringing: not one tone but three that disagree by a hair, heard from inside the head
  const ring = ctx.createGain(); ring.gain.value = 0
  const tones = [[6120, 1, -0.5], [6131, 0.8, 0.5], [9270, 0.22, 0]].map(([f, g, p]) => {
    const o = ctx.createOscillator(); o.frequency.value = f
    const a = ctx.createGain(); a.gain.value = g
    const s = ctx.createStereoPanner(); s.pan.value = p
    o.connect(a).connect(s).connect(ring); o.start()
    return { o, f }
  })
  ring.connect(audio.master)

  // --- blood
  const thud = (g: number) => {
    const t = ctx.currentTime
    for (const [d, k] of [[0, 1], [0.24, 0.62]]) {
      const o = ctx.createOscillator(), a = ctx.createGain()
      o.frequency.setValueAtTime(62 * k + 18, t + d); o.frequency.exponentialRampToValueAtTime(34, t + d + 0.14)
      a.gain.setValueAtTime(0, t + d); a.gain.linearRampToValueAtTime(g * k, t + d + 0.012); a.gain.exponentialRampToValueAtTime(0.0008, t + d + 0.24)
      o.connect(a).connect(audio.master); o.start(t + d); o.stop(t + d + 0.3)
    }
  }

  const burst = (o: { at?: P; pan?: number; kind?: 'white' | 'pink' | 'brown'; band: number; q?: number; to?: number; attack: number; decay: number; gain: number; room?: number; delay?: number; near?: number; bus?: 'world' | 'foley' | 'voice' }) => {
    const t = ctx.currentTime + (o.delay ?? 0)
    const s = ctx.createBufferSource(); s.buffer = audio.noise(o.kind ?? 'pink'); const off = Math.random() * 4
    const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.Q.value = o.q ?? 0.8; f.frequency.setValueAtTime(o.band, t); if (o.to) f.frequency.exponentialRampToValueAtTime(o.to, t + o.attack + o.decay)
    const a = ctx.createGain(); a.gain.setValueAtTime(0, t); a.gain.linearRampToValueAtTime(o.gain, t + o.attack); a.gain.exponentialRampToValueAtTime(0.0004, t + o.attack + o.decay)
    s.connect(f).connect(a)
    let out: AudioNode = a
    if (o.at) { const p = ctx.createPanner(); p.panningModel = 'HRTF'; p.distanceModel = 'inverse'; p.refDistance = o.near ?? 1.5; p.positionX.value = o.at.x; p.positionY.value = o.at.y; p.positionZ.value = o.at.z; out = a.connect(p) } else if (o.pan) { const p = ctx.createStereoPanner(); p.pan.value = o.pan; out = a.connect(p) }
    out.connect(audio.buses[o.bus ?? 'foley'].input)
    const r = ctx.createGain(); r.gain.value = o.room ?? 0.3; out.connect(r).connect(audio.wet)
    s.start(t, off, o.attack + o.decay + 0.05)
  }
  const body = (o: { at?: P; from: number; to: number; decay: number; gain: number; delay?: number; room?: number; near?: number }) => {
    const t = ctx.currentTime + (o.delay ?? 0)
    const s = ctx.createOscillator(); s.type = 'sine'; s.frequency.setValueAtTime(o.from, t); s.frequency.exponentialRampToValueAtTime(o.to, t + o.decay * 0.6)
    const a = ctx.createGain(); a.gain.setValueAtTime(0, t); a.gain.linearRampToValueAtTime(o.gain, t + 0.004); a.gain.exponentialRampToValueAtTime(0.0004, t + o.decay)
    let out: AudioNode = s.connect(a)
    if (o.at) { const p = ctx.createPanner(); p.panningModel = 'HRTF'; p.distanceModel = 'inverse'; p.refDistance = o.near ?? 1.5; p.positionX.value = o.at.x; p.positionY.value = o.at.y; p.positionZ.value = o.at.z; out = a.connect(p) }
    out.connect(audio.buses.foley.input)
    const r = ctx.createGain(); r.gain.value = o.room ?? 0.4; out.connect(r).connect(audio.wet)
    s.start(t); s.stop(t + o.decay + 0.05)
  }

  let heart = 0, opened = false, level = 0
  let lastRing = 0
  const api = {
    burst, body, thud,
    /** Every frame, from the same numbers that move the picture. */
    step(dt: number, n: { p: number; air: number; flow: number; jolt: number; pace: number; edge: number; climbing: boolean; near: number }, t: number, quiet: number) {
      if (!audio.live) return
      const now = ctx.currentTime
      if (!opened) { opened = true; bed.gain(0.044, 2); air.gain(0.02, 2); street.gain(0.062, 3) }
      const p = n.p
      // room out, from the top down
      // and every time it has gone away again, a little less of the room comes back
      const away = clamp(Math.max(smooth(p, 0.22, 0.9) * 0.93, n.near * 0.42) + quiet)
      if (Math.abs(away - level) > 0.004) { level = away; audio.muffle('world', away * 0.86, 0.06); audio.muffle('foley', away * 0.6, 0.06); audio.level('world', 1 - Math.max(smooth(p, 0.5, 0.95) * 0.97, n.near * 0.5) - quiet * 0.9 * (1 - smooth(p, 0.5, 0.95)), 0.08); audio.level('foley', 1 - smooth(p, 0.6, 0.95) * 0.85, 0.08) }
      // breath
      const inn = clamp(n.flow), out = clamp(-n.flow)
      const open = 0.35 + n.air * 0.65
      const amp = Math.pow(inn, 0.8) * (0.27 + p * 0.36 + n.jolt * 0.3) + Math.pow(out, 0.9) * 0.34
      const rest = n.climbing ? 0 : Math.max(0, Math.sin(t * 1.45 + 1.57)) * 0.017 + Math.max(0, -Math.sin(t * 1.45 + 1.57)) * 0.024
      breath.gain.setTargetAtTime(amp + rest * (1 + n.near * 1.5) * (1 + drift(t * 7, 4) * n.near * 0.7), now, 0.018)
      const lift = inn > out ? 0.88 + open * 0.42 + n.jolt * 0.1 : 1.02 - (1 - open) * 0.3
      for (const s of shape) s.b.frequency.setTargetAtTime(s.f * lift * (1 + drift(t * 3, s.f) * 0.03), now, 0.03)
      // the voice only leaks in when the chest is nearly full, in gasps
      const leak = smooth(n.jolt, 0.35, 1) * smooth(p, 0.3, 0.8) * inn
      cords.gain.setTargetAtTime(leak * 0.24, now, 0.02)
      pulse.frequency.setTargetAtTime(150 + p * 120 + n.jolt * 46 + drift(t * 5, 3) * 9, now, 0.03)
      vf[0].frequency.setTargetAtTime(560 + open * 260, now, 0.04); vf[1].frequency.setTargetAtTime(1050 + open * 220, now, 0.04)
      // ringing
      const r = Math.max(Math.pow(smooth(p, 0.45, 0.97), 1.6), n.near * n.near * 0.2 * (1 - quiet))
      lastRing = damp(lastRing, r, r > lastRing ? 6 : 9, dt)
      ring.gain.setTargetAtTime(lastRing * 0.017 * (1 + 0.1 * Math.sin(t * 5.1)), now, 0.02)
      for (const x of tones) x.o.frequency.setTargetAtTime(x.f * (0.93 + 0.07 * lastRing), now, 0.05)
      // heart
      heart += dt * (1.05 + p * 0.55 + n.near * 0.2)
      if (heart > 1) { heart -= 1; const g = Math.max(smooth(p, 0.35, 0.95) * 0.34, smooth(n.near, 0.35, 1) * 0.09 * (1 - quiet)); if (g > 0.01) thud(g) }
    },
    get beat() { return heart },
    tick(n: number, at: P) {
      const g = n % 2 ? 1 : 0.82
      burst({ at, near: 5, band: n % 2 ? 2300 : 1900, q: 5, attack: 0.001, decay: 0.045, gain: 0.8 * g, room: 0.55, bus: 'world', kind: 'white' })
      burst({ at, near: 5, band: 620, q: 6, attack: 0.001, decay: 0.09, gain: 0.85 * g, room: 0.6, bus: 'world' })
    },
    sniff() { audio.pick('sniff', { bus: 'voice', gain: 0.3, room: 0.12 }) },
    /** Lips part, before the air moves. */
    lips() { burst({ band: 1700, q: 4, attack: 0.002, decay: 0.022, gain: 0.07, room: 0.05, kind: 'white', bus: 'voice' }) },
    page(at: P, g = 1, flop = false) {
      burst({ at, near: 1, band: 3100, to: 1700, q: 0.7, attack: flop ? 0.004 : 0.05, decay: flop ? 0.07 : 0.22, gain: 0.34 * g, room: 0.35, kind: 'white' })
      burst({ at, near: 1, band: 900, to: 420, q: 0.8, attack: flop ? 0.002 : 0.03, decay: flop ? 0.09 : 0.16, gain: 0.3 * g, room: 0.35 })
      if (!flop) for (let i = 0; i < 4; i++) burst({ at, near: 1, band: 2500 + Math.random() * 2600, q: 3, attack: 0.002, decay: 0.02 + Math.random() * 0.03, gain: 0.12 * g * Math.random(), room: 0.3, delay: 0.03 + Math.random() * 0.2, kind: 'white' })
    },
    cough() {
      for (const [d, g] of [[0, 1], [0.2, 0.6], [0.52, 0.42]]) {
        burst({ band: 1100, to: 620, q: 0.7, attack: 0.004, decay: 0.13, gain: 0.9 * g, room: 0.4, delay: d, bus: 'voice' })
        burst({ band: 2900, to: 1500, q: 0.8, attack: 0.003, decay: 0.075, gain: 0.42 * g, room: 0.35, delay: d, kind: 'white', bus: 'voice' })
        body({ from: 175, to: 105, decay: 0.12, gain: 0.3 * g, delay: d, room: 0.35 })
      }
    },
    shush(at: P, t = 0) {
      burst({ at, near: 3.2, band: 3300, to: 2700, q: 1.3, attack: 0.09, decay: 0.75, gain: 0.62, room: 0.6, delay: t, kind: 'white', bus: 'voice' })
      burst({ at, near: 3.2, band: 5600, q: 1.6, attack: 0.09, decay: 0.6, gain: 0.3, room: 0.6, delay: t, kind: 'white', bus: 'voice' })
    },
    phone(at: P, count = 2) {
      // A phone on oak: the table is the loudspeaker.
      for (let k = 0; k < count; k++) {
        const t0 = ctx.currentTime + k * 0.95
        const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = 157
        const w = ctx.createOscillator(); w.frequency.value = 27; const wd = ctx.createGain(); wd.gain.value = 0.35
        const a = ctx.createGain(); a.gain.setValueAtTime(0, t0); a.gain.linearRampToValueAtTime(0.38, t0 + 0.02); a.gain.setValueAtTime(0.38, t0 + 0.46); a.gain.linearRampToValueAtTime(0, t0 + 0.52)
        const tr = ctx.createGain(); tr.gain.value = 0.65; w.connect(wd).connect(tr.gain)
        const f1 = ctx.createBiquadFilter(); f1.type = 'bandpass'; f1.frequency.value = 320; f1.Q.value = 1.4
        const f2 = ctx.createBiquadFilter(); f2.type = 'peaking'; f2.frequency.value = 1150; f2.Q.value = 2; f2.gain.value = 9
        const p = ctx.createPanner(); p.panningModel = 'HRTF'; p.refDistance = 1.8; p.positionX.value = at.x; p.positionY.value = at.y; p.positionZ.value = at.z
        o.connect(f1).connect(f2).connect(tr).connect(a).connect(p).connect(audio.buses.voice.input)
        const r = ctx.createGain(); r.gain.value = 0.35; p.connect(r).connect(audio.wet)
        o.start(t0); w.start(t0); o.stop(t0 + 0.6); w.stop(t0 + 0.6)
        for (let i = 0; i < 9; i++) burst({ at, near: 1.8, band: 2600 + Math.random() * 900, q: 4, attack: 0.001, decay: 0.012, gain: 0.32, delay: k * 0.95 + i * 0.056, room: 0.3, kind: 'white', bus: 'voice' })
      }
    },
    blessing(i: number, at: P, o: { delay?: number; gain?: number } = {}) {
      if (!Number.isFinite(at.x + at.y + at.z)) return
      return audio.play(VOICES[((i % 6) + 6) % 6], { bus: 'voice', at, near: 2.6, gain: o.gain ?? 1, room: 0.55, delay: o.delay ?? 0, highpass: 110, rate: PITCH[((i % 6) + 6) % 6] })
    },
    voice(name: 'throat' | 'sigh' | 'laugh', at: P, gain = 1, delay = 0) { if (!Number.isFinite(at.x + at.y + at.z)) return; return audio.play(V + name + '.m4a', { bus: 'voice', at, near: 2.2, gain: gain * 1.25, room: 0.55, delay, highpass: name === 'laugh' ? 240 : 90 }) },
    /** A mouth opening much further than anybody meant it to. Without `at` it is your own. */
    yawn(at?: P, pitch = 1, delay = 0) {
      const t = ctx.currentTime + delay, own = !at
      const o = ctx.createOscillator(); o.setPeriodicWave(ctx.createPeriodicWave(new Float32Array(32).map((_, i) => (i ? 1 / Math.pow(i, 1.5) : 0)), new Float32Array(32)))
      o.frequency.setValueAtTime(150 * pitch, t); o.frequency.linearRampToValueAtTime(212 * pitch, t + 0.75); o.frequency.exponentialRampToValueAtTime(104 * pitch, t + 2.1)
      const j = ctx.createBufferSource(); j.buffer = audio.noise('brown', 6); const jg = ctx.createGain(); jg.gain.value = 45; j.connect(jg).connect(o.detune)
      const wind = ctx.createBufferSource(); wind.buffer = audio.noise('pink', 5); const wg = ctx.createGain(); wg.gain.value = 0.55; wind.connect(wg)
      const og = ctx.createGain(); og.gain.setValueAtTime(0.12, t); og.gain.linearRampToValueAtTime(1, t + 0.8); og.gain.linearRampToValueAtTime(0.25, t + 2.1); o.connect(og)
      const a = ctx.createGain(); a.gain.setValueAtTime(0, t); a.gain.linearRampToValueAtTime(own ? 0.42 : 0.6, t + 0.35); a.gain.setValueAtTime(own ? 0.42 : 0.6, t + 1.1); a.gain.exponentialRampToValueAtTime(0.001, t + 2.2)
      // the mouth: narrow, then as wide as it goes, then shut
      for (const [f0, f1, f2, q, g] of [[330, 760, 360, 5, 1], [900, 1240, 760, 6, 0.6], [2500, 2700, 2300, 7, 0.25]]) { const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.Q.value = q; f.frequency.setValueAtTime(f0, t); f.frequency.linearRampToValueAtTime(f1, t + 0.8); f.frequency.linearRampToValueAtTime(f2, t + 2.1); const v = ctx.createGain(); v.gain.value = g; og.connect(f); wg.connect(f); f.connect(v).connect(a) }
      let out: AudioNode = a
      if (at) { const p = ctx.createPanner(); p.panningModel = 'HRTF'; p.distanceModel = 'inverse'; p.refDistance = 2.2; p.positionX.value = at.x; p.positionY.value = at.y; p.positionZ.value = at.z; out = a.connect(p) }
      out.connect(audio.buses.voice.input)
      const r = ctx.createGain(); r.gain.value = own ? 0.1 : 0.5; out.connect(r).connect(audio.wet)
      for (const n of [o, j, wind]) { n.start(t); n.stop(t + 2.3) }
      if (own) burst({ band: 1900, q: 5, attack: 0.001, decay: 0.014, gain: 0.16, room: 0, delay: 0.62, kind: 'white', bus: 'voice' })
    },
    /** The real one. Air, chest and a room full of oak answering. */
    sneeze() {
      const b = (o: Parameters<typeof burst>[0]) => burst({ bus: 'voice', ...o })
      // two people's, slowed down until they are one large person's
      audio.play('sneeze-05', { bus: 'voice', gain: 0.7, room: 0.55, rate: 0.88 })
      audio.play('sneeze-04', { bus: 'voice', gain: 0.45, room: 0.5, rate: 0.72 })
      b({ band: 1500, to: 700, q: 0.5, attack: 0.004, decay: 0.24, gain: 0.45, room: 0.5 })
      b({ band: 420, to: 190, q: 0.7, attack: 0.004, decay: 0.3, gain: 0.45, room: 0.5 })
      body({ from: 210, to: 88, decay: 0.28, gain: 0.3, room: 0.5 })
      body({ from: 74, to: 31, decay: 0.7, gain: 0.42, room: 0.4 })
    },
    /** What the air does afterwards: thousands of sheets, one long shuffling breath. */
    storm(seconds: number, hush: number) {
      const roar = audio.hiss({ kind: 'pink', bus: 'foley', gain: 0, lowpass: 5200, highpass: 420, room: 0.5 })
      // a gust, then nothing while it all hangs there, then every sheet of it
      roar.gain(0.4, 0.05)
      setTo(0.3, () => roar.gain(0.004, 0.25)); setTo(hush, () => roar.gain(0.5, 0.45)); setTo(hush + 0.9, () => roar.gain(0.2, 2.2)); setTo(hush + 3.6, () => { roar.gain(0.05, 5); roar.lowpass(2600, 5) }); setTo(seconds, () => roar.stop(5))
    },
    rustle(k: number) {
      const at = { x: -4 + Math.random() * 8, y: 1 + Math.random() * 3, z: -1 - Math.random() * 11 }
      burst({ at, near: 2.2, band: 2200 + Math.random() * 2600, to: 1300, q: 0.9, attack: 0.01 + Math.random() * 0.05, decay: 0.08 + Math.random() * 0.2, gain: 0.5 * k, room: 0.45, kind: 'white' })
    },
    thump(at: P, g: number, delay = 0) {
      body({ at, near: 2.4, from: 150 + Math.random() * 40, to: 62, decay: 0.16, gain: 0.9 * g, room: 0.6, delay })
      burst({ at, near: 2.4, band: 700, to: 300, q: 0.7, attack: 0.002, decay: 0.09, gain: 1.1 * g, room: 0.6, delay })
      burst({ at, near: 2.4, band: 2400, to: 1400, q: 0.8, attack: 0.002, decay: 0.05, gain: 0.35 * g, room: 0.5, kind: 'white', delay })
    },
    creak(at: P, k: number) {
      // stick and slip: the clicks get closer together as it moves faster
      const n = Math.floor(6 + k * 16)
      let d = 0
      for (let i = 0; i < n; i++) { d += (0.075 - k * 0.045) * (0.6 + Math.random() * 0.8); burst({ at, near: 3.4, band: 520 + k * 260 + Math.random() * 90, q: 9, attack: 0.001, decay: 0.03, gain: 1.4 * (0.5 + k * 0.5), room: 0.7, delay: d }) }
    },
    crash(at: P) {
      body({ at, near: 5, from: 92, to: 27, decay: 1.1, gain: 0.72, room: 0.75 })
      burst({ at, near: 5, band: 380, to: 130, q: 0.5, attack: 0.003, decay: 0.7, gain: 1.2, room: 0.85 })
      burst({ at, near: 5, band: 1700, to: 800, q: 0.6, attack: 0.002, decay: 0.28, gain: 1.25, room: 0.8, kind: 'white' })
      // everything that was on it arrives a moment later
      for (let i = 0; i < 22; i++) { const k = Math.random(); api.thump({ x: at.x + (Math.random() - 0.5) * 2.4, y: 0.2, z: at.z + Math.random() * 2 - 0.6 }, 0.1 + 0.3 * (1 - k) * Math.random(), 0.05 + k * k * 1.5) }
    },
    /** A blind that has been let go of: cloth going round, faster and faster. */
    blind(at: P) {
      for (let i = 0, d = 0.2; i < 9; i++, d += 0.055 - i * 0.004) { burst({ at, near: 5, band: 1300 + i * 90, to: 700, q: 0.8, attack: 0.003, decay: 0.05, gain: 0.8, room: 0.7, delay: d, kind: 'white' }); if (i === 8) body({ at, near: 5, from: 190, to: 95, decay: 0.12, gain: 0.5, room: 0.7, delay: d }) }
    },
    /** Four wooden feet on old parquet: it grips, lets go, grips. */
    scrape(g: number, seconds: number, delay = 0) {
      const t = ctx.currentTime + delay
      const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.setValueAtTime(74, t); o.frequency.linearRampToValueAtTime(118, t + seconds * 0.35); o.frequency.linearRampToValueAtTime(58, t + seconds)
      const j = ctx.createBufferSource(); j.buffer = audio.noise('brown', 6); const jg = ctx.createGain(); jg.gain.value = 900; j.connect(jg).connect(o.detune)
      const w = ctx.createBufferSource(); w.buffer = audio.noise('pink', 5); const wg = ctx.createGain(); wg.gain.value = 0.7; w.connect(wg)
      const a = ctx.createGain(); a.gain.setValueAtTime(0, t); a.gain.linearRampToValueAtTime(g, t + 0.015); a.gain.setValueAtTime(g, t + seconds * 0.6); a.gain.exponentialRampToValueAtTime(0.0006, t + seconds)
      for (const [f, q, k] of [[310, 3, 1], [840, 5, 0.75], [1750, 4, 0.35]]) { const b = ctx.createBiquadFilter(); b.type = 'bandpass'; b.frequency.value = f; b.Q.value = q; const v = ctx.createGain(); v.gain.value = k; o.connect(b); wg.connect(b); b.connect(v).connect(a) }
      a.connect(audio.buses.foley.input); const r = ctx.createGain(); r.gain.value = 0.5; a.connect(r).connect(audio.wet)
      for (const n of [o, j, w]) { n.start(t); n.stop(t + seconds + 0.05) }
      body({ from: 130, to: 60, decay: 0.12, gain: g * 0.7, delay, room: 0.5 })
    },
    /** A bird putting itself in order. */
    ruffle(at: P) { for (let i = 0; i < 13; i++) burst({ at, near: 1.4, band: 1500 + Math.random() * 700, to: 900, q: 0.8, attack: 0.008, decay: 0.035, gain: 0.5 * Math.sin((i + 1) / 14 * Math.PI), room: 0.45, delay: 0.3 + i * 0.053, kind: 'pink' }) },
    wings(at: () => P, beats = 16) {
      for (let i = 0; i < beats; i++) { const p = at(); burst({ at: p, near: 3, band: 900 + Math.random() * 300, to: 480, q: 0.8, attack: 0.012, decay: 0.06, gain: 1.1 * (1 - i / 22), room: 0.7, delay: 0.02 + i * 0.105 + Math.random() * 0.012 }) }
    },
  }
  const waits: { at: number; f: () => void }[] = []
  function setTo(s: number, f: () => void) { waits.push({ at: ctx.currentTime + s, f }) }
  const pump = () => { for (let i = waits.length - 1; i >= 0; i--) if (ctx.currentTime >= waits[i].at) { waits[i].f(); waits.splice(i, 1) } }
  setInterval(pump, 60)
  return api
}
export type Sound = ReturnType<typeof sound>
export type At = THREE.Vector3
