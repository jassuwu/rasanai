import type * as THREE from 'three/webgpu'
import { audio, type Voice } from '@core/audio'
import { clamp, lerp, random, smooth } from '@core/feel'
import { samples } from '@core/samples.gen'
import { file } from '@core/files'

const { ctx } = audio
const rnd = random('ears')
const rate = ctx.sampleRate
const aim = (p: AudioParam, v: number, s = 0.02) => p.setTargetAtTime(v, ctx.currentTime, s)
const make = (seconds: number, f: (t: number, i: number) => number, channels = 1) => {
  const n = Math.floor(seconds * rate)
  const b = ctx.createBuffer(channels, n, rate)
  for (let c = 0; c < channels; c++) { const d = b.getChannelData(c); let peak = 1e-6; for (let i = 0; i < n; i++) { d[i] = f(i / rate, i); peak = Math.max(peak, Math.abs(d[i])) } for (let i = 0; i < n; i++) d[i] *= 0.9 / peak }
  return b
}

/** Something struck: a handful of ringing modes, a click of contact, and the thing it was put down on. */
function struck(o: { modes: number[]; ring: number; tilt: number; click: number; body?: [number, number]; seconds?: number }) {
  const list = o.modes.map((f, i) => ({ f: f * rnd.range(0.985, 1.015), a: Math.pow(o.tilt, i) * rnd.range(0.5, 1), d: o.ring * Math.pow(0.72, i) * rnd.range(0.8, 1.2), p: rnd() * 6.28, b: rnd.range(0.6, 3.5) }))
  let lp = 0
  return make(o.seconds ?? 0.6, (t) => {
    let s = 0
    // two nearly equal modes beat against each other, which is what makes thin metal sound thin
    for (const m of list) s += m.a * Math.exp(-t / m.d) * (Math.sin(6.2832 * m.f * t + m.p) + 0.7 * Math.sin(6.2832 * (m.f + m.b) * t))
    const w = Math.random() * 2 - 1
    lp += (w - lp) * 0.5
    s += lp * o.click * Math.exp(-t / 0.0022)
    if (o.body) s += o.body[1] * Math.sin(6.2832 * o.body[0] * t * (1 - t * 0.5)) * Math.exp(-t / 0.035) + o.body[1] * 0.5 * lp * Math.exp(-t / 0.018)
    return s * Math.min(1, t * 4000)
  })
}

/** A steady stretch of a real pour, its ends folded together so that it never stops. Silence until it has arrived. */
const realPour = (async () => {
  const from = 0.35, length = 3.6, fold = 0.3
  const s = samples['pour-water-01']
  if (!s) return null
  const b = await ctx.decodeAudioData(await (await fetch(file(s.url))).arrayBuffer())
  const n = Math.floor(length * rate), f = Math.floor(fold * rate), d = b.getChannelData(0), at = Math.floor(from * rate)
  const out = ctx.createBuffer(1, n, rate), x = out.getChannelData(0)
  let sum = 0
  for (let i = 0; i < n; i++) { const k = Math.min(1, i / f); x[i] = d[at + i] * Math.sqrt(k) + (i < f ? d[at + n + i] * Math.sqrt(1 - k) : 0); sum += x[i] * x[i] }
  const g = 0.22 / Math.sqrt(sum / n)
  for (let i = 0; i < n; i++) x[i] *= g
  return out
})().catch(() => null)

