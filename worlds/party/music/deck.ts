import { barLength, swung, type PartySet } from './clock'
import type { Strip } from './songs'

const STRIPS: Strip[] = ['drums', 'tops', 'bass', 'keys', 'pads', 'lead', 'vox', 'fx']
const MIX: Record<Strip, { gain: number; duck: number; high?: number; verb: number; wide?: number }> = {
  drums: { gain: 0.36, duck: 0, verb: 0.03 }, tops: { gain: 1.5, duck: 0.12, high: 180, verb: 0.06, wide: 0.35 }, bass: { gain: 0.38, duck: 0.62, verb: 0 },
  keys: { gain: 1.5, duck: 0.7, high: 150, verb: 0.14, wide: 0.5 }, pads: { gain: 1.35, duck: 0.9, high: 190, verb: 0.24, wide: 0.6 }, lead: { gain: 0.95, duck: 0.45, high: 220, verb: 0.27, wide: 0.3 },
  vox: { gain: 0.95, duck: 0.3, high: 130, verb: 0.3, wide: 0.2 }, fx: { gain: 0.6, duck: 0.4, high: 120, verb: 0.18, wide: 0.4 },
}

export function tapeCurve(drive: number, bias: number, n = 2049) {
  const c = new Float32Array(n), z = Math.tanh(bias), top = Math.tanh(drive + bias) - z
  for (let i = 0; i < n; i++) { const x = (i / (n - 1)) * 2 - 1; c[i] = (Math.tanh(x * drive + bias) - z) / top }
  return c
}

/** A stretch of a longer recording, in seconds. */
export interface Clip { buffer: AudioBuffer; at: number; len: number }

/**
 * Plays the score from a box of rendered notes. Each strip is filter, duck, level, and two sends; the kick writes the duck
 * envelopes ahead of time, so the pump is exact to the sample.
 */
