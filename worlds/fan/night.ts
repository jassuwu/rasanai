// What is outside: insects in the drain, a lamp that hums, and once in a while somebody else who is awake.
import { audio } from '@core/audio'

export function nightSounds() {
  const { ctx, buses, wet } = audio
  const out = ctx.createGain()
  out.gain.value = 0
  out.gain.setTargetAtTime(1, ctx.currentTime, 1.2)
  const far = ctx.createBiquadFilter()
  far.type = 'lowpass'; far.frequency.value = 5200
  const pan = ctx.createStereoPanner()
  pan.pan.value = 0.45
  out.connect(far).connect(pan).connect(buses.world.input)
  const send = ctx.createGain(); send.gain.value = 0.3; pan.connect(send).connect(wet)

  // Two crickets that do not quite agree. Each chirp is three or four rubs of the same comb.
  const rate = ctx.sampleRate
  const chirper = (hz: number, seed: number, gain: number, gap: number) => {
    const b = ctx.createBuffer(1, Math.floor(rate * 7.3), rate), d = b.getChannelData(0)
    let r = seed; const rnd = () => (r = (r * 16807) % 2147483647) / 2147483647
    for (let t = 0.1; t < 7; t += gap * (0.85 + rnd() * 0.3) + (rnd() > 0.86 ? 1.2 : 0)) {
      const rubs = 3 + Math.floor(rnd() * 2), drift = 1 + (rnd() - 0.5) * 0.012, loud = 0.6 + rnd() * 0.4
      for (let k = 0; k < rubs; k++) {
        const at = Math.floor((t + k * 0.028) * rate), n = Math.floor(0.018 * rate)
        for (let i = 0; i < n && at + i < d.length; i++) { const e = Math.sin((Math.PI * i) / n) ** 1.5; d[at + i] += Math.sin((i / rate) * hz * drift * 6.28318) * e * loud * (0.8 + 0.2 * Math.sin((i / rate) * 6.28 * 310)) }
      }
    }
    const s = ctx.createBufferSource(), g = ctx.createGain()
    s.buffer = b; s.loop = true; g.gain.value = gain
    s.connect(g).connect(out); s.start()
  }
  chirper(4180, 11, 0.012, 0.52)
  chirper(3720, 97, 0.006, 0.71)
  // The city asleep.
  audio.hiss({ kind: 'brown', gain: 0.055, bus: 'world', lowpass: 260, fade: 2, room: 0 })
}
