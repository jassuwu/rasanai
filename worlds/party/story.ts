import type { DoorState } from './door'
import type { PartySet } from './music/clock'
import { barLength } from './music/clock'
import { RIFF, SONGS } from './music/songs'
import type { Night } from './night'
import type { Sound } from './sound'
import type { Touch } from './touch'
import type { Walker } from './walk'

const SIX = 60 / SONGS[2].bpm / 4

const KNOCKS = [0, 0.19, 0.42]
/** What happens whether or not you do anything. Every moment is a number of seconds into the night. */
export function story(set: PartySet, o: { d: DoorState; walk: Walker; snd: Sound; night: Night; touch: Touch; say(text: string, seconds?: number): void; /** Every knuckle, 0..1 hard. */ bang(v: number): void }) {
  const { d, walk, snd, night, touch } = o
  const knockAt = set.parts[1].start + 8 * barLength(set.parts[1].song), songAt = set.parts[2].start, cheerAt = songAt + 4 * barLength(set.parts[2].song)
  let shutAt = -1, bolted = false, hinted = false, told = 0, came = -1, step = 0, cheered = false, laugh = 12, hum = 0, bar = 0, last = 0, shot = 0, waited = 0, bangs = 0
  const s = {
    knockAt, songAt, cheerAt,
    /** The door has just fallen shut. */
    shut(t: number) { if (shutAt < 0) shutAt = t },
    /** 1 while you are not breathing. */
    hush: 0,
    get falling() { return last > 0.85 },
    step(dt: number, t: number, outside: boolean) {
      const was = last; last = t
      // a moment to notice that it has gone quiet, and then the bolt
      if (shutAt > 0 && was < shutAt + 0.45 && t >= shutAt + 0.45) walk.go('door')
      if (shutAt > 0 && !bolted && t > shutAt + 0.9) { bolted = true; touch.lock() }
      if (bolted && !touch.awake) { if (d.bolt > 0.99) shot += dt; if (shot > 0.55 || t > shutAt + 5) { touch.awake = true; if (!d.held) walk.go('mid') } }
      if (touch.awake && !hinted && t > shutAt + 8) { hinted = true; if (!touch.used) o.say('pull the door a little', 5) }

      // it gets into you: the tune is in your head before it is in the room
      if (touch.washing && touch.washed > 3 && t < songAt - 6) {
        hum -= dt
        if (hum <= 0) { hum = SIX * 16; for (const [at, m, len] of RIFF[bar % 4]) snd.play(`hum:${m + 24}`, { delay: at * SIX + 0.02 + Math.random() * 0.02, gain: 0.1 + (at === 0 ? 0.03 : 0), lowpass: 1500, room: 0.55, seconds: len * SIX * 1.05 }); bar++ }
      } else if (!touch.washing) hum = 0

      laugh -= dt
      if (laugh < 0) { laugh = 14 + Math.random() * 26; snd.out(`laugh-${1 + Math.floor(Math.random() * 3)}`, 0.3 + Math.random() * 0.2, Math.random() * 1.4 - 0.7) }

      // --- somebody worries about you, once
      if (came < 0 && t > knockAt && t < songAt - 16 && !outside && d.latched && !d.held) { came = t; step = 0; bangs = 0; night.waiting = true }
      if (came > 0 && step < 5) {
        const at = t - came
        while (step === 1 && bangs < 3 && at > 0.9 + KNOCKS[bangs] + 0.012) o.bang([0.85, 0.75, 1][bangs++])
        if (!d.latched) { step = 5; night.waiting = false }
        else if (step === 0 && at > 0.9) { step = 1; snd.knock(KNOCKS) }
        else if (step === 1 && at > 2.2) { step = 2; void snd.say('okay-in-there.m4a') }
        else if (step === 2 && at > 6.4) { step = 3; void snd.say('take-your-time.m4a') }
        else if (step === 3 && at > 8.4) { step = 5; night.waiting = false }
      }

      // nobody breathes until they have gone away again
      s.hush = came > 0 && step > 0 && step < 5 && t - came < 7.7 ? 1 : 0

      // --- the song. If you have not heard it by now, somebody tells you, and then where to go
      if (told < 1 && t > songAt + 9 && !outside && d.gap < 0.02) { told = 1; o.say('they are playing your song', 5) }
      if (told < 2 && t > songAt + 14 && !outside && d.gap > 0.35 && !d.held) { waited += dt; if (waited > 5) { told = 2; o.say('step outside', 5) } }
      if (told === 2 && outside) { told = 3; o.say('') }
      if (t >= songAt && !touch.favourite) { touch.favourite = true; d.stay = true }
      if (t >= cheerAt - 0.35 && !cheered) { cheered = true; if (t < cheerAt + 2) snd.out('cheer', 0.75) }
    },
  }
  return s
}
export type Story = ReturnType<typeof story>
