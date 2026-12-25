import { clamp, damp, drift, random, smooth } from '@core/feel'

/**
 * One continuous model of a sneeze that is trying to arrive. Nothing here is a clip: the climb, the edge and every way
 * of losing it come out of the same few numbers, so holding, stepping, looking at the light and letting go all matter.
 */
export type Loss = 'fade' | 'bless' | 'phone' | 'cough' | 'shush' | 'yawn' | 'letgo'

export interface Nose {
  /** 0..1 how full the chest is */
  air: number
  /** 0..1 how close it is */
  p: number
  /** the irritation itself: builds while nothing happens, gets used up by trying */
  tickle: number
  /** seconds spent right at the top of this attempt */
  edge: number
  /** how fast the room runs, 1 to nearly 0 */
  pace: number
  /** breath flow, + in, - out, 0..1 */
  flow: number
  /** short spasm of the diaphragm, decays in a fifth of a second */
  jolt: number
  /** eyelids want to close by themselves, 0..1 */
  squeeze: number
  attempts: number
  losses: number
  /** the store has overflowed: the next time it goes away, it is lying */
  due: boolean
  /** 0..1 how much of it has stayed behind after all the times it went away */
  near: number
  /** ignores the visitor while the real one runs */
  taken: boolean
  climbing: boolean
  peak: number
  last: Loss | null
  on: { gasp: (n: number, force: number, own: boolean) => void; loss: (kind: Loss, peak: number, edge: number) => void; edge: () => void; sniff: () => void; press: () => void }
  step(dt: number, held: boolean, light: number): void
  reset(kind?: Loss): void
  /** after the real one: empty, and back to the beginning */
  forget(): void
  /** tests only: as if they had failed enough */
  hurry(): void
}

/** The first is always the pure one. After that no two in a row are alike, and everybody has met all six before the real one can come. */
const DECK: Loss[] = ['fade', 'bless', 'cough', 'phone', 'shush', 'yawn', 'fade', 'phone', 'bless', 'fade', 'cough', 'shush', 'fade', 'yawn']

