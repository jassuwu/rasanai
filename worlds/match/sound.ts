import type { Vector3 } from 'three/webgpu'
import { audio, type PlayOptions } from '@core/audio'
import { clamp, drift } from '@core/feel'

const at = (name: string) => `/worlds/match/${name}.m4a`
const files = ['strike-1', 'strike-2', 'strike-3', 'creak-1', 'creak-2', 'ticks-1', 'ticks-2', 'ticks-3'].map(at)

/** Places where a room this old moves by itself: joists, the shut door, the wardrobe side, over the bed. */
const JOINTS: [number, number, number][] = [
  [-2.2, 2.6, -2.4], [2.6, 1.9, -1.0], [2.2, 0.1, 1.9], [-1.4, 2.7, 1.2], [0.2, 2.7, -0.4], [-2.6, 0.6, 0.4], [1.9, 1.1, -2.8],
]
const FLUE = { x: 0.15, y: 0.8, z: -2.95 }

/** A few milliseconds of something small being hit, built from what rings in it. */
function knock(seconds: number, rings: [hz: number, decay: number, level: number][], click = 0.3) {
  const n = Math.floor(audio.ctx.sampleRate * seconds)
  const b = audio.ctx.createBuffer(1, n, audio.ctx.sampleRate)
  const d = b.getChannelData(0)
  for (let i = 0; i < n; i++) {
    const s = i / audio.ctx.sampleRate
    let v = (Math.random() * 2 - 1) * click * Math.exp(-s * 1400)
    for (const [hz, decay, level] of rings) v += Math.sin(s * hz * 6.2832) * level * Math.exp(-s * decay)
    d[i] = v * Math.min(1, s * 9000) * Math.min(1, (n - i) / 200)
  }
  return b
}