/** Tea landing in a cup: noise that the air above the tea turns into a note. The shorter the air, the higher the note. */
function pourVoice() {
  const out = ctx.createGain(); out.gain.value = 0
  const pan = ctx.createStereoPanner()
  // a cup this size has nothing to say below a hundred hertz
  const floor = ctx.createBiquadFilter(); floor.type = 'highpass'; floor.frequency.value = 110
  // one heavy drop can ring the whole cup; it may be loud, never louder than the rush
  const ceiling = ctx.createWaveShaper(); ceiling.curve = Float32Array.from({ length: 1025 }, (_, i) => 0.6 * Math.tanh(((i / 512 - 1) * 2) / 0.6)); ceiling.oversample = '2x'
  const into = ctx.createGain(); into.gain.value = 0.5
  out.connect(floor).connect(into).connect(ceiling).connect(pan).connect(audio.buses.foley.input)
  const send = ctx.createGain(); send.gain.value = 0.16
  pan.connect(send).connect(audio.wet)

  const src = ctx.createBufferSource(); src.buffer = audio.noise('pink', 6); src.loop = true
  // droplets: separate little blows instead of a rush
  const patter = ctx.createBufferSource(); patter.loop = true
  { let e = 0, next = 0, a = 0; const n = Math.floor(rate * 3); patter.buffer = make(3, (_t, i) => { if (i >= next && i < n - 900) { a = rnd.range(0.3, 1); e = 1; next = i + rate * rnd.range(0.004, 0.02) } e *= 0.9925; return (Math.random() * 2 - 1) * e * a }) }
  const smoothG = ctx.createGain(), patterG = ctx.createGain(); patterG.gain.value = 0
  // turbulence: the rush is never even
  const flutter = ctx.createBufferSource(); flutter.loop = true
  { let l = 0, l2 = 0; flutter.buffer = make(4, () => { l += (Math.random() * 2 - 1 - l) * 0.0022; l2 += (l - l2) * 0.02; return l2 }) }
  const flutterG = ctx.createGain(); flutterG.gain.value = 0.55
  const rush = ctx.createGain(); rush.gain.value = 1
  flutter.connect(flutterG).connect(rush.gain)
  src.connect(smoothG).connect(rush)
  patter.connect(patterG).connect(rush)
  // the grain of a recorded pour, without the note it was recorded at
  const grain = ctx.createBiquadFilter(); grain.type = 'highpass'; grain.frequency.value = 650; grain.Q.value = 0.5
  const grainG = ctx.createGain(); grainG.gain.value = 0
  grain.connect(grainG).connect(rush)
  let real = 0
  realPour.then((b) => { if (!b) return; const s = ctx.createBufferSource(); s.buffer = b; s.loop = true; s.playbackRate.value = 0.94 + rnd() * 0.12; s.connect(grain); s.start(0, rnd() * 3); real = 1 })

  const tones = [1, 2.93, 4.85, 6.7].map((k, i) => {
    const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.Q.value = [15, 11, 8, 6][i]
    const g = ctx.createGain(); g.gain.value = [2.5, 1.0, 0.5, 0.26][i]
    rush.connect(f).connect(g).connect(out)
    return { f, g, k, full: g.gain.value }
  })
  const wash = ctx.createBiquadFilter(); wash.type = 'bandpass'; wash.Q.value = 0.55; wash.frequency.value = 3200
  const washG = ctx.createGain(); washG.gain.value = 0.2
  rush.connect(wash).connect(washG).connect(out)
  const body = ctx.createBiquadFilter(); body.type = 'lowpass'; body.frequency.value = 330; body.Q.value = 0.8
  const bodyG = ctx.createGain(); bodyG.gain.value = 0.16
  rush.connect(body).connect(bodyG).connect(out)
  src.start(); patter.start(); flutter.start()

  let nextBubble = 0
  return {
    /** Every number is the simulation's own. */
    set(o: { flow: number; speed: number; column: number; radius: number; froth: number; beads: number; pan: number; loud?: number; /** 0 to 1: thin tea patters, tea that has been pulled falls heavily. */ full?: number }) {
      const q = clamp(o.flow / 80e-6, 0, 1.4)
      const hit = clamp(o.speed / 4.4, 0.1, 1.2)
      const f1 = 343 / (4 * (Math.max(0.006, o.column) + 0.61 * o.radius))
      const soft = clamp(o.froth)
      for (const t of tones) {
        aim(t.f.frequency, Math.min(9500, f1 * t.k), 0.03)
        // froth swallows the note: the pour goes from ringing to hushed
        aim(t.f.Q, lerp(t.k < 2 ? 15 : 9, 4.5, soft), 0.1)
        aim(t.g.gain, t.full * lerp(1, t.k < 2 ? 0.62 : 0.25, soft), 0.1)
      }
      aim(wash.frequency, lerp(2300, 4700, hit) * lerp(1, 0.62, soft), 0.05)
      aim(washG.gain, (0.09 + hit * hit * 0.34) * lerp(1, 0.55, soft), 0.05)
      aim(bodyG.gain, (0.1 + 0.18 * hit) * (1 + 1.1 * (o.full ?? 0)), 0.05)
      aim(smoothG.gain, (1 - o.beads * 0.8) * (1 - real * 0.45), 0.05)
      aim(grainG.gain, real * (0.8 - o.beads * 0.3), 0.05)
      aim(patterG.gain, o.beads, 0.05)
      aim(pan.pan, clamp(o.pan, -0.5, 0.5), 0.05)
      aim(out.gain, q > 0.004 ? Math.pow(q, 0.55) * (0.3 + 0.7 * hit) * 0.42 * (o.loud ?? 1) : 0, q > 0.004 ? 0.025 : 0.05)
      // air dragged under rings as it closes: small bubbles high, big ones low, each one rising a little
      if (q > 0.02) {
        const now = ctx.currentTime
        if (nextBubble < now) nextBubble = now
        while (nextBubble < now + 0.03) {
          const r = rnd.range(0.0007, 0.0032) * (0.7 + hit * 0.5)
          bubble(3.26 / r, 0.05 * Math.pow(q, 0.5) * hit * (o.loud ?? 1) * rnd.range(0.3, 1), nextBubble, pan, 1 - soft * 0.4)
          nextBubble += rnd.range(0.2, 1.8) / (14 + 46 * q * hit)
        }
      }
    },
  }
}

