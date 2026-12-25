import { clamp, damp, drift, random, smooth, spring } from '@core/feel'
import type { Rail } from './rail.ts'
import type { You } from './you.ts'

/**
 * The person beside you, as numbers. Nothing here is a clip: a neck that is losing its strength, a weight that finally
 * wins, and a sleep that has a depth and can be disturbed.
 */
export type State = 'nodding' | 'falling' | 'asleep' | 'waking' | 'awake'
type Ev = 'nod' | 'catch' | 'fall' | 'land' | 'settle' | 'murmur' | 'stir' | 'drop' | 'wake' | 'wipe' | 'heavier' | 'mumble' | 'hand' | 'stop' | 'told' | 'numb' | 'cold'

export interface Them {
  state: State
  /** Seconds in this state. */
  since: number
  /** Seconds asleep on you, this time. */
  asleepFor: number
  /** 0 light .. 1 gone. */
  depth: number
  /** 0 peace .. 1 awake. */
  arousal: number
  /** 0 sitting up .. 1 on your shoulder. */
  lean: number
  /** Radians the head hangs forward beyond upright, only while sitting. */
  nod: number
  /** 0..1 the head has found its place. */
  settle: number
  /** 0..1 the second, heavier surrender. */
  heavy: number
  /** Metres the head has come off your shoulder. */
  lift: number
  /** 0 awake eyes .. 1 shut. */
  lids: number
  frown: number
  /** 0..1 how far the hand has come to your sleeve. */
  hand: number
  /** 0..1 wiping the mouth. */
  wipe: number
  /** -1 away from you .. 1 at you. */
  glance: number
  /** 0..1, eyes on yours. */
  look: number
  /** 0..1 */
  smile: number
  /** 0..1, how sorry it looks. */
  sorry: number
  /** 1 while there is something between the two of you, and you turn round to them. */
  close: number
  /** 0..1, words are coming out. */
  talk: number
  numb: number
  shiver: number
  /** Breath: phase, and air in 0..1. */
  air: number
  breathing: number
  /** Turns the head a little deeper into the coat after every disturbance. */
  nuzzle: number
  allowed: boolean
  on(ev: Ev, f: (k: number) => void): void
  /** From and to, in seconds after waking, for every word: the mouth goes with the voice. */
  speak(when: number[]): void
  /** For the shots. */
  skip(seconds: number): void
  wake(k?: number): void
  step(dt: number, t: number): void
}

