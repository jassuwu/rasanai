// bun tools/shot.ts fan worlds/fan/study/aaa.ts --audio
// A stranger with a microphone: a synthetic vowel goes in where the microphone would, through the real worklet, on the real clock.
import type { Shot } from '../../../tools/shot'
export default async (s: Shot) => {
  await s.eval(`(() => {
    const ctx = __audio.ctx, out = ctx.createMediaStreamDestination(), pulse = ctx.createOscillator(), gate = ctx.createGain(), room = ctx.createBufferSource(), hiss = ctx.createGain()
    const n = 64, re = new Float32Array(n), im = new Float32Array(n); for (let i = 1; i < n; i++) im[i] = 1 / Math.pow(i, 1.1)
    pulse.setPeriodicWave(ctx.createPeriodicWave(re, im)); pulse.frequency.value = 124; gate.gain.value = 0
    for (const [f, q, g] of [[730, 7, 1], [1090, 9, 0.7], [2440, 12, 0.35]]) { const k = ctx.createBiquadFilter(); k.type = 'bandpass'; k.frequency.value = f; k.Q.value = q; const a = ctx.createGain(); a.gain.value = g; pulse.connect(k).connect(a).connect(gate) }
    const b = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate), d = b.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1
    room.buffer = b; room.loop = true; hiss.gain.value = 0.0012; room.connect(hiss).connect(out); gate.connect(out); pulse.start(); room.start()
    navigator.mediaDevices.getUserMedia = async () => out.stream
    window.__say = (on, hz) => { const t = ctx.currentTime; if (hz) pulse.frequency.setTargetAtTime(hz, t, 0.03); gate.gain.setTargetAtTime(on ? 0.16 : 0, t, on ? 0.02 : 0.04); return t }
    // When does the picture answer?
    window.__lag = (on, hz) => new Promise((ok) => { const t0 = performance.now(); __say(on, hz); let frames = 0, first = 0, half = 0; const f = () => { frames++; const v = __test.petals.mine, t = Math.round(performance.now() - t0); if (on ? v > 0.1 : v < 0.8) first ||= t; if (on ? v > 0.5 : v < 0.3) half ||= t; if (half || t > 1500) ok({ first, half, frames, petals: __test.petals.count * 3, heard: Math.round(__test.m.strobe) }); else requestAnimationFrame(f) }; requestAnimationFrame(f) })
  })(); 0`)
  await s.begin(); await s.wait(4.5)
  s.log('from the bed', JSON.stringify(await s.eval(`__lag(true, 124)`))); await s.wait(0.5); await s.snap('bed'); await s.wait(0.4)
  s.log('stops', JSON.stringify(await s.eval(`__lag(false)`)))
  await s.eval(`__test.lean(1); 0`); await s.wait(1.8)
  s.log('at the wires', JSON.stringify(await s.eval(`__lag(true, 171)`))); await s.wait(0.5); await s.snap('near')
  s.log('gliding up', JSON.stringify(await s.eval(`(async () => { const seen = []; for (let i = 0; i <= 24; i++) { __say(true, 130 * Math.pow(1.9, i / 24)); await new Promise((ok) => setTimeout(ok, 90)); seen.push([Math.round(__test.m.strobe), __test.petals.count * 3, +__test.petals.mine.toFixed(2)]) } return seen })()`)))
  s.log('stops', JSON.stringify(await s.eval(`__lag(false)`)))
  await s.eval(`__test.lean(0); 0`); await s.wait(5.2); s.log('the fan', JSON.stringify(await s.eval(`({ echo: +__test.m.echo.toFixed(2), speed: +__test.m.speed.toFixed(1), mine: +__test.petals.mine.toFixed(2), caught: __test.m.caught })`))); await s.snap('says-it-back')
}
