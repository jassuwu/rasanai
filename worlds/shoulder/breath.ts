import { samples } from '@core/samples.gen'
import { file as hosted } from '@core/files'

/** Where each breath begins and ends in the library's `breathing-sleep`, in seconds: in, in, out, out. */
const CUTS = [
  [0.45, 1.78, 1.93, 2.95], [3.7, 4.98, 5.02, 6.1], [7.0, 8.3, 8.42, 9.55], [10.45, 11.72, 11.92, 12.95],
  [13.8, 15.02, 15.22, 16.05], [20.85, 22.08, 22.22, 23.25], [24.0, 25.22, 25.34, 26.5], [30.3, 31.55, 31.72, 32.75],
]

/**
 * This sleeper is slower than the recorded one. Overlapping grains, each taken from slightly the wrong place, make a
 * breath longer without making it lower, and on moving air nobody can hear the joins.
 */
export async function slices(ctx: AudioContext, into: { ins: AudioBuffer[]; outs: AudioBuffer[] }, rest: () => Promise<unknown>, stretch = 1.5) {
  const file = await ctx.decodeAudioData(await (await fetch(hosted(samples['breathing-sleep'].url))).arrayBuffer())
  const from = file.getChannelData(0), rate = file.sampleRate, grain = Math.floor(rate * 0.07), hop = grain >> 1
  const cut = (a: number, b: number, rise: number, fall: number) => {
    const start = Math.floor(a * rate), n = Math.floor((b - a) * rate), long = Math.floor(n * stretch), out = ctx.createBuffer(1, long, rate), d = out.getChannelData(0)
    for (let at = 0; at < long; at += hop) {
      const src = start + Math.floor(at / stretch + (Math.random() - 0.5) * hop * 0.7)
      for (let i = 0; i < grain && at + i < long; i++) d[at + i] += (from[src + i] ?? 0) * (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / grain))
    }
    for (let i = 0; i < long; i++) d[i] *= Math.min(1, i / (rise * rate)) * Math.min(1, (long - i) / (fall * rate))
    return out
  }
  for (const c of CUTS) { into.ins.push(cut(c[0], c[1], 0.12, 0.1)); await rest(); into.outs.push(cut(c[2], c[3], 0.05, 0.45)); await rest() }
}
