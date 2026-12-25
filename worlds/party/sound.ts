import type * as THREE from 'three/webgpu'
import { audio, type PlayOptions, type Voice } from '@core/audio'
import { clamp, damp } from '@core/feel'
import { file } from '@core/files'
import { deck, tapeCurve, type Clip } from './music/deck'
import type { PartySet } from './music/clock'
import { space } from './music/space'
import { SPRITES } from './music/sprites.gen'
import { DOOR, ROOM } from './plan'
import { ears, lungs } from './shut'

const { ctx } = audio
const BASE = '/worlds/party/'
type Box = keyof typeof SPRITES
export interface At { x: number; y: number; z: number }

/** Every encoder adds its own silence. There is one click at 0.1 s, and everything is measured from where it lands. */
async function open(box: Box, into: Map<string, Clip>) {
  const b = await fetch(file(BASE + box + '.m4a')).then((r) => { if (!r.ok) throw new Error('no recording called ' + String(box)); return r.arrayBuffer() }).then((x) => ctx.decodeAudioData(x))
  const d = b.getChannelData(0), end = Math.min(d.length, Math.floor(b.sampleRate * 0.24))
  let top = 0, where = Math.round(b.sampleRate * 0.1)
  for (let i = 0; i < end; i++) if (Math.abs(d[i]) > top) { top = Math.abs(d[i]); where = i }
  const shift = where / b.sampleRate - 0.1
  for (const [name, [at, len]] of Object.entries(SPRITES[box])) into.set(name, { buffer: b, at: at + shift, len })
}

function copy(c: Clip): AudioBuffer {
  const a = Math.round(c.at * c.buffer.sampleRate), n = Math.floor(c.len * c.buffer.sampleRate)
  const out = ctx.createBuffer(c.buffer.numberOfChannels, n, c.buffer.sampleRate)
  for (let i = 0; i < c.buffer.numberOfChannels; i++) out.copyToChannel(c.buffer.getChannelData(i).subarray(a, a + n), i)
  return out
}

const DOORWAY = { x: (DOOR.x0 + DOOR.x1) / 2, y: 1.25, z: ROOM.z0 }

