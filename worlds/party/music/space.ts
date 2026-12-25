import { tapeCurve } from './deck'

/**
 * Two rooms and what is between them. The party reaches you four ways: through the wall, which only lets the slow waves
 * by; through the skin of the door, which hums in its middle; under the door, a line of treble at floor level; and through
 * whatever air you have made by opening it. A slit passes short waves first, so a crack is all hats and laughter and the
 * weight comes after.
 */
export interface SpaceState { /** metres of open air beside the door */ gap: number; /** 0 in the bathroom, 1 out in the party */ outside: number; /** where the gap is */ x?: number; z?: number }

const WALL = 0.074, MIDDLE = 0.055, PANEL = 0.08, UNDER = 0.036

export function space(ctx: BaseAudioContext, o: { room?: AudioNode | null; door?: [number, number, number] }) {
  const door = o.door ?? [0.5, 1.1, -1.35]
  const out = ctx.createGain()
  const music = ctx.createGain(), crowd = ctx.createGain(), voice = ctx.createGain()
  const world = ctx.createGain()
  music.connect(world); crowd.connect(world); voice.connect(world)
  const G = (v: number) => { const g = ctx.createGain(); g.gain.value = v; return g }
  const F = (type: BiquadFilterType, f: number, q = 0.7, gain = 0) => { const b = ctx.createBiquadFilter(); b.type = type; b.frequency.value = f; b.Q.value = q; b.gain.value = gain; return b }
  const chain = (...n: AudioNode[]) => { for (let i = 0; i < n.length - 1; i++) n[i].connect(n[i + 1]); return n[n.length - 1] }

  // --- the wall. Fourth order, with the three slowest modes of a room two metres by two metres seventy standing on top
  const wallMono = ctx.createGain(); wallMono.channelCount = 1; wallMono.channelCountMode = 'explicit'
  const thump = ctx.createWaveShaper(); thump.curve = tapeCurve(1.7, 0.22) as any
  const wall = G(WALL)
  world.connect(wallMono)
  chain(wallMono, F('lowpass', 150, 0.62), F('lowpass', 175, 0.75), F('peaking', 63, 3.2, 5), F('peaking', 84, 3.6, 3.5), F('peaking', 127, 3, 4), F('highpass', 30, 0.7), thump, F('lowpass', 420, 0.6), wall)
  // it comes from everywhere: two copies that disagree by a few milliseconds
  const wl = ctx.createDelay(0.05), wr = ctx.createDelay(0.05), merge = ctx.createChannelMerger(2)
  wl.delayTime.value = 0.0021; wr.delayTime.value = 0.0063
  wall.connect(wl).connect(merge, 0, 0); wall.connect(wr).connect(merge, 0, 1)
  merge.connect(out)
  // chords, just: a memory of the middle
  const middle = G(MIDDLE)
  chain(wallMono, F('highpass', 150), F('lowpass', 460, 0.5), F('peaking', 236, 2.2, 6), middle)
  middle.connect(merge, 0, 0); middle.connect(merge, 0, 1)

  const place = (x: number, y: number, z: number, near = 1) => { const p = ctx.createPanner(); p.panningModel = 'HRTF'; p.distanceModel = 'inverse'; p.refDistance = near; p.rolloffFactor = 0.8; p.positionX.value = x; p.positionY.value = y; p.positionZ.value = z; return p }

  // --- the door itself, a drum of 40 mm pine
  const panel = G(PANEL), panelAt = place(...door)
  chain(world, F('highpass', 110), F('lowpass', 620, 0.5), F('peaking', 178, 2.4, 6), F('peaking', 340, 3, 5), panel, panelAt).connect(out)

  // --- the line of light under it, for ears
  const under = G(UNDER), underAt = place(door[0], 0.02, door[2] + 0.05, 0.9)
  chain(world, F('highpass', 1100, 0.6), F('lowpass', 5200, 0.5), under, underAt).connect(out)

  // --- air
  const airHp = F('highpass', 1600, 0.55), airLp = F('lowpass', 5200, 0.5), airHp2 = F('highpass', 800, 0.5), air = G(0), airAt = place(...door, 1.1)
  chain(world, airHp, airHp2, airLp, air, airAt).connect(out)
  const airTiles = G(0.55)
  if (o.room) air.connect(airTiles).connect(o.room)
  // width comes with the angle: a mono slot becomes a stereo doorway
  const wide = G(0)
  chain(world, airHp, airHp2, airLp, wide).connect(out)

  // --- out there
  const direct = G(0)
  world.connect(direct).connect(out)

  let last = -1, lastOut = -1
  function set(s: SpaceState, seconds = 0.03, when = ctx.currentTime) {
    const g = Math.max(0, Math.min(1, s.gap / 0.76)), o1 = Math.max(0, Math.min(1, s.outside))
    if (Math.abs(g - last) < 0.0002 && Math.abs(o1 - lastOut) < 0.0005 && seconds) return
    last = g; lastOut = o1
    const to = (p: AudioParam, v: number) => { if (seconds <= 0) p.value = v; else p.setTargetAtTime(v, when, seconds / 2.5) }
    const slit = Math.pow(g, 0.45), body = Math.pow(g, 0.85), inside = 1 - o1
    const hp = 24 + 1900 * Math.pow(1 - Math.min(1, g / 0.6), 3)
    to(airHp.frequency, hp); to(airHp2.frequency, Math.max(20, hp * 0.5)); to(airLp.frequency, 4200 + 15000 * Math.min(1, slit * 1.5))
    to(air.gain, 0.8 * slit * (1 - 0.42 * body) * inside); to(wide.gain, 0.24 * body * inside); to(airTiles.gain, (0.6 - 0.32 * g) * inside)
    to(wall.gain, WALL * (1 - 0.4 * body) * inside); to(middle.gain, MIDDLE * inside); to(panel.gain, PANEL * (1 - slit) * inside); to(under.gain, UNDER * (1 - slit) * inside)
    to(direct.gain, 0.78 * o1)
    if (s.x !== undefined) { to(airAt.positionX, s.x); to(airAt.positionZ, s.z ?? door[2]) }
  }
  set({ gap: 0, outside: 0 }, 0)
  return { music, crowd, voice, out, set, wallMono }
}
export type Space = ReturnType<typeof space>