export function deck(ctx: BaseAudioContext, sounds: Map<string, Clip>, set: PartySet, plate: AudioBuffer, out: AudioNode) {
  const sum = ctx.createGain()
  sum.gain.value = 0.27
  const iron = ctx.createWaveShaper(); iron.curve = tapeCurve(1.35, 0.1) as any; iron.oversample = '2x'
  const dc = ctx.createBiquadFilter(); dc.type = 'highpass'; dc.frequency.value = 27; dc.Q.value = 0.6
  const bump = ctx.createBiquadFilter(); bump.type = 'lowshelf'; bump.frequency.value = 95; bump.gain.value = 1.4
  const air = ctx.createBiquadFilter(); air.type = 'highshelf'; air.frequency.value = 2600; air.gain.value = 3.2
  const glue = ctx.createDynamicsCompressor(); glue.threshold.value = -15; glue.ratio.value = 2.2; glue.attack.value = 0.024; glue.release.value = 0.16; glue.knee.value = 8
  const make = ctx.createGain(); make.gain.value = 1.0
  sum.connect(glue).connect(iron).connect(dc).connect(bump).connect(air).connect(make).connect(out)

  const verb = ctx.createGain(), verbHp = ctx.createBiquadFilter(), hall = ctx.createConvolver(), verbOut = ctx.createGain()
  verbHp.type = 'highpass'; verbHp.frequency.value = 260
  hall.buffer = plate; verbOut.gain.value = 0.55
  verb.connect(verbHp).connect(hall).connect(verbOut).connect(sum)

  // a dub delay: dotted eighth across the stereo field, darker each time round
  const echo = ctx.createGain(), dl = ctx.createDelay(2), dr = ctx.createDelay(2), fb = ctx.createGain(), lp = ctx.createBiquadFilter(), hp = ctx.createBiquadFilter()
  const pl = ctx.createStereoPanner(), pr = ctx.createStereoPanner(), echoOut = ctx.createGain()
  lp.type = 'lowpass'; lp.frequency.value = 3200; hp.type = 'highpass'; hp.frequency.value = 340; fb.gain.value = 0.46; pl.pan.value = -0.65; pr.pan.value = 0.65; echoOut.gain.value = 0.5
  echo.connect(hp).connect(lp).connect(dl); dl.connect(pl).connect(echoOut); dl.connect(dr); dr.connect(pr).connect(echoOut); dr.connect(fb).connect(hp); echoOut.connect(sum); echoOut.connect(verb)

  const strips = Object.fromEntries(STRIPS.map((name) => {
    const m = MIX[name]
    const input = ctx.createGain(), tone = ctx.createBiquadFilter(), duck = ctx.createGain(), level = ctx.createGain(), toVerb = ctx.createGain(), toEcho = ctx.createGain()
    tone.type = 'lowpass'; tone.frequency.value = 18000; tone.Q.value = 0.9
    level.gain.value = m.gain; toVerb.gain.value = m.verb; toEcho.gain.value = 0
    let tail: AudioNode = input
    if (m.high) { const h = ctx.createBiquadFilter(); h.type = 'highpass'; h.frequency.value = m.high; h.Q.value = 0.6; tail.connect(h); tail = h }
    tail.connect(tone).connect(duck).connect(level).connect(sum)
    level.connect(toVerb).connect(verb); level.connect(toEcho).connect(echo)
    return [name, { input, tone, duck, level, toVerb, toEcho, m }]
  })) as unknown as Record<Strip, { input: GainNode; tone: BiquadFilterNode; duck: GainNode; level: GainNode; toVerb: GainNode; toEcho: GainNode; m: (typeof MIX)[Strip] }>

  // width: a late copy added to one side and taken from the other, so that a mono wall never hears it
  const side = ctx.createGain(), sideHp = ctx.createBiquadFilter(), sideLate = ctx.createDelay(0.05), minus = ctx.createGain(), both = ctx.createChannelMerger(2)
  side.channelCount = 1; side.channelCountMode = 'explicit'; sideHp.type = 'highpass'; sideHp.frequency.value = 320; sideLate.delayTime.value = 0.0127; minus.gain.value = -1
  side.connect(sideHp).connect(sideLate); sideLate.connect(both, 0, 0); sideLate.connect(minus).connect(both, 0, 1); both.connect(sum)
  for (const name of STRIPS) { const w = MIX[name].wide; if (w) { const g = ctx.createGain(); g.gain.value = w; strips[name].level.connect(g).connect(side) } }

  /** Sung lines carry their consonants in front of the beat. */
  const early = (name: string) => (name.startsWith('sing:') || name.startsWith('all:') ? 0.22 : 0)

  const playing: Record<string, { src: AudioBufferSourceNode; g: GainNode } | null> = {}
  const missing = new Set<string>()

  function hit(name: string, when: number, gain: number, strip: Strip, o: { pan?: number; rate?: number; echo?: number; dur?: number } = {}) {
    const b = sounds.get(name)
    if (!b) { missing.add(name); return }
    const src = ctx.createBufferSource(), g = ctx.createGain()
    src.buffer = b.buffer
    if (o.rate) src.playbackRate.value = o.rate
    g.gain.value = gain
    let tail: AudioNode = g
    src.connect(g)
    if (o.pan) { const p = ctx.createStereoPanner(); p.pan.value = o.pan; g.connect(p); tail = p }
    tail.connect(strips[strip].input)
    if (o.echo) { const e = ctx.createGain(); e.gain.value = o.echo; tail.connect(e).connect(echo) }
    if (strip === 'bass') {
      // one player, one string
      const p = playing.bass
      if (p) { p.g.gain.setTargetAtTime(0, when, 0.006); p.src.stop(when + 0.05) }
      playing.bass = { src, g }
    }
    if (o.dur && strip === 'bass') g.gain.setTargetAtTime(0, when + o.dur, 0.022)
    src.start(when, b.at, b.len)
    src.onended = () => { tail.disconnect(); g.disconnect() }
  }

  let nextBar = 0 // party seconds of the next unscheduled bar
  /** Writes every bar that starts before `until`. `zero` is the context time at which the party's own clock read 0. */
  function write(until: number, zero: number) {
    while (nextBar < until) {
      const n = set.at(nextBar + 1e-4), len = barLength(n.song), six = len / 16, t0 = zero + nextBar
      const late = Math.max(ctx.currentTime, t0)
      dl.delayTime.setTargetAtTime(six * 3, late, 0.02); dr.delayTime.setTargetAtTime(six * 3, late, 0.02)
      for (const m of n.score.moves) {
        const s = strips[m.strip]
        if (m.tone !== undefined) s.tone.frequency.setTargetAtTime(170 * Math.pow(110, m.tone), late, len * 0.3)
        if (m.echo !== undefined) s.toEcho.gain.setTargetAtTime(m.echo, late, 0.1)
        if (m.verb !== undefined) s.toVerb.gain.setTargetAtTime(m.verb, late, 0.1)
      }
      for (const at of n.score.kick) {
        const t = t0 + at * six
        if (t < ctx.currentTime) continue
        for (const name of STRIPS) {
          const s = strips[name], depth = s.m.duck * n.song.pump * 1.25
          if (depth <= 0.01) continue
          s.duck.gain.setTargetAtTime(1 - Math.min(0.94, depth), t, 0.006)
          s.duck.gain.setTargetAtTime(1, t + 0.055, name === 'bass' ? 0.06 : six * 0.95)
        }
      }
      for (const h of n.score.hits) {
        const t = t0 + swung(n.song, h.at) * six - early(h.what)
        if (t < ctx.currentTime - 0.005) continue
        hit(h.what, Math.max(t, ctx.currentTime), h.gain, h.strip, { ...h, dur: h.dur ? h.dur * six : undefined })
      }
      nextBar += len
    }
  }
  return {
    write, hit, strips, missing, out: make,
    /** Start in the middle of things. */
    seek(partySeconds: number) { const n = set.at(partySeconds); nextBar = partySeconds - (n.step / 16) * barLength(n.song) },
    get written() { return nextBar },
  }
}
export type Deck = ReturnType<typeof deck>