function bubble(f: number, gain: number, at: number, to: AudioNode, bright = 1) {
  const o = ctx.createOscillator(), g = ctx.createGain()
  const d = clamp(26 / f, 0.006, 0.09)
  // a gain starts at 1, and a fade asked for too late begins from there: silent first, and never in the past
  g.gain.value = 0
  at = Math.max(at, ctx.currentTime + 0.005)
  o.frequency.setValueAtTime(f * bright, at)
  o.frequency.linearRampToValueAtTime(f * bright * rnd.range(1.05, 1.3), at + d * 2)
  g.gain.setValueAtTime(0, at)
  g.gain.linearRampToValueAtTime(gain, at + 0.0015)
  g.gain.setTargetAtTime(0, at + 0.0015, d * 0.5)
  o.connect(g).connect(to)
  o.start(at); o.stop(at + d * 5)
  o.onended = () => g.disconnect()
}

/** A two-stroke scooter somewhere up the lane. Each beat is one compression; it only fires when it feels like it. */
function scooter() {
  const chug = (fire: number) => { let l = 0, l2 = 0; const f = rnd.range(62, 84); return make(0.13, (t) => { const w = Math.random() * 2 - 1; l += (w - l) * lerp(0.05, 0.16, fire); l2 += (l - l2) * 0.3; return (l2 * 2.4 * Math.exp(-t / lerp(0.012, 0.03, fire)) + fire * 0.8 * Math.sin(6.2832 * f * t) * Math.exp(-t / 0.03)) * Math.min(1, t * 900) }) }
  const dead = Array.from({ length: 4 }, () => chug(0.12)), live = Array.from({ length: 6 }, () => chug(1))
  let l = 0
  const ratchet = make(0.34, (t) => { l += (Math.random() * 2 - 1 - l) * 0.6; return l * Math.exp(-t * 7) * (0.4 + 0.6 * Math.abs(Math.sin(t * 190 * (1 - t)))) })
  return {
    dead, live, ratchet,
    /** One hopeful kick. */
    kick(at: THREE.Vector3, luck: number) {
      audio.playBuffer(ratchet, { at, near: 3.6, gain: 0.34, rate: rnd.range(0.85, 1.05), lowpass: 2600, room: 0.7, bus: 'world' })
      const n = 4 + Math.floor(luck * 7)
      let t = 0.06
      for (let i = 0; i < n; i++) {
        const k = i / n
        const alive = rnd() < luck * 0.6
        audio.playBuffer(rnd.pick(alive ? live : dead), { at, near: 3.6, gain: (alive ? 0.85 : 0.55) * (1 - k * 0.75), rate: rnd.range(0.88, 1.06) * (1.1 - k * 0.25), delay: t, lowpass: 1900, room: 0.8, bus: 'world' })
        t += lerp(0.07, 0.17, k) * rnd.range(0.9, 1.15)
      }
    },
  }
}