export function sound() {
  audio.room({ seconds: 0.72, damp: 0.6, pre: 0.007, early: 0.75, level: 0.85 })
  void audio.load(...files, ...Array.from({ length: 11 }, (_, i) => `stair-step-${String(i + 1).padStart(2, '0')}`)).catch(() => {})
  const stick = knock(0.05, [[2350, 190, 0.5], [3900, 260, 0.3], [6100, 420, 0.16]])
  const carton = knock(0.09, [[210, 62, 0.8], [470, 95, 0.4], [980, 150, 0.2]], 0.5)
  const snap = [
    knock(0.03, [[3100, 420, 0.5], [5200, 520, 0.4]], 0.8),
    knock(0.03, [[1900, 330, 0.5], [4400, 480, 0.3]], 0.8),
    knock(0.045, [[1300, 210, 0.7], [2700, 300, 0.4]], 0.7),
  ]
  // a wet finger on the rim of a glass: two tones that are not quite the same, and a breath before either is there
  const rim = (() => {
    const n = Math.floor(audio.ctx.sampleRate * 3.2), b = audio.ctx.createBuffer(1, n, audio.ctx.sampleRate), d = b.getChannelData(0)
    for (let i = 0; i < n; i++) {
      const s = i / audio.ctx.sampleRate, on = 1 - Math.exp(-s * 16)
      d[i] = on * (Math.sin(s * 2463) * 0.5 * Math.exp(-s * 1.5) + Math.sin(s * 2473) * 0.4 * Math.exp(-s * 1.7) + Math.sin(s * 4939) * 0.11 * Math.exp(-s * 2.6) + Math.sin(s * 7421) * 0.05 * Math.exp(-s * 4)) * Math.min(1, (n - i) / 4000)
    }
    return b
  })()
  /** One for each candle: the first line of the song, and the first word of the next. The buffer is a g. */
  const SONG = [0, 0, 2, 0, 5, 4, 0]
  const slide = audio.friction({ tone: [650, 3000], density: [34, 150], grain: 0.03, gain: 0.34, room: 0.04 })
  const rasp = audio.friction({ tone: [1500, 5200], density: [70, 260], grain: 0.018, gain: 1.05, room: 0, kind: 'white', q: 0.9 })

  let bed: { low: any; air: any; flue: any } | null = null
  let fire: { hiss: any; flap: any } | null = null
  let level = 0
  let want = 0
  let nextCreak = 0
  let nextSnap = 0
  let hushed = 0
  const mouth = { x: 0, y: 0, z: 0 }

  const hit = (b: AudioBuffer, o: PlayOptions) => { if (audio.live) audio.playBuffer(b, { spread: 0.08, ...o }) }
  const run = (name: string, o: PlayOptions) => { if (audio.live) audio.play(at(name), o) }

  function creak(where: { x: number; y: number; z: number }, gain: number) {
    const big = Math.random() < 0.55
    if (big) run(Math.random() < 0.6 ? 'creak-1' : 'creak-2', { at: where, near: 1.3, gain: gain * 0.5, rate: 0.46 + Math.random() * 0.26, lowpass: 1500, room: 0.75, bus: 'world' })
    else run(`ticks-${1 + Math.floor(Math.random() * 3)}`, { at: where, near: 1.3, gain: gain * 0.8, rate: 0.5 + Math.random() * 0.3, lowpass: 2400, room: 0.7, bus: 'world' })
  }

  return {
    /** After the click. The room is heard before anything in it is seen. */
    begin() {
      bed = {
        low: audio.hiss({ kind: 'brown', bus: 'world', lowpass: 95, room: 0 }),
        air: audio.hiss({ kind: 'pink', bus: 'world', lowpass: 420, highpass: 70, room: 0.1 }),
        flue: audio.hiss({ kind: 'pink', bus: 'world', lowpass: 300, highpass: 120, at: FLUE, near: 1, room: 0.5 }),
      }
      fire = {
        hiss: audio.hiss({ kind: 'pink', at: mouth, near: 0.45, lowpass: 2600, highpass: 420, room: 0 }),
        flap: audio.hiss({ kind: 'brown', at: mouth, near: 0.45, lowpass: 260, room: 0 }),
      }
      want = 1
      nextCreak = audio.ctx.currentTime + 1.7
    },
    /** Every frame. */
    room(dt: number, time: number) {
      if (!bed) return
      level += (want - level) * (1 - Math.exp(-dt * (want > level ? 0.9 : 0.42)))
      const gust = 0.5 + 0.5 * drift(time * 0.23, 31)
      bed.low.gain(level * (0.085 + 0.025 * drift(time * 0.11, 3)), 0.2)
      bed.air.gain(level * 0.036, 0.2)
      bed.flue.gain(level * (0.03 + 0.17 * gust * gust), 0.2)
      bed.flue.lowpass(210 + 330 * gust, 0.2)
      const now = audio.ctx.currentTime
      if (now > nextCreak && want > 0) {
        const j = JOINTS[Math.floor(Math.random() * JOINTS.length)]
        creak({ x: j[0], y: j[1], z: j[2] }, 0.5 + Math.random() * 0.4)
        nextCreak = now + 5 + Math.random() * 9
      }
      if (hushed && now > hushed) { want = 0; hushed = 0 }
    },

    tok(k: number) { hit(carton, { gain: 0.06 + k * 0.17, room: 0.1 }) },
    tick(k: number) { hit(stick, { gain: 0.05 + k * 0.16, room: 0.08, lowpass: 5200 }) },
    card(speed: number) { slide.set(clamp(speed * 5), clamp(speed * 12), -0.05) },
    scrape(speed: number, pressure: number, x: number) { rasp.set(speed > 0.004 ? clamp(0.2 + speed * 1.4) : 0, pressure * clamp(speed * 12), x * 0.35) },

    flare() {
      rasp.set(0, 0)
      run(`strike-${1 + Math.floor(Math.random() * 3)}`, { gain: 0.88, offset: 0.1, spread: 0.04, room: 0.05 })
      const { ctx } = audio
      // the air it takes: felt more than heard
      const puff = audio.hiss({ kind: 'brown', lowpass: 240, room: 0.08, offset: Math.random() * 3 })
      puff.gain(0.42, 0.05); setTimeout(() => puff.gain(0.0, 0.5), 90); setTimeout(() => puff.stop(0.1), 900)
      const burnOff = audio.hiss({ kind: 'white', highpass: 2600, lowpass: 9500, room: 0 })
      burnOff.gain(0.17, 0.03); setTimeout(() => burnOff.gain(0.0, 1.0), 260); setTimeout(() => burnOff.stop(0.1), 1700)
      nextSnap = ctx.currentTime + 0.25
    },
    burn(output: number, wind: number, blue: number, p: Vector3) {
      if (!fire) return
      const lit = clamp(output)
      const w = clamp(wind * 0.9)
      const now = audio.ctx.currentTime
      if (lit > 0) { mouth.x = p.x; mouth.y = p.y; mouth.z = p.z; fire.hiss.move(mouth); fire.flap.move(mouth) }
      fire.hiss.gain(lit * (0.36 + w * 0.30 + blue * 0.2) * (0.82 + 0.3 * drift(now * 5, 17)), 0.05)
      fire.hiss.lowpass(1900 + w * 2200 + blue * 2600, 0.08)
      fire.flap.gain(lit * (0.06 + Math.min(0.5, w * w) * 0.55), 0.06)
      if (lit > 0 && now > nextSnap) {
        const loud = Math.pow(Math.random(), 3)
        hit(snap[Math.floor(Math.random() * 3)], { at: mouth, near: 0.45, gain: 0.10 + loud * 0.5, rate: 0.8 + Math.random() * 0.7, room: 0.03 })
        // resin goes off in small runs, then nothing for a while
        nextSnap = now + (Math.random() < 0.55 ? 0.02 + Math.random() * 0.09 : 0.25 + Math.random() * (0.9 + blue * 2))
      }
    },
    /** An old wick that has decided to burn, and one that has had enough. */
    takes(p: Vector3, which: number) {
      const where = { x: p.x, y: p.y, z: p.z }
      hit(rim, { at: where, near: 0.8, gain: 0.085, spread: 0, rate: 2 ** (SONG[which] / 12), delay: 0.05, room: 0.8 })
      for (let i = 0; i < 5; i++) hit(snap[i % 3], { at: where, near: 0.5, gain: 0.12 + Math.random() * 0.16, delay: i * 0.045 + Math.random() * 0.05, rate: 1 + Math.random() * 0.6, room: 0.15 })
    },
    drowns(p: Vector3) {
      const f = audio.hiss({ kind: 'white', at: { x: p.x, y: p.y, z: p.z }, near: 0.5, highpass: 2400, lowpass: 7000, room: 0.1 })
      f.gain(0.1, 0.02); setTimeout(() => f.gain(0, 0.35), 60); setTimeout(() => f.stop(0.05), 700)
    },
    out(shook: boolean) {
      const air = audio.hiss({ kind: 'pink', lowpass: shook ? 1500 : 500, highpass: 160, room: 0.03 })
      air.gain(shook ? 0.42 : 0.24, 0.02)
      setTimeout(() => air.gain(0, 0.14), 50)
      setTimeout(() => air.stop(0.05), 400)
      const tail = audio.hiss({ kind: 'white', highpass: 3400, lowpass: 8200, room: 0 })
      tail.gain(0.10, 0.03)
      setTimeout(() => tail.gain(0, 1.3), 120)
      setTimeout(() => tail.stop(0.1), 1900)
      for (const s of [0.5, 0.83, 1.5, 2.6]) hit(snap[1], { gain: 0.05 * Math.exp(-s * 0.5), rate: 1.3, delay: s, room: 0.03 })
      hushed = audio.ctx.currentTime + 2.6
    },
    step(p: Vector3, floor: number) {
      const rug = floor === 1
      if (audio.live) audio.pick('stair-step', { at: { x: p.x, y: 0, z: p.z }, near: 1.5, gain: rug ? 0.32 : 0.52, spread: 0.07, rate: 0.84, lowpass: rug ? 420 : 2200, room: rug ? 0.2 : 0.5 })
      // the same boards complain every time
      const board = Math.sin(Math.floor(p.x / 0.32) * 12.9898 + Math.floor(p.z / 0.9) * 78.233) * 43758.5453
      if (!rug && board - Math.floor(board) < 0.3) creak({ x: p.x, y: 0, z: p.z }, 0.42)
    },
    drop(p: Vector3) {
      const where = { x: p.x, y: 0, z: p.z }
      for (const [s, g] of [[0.3, 0.3], [0.395, 0.14], [0.44, 0.07]]) hit(stick, { at: where, near: 1.2, gain: g, delay: s, rate: 0.9, room: 0.6 })
    },
    /** The day after: the room, very low, and what it does by itself. */
    linger() { want = 0.55 },
  }
}