export function them(you: You, rail: Rail): Them {
  const r = random('half known')
  const on: Record<string, ((k: number) => void)[]> = {}
  const say = (ev: Ev, k = 1) => { const l = on[ev]; if (l) for (let i = 0; i < l.length; i++) l[i](k) }
  let tone = 0.75, nodV = 0, leanV = 0, tries = 0, catching = 0, breath = 0, landed = false, quiet = 0, stirring = 0, stirLift = spring(0, 1.6, 0.35)
  let murmurs = 0, mumbled = false, needs = 2, stopDue = false, was = 1, met = 0, told = false, words: number[] = []
  const settle = spring(0, 0.55, 0.1), heavy = spring(0, 0.38, 0.18), nuzzle = spring(0, 0.7, 0.2), glance = spring(0, 0.9), wipe = spring(0, 1.25, 0.1), hand = spring(0, 0.3, 0.08)
  const s: Them = {
    state: 'nodding', since: 0, asleepFor: 0, depth: 0, arousal: 0, lean: 0.1, nod: 0.12, settle: 0, heavy: 0, lift: 0, lids: 0.7, frown: 0, hand: 0, wipe: 0, glance: 0, look: 0, smile: 0, sorry: 0, talk: 0, close: 0,
    numb: 0, shiver: 0, air: 0, breathing: 0, nuzzle: 0, allowed: false,
    on(ev, f) { (on[ev] ??= []).push(f) },
    speak(when) { words = when },
    skip(sec) { s.asleepFor += sec; if (s.asleepFor > 20) s.depth = Math.max(s.depth, 0.9) },
    wake(k = 1) { if (s.state === 'asleep' || s.state === 'falling') enter('waking', k) },
    step(dt, t) {
      s.since += dt
      // --- breath, slower than yours and slower still when deep
      const rate = s.state === 'asleep' ? 1 / (4.4 + s.depth * 1.1) : s.state === 'waking' ? 1 / 2.4 : 1 / 3.6
      s.breathing += dt * rate
      breath = s.breathing % 1
      s.air = breath < 0.4 ? smooth(breath / 0.4) : 1 - smooth((breath - 0.4) / 0.45)

      if (s.state === 'nodding') nodding(dt, t)
      else if (s.state === 'falling') falling(dt)
      else if (s.state === 'asleep') asleep(dt, t)
      else if (s.state === 'waking') waking(dt)
      else awake(dt, t)

      if (s.state !== 'waking' && s.state !== 'awake') { s.look = damp(s.look, 0, 4, dt); s.smile = damp(s.smile, 0, 1, dt); s.sorry = damp(s.sorry, 0, 2, dt); s.close = 0 }
      stirLift.step(dt); settle.step(dt); heavy.step(dt); nuzzle.step(dt); glance.step(dt); wipe.step(dt); hand.step(dt)
      s.lift = Math.max(0, stirLift.value); s.settle = settle.value; s.heavy = heavy.value; s.nuzzle = nuzzle.value; s.glance = glance.value; s.wipe = clamp(wipe.value, 0, 1.05); s.hand = clamp(hand.value)
      const cold = rail.doors * (rail.place === 'station' ? 1 : 0)
      s.shiver = damp(s.shiver, cold, 0.9, dt)
      s.numb = damp(s.numb, s.state === 'asleep' ? smooth(s.asleepFor, 225, 330) : 0, s.state === 'asleep' ? 0.4 : 0.22, dt)
    },
  }

  function enter(state: State, k = 1) {
    s.state = state
    s.since = 0
    if (state === 'falling') { say('fall'); landed = false; leanV = 0.25; settle.target = 0 }
    if (state === 'asleep') { s.asleepFor = 0; s.arousal = 0; murmurs = 0; mumbled = false; s.depth = 0.12; settle.target = 0.55 }
    if (state === 'waking') {
      words = []; told = false
      say('wake', k)
      settle.target = 0; heavy.target = 0; nuzzle.target = 0; stirLift.target = 0; stirring = 0
      hand.target = 0; hand.hz = 1.1
      tone = 1; leanV = -0.6 * k
    }
    if (state === 'nodding') { glance.target = 0; tone = 0.8; tries = 0; needs = 2 + (r() < 0.4 ? 1 : 0); catching = 0 }
  }

  /** An upside-down pendulum held up by a will that keeps leaking away. */
  function nodding(dt: number, t: number) {
    catching = Math.max(0, catching - dt)
    if (catching <= 0) tone = Math.max(0.02, tone - dt * (0.2 + tries * 0.05))
    const g = 6.2 * Math.sin(s.nod + 0.09), hold = 46 * tone * tone * (s.nod - 0.04)
    nodV += (g - hold - nodV * (1.7 + tone * 9)) * dt
    s.nod += nodV * dt
    // the body goes a little further towards you each time it forgets itself
    const lean = 0.1 + tries * 0.075 + s.nod * 0.1 + clamp(-rail.pull) * 0.05
    leanV += ((lean - s.lean) * 9 - leanV * 5) * dt
    s.lean += leanV * dt
    s.lids = damp(s.lids, catching > 0.25 ? 0.45 : clamp(1.12 - tone * 0.75), catching > 0 ? 9 : 2, dt)
    s.frown = damp(s.frown, catching > 0 ? 0.35 : 0, 5, dt)
    s.depth = 0
    if (s.nod > 0.52 && nodV > 0) {
      if (tries >= needs && s.allowed) { enter('falling'); return }
      // the jerk everyone knows
      tries = Math.min(tries + 1, s.allowed ? 9 : 1)
      catching = 0.55
      tone = 0.86 - Math.min(tries, 3) * 0.07
      nodV *= 0.15
      nodV -= 2.4
      say('catch', 0.6 + r() * 0.4)
    }
    void t
  }

  /** The half second. Gravity, no will, and then you. */
  function falling(dt: number) {
    tone = damp(tone, 0, 6, dt)
    s.nod = damp(s.nod, 0.3, 2.2, dt)
    s.lids = damp(s.lids, 1, 8, dt)
    s.frown = damp(s.frown, 0, 4, dt)
    if (!landed) {
      leanV += (0.35 + s.lean * 4.6) * dt * 1.55
      s.lean += leanV * dt
      if (s.lean >= 1) {
        landed = true
        const k = clamp(leanV / 2.6, 0.55, 1.15)
        say('land', k)
        // into your shoulder: down, and into you, and a touch forward
        you.push(-0.13 * k, -0.24 * k, -0.02 * k)
        you.load = 0.6
        leanV *= 0.34
      }
    } else {
      // coat, scarf and a jumper: it gives, and hardly bounces
      leanV += (-(s.lean - 1) * 260 - leanV * 21) * dt
      s.lean += leanV * dt
      if (s.since > 0.5 && Math.abs(leanV) < 0.02 && Math.abs(s.lean - 1) < 0.003) { s.lean = 1; say('settle'); enter('asleep') }
      settle.target = 0.3
    }
  }

  function asleep(dt: number, t: number) {
    s.asleepFor += dt
    const a = s.asleepFor
    s.lean = damp(s.lean, 1, 6, dt)
    s.nod = damp(s.nod, 0.3, 2, dt)
    // --- how much of you gets through
    const thick = 1.25 - s.depth * 0.75
    // Whoever has just nodded off is hard to wake by looking at them, and everybody looks. A real jerk still gets through.
    const mild = 0.35 + 0.65 * smooth(a, 6, 20)
    // A thumb never gets as rough as a mouse, so it counts sooner.
    const jerk = you.phone.on ? smooth(you.rough, 0.55, 0.8) : smooth(you.rough, 1.9, 2.7)
    const mine = Math.max(0, you.rough - 0.035) * (2.7 + (you.phone.on ? 1.9 : 0.9) * jerk) * thick * (mild + (1 - mild) * jerk) * (0.4 + 0.6 * smooth(you.rough, 0.14, 0.55))   // slow is nearly free, however far you look
    const trains = (Math.max(0, you.jolted - 0.1) * 2.6 + s.shiver * 0.13) * thick * (you.held > 0.3 ? 0.45 : 1)
    // Tubes coming back on reach through a shut lid.
    const light = rail.power > 0 && rail.power < 1 && was < rail.power ? 0.075 * thick : 0
    if (rail.power < was && nuzzle.target < 0.6) nuzzle.target = clamp(nuzzle.target + dt * 1.6)
    was = rail.power
    const gasp = you.gasp > 0.45 ? you.gasp * 0.24 * thick : 0
    const before = s.arousal
    s.arousal += (mine + trains * (1 - smooth(s.arousal, 0.5, 0.92)) + gasp + light) * dt
    s.arousal = Math.max(0, s.arousal - dt * (0.085 + s.arousal * 0.16) * (you.rough > 0.05 ? 0.25 : 1))
    if (you.rough < 0.05) s.depth = damp(s.depth, 1, 1 / 48, dt)
    else s.depth = Math.max(0, s.depth - you.rough * dt * 0.35)

    // --- the face says it first
    const f = smooth(s.arousal, 0.14, 0.5)
    s.frown = damp(s.frown, f * (0.8 + 0.2 * Math.sin(t * 2.1)), f > s.frown ? 7 : 0.9, dt)
    quiet -= dt
    if (before < 0.27 && s.arousal >= 0.27 && quiet < 0) {
      quiet = 2.2; murmurs++
      nuzzle.target = clamp(nuzzle.target + 0.35 + r() * 0.25)
      if (!mumbled && s.depth > 0.75 && a > 150) { mumbled = true; say('mumble') } else say('murmur', 0.5 + s.arousal)
    }
    if (before < 0.6 && s.arousal >= 0.6 && stirring <= 0) {
      // the head comes up, listens, and decides about you
      stirring = 1.5 + r() * 0.5
      stirLift.hz = 1.5; stirLift.target = 0.026
      say('stir')
    }
    if (stirring > 0) {
      stirring -= dt
      if (stirring <= 0) { stirLift.hz = 2.3; stirLift.target = 0; stirLift.velocity -= 0.09; you.push(-0.03, -0.085, 0); say('drop', 0.5); nuzzle.target = clamp(nuzzle.target + 0.3) }
    }
    s.lids = damp(s.lids, 1 - smooth(s.arousal, 0.55, 1.0) * 0.5 * (0.6 + 0.4 * Math.sin(t * 9)), 9, dt)
    if (s.arousal >= 1) { enter('waking', clamp(0.6 + you.rough)); return }

    // --- what only happens to people who stay
    if (a > 4) settle.target = 1
    if (a > 60 && heavy.target === 0 && s.arousal < 0.2 && breath > 0.42 && breath < 0.6) { heavy.target = 1; you.load = 1; say('heavier'); you.push(-0.02, -0.05, 0) }
    if (a > 60 && a - dt <= 60) you.load = Math.max(you.load, 0.8)
    if (a > 240 && a - dt <= 240) say('numb')
    if (a > 400 && hand.target === 0 && s.arousal < 0.15 && !you.gasp && breath > 0.45) { hand.hz = 0.24; hand.target = 1; say('hand') }
    if (a > 205 && !mumbled && s.depth > 0.8 && r() < dt * 0.012) { mumbled = true; say('mumble') }
    // Their stop. They always wake as the doors close.
    if (a > 630 && rail.place === 'station' && rail.doors > 0.9) stopDue = true
    if (stopDue && rail.place === 'station' && rail.doors < 0.6) { stopDue = false; enter('waking', 0.4); say('stop') }
  }

  /**
   * Up, a sleeve across the mouth, a word. Then they turn round to see whose shoulder it was, find you looking,
   * and it turns into a smile. That is the end of every ride, so it takes its time.
   */
  function waking(dt: number) {
    const a = s.since
    // Everything after the words waits for the last of them: the mouth shuts, a breath, and only then the smile.
    const b = a - Math.max(2.5, words.length ? words[words.length - 1] + 0.1 : 0)
    const slow = b > 2.2 && b < 2.62
    leanV += (((a > 1.8 && b < 3.7 ? 0.03 : -0.02) - s.lean) * 16 - leanV * 5.6) * dt
    s.lean += leanV * dt
    you.load = damp(you.load, 0, 3, dt)
    // a little bow with it: sorry
    const bow = a > 2.75 && a < 3.25 ? 0.13 : 0
    s.nod = damp(s.nod, a < 1.2 ? 0.02 : b < 3.7 ? bow : 0.12, 5, dt)
    s.lids = damp(s.lids, a < 0.16 ? 0.8 : a < 0.5 ? 0.12 : a < 0.62 ? 0.95 : a < 1.5 ? 0.3 : a < 1.95 ? 0.05 : a < 2.08 || slow ? 1 : b < 3.7 ? 0 : b < 4.7 ? 0.5 : 0.2, slow ? 9 : b > 2.2 && b < 3.4 ? 7 : 16, dt)
    s.frown = damp(s.frown, a < 1.2 ? 0.3 : 0, 3, dt)
    s.arousal = damp(s.arousal, 0, 0.8, dt)
    s.depth = 0
    if (a > 0.62 && a - dt <= 0.62) say('wipe')
    wipe.target = a > 0.4 && a < 1.75 ? 1 : 0
    glance.hz = 0.95
    glance.target = a < 1.6 ? 0 : b < 3.7 ? 1 : b < 6 ? -0.55 : -0.3
    s.look = damp(s.look, a > 1.85 && b < 3.6 ? 1 : 0, 9, dt)
    s.sorry = damp(s.sorry, a > 0.4 && b < 0.1 ? 1 : 0, 3, dt)
    s.smile = b < 0.25 ? damp(s.smile, 0, 5, dt) : b < 3.5 ? damp(s.smile, 0.3 + 0.4 * smooth(b, 0.45, 1.45), 5, dt) : damp(s.smile, b < 5.5 ? 0.34 : 0.1, 1.1, dt)
    s.talk = 0
    for (let i = 0; i < words.length; i += 2) if (a > words[i] && a < words[i + 1]) s.talk = 0.38
    s.close = a > 0.5 && b < 3.9 ? 1 : 0
    if (b > 0.2 && !told) { told = true; say('told', s.asleepFor) }
    if (b > 6.6) enter('awake')
  }

  function awake(dt: number, t: number) {
    const a = s.since
    s.lean = damp(s.lean, 0.02, 1.2, dt)
    leanV = 0
    // Turn to them and they notice, once you have looked for a moment.
    const at = you.gaze.x > 0.5 && a < 9.5
    met = clamp(met + (at ? dt / 0.55 : -dt / 0.35))
    const eyes = met >= 1 || (s.look > 0.5 && met > 0) ? 1 : 0
    s.talk = 0
    s.close = met >= 1 ? 1 : met > 0 ? s.close : 0
    glance.target = eyes ? 0.92 : a < 4 ? -0.35 : 0
    s.look = damp(s.look, eyes, 7, dt)
    s.smile = damp(s.smile, eyes ? 0.55 : 0.08, eyes ? 2.6 : 0.9, dt)
    s.sorry = damp(s.sorry, 0, 2, dt)
    s.nod = damp(s.nod, eyes ? 0 : 0.06 + smooth(a, 4, 11) * 0.06, 1.5, dt)
    // blinks get longer
    const heavyLid = smooth(a, 2, 11) * (1 - eyes * 0.8)
    const blink = Math.sin(t * (1.6 - heavyLid * 0.7)) > 0.93 - heavyLid * 0.5 ? 1 : 0
    s.lids = damp(s.lids, Math.max(0.12 + heavyLid * 0.4, blink), blink ? 14 : 5, dt)
    s.frown = damp(s.frown, 0, 1, dt)
    if (a > 11.5) enter('nodding')
  }
  void drift; void murmurs
  return s
}
