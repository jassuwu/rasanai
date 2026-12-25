import { audio } from '@core/audio'
import { clamp, damp, lerp } from '@core/feel'
import type { Sounds } from './sound.ts'

const { ctx } = audio
const R = Math.random
type Ground = 'yard' | 'step' | 'hall' | 'stair' | 'landing'

/**
 * Outside the car. With your ear on a man's shoulder you hear him from the inside: his breath, his coat, and each foot
 * arriving through bone before it arrives through the air.
 */
export function homeSounds(s: Sounds) {
  const { render, struck, biquad, loop, ramp } = s
  const noise = () => R() * 2 - 1

  /** A leather sole: heel, the roll of the foot, and the grit under it. */
  const sole = (o: { heel: number; dull: number; grit: number; roll: number; ring: [number, number, number][] }) => {
    let a = 0, b = 0, c = 0, g = 0
    const ph = o.ring.map(() => R() * 6.28), toe = 0.085 + R() * 0.03, bits = Array.from({ length: 16 }, () => [0.01 + R() * 0.2, R()])
    return render(0.42, (t) => {
      const w = noise()
      a += (w - a) * o.dull; b += (a - b) * o.dull
      let v = b * 5 * Math.exp(-t * 48) * o.heel
      if (t > toe) v += b * 3 * Math.exp(-(t - toe) * 60) * o.roll
      for (let i = 0; i < o.ring.length; i++) v += Math.sin(6.283 * o.ring[i][0] * t + ph[i]) * o.ring[i][1] * Math.exp(-t * o.ring[i][2])
      c += (w - c) * 0.6; g = 0
      for (const [at, k] of bits) if (t > at) g += k * Math.exp(-(t - at) * 420)
      return v + (w - c) * g * o.grit
    })
  }
  const four = (f: () => AudioBuffer) => [f(), f(), f(), f()]
  const feet: Record<Ground, AudioBuffer[]> = {
    yard: four(() => sole({ heel: 0.8, dull: 0.2, grit: 1.1, roll: 0.7, ring: [[84, 0.3, 40]] })),
    step: four(() => sole({ heel: 1, dull: 0.26, grit: 0.5, roll: 0.6, ring: [[112, 0.3, 40]] })),
    hall: four(() => sole({ heel: 1, dull: 0.42, grit: 0.16, roll: 0.6, ring: [[138, 0.22, 46], [610 + R() * 90, 0.05, 80]] })),
    stair: four(() => sole({ heel: 0.9, dull: 0.3, grit: 0.22, roll: 0.9, ring: [[96, 0.34, 34], [205, 0.12, 52]] })),
    landing: four(() => sole({ heel: 0.6, dull: 0.2, grit: 0.1, roll: 0.8, ring: [[92, 0.3, 36]] })),
  }
  /** What reaches you through his shoulder. */
  const bone = four(() => struck(0.4, [[47 + R() * 7, 1, 15], [78, 0.4, 24]], 0, 900, 0.35))

  const metal = (hz: number, k = 1) => struck(0.5, [[hz, 0.5, 16 / k], [hz * 1.48, 0.34, 22 / k], [hz * 2.13, 0.3, 28 / k], [hz * 2.91, 0.18, 40 / k], [hz * 4.2, 0.1, 60 / k]], 0.3, 2600)
  const key = [2350, 2780, 3120, 3660, 4180].map((h) => metal(h, 1.3))
  const bolt = struck(0.3, [[620, 0.3, 60], [1240, 0.24, 80], [2100, 0.14, 120], [170, 0.7, 50]], 0.8, 700, 0.5)
  const latch = struck(0.2, [[880, 0.3, 90], [1700, 0.24, 120], [2900, 0.12, 180]], 0.8, 1100, 0.2)
  const rocker = struck(0.08, [[1450, 0.4, 190], [2600, 0.3, 260], [480, 0.4, 140]], 1, 1500, 0.2)
  const buckle = struck(0.16, [[1180, 0.3, 110], [2260, 0.26, 150], [3900, 0.14, 220]], 1, 1300, 0.25)
  const boom = (hz: number, len: number, tin: number) => struck(len, [[hz, 1, 13], [hz * 1.7, 0.5, 19], [hz * 2.9, 0.25, 30], [430, 0.08 * tin, 38], [760, 0.05 * tin, 46]], 0.5, 210, 1.2)
  const carThud = boom(68, 0.7, 1), carFront = boom(74, 0.7, 1), woodThud = boom(96, 0.6, 0.3)
  /** A hinge that wants oil: a stick and slip that slows as the door does. */
  const hinge = (seconds: number, hz: number, k: number) => { let ph = 0, y1 = 0, y2 = 0; return render(seconds, (t) => {
    const u = t / seconds, speed = Math.sin(Math.PI * Math.min(1, u * 1.02)) ** 0.7
    ph += ((26 + 60 * speed + 9 * Math.sin(u * 23)) * (1 + 0.02 * noise())) / ctx.sampleRate
    const x = ph % 1 < 0.05 ? 1 : 0, f = hz * (1 + 0.16 * Math.sin(u * 5 + 0.6)), r = 0.9965, w = (6.283 * f) / ctx.sampleRate
    const y = x * 0.05 + 2 * r * Math.cos(w) * y1 - r * r * y2
    y2 = y1; y1 = y
    return y * speed * k + noise() * 0.012 * speed
  }, 0.6) }
  const creakFront = hinge(1.3, 640, 1), creakRoom = hinge(1.6, 930, 0.8), creakClose = hinge(2.7, 860, 0.8), creakCar = hinge(0.9, 300, 1)
  /** Cloth pulled over cloth, in one breath. */
  const sweep = (seconds: number, bright: number, humps: number) => { let a = 0, b = 0; return render(seconds, (t) => { const w = noise(); a += (w - a) * bright; b += (a - b) * 0.04; const u = t / seconds; return (a - b) * Math.pow(Math.sin(Math.PI * u), 0.8) * (0.55 + 0.45 * Math.sin(u * humps * 6.283 + 1)) }, 0.8) }
  const shifts = [sweep(0.34, 0.3, 1), sweep(0.42, 0.24, 2), sweep(0.3, 0.36, 1), sweep(0.5, 0.2, 2)], cover = sweep(1.5, 0.22, 3), pillow = sweep(0.8, 0.14, 1)
  /** Breath let out through a closed mouth, by somebody lifting something. */
  const voiced = (seconds: number, hz: number, drop: number, voice: number, air: number) => { let ph = 0, a = 0, b = 0, y1 = 0, y2 = 0; return render(seconds, (t) => {
    const u = t / seconds, e = Math.pow(Math.sin(Math.PI * Math.pow(u, 0.6)), 1.2)
    ph += (hz * (1 - drop * u) * (1 + 0.012 * noise())) / ctx.sampleRate
    const saw = (ph % 1) < 0.35 ? Math.sin(((ph % 1) / 0.35) * Math.PI) : 0, w = noise()
    a += (w - a) * 0.25; b += (a - b) * 0.05
    const x = saw * voice + (a - b) * air, f = 330, r = 0.985, k = (6.283 * f) / ctx.sampleRate
    const y = x * 0.03 + 2 * r * Math.cos(k) * y1 - r * r * y2; y2 = y1; y1 = y
    return (y + x * 0.12) * e
  }, 0.6) }
  const heave = voiced(0.55, 118, 0.22, 0.6, 1.1), hum = voiced(0.7, 104, -0.1, 1, 0.2), amused = voiced(0.38, 112, 0.1, 0.12, 1.2)

  // Night outside, and the quiet of a house at night inside it.
  const nightBus = ctx.createGain(); nightBus.gain.value = 0
  nightBus.connect(audio.buses.world.input)
  // A real suburb at night, and the hum of it.
  const insects = audio.play('night-suburb', { bus: 'world', loop: true, gain: 0, lowpass: 700 })
  const airBand = biquad('lowpass', 380, 0.4); airBand.connect(nightBus)
  loop(audio.noise('pink', 7), airBand, 0.16)
  const houseBus = ctx.createGain(); houseBus.gain.value = 0; houseBus.connect(audio.buses.world.input)
  const fridge = biquad('lowpass', 210, 1.4); fridge.connect(houseBus); loop(audio.noise('brown', 5), fridge, 0.12)
  const fanBus = ctx.createGain(); fanBus.gain.value = 0; const fanBand = biquad('bandpass', 260, 0.6); fanBand.connect(fanBus).connect(audio.buses.world.input); const fanAir = loop(audio.noise('pink', 6), fanBand, 0.5)
  // Him, breathing
  const his = biquad('bandpass', 520, 0.9), hisGain = ctx.createGain(); hisGain.gain.value = 0; his.connect(hisGain).connect(audio.buses.foley.input); loop(audio.noise('pink', 5), his, 1)

  let close = 0, closeTo = 0, fanTo = 0, fan = 0, nightTo = 0, night = 0, houseTo = 0, house = 0, muffled = 1
  const say = (offset: number, duration: number, gain: number, lowpass: number, pan = 0, room = 0.4) => audio.play('/worlds/backseat/voices-home.m4a', { bus: 'voice', offset, seconds: duration, gain, lowpass, pan, room, fade: 0.03 })
  const hit = s.hit
  void audio.load('car-door-open', 'car-door-close', ...Array.from({ length: 6 }, (_, i) => 'fabric-rub-0' + (i + 1)), ...Array.from({ length: 11 }, (_, i) => 'stair-step-' + String(i + 1).padStart(2, '0')), ...Array.from({ length: 8 }, (_, i) => 'switch-click-0' + (i + 1)))
  const h = {
    say,
    /** 0 with the car shut round you, 1 once you are out in it. */
    outside(k: number) { muffled = 1 - k },
    night(k: number) { nightTo = k },
    /** How close he is: held, or gone. */
    held(k: number) { closeTo = k },
    foot(ground: Ground, gain: number, side: number, from?: number) {
      const far = from === undefined ? 0 : clamp(Math.abs(from + 19.3) / 5)
      const b = feet[ground][Math.floor(R() * 4)]
      hit(b, gain * lerp(0.42, 0.2, far), { pan: from === undefined ? side * 0.12 : 0.45, lowpass: lerp(5200, 1800, far), room: 0.5 + far * 0.4, rate: 0.96 + R() * 0.08 })
      if (ground === 'stair' || ground === 'step') audio.pick('stair-step', { gain: gain * lerp(0.3, 0.12, far), lowpass: lerp(3200, 1300, far), pan: from === undefined ? side * 0.12 : 0.45, room: 0.6 })
      if (from === undefined) hit(bone[Math.floor(R() * 4)], gain * 0.5, { lowpass: 210, room: 0 })
    },
    cloth(k: number) { if (R() < 0.3) audio.pick('fabric-rub', { gain: 0.16 * k, lowpass: 2600, pan: -0.25, seconds: 0.5 + R() * 0.5, offset: R() * 1.2, fade: 0.08, room: 0.05 }); hit(shifts[Math.floor(R() * 4)], 0.2 * k * (0.6 + 0.4 * R()), { lowpass: 3600, pan: -0.25 + R() * 0.2, room: 0.05, rate: 0.85 + R() * 0.3 }) },
    effort() { hit(heave, 0.26, { lowpass: 1500, pan: -0.2, room: 0.15 }) },
    hum() { hit(hum, 0.16, { lowpass: 900, pan: -0.2, room: 0.15 }) },
    smile() { hit(amused, 0.17, { lowpass: 2200, pan: -0.2, room: 0.12 }) },
    /** "He's getting heavy, this one." */
    heavy() { say(21.1, 1.3, 0.9, 2600, -0.2, 0.35) },
    belt(pan: number) { hit(buckle, 0.2, { pan, lowpass: 5000, room: 0.3 }); hit(shifts[1], 0.13, { pan, delay: 0.09, rate: 1.5, lowpass: 4200 }) },
    brake() { for (let i = 0; i < 9; i++) hit(latch, 0.07 + i * 0.006, { pan: 0.06, delay: i * 0.034, rate: 0.8 + i * 0.02, lowpass: 3000, room: 0.2 }) },
    carOpen(front: boolean, pan: number) { audio.play('car-door-open', { gain: front ? 0.3 : 0.5, pan, lowpass: front ? 1800 : 5200, room: 0.3 }); hit(latch, 0.3, { pan, rate: 0.62, lowpass: 3400, room: 0.3 }); hit(creakCar, 0.10, { pan, delay: 0.08, lowpass: 1800, rate: front ? 1.1 : 0.94 }) },
    carShut(front: boolean, pan: number, gain = 0.5) { audio.play('car-door-close', { gain: gain * 0.9, pan, lowpass: front ? 1300 : 4200, room: 0.4 }); hit(front ? carFront : carThud, gain, { pan, lowpass: front ? 700 : 1600, room: 0.4 }); hit(latch, gain * 0.24, { pan, delay: 0.012, rate: 0.55, lowpass: 2400 }) },
    carDoor() { h.carShut(false, 0.35, 0.42) },
    keys(i: number) { const n = i ? 7 : 11; let t = 0; for (let k = 0; k < n; k++) { t += 0.03 + R() * (i ? 0.1 : 0.15); hit(key[Math.floor(R() * 5)], (0.03 + 0.07 * R()) * (i ? 0.8 : 1), { delay: t, pan: 0.3, lowpass: 7600, room: 0.5, rate: 0.94 + R() * 0.12 }) } if (i) hit(latch, 0.12, { delay: t + 0.12, rate: 1.4, pan: 0.3 }) },
    lock() { hit(bolt, 0.3, { pan: 0.3, lowpass: 3800, room: 0.6 }); hit(bolt, 0.24, { pan: 0.3, delay: 0.3, rate: 0.9, lowpass: 3600, room: 0.6 }) },
    door(which: 'front' | 'room', open: 0 | 1) {
      if (which === 'front') { if (open) { hit(latch, 0.2, { rate: 0.8, pan: 0.2, room: 0.6 }); hit(creakFront, 0.16, { delay: 0.1, pan: 0.2, lowpass: 3000, room: 0.8 }) } else { hit(woodThud, 0.4, { lowpass: 900, room: 0.8 }); hit(latch, 0.12, { delay: 0.02, rate: 0.7, room: 0.7 }) } } else if (open) hit(creakRoom, 0.13, { pan: 0.15, lowpass: 3400, room: 0.5 })
      else hit(creakClose, 0.10, { pan: 0.45, lowpass: 2600, room: 0.6 })
    },
    click() { audio.pick('switch-click', { gain: 0.3, pan: 0.25, lowpass: 6500, room: 0.7 }); hit(rocker, 0.12, { pan: 0.25, lowpass: 5200, room: 0.7 }) },
    pillow() { hit(pillow, 0.32, { lowpass: 1900, room: 0.1 }) },
    blanket() { hit(cover, 0.28, { lowpass: 3000, room: 0.12 }) },
    /** Down the stairs, a voice below, a switch. The house goes on without you. */
    leaving() { closeTo = 0; let t = 0; for (let i = 0; i < 13; i++) { t += 0.52 + R() * 0.12; hit(feet.stair[i % 4], 0.10 * (1 - i / 17), { delay: t, pan: 0.5, lowpass: 900 - i * 45, room: 0.9 }) } window.setTimeout(() => say(8.7, 2.4, 0.16, 420, 0.5, 0.9), (t + 1.2) * 1000) },
    room(name: 'yard' | 'hall' | 'stairs' | 'bedroom') {
      const r = { yard: { seconds: 0.5, damp: 0.8, level: 0.25, early: 0.2, pre: 0.012 }, hall: { seconds: 1.0, damp: 0.42, level: 0.6, early: 0.7, pre: 0.006 }, stairs: { seconds: 1.4, damp: 0.4, level: 0.65, early: 0.7, pre: 0.008 }, bedroom: { seconds: 0.42, damp: 0.75, level: 0.35, early: 0.5, pre: 0.004 } }[name]
      audio.room(r)
      nightTo = name === 'yard' ? 1 : name === 'hall' ? 0.42 : name === 'stairs' ? 0.1 : 0.2
      houseTo = name === 'yard' ? 0 : name === 'bedroom' ? 0.35 : 1
      fanTo = name === 'bedroom' ? 1 : 0
    },
    step(dt: number, time: number, shut: number) {
      close = damp(close, closeTo, 2, dt); night = damp(night, nightTo, 1.4, dt); house = damp(house, houseTo, 1.4, dt); fan = damp(fan, fanTo, 0.8, dt)
      const b = Math.sin(time * 2.05), k = b > 0 ? b * b * 0.7 : b * b
      ramp(hisGain.gain, close * k * 0.07 * (1 + 0.5 * shut), 0.12); ramp(his.frequency, b > 0 ? 900 : 480, 0.2)
      ramp(nightBus.gain, night * lerp(1, 0.14, muffled) * (1 + 0.3 * shut), 0.2); insects.gain(night * lerp(0.4, 0.07, muffled) * (1 + 0.3 * shut), 0.2); insects.lowpass(lerp(9000, 600, muffled), 0.2)
      ramp(houseBus.gain, house * 0.7, 0.3)
      // Four slow blades: the air comes round.
      ramp(fanAir.gain, 0.32 + 0.16 * Math.sin(time * 9.4), 0.05); ramp(fanBus.gain, fan * 0.34, 0.3)
    },
    /** A car in the lane outside. */
    passing(way: number) { const v = audio.hiss({ kind: 'pink', gain: 0, lowpass: 420, pan: -0.5 * way, bus: 'world', room: 0.3 }); v.gain(0.10, 2.2); window.setTimeout(() => { v.gain(0, 2.6); v.stop(3) }, 2600) },
    quiet() { nightTo = houseTo = fanTo = closeTo = 0 },
  }
  return h
}
export type HomeSounds = ReturnType<typeof homeSounds>