export function nose(seed = 1): Nose {
  const rnd = random(seed)
  const urge = { fade: 0, bless: 0, phone: 0, cough: 0, shush: 0, yawn: 0 }
  let was = false
  let since = 9
  let spasm = 0
  let gasps = 0
  let step = 0
  let pressAt = 0
  let t = 0
  let falling = 0
  let fall = 3
  let idle = 0
  let exhale = 0
  let patience = 2
  let relapse = 0
  let phoneAt = 0.8
  let mood = 1
  let shortHold = 0
  let score = 0
  let need = rnd.range(5.4, 6.6)
  let lead: Loss = 'fade'
  let card = 0
  let trying = 0

  const n: Nose = {
    air: 0.12, p: 0, tickle: 0.45, edge: 0, pace: 1, flow: 0, jolt: 0, squeeze: 0, attempts: 0, losses: 0, due: false, near: 0, taken: false, climbing: false, peak: 0, last: null,
    on: { gasp() {}, loss() {}, edge() {}, sniff() {}, press() {} },
    forget() { score = trying = n.attempts = 0; need = rnd.range(5.4, 6.6); n.losses = 1; n.due = false; falling = 0; n.p = 0; n.air = 0.12; n.tickle = 0.05; n.reset() },
    hurry() { n.losses = Math.max(5, n.losses); score = 99; n.due = true },
    reset(kind) {
      for (const k in urge) urge[k as keyof typeof urge] = 0
      n.edge = 0; n.climbing = false; n.peak = 0; gasps = 0; step = 0; relapse = 0
      if (kind) n.last = kind
    },
    step(dt, held, light) {
      t += dt
      since += dt
      if (n.attempts && !n.taken) trying += dt
      n.near = clamp(n.losses * 0.1 + 0.5 * score / need)
      // Still holding after it went? Then the next one starts by itself, once there is something to start.
      idle = n.climbing || falling > 0 ? 0 : idle + dt
      if (held && was && !n.climbing && idle > 1.9) was = false
      const pressed = held && !was
      const freed = !held && was
      was = held
      if (n.taken) { n.jolt = damp(n.jolt, 0, 12, dt); n.pace = damp(n.pace, 1, 3, dt); return }

      if (pressed) {
        n.on.press()
        pressAt = t
        if (!n.climbing) {
          n.climbing = true
          n.attempts++
          n.peak = 0; n.edge = 0; gasps = 0; step = 0; falling = 0
          spasm = 0.95
          lead = DECK[card % DECK.length]
          if (n.due) lead = 'fade'
          // what is left of the last one gives this one a start
          mood = rnd.range(0.9, 1.16) * (1 + n.near * 0.34)
          patience = n.losses === 0 ? 2.5 : rnd.range(1.5, 3.2) * (1 - n.near * 0.35)
          relapse = n.losses >= 2 && lead === 'fade' && rnd.chance(0.6) ? 1 : 0
          phoneAt = rnd.range(0.8, 0.97)
          for (const k in urge) urge[k as keyof typeof urge] = 0
        } else {
          // breathing in steps: a catch of the right length makes the next one bigger
          const good = clamp(1 - Math.abs(since - 0.32) / 0.42)
          step = Math.min(1, step + 0.16 + good * 0.3)
          gasp(0.6 + good * 0.4, true)
        }
      }
      if (freed) {
        shortHold = t - pressAt
        since = 0
        if (shortHold < 0.2 && n.p < 0.12) { n.on.sniff(); n.tickle = clamp(n.tickle + rnd.range(-0.03, 0.07)); n.climbing = false }
      }

      // --- the chest
      const lossy = falling > 0
      const room = Math.pow(Math.max(0, 1 - n.air), 0.62)
      let flow = 0
      if (held && !lossy && n.climbing) {
        // it never comes in one smooth line: the diaphragm catches, faster and shorter toward the top
        const rate = (0.62 + n.p * 1.15 + step * 0.4) * mood
        spasm += dt * rate
        if (spasm >= 1) { spasm -= 1; gasp(0.45 + n.p * 0.55, false) }
        const pulse = Math.exp(-spasm * 3.2) * 1.35 + 0.3
        flow = room * pulse * (0.42 + step * 0.16)
      } else if (lossy || since > 0.6 || !n.climbing) {
        // letting it out is slower than taking it in, except when something knocks it out of you
        const out = lossy || !n.climbing ? Math.max(exhale, 0.3) : 0.3 + Math.min(0.5, (since - 0.6) * 0.5)
        flow = -out * smooth(n.air, 0.08, 0.5)
      }
      n.air = clamp(n.air + flow * dt, 0.1, 1)
      if (!held && !lossy && !n.climbing) n.air = damp(n.air, 0.2 + Math.sin(t * 1.45) * 0.09, 1.2, dt)
      n.flow = damp(n.flow, flow / 0.6, 16, dt)
      n.jolt = damp(n.jolt, 0, 9, dt)

      // --- the irritation: light feeds it, trying spends it
      const grow = n.climbing ? 0.02 : 0.085 + n.losses * 0.004
      n.tickle = clamp(n.tickle + (grow * (1 - n.tickle) + light * (n.climbing ? 0.16 : 0.05) - n.p * n.p * (n.climbing ? 0.055 : 0.02)) * dt, 0.03, 1)

      // --- how close
      if (falling > 0) {
        falling += dt
        const target = relapse === 2 && falling < 1.15 ? 0.42 : 0
        n.p = damp(n.p, target, fall * smooth(falling, 0, 0.55 / fall + 0.05), dt)
        if (relapse === 2 && falling > 1.15) {
          // it was only pretending to go
          relapse = 3; falling = 0; exhale = 0; urge.fade = 0; n.edge = 0; patience = rnd.range(0.9, 1.5)
          if (held || since < 1.6) { n.air = Math.max(n.air, 0.8); gasp(1, false) } else falling = 1.2
        }
        if (n.p < 0.02 && n.air < 0.4) { falling = 0; n.climbing = false }
        if (pressed && falling > 0.7 && n.p < 0.3) { falling = 0; n.climbing = false; was = false }
      } else {
        const drive = (n.tickle * 0.32 + 0.7) * (0.1 + 1.14 * Math.pow(n.air, 1.15)) * (1 + light * 0.2 + step * 0.16) * mood
        const want = Math.min(held || since < 0.1 ? 1 : n.p * 0.85, drive)
        const rate = want > n.p ? 1.5 + n.p * 1.3 : 0.9 + (held ? 0 : 0.7)
        n.p = damp(n.p, n.climbing ? want : Math.min(want, 0.05), rate, dt)
        // near the top it is a ridge, not a slope: a little more carries it the rest of the way, and then it just stands there
        if (n.climbing && n.p > 0.7) n.p = clamp(n.p + (n.p - 0.7) * 1.3 * dt * (held || since < 0.1 ? 1 : -1.4), 0, 0.985)
      }
      n.peak = Math.max(n.peak, n.p)
      n.squeeze = damp(n.squeeze, smooth(n.p, 0.1, 0.96), 9, dt)
      n.pace = damp(n.pace, falling > 0 ? 1 - n.p * 0.7 : 1 - 0.988 * smooth(n.p, 0.3, 0.9), falling > 0 ? 5 : 7, dt)

      // --- the ways it goes wrong race each other
      if (n.climbing && !falling) {
        if (n.p > 0.88) { if (n.edge === 0) n.on.edge(); n.edge += dt }
        const own = (k: Loss) => (k === lead ? 1 : k === n.last ? 0 : 0.07)
        const loud = smooth(n.p, 0.4, 0.95)
        urge.fade += dt * smooth(n.p, 0.86, 0.95) / (patience * (1 + light * 0.45 + step * 0.35) * (lead === 'fade' ? 1 : 2.4))
        urge.bless += dt * own('bless') * loud * smooth(n.p, 0.66, 0.85) * 1.1
        urge.phone += lead === 'phone' && n.p > phoneAt ? dt * 2.4 : 0
        urge.cough += dt * own('cough') * smooth(n.air, 0.72, 0.95) * (1.15 - step * 0.8) * smooth(n.p, 0.55, 0.85)
        urge.shush += dt * own('shush') * loud * smooth(n.p, 0.6, 0.85) * 0.95
        urge.yawn += dt * (lead === 'yawn' ? 1.5 * smooth(n.air, 0.62, 0.9) : 0)
        let kind: Loss | null = null
        for (const k of ['fade', 'bless', 'phone', 'cough', 'shush', 'yawn'] as const) if (urge[k] >= 1 && (!kind || urge[k] > urge[kind as keyof typeof urge])) kind = k
        if (!kind && !held && since > 0.5 + n.p * 0.2) kind = 'letgo'
        if (kind) lose(kind)
      }
    },
  }

  function gasp(force: number, own: boolean) {
    gasps++
    n.jolt = Math.max(n.jolt, force)
    n.on.gasp(gasps, force, own)
  }

  function lose(kind: Loss) {
    if (kind === lead && !(relapse === 1 && kind === 'fade')) card++
    falling = 1e-3
    n.last = kind
    const startled = kind === 'bless' || kind === 'phone' || kind === 'cough'
    fall = startled ? 9 : kind === 'shush' ? 6 : kind === 'letgo' ? 2.6 : kind === 'yawn' ? 1.5 : 1.9
    exhale = kind === 'cough' ? 1.5 : kind === 'fade' ? 0.36 : kind === 'yawn' ? 0.3 : 0.55
    if (relapse === 1 && kind === 'fade') { relapse = 2; fall = 4; exhale = 0.05; n.on.loss('fade', -1, n.edge); return }
    const quality = smooth(n.peak, 0.5, 0.95)
    if (n.peak > 0.5) {
      n.losses++
      score += 0.55 + quality * 0.5 + Math.min(0.35, n.edge * 0.1) + step * 0.15
      // nobody should have to leave without it, however they went about it
      n.due = (n.losses >= 5 && score >= need) || n.losses >= 8 || (trying > 27.5 && n.losses >= 4) || (trying > 34 && n.losses >= 3)
    } else if (n.peak > 0.28) { score += 0.22; n.due = (n.attempts >= 14 && score >= 3) || (trying > 36 && n.attempts >= 6) }
    n.tickle *= kind === 'letgo' ? 0.75 : 0.32
    n.on.loss(kind, n.peak, n.edge)
  }
  void drift
  return n
}