export async function sound(set: PartySet) {
  const clips = new Map<string, Clip>()
  await open('room', clips)

  // --- the bathroom: its own echoes, measured off the plan
  const tiles = ctx.createConvolver(), tilesOut = ctx.createGain()
  tiles.buffer = copy(clips.get('tiles')!)
  tilesOut.gain.value = 0.5
  tiles.connect(tilesOut).connect(audio.master)
  audio.room({ seconds: 0.05, early: 0, level: 1 })
  audio.wet.connect(tiles)

  // --- the party, behind its wall
  const sp = space(ctx, { room: tiles, door: [DOORWAY.x, DOORWAY.y, DOORWAY.z] })
  const ear = ears(ctx, sp.out, audio.buses.music.input, tiles), lung = lungs()
  const d = deck(ctx, clips, set, copy(clips.get('plate')!), sp.music)

  // --- things on the shelf have a millimetre of slack, and only a big enough wave takes it up
  const low = ctx.createBiquadFilter(), slack = ctx.createWaveShaper(), glassy = ctx.createGain(), glassAt = ctx.createPanner(), push = ctx.createGain()
  low.type = 'bandpass'; low.frequency.value = 62; low.Q.value = 0.8; push.gain.value = 1.5
  const curve = new Float32Array(1025); for (let i = 0; i < 1025; i++) { const x = (i / 1024) * 2 - 1, a = Math.max(0, Math.abs(x) - 0.52); curve[i] = Math.sign(x) * Math.min(1, a * 5) } slack.curve = curve as any
  sp.wallMono.connect(low).connect(push).connect(slack)
  for (const [f, q, g] of [[2140, 38, 1], [3380, 32, 0.7], [5050, 26, 0.5], [880, 14, 0.35]]) { const b = ctx.createBiquadFilter(), k = ctx.createGain(); b.type = 'bandpass'; b.frequency.value = f; b.Q.value = q; k.gain.value = g; slack.connect(b).connect(k).connect(glassy) }
  glassAt.panningModel = 'HRTF'; glassAt.refDistance = 0.7; glassAt.positionX.value = -0.35; glassAt.positionY.value = 1.2; glassAt.positionZ.value = -1.28
  glassy.gain.value = 0.6; glassy.connect(glassAt).connect(audio.buses.foley.input)
  const glassEcho = ctx.createGain(); glassEcho.gain.value = 0.3; glassAt.connect(glassEcho).connect(tiles)

  // --- things that go on
  const loops = new Map<string, AudioBuffer>()
  const loop = (name: string, o: PlayOptions): Voice => { let b = loops.get(name); if (!b) loops.set(name, (b = copy(clips.get(name)!))); return audio.playBuffer(b, { loop: true, gain: 0, bus: 'world', ...o }) }
  const last = new Map<string, number>()
  function play(name: string, o: PlayOptions = {}) {
    const c = clips.get(name)
    if (c) audio.playBuffer(c.buffer, { room: 0.35, ...o, offset: c.at, seconds: c.len / (o.rate ?? 1) > c.len ? c.len : c.len })
  }
  /** One of a numbered few, never the same twice running. */
  function some(family: string, n: number, o: PlayOptions = {}) { let i = 1 + Math.floor(Math.random() * n); if (i === last.get(family)) i = (i % n) + 1; last.set(family, i); play(`${family}-${i}`, { spread: 0.04, ...o }) }

  let live: null | { stream: Voice; patter: Voice; fan: Voice; cistern: Voice; creak: Voice; air: Voice; steam: Voice; chat: AudioBufferSourceNode | null; chatGain: GainNode } = null
  let zero = 0, begun = false, flow = 0, creak = 0, drop = 1.5
  const rub = audio.friction({ kind: 'pink', tone: [500, 3600], density: [30, 90], grain: 0.05, gain: 0.0, room: 0.4 })
  const pane = audio.friction({ kind: 'white', tone: [1500, 3400], q: 9, density: [40, 120], grain: 0.045, gain: 0.0, room: 0.35 })

  const box = {
    clips, space: sp, deck: d, play, some,
    /** Everything that is not needed in the first minute arrives behind it. */
    async rest() { await open('crowd', clips).catch((e) => console.warn(String(e))); await open('two', clips); await open('three', clips) },
    first: open('one', clips),
    get begun() { return begun },
    /** The party's own clock starts here, at `from` seconds into the night. */
    begin(from = 0) {
      begun = true
      zero = ctx.currentTime + 0.09 - from
      d.seek(from)
      const chatGain = ctx.createGain(); chatGain.gain.value = 0; chatGain.connect(sp.crowd)
      live = {
        stream: loop('stream', { at: { x: -0.5, y: 0.8, z: -1.1 }, near: 0.7, room: 0.5 }), patter: loop('patter', { at: { x: -0.5, y: 0.75, z: -1.1 }, near: 0.7, room: 0.4 }),
        fan: audio.hiss({ kind: 'brown', bus: 'world', room: 0.1, lowpass: 420, gain: 0.05, fade: 2 }), cistern: loop('patter', { at: { x: -0.95, y: 0.6, z: 0.02 }, near: 0.5, room: 0.4, lowpass: 3200, rate: 1.3 }),
        creak: loop('creak', { at: { x: DOOR.x1, y: 1.3, z: ROOM.z0 }, near: 0.8, room: 0.3 }), air: audio.hiss({ kind: 'pink', at: DOORWAY, near: 1, room: 0.2, lowpass: 900 }),
        steam: audio.hiss({ kind: 'pink', at: { x: -0.5, y: 0.9, z: -1.15 }, near: 0.6, room: 0.3, highpass: 3500 }), chat: null, chatGain,
      }
      live.cistern.gain(0.012, 3)
    },
    /** Seconds of party so far, by the speakers' clock. */
    time() { return begun ? ctx.currentTime - zero : 0 },
    /** If the picture runs on its own clock, the music follows the picture. */
    follow(t: number) { const e = ctx.currentTime - zero - t; if (Math.abs(e) > 0.35) { zero = ctx.currentTime - t; d.seek(t) } },
    step(dt: number, s: { party: number; gap: number; outside: number; handle: number; speed: number; angle: number; flow: number; hot: number; full: number; mood: number; breath: number; close: number }) {
      if (!live) return
      d.write(s.party + 0.7, zero)
      sp.set({ gap: s.gap, outside: s.outside, x: DOOR.x0 + Math.min(0.38, s.gap * 0.5) }, 0.035)
      const inside = 1 - s.outside
      lung.step(dt, s.breath, s.gap < 0.004 && inside > 0.5, s.close)
      if (Math.abs(s.flow - flow) > 0.002) { flow = s.flow; live.stream.gain(Math.pow(flow, 0.8) * (0.34 + 0.3 * s.full), 0.08); live.patter.gain(Math.pow(flow, 0.7) * 0.32 * (1 - 0.55 * s.full), 0.08); live.patter.lowpass(3000 + 9000 * flow, 0.1); live.steam.gain(0.03 * flow, 0.2) }
      // hinges speak at a certain speed: too slow and they are silent, too fast and they give up
      const want = clamp((Math.abs(s.speed) - 0.03) * 7) * clamp(1.5 - Math.abs(s.speed) * 1.1) * clamp(s.angle * 14) * (0.55 + 0.45 * Math.sin(s.angle * 9 + 1))
      creak = damp(creak, want, 14, dt)
      live.creak.gain(creak * 0.055, 0.03); live.creak.rate(0.7 + Math.abs(s.speed) * 0.55 + s.angle * 0.12, 0.05)
      live.air.gain(clamp(-s.speed * 0.9) * clamp(1 - s.gap * 2.2) * clamp(s.gap * 40) * 0.6 * inside, 0.03); live.air.lowpass(500 + 2600 * clamp(1 - s.gap * 5), 0.03)
      if (!live.chat && clips.has('babble')) { const c = ctx.createBufferSource(); c.buffer = copy(clips.get('babble')!); c.loop = true; c.connect(live.chatGain); c.start(); live.chat = c }
      if (live.chat) live.chatGain.gain.setTargetAtTime(0.2 - 0.06 * s.mood, ctx.currentTime, 0.4)
      glassy.gain.setTargetAtTime(0.6 * inside, ctx.currentTime, 0.1); tilesOut.gain.setTargetAtTime(0.5 - 0.42 * s.outside, ctx.currentTime, 0.12)
      // it was never quite turned off
      drop -= dt * (flow > 0.02 ? 0 : 1)
      if (drop < 0 && inside > 0.5) { drop = 2.1 + Math.random() * 2.6; some('drip', 5, { at: { x: -0.5, y: 0.72, z: -1.09 }, near: 0.5, gain: 0.1 + Math.random() * 0.06, room: 0.9, spread: 0.08 }) }
    },
    /** Skin and soap; and a wet palm on glass, which only squeaks when it is quick. */
    rub(speed: number, press: number) { rub.gain(0.32, 0.05); rub.set(clamp(speed), press, -0.1) },
    glass(speed: number, press: number) { pane.gain(0.1 + 0.16 * clamp(speed * 1.4 - 0.5), 0.05); pane.set(clamp(speed), press, 0) },
    sigh(loud = 1) { lung.sigh(loud) },
    knock(pattern: number[], hard = 1) { pattern.forEach((t, i) => some('knock', 3, { delay: t, gain: (0.62 + 0.16 * (i % 2)) * hard, at: { x: 0.36, y: 1.45, z: ROOM.z0 }, near: 0.9, lowpass: 2600, room: 0.6, spread: 0.02 })) },
    /** Somebody close to the other side of the door, through the same door as everything else. */
    async say(line: string, loud = 5.5, delay = 0) {
      const b = await fetch(file(BASE + line)).then((r) => r.arrayBuffer()).then((x) => ctx.decodeAudioData(x)).catch(() => null)
      if (!b) return
      const s = ctx.createBufferSource(), g = ctx.createGain(), hp = ctx.createBiquadFilter(), soft = ctx.createWaveShaper()
      s.buffer = b; g.gain.value = loud; hp.type = 'highpass'; hp.frequency.value = 210; soft.curve = tapeCurve(1.2, 0.05) as any
      s.connect(hp).connect(soft).connect(g).connect(sp.voice); s.start(ctx.currentTime + delay)
      s.onended = () => g.disconnect()
    },
    /** A sound that belongs to the party and has to come in the same way the music does. */
    out(name: string, gain = 0.5, pan = 0) {
      const c = clips.get(name); if (!c) return
      const s = ctx.createBufferSource(), g = ctx.createGain(), p = ctx.createStereoPanner()
      s.buffer = c.buffer; s.playbackRate.value = 0.95 + Math.random() * 0.1; g.gain.value = gain; p.pan.value = pan
      s.connect(g).connect(p).connect(sp.crowd); s.start(ctx.currentTime, c.at, c.len); s.onended = () => p.disconnect()
    },
    door: {
      click(v: number) { ear.shut(v); lung.hush(); some('click', 3, { at: DOORWAY, near: 1.3, gain: 0.32 + 0.5 * v, room: 0.7 + 0.35 * v, spread: 0.02 }); if (v > 0.25) some('plastic', 4, { delay: 0.03, at: { x: -0.4, y: 1.2, z: -1.3 }, near: 0.5, gain: 0.08 * v }) },
      touch(v: number) { some('touch', 3, { at: DOORWAY, near: 1, gain: 0.16 + 0.4 * v }) },
      release() { ear.open(); play('lever', { at: DOORWAY, near: 1, gain: 0.42 }) },
      up() { play('leverup', { at: DOORWAY, near: 1, gain: 0.3 }) },
      bump(v: number) { play('bump', { at: { x: 1, y: 1, z: -0.8 }, near: 0.9, gain: 0.3 + 0.6 * v }) },
      bolt(shut: boolean) { play(shut ? 'bolt' : 'unbolt', { at: DOORWAY, near: 1, gain: 0.55 }) },
    },
    step_(hard: number, wood: boolean, at: THREE.Vector3) { some(wood ? 'board' : 'tile', 4, { gain: (wood ? 0.12 : 0.22) * hard, at: { x: at.x, y: 0.05, z: at.z - 0.05 }, near: 1.3, room: wood ? 0.05 : 0.5, spread: 0.07 }) },
  }
  return box
}
export type Sound = Awaited<ReturnType<typeof sound>>
