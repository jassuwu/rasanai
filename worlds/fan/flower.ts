// What your voice does to the blades. A humming head shakes its own eyes at the pitch of the note, so the eye takes the fan in instants
// instead of one long look, and the grey blur stands still as petals. Really that needs the note to be an exact multiple of the blades'
// own rate, which nobody hits by accident. Here every note falls into the nearest pattern: the higher the note, the more petals. Sliding up
// or down turns the flower like a dial while petals open or fold away, and being a little off a pattern lets it creep. Find the middle of a
// note and it stops. Keep it there, and the rest of the room stops with it.
import { clamp, damp, smooth } from '@core/feel'
import { BLADES } from './rotor.ts'

const FEWEST = 2
export const MOST = 6
/** Seconds a note has to be held before the room joins in, and how far it may wander, in octaves. */
const LONG = 2.6, STEADY = 0.13

export interface Heard { turn: number; speed: number; voice: number; solid: number; strobe: number; echo: number }

export function flower(calm: boolean) {
  let hold = 0, drift = 0, spin = 0, lamp = 0, pitch = 0, note = 0, long = 0, silent = 1
  const f = {
    /** How much of the picture is frozen, 0..1, and how much of that is yours and not the street lamp's. */
    amount: 0, mine: 0,
    /** Petals are three times this. `open` follows it, so that petals unfold one by one. */
    count: 4, open: 4,
    /** 0..1: a note has been held for long enough that everything holds its breath with you. */
    held: 0,
    /** For the blades, all in turns: between two instants, and since the last one, or with `even` set, where the first petal stands in the room. */
    step: 0.1, since: 0, even: 0,
    update(dt: number, t: number, m: Heard) {
      const speed = Math.abs(m.speed), pass = speed * BLADES
      // Knowing the pitch takes the ear a twentieth of a second. Loudness is there at once, so it starts and the pitch completes it.
      const yoursNow = 0.95 * (0.5 + 0.5 * m.solid) * smooth(m.voice, 0.03, 0.2) * smooth(speed, 1, 3)
      // When the fan says it back, the same flower comes back with it, faint and with nobody humming.
      const its = 0.5 * smooth(m.echo, 0.04, 0.5), want = Math.max(yoursNow, its)
      f.mine = damp(f.mine, want, want > f.mine ? 40 : 11, dt)
      hold -= dt
      if (want > 0.05 && m.strobe > 60 && pass > 2) {
        const hz = m.strobe * (its > yoursNow ? 0.79 : 1), octaves = Math.log2(hz)
        // A new voice starts where it is. From there the flower is geared to it: an octave is a bit more than a third of a turn.
        if (silent > 0.35 || !pitch) { pitch = octaves; note = octaves; long = 0 }
        const was = pitch
        pitch = damp(pitch, octaves, 14, dt)
        spin += (pitch - was) * 0.36
        // From a man's low hum to a child's high one is about two octaves, and all the patterns fit in it. A faster fan wants a higher note.
        const wanted = clamp(FEWEST + 2.3 * Math.log2(hz / (2.6 * pass)), FEWEST - 0.4, MOST + 0.4)
        // A pattern keeps hold of the note a little past the halfway line, and never changes more than four times a second.
        const off = clamp(wanted - f.count, -0.6, 0.6)
        if ((f.mine < 0.25 || Math.abs(wanted - f.count) > 0.62) && hold < 0) { f.count = clamp(Math.round(wanted), FEWEST, MOST); hold = 0.24; if (f.mine < 0.25) f.open = f.count }
        drift = damp(drift, Math.sign(off) * Math.max(0, Math.abs(off) - 0.1) * 0.07, 9, dt)
        // Is this still the same note?
        if (Math.abs(octaves - note) > STEADY) { note = octaves; long = Math.max(0, long - 1.2) }
        note = damp(note, octaves, 0.8, dt)
        if (yoursNow > 0.3) long += dt
        silent = 0
      } else { silent += dt; if (silent > 0.7) long = 0 }
      f.open = damp(f.open, f.count, 9, dt)
      const stay = smooth(long, LONG, LONG + 1.6) * (silent < 0.6 ? 1 : 0) // a breath is allowed
      f.held = damp(f.held, stay, stay > f.held ? 3 : 1.6, dt)
      spin += drift * dt * (1 - f.held)
      const yours = f.mine > 0.05
      // The lamp outside pulses a hundred times a second. It freezes faint blades of its own whenever you are quiet.
      lamp = damp(lamp, yours || calm ? 0 : 0.32 * smooth(speed, 2, 6), yours ? 20 : 3, dt)
      f.even = yours ? 1 : 0
      f.amount = yours ? Math.max(f.mine, lamp) : lamp
      if (yours) { f.step = 1 / (f.open * BLADES); f.since = spin - Math.floor(spin) }
      else { const pulse = t * 100; f.step = m.speed / 100; f.since = (pulse - Math.floor(pulse)) * f.step }
    },
  }
  return f
}
