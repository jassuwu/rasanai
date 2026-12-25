import { audio } from '@core/audio'

/**
 * What a closing door does to a small tiled room and to the ears in it: the air has nowhere to go, leans on you for a tenth
 * of a second, and lets go. Everything the party sends in passes through here on its way to you.
 */
export function ears(ctx: AudioContext, from: AudioNode, to: AudioNode, tiles: AudioNode) {
  const dull = ctx.createBiquadFilter(), level = ctx.createGain()
  dull.type = 'lowpass'; dull.frequency.value = 20000; dull.Q.value = 0.4
  from.connect(dull).connect(level).connect(to)

  // the push itself, too slow to have a direction
  const push = ctx.createGain(), soft = ctx.createWaveShaper(), echo = ctx.createGain(), curve = new Float32Array(257)
  for (let i = 0; i < 257; i++) curve[i] = Math.tanh((i / 128 - 1) * 1.6) / Math.tanh(1.6)
  soft.curve = curve; push.gain.value = 0.56; echo.gain.value = 0.3
  soft.connect(push).connect(audio.buses.foley.input); push.connect(echo).connect(tiles)
  const wave = (t: number, f0: number, f1: number, loud: number, seconds: number) => {
    const o = ctx.createOscillator(), g = ctx.createGain()
    o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + seconds * 0.7)
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(loud, t + 0.006); g.gain.setTargetAtTime(0, t + 0.012, seconds / 4)
    o.connect(g).connect(soft); o.start(t); o.stop(t + seconds * 1.6); o.onended = () => g.disconnect()
  }
  return {
    /** `v` 0 pushed to .. 1 slammed. */
    shut(v: number) {
      const t = ctx.currentTime, hard = 0.35 + 0.65 * v
      wave(t, 92, 44, 0.4 * hard, 0.34); wave(t, 171, 88, 0.2 * hard, 0.16); wave(t + 0.012, 38, 27, 0.17 * hard, 0.5)
      // the party is sucked back into the wall, and then the ears clear
      const f = dull.frequency, g = level.gain
      f.cancelScheduledValues(t); g.cancelScheduledValues(t)
      f.setTargetAtTime(240, t, 0.012); g.setTargetAtTime(1 - 0.72 * hard, t, 0.012)
      f.setTargetAtTime(20000, t + 0.24, 0.9); g.setTargetAtTime(1, t + 0.2, 0.34)
    },
    open() { const t = ctx.currentTime, f = dull.frequency, g = level.gain; f.cancelScheduledValues(t); g.cancelScheduledValues(t); f.setTargetAtTime(20000, t, 0.03); g.setTargetAtTime(1, t, 0.03) },
  }
}

/** Your own breath, which was there all along. Loudest just after the door shuts, gone again once you stop noticing. */
export function lungs() {
  void audio.load('inhale-01', 'inhale-02')
  let half = -99, quiet = 99
  return {
    hush() { quiet = 0 },
    /** In, and then all of it out. */
    sigh(loud = 1) { audio.play('inhale-01', { gain: 0.1 * loud, lowpass: 3400, highpass: 320, room: 0.12, rate: 0.95 }); audio.play('inhale-02', { gain: 0.24 * loud, lowpass: 2300, highpass: 170, room: 0.16, rate: 0.68, delay: 0.95 }) },
    /** `phase` in radians: out while its sine is above zero. `close` 0..1, a face near a mirror. */
    step(dt: number, phase: number, shut: boolean, close: number) {
      quiet = shut ? quiet + dt : 99
      const h = Math.floor(phase / Math.PI); if (h === half) return
      half = h
      const g = (quiet < 26 ? 0.15 * Math.exp(-quiet / 9) : 0) + 0.03 * close * (shut ? 1 : 0)
      if (g < 0.006 || phase < 0) return
      if (h % 2 === 0) audio.play('inhale-02', { gain: g, lowpass: 2600, highpass: 180, room: 0.12, rate: 0.82, spread: 0.05 })
      else audio.play('inhale-01', { gain: g * 0.55, lowpass: 3400, highpass: 320, room: 0.12, rate: 0.9, spread: 0.05 })
    },
  }
}