export function sound(at: { boiler: THREE.Vector3; kettle: THREE.Vector3; bus: THREE.Vector3; lane: THREE.Vector3; dog: THREE.Vector3 }) {
  audio.room({ seconds: 0.55, damp: 0.72, early: 0.4, level: 0.55, pre: 0.012 })
  const steel = Array.from({ length: 5 }, () => struck({ modes: [893, 1710, 2790, 4120, 5760, 7480], ring: 0.16, tilt: 0.66, click: 0.9, body: [168, 0.7] }))
  const steelHeld = Array.from({ length: 5 }, () => struck({ modes: [940, 1840, 3010, 4390, 6020], ring: 0.045, tilt: 0.7, click: 0.6, seconds: 0.3 }))
  const ting = struck({ modes: [2350, 3980, 5240, 6890], ring: 0.32, tilt: 0.55, click: 0.12, seconds: 1 })
  const cup = Array.from({ length: 5 }, () => struck({ modes: [2140, 3420, 5210, 7350, 9100], ring: 0.075, tilt: 0.62, click: 0.7, body: [205, 0.85], seconds: 0.35 }))
  const cupHeld = Array.from({ length: 4 }, () => struck({ modes: [2650, 4210, 6330, 8420], ring: 0.05, tilt: 0.6, click: 0.35, seconds: 0.2 }))
  const splat = Array.from({ length: 5 }, () => { let l = 0; const k = rnd.range(0.16, 0.34); return make(0.16, (t) => { l += (Math.random() * 2 - 1 - l) * k; return l * Math.exp(-t / 0.022) * Math.min(1, t * 1500) + 0.3 * Math.sin(6.28 * 190 * t) * Math.exp(-t / 0.012) }) })
  const drip = Array.from({ length: 4 }, () => { const f = rnd.range(900, 1700); return make(0.09, (t) => Math.sin(6.2832 * f * t * (1 + t * 4)) * Math.exp(-t / 0.014) + (Math.random() * 2 - 1) * 0.5 * Math.exp(-t / 0.002)) })
  const bike = scooter()
  const main = pourVoice()
  const small = pourVoice()
  const beds: Voice[] = []
  let calm = 0
  let kickIn = 9
  let kicks = 0
  let started = false
  let engine = 0
  let nextBeat = 0
  let bubbling = 0
  let simmer: Voice, rolling: Voice, jetHiss: Voice, burner: Voice, far: Voice, idle: Voice, breath: Voice, wind: Voice, birds: Voice
  let barkIn = 21
  const boil = ctx.createGain(); boil.gain.value = 0.5
  const boilP = ctx.createPanner(); boilP.refDistance = 0.7; boilP.positionX.value = at.boiler.x; boilP.positionY.value = at.boiler.y - 0.3; boilP.positionZ.value = at.boiler.z
  boil.connect(boilP).connect(audio.buses.world.input)

  const diesel = make(3.2, (() => { let l = 0, l2 = 0, ph = 0, e = 0, a = 1; return (t: number) => { ph += (26.5 + Math.sin(t * 1.96) * 0.4) / rate; if (ph >= 1) { ph -= 1; e = 1; a = rnd.range(0.65, 1) } e *= 0.9984; const w = Math.random() * 2 - 1; l += (w - l) * 0.05; l2 += (l - l2) * 0.09; return l2 * (0.25 + e * a * 1.3) + e * a * 0.12 * Math.sin(ph * 6.28) } })())

  return {
    begin() {
      const bed = (v: Voice) => { beds.push(v); return v }
      far = bed(audio.hiss({ kind: 'brown', gain: 0.05, lowpass: 260, highpass: 70, bus: 'world', room: 0.3, fade: 2 }))
      wind = bed(audio.hiss({ kind: 'pink', gain: 0.012, lowpass: 900, highpass: 200, bus: 'world', room: 0.2, fade: 3 }))
      simmer = bed(audio.hiss({ kind: 'brown', gain: 0.15, lowpass: 480, highpass: 150, at: at.boiler, near: 0.7, bus: 'world', room: 0.15, fade: 2 }))
      rolling = bed(audio.play('water-boiling', { gain: 0, lowpass: 1700, highpass: 120, at: at.boiler, near: 0.7, bus: 'world', room: 0.12 }))
      birds = bed(audio.play('morning-birds-street', { gain: 0, highpass: 160, bus: 'world', room: 0.25 }))
      audio.load(...Object.keys(samples).filter((n) => /^(glass-set|spoon-steel|dog-far)-/.test(n))).catch(() => {})
      jetHiss = bed(audio.hiss({ kind: 'white', gain: 0.02, lowpass: 9000, highpass: 3600, at: at.boiler, near: 0.7, bus: 'world', room: 0.1, fade: 2 }))
      burner = bed(audio.hiss({ kind: 'pink', gain: 0.055, lowpass: 1100, highpass: 240, at: at.kettle, near: 0.7, bus: 'world', room: 0.1, fade: 2 }))
      idle = bed(audio.playBuffer(diesel, { loop: true, gain: 0.26, lowpass: 420, highpass: 65, at: at.bus, near: 2.6, bus: 'world', room: 0.5, fade: 3 }))
      breath = bed(audio.hiss({ kind: 'pink', gain: 0, lowpass: 1500, highpass: 260, room: 0.05 }))
    },
    pour: main.set, glass: small.set,
    steel(gain: number, held = false, x = 0) {
      if (!held) audio.pick('spoon-steel', { gain: gain * 0.5, pan: clamp(x, -0.6, 0.6), rate: 0.62, lowpass: 6500, room: 0.25 })
      audio.playBuffer(rnd.pick(held ? steelHeld : steel), { gain, pan: clamp(x, -0.6, 0.6), rate: rnd.range(0.95, 1.06), room: 0.2 })
    },
    cup(gain: number, held = false, x = 0) {
      if (!held) audio.pick('glass-set', { gain: gain * 1.5, pan: clamp(x, -0.6, 0.6), rate: 1.22, room: 0.2 })
      audio.playBuffer(rnd.pick(held ? cupHeld : cup), { gain, pan: clamp(x, -0.6, 0.6), rate: rnd.range(0.94, 1.07), room: 0.2 })
    },
    splat(gain: number, x: number) { audio.playBuffer(rnd.pick(splat), { gain: Math.min(0.5, gain), pan: clamp(x, -0.6, 0.6), rate: rnd.range(0.8, 1.3), room: 0.12 }) },
    drip(gain: number, x: number) { audio.playBuffer(rnd.pick(drip), { gain, pan: clamp(x, -0.6, 0.6), rate: rnd.range(0.7, 1.2), lowpass: 3500, room: 0.35 }) },
    /** Two pushes of a thumb on a bicycle bell, across the road. */
    bell(x: number) { if (far) for (const [i, d] of [0, 0.075, 0.15, 0.34, 0.415, 0.49].entries()) audio.playBuffer(ting, { gain: 0.1 * (i % 3 === 2 ? 1 : 0.7) * (1 - calm * 0.72), rate: 1 + (i % 2) * 0.006, delay: d, at: { x, y: 0.9, z: -4.8 }, near: 2.4, lowpass: 5200, room: 0.5, bus: 'world' }) },
    breathe(v: number) { breath?.gain(v * 0.2, 0.08); breath?.lowpass(lerp(700, 1900, v), 0.1) },
    /** The world leans in while the rope is whole. */
    hush(v: number) { calm = v },
    catchEngine() { started = true },
    get kicks() { return kicks },
    step(dt: number, t: number, morning: number) {
      if (!far) return
      const k = 1 - calm * 0.72
      far.gain(0.05 * k * (1 + morning * 0.5), 0.12)
      idle.gain(0.26 * k * (1 - smooth(morning, 0.35, 0.8)), 0.12)
      // the town wakes while you drink
      birds.gain((0.05 + 0.6 * smooth(morning, 0.05, 0.9)) * k, 0.2)
      rolling.gain(0.3 * k, 0.15)
      simmer.gain((0.1 + Math.sin(t * 0.7) * 0.035 + Math.sin(t * 1.9) * 0.02) * k, 0.12)
      jetHiss.gain((0.02 + 0.012 * Math.max(0, Math.sin(t * 0.43) * Math.sin(t * 0.31 + 2))) * k, 0.12)
      burner.gain(0.055 * k, 0.12)
      wind.gain(0.012 * k, 0.12)
      aim(boil.gain, 0.6 * k, 0.05)
      bubbling -= dt
      if (bubbling <= 0) { bubbling = rnd.range(0.03, 0.16); bubble(rnd.range(170, 520), rnd.range(0.03, 0.14), ctx.currentTime + 0.01, boil) }
      barkIn -= dt
      if (barkIn <= 0) { barkIn = rnd.range(26, 55); audio.pick('dog-far', { gain: 0.1 * k, at: at.dog, near: 6, lowpass: 2600, room: 0.7, bus: 'world' }) }
      kickIn -= dt
      if (!started && kickIn <= 0) {
        kicks++
        bike.kick(at.lane, clamp(kicks * 0.03 + morning * 0.5, 0, 0.7))
        kickIn = kicks % 3 === 0 ? rnd.range(16, 28) : rnd.range(1.3, 2.4)
      }
      if (started && engine < 1) {
        // it catches, coughs, settles, and goes to work
        engine += dt / 13
        const hz = lerp(9, 17, smooth(engine, 0, 0.12)) + 16 * smooth(engine, 0.5, 0.62) - 5 * smooth(engine, 0.62, 0.66) + 14 * smooth(engine, 0.68, 0.95)
        const now = ctx.currentTime
        if (nextBeat < now) nextBeat = now
        while (nextBeat < now + 0.04) {
          audio.playBuffer(rnd.pick(bike.live), { at: { x: at.lane.x + smooth(engine, 0.5, 1) * 26, y: at.lane.y, z: at.lane.z }, near: 2.2, gain: 0.62 * (1 - smooth(engine, 0.8, 1)), rate: rnd.range(0.92, 1.08) * lerp(0.9, 1.4, smooth(engine, 0.4, 1)), delay: nextBeat - now, lowpass: 1800, room: 0.6, bus: 'world' })
          nextBeat += (1 / hz) * rnd.range(0.94, 1.07)
        }
      }
    },
  }
}
export type Sound = ReturnType<typeof sound>
