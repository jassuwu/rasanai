import * as THREE from 'three/webgpu'
import { clamp, damp, drift, lerp, random, smooth, spring } from '@core/feel'
import type { Drops } from './drops.ts'
import type { FullGlass } from './glass.ts'
import { CUTTING, INNER } from './glass.ts'
import type { Jet, Receiver, Source } from './jet.ts'
import { TOP } from './place.ts'
import { STEEL, type Tumbler } from './tumbler.ts'

/** Metres between the lips at the top of a pull. */
export const REACH = 1.0
const ML = 1e-6
const G = 9.81

export interface Intent {
  /** Is the hand doing it at all? */
  held: boolean
  /** Metres between lip and mouth that the person asks for. */
  lift: number
  /** Sideways wish, metres. */
  sway: number
  /** Extra tip of the wrist, -1..1, from a tilted phone. */
  wrist: number
}

/** Two arms, two tumblers and the tea between them. */
export function pouring(o: { cups: [Tumbler, Tumbler]; jet: Jet; drops: Drops; glasses: FullGlass[]; tap: THREE.Vector3; spill(x: number, z: number, volume: number, speed: number): void; ground(): number }) {
  const rnd = random('pour')
  const { cups, jet, drops } = o
  const lift = spring(0, 2.9, 0.16)
  const sway = spring(0, 3.2, 0.12)
  const wave = spring(0, 1.5, 0.1)
  const arms = cups.map((c) => ({ x: spring(0, 2.3, 0.14), y: spring(0, 2.6, 0.12), z: spring(0, 2.3, 0.1), tilt: spring(0, 2.5, 0.08), c }))
  const src: Source = { at: new THREE.Vector3(), velocity: new THREE.Vector3(), out: new THREE.Vector3(-1, -0.2, 0), speed: 0.4, flow: 0, froth: 0, rough: 0 }
  const was = new THREE.Vector3()
  let tapping = false
  const splash = (x: number, y: number, z: number, n: number, up: number, wide: number, size = 1) => {
    for (let i = 0; i < n; i++) {
      const a = rnd() * Math.PI * 2, s = wide * rnd.range(0.3, 1)
      drops.add(x, y, z, Math.cos(a) * s, up * rnd.range(0.35, 1), Math.sin(a) * s, rnd.range(0.0004, 0.0013) * size)
    }
  }
  const events = { glass: 0, glassSpeed: 0, glassAt: 0, over: 0, rim: 0, inside: 0, insideSpeed: 0, missed: 0, beads: 0, swapped: 0, splashed: 0 }
  const total = () => cups[0].volume + cups[1].volume
  const mean = () => (cups[0].air * cups[0].volume + cups[1].air * cups[1].volume) / Math.max(total(), 1e-7)
  // one pull: how much came down, from how high, and how good the tea was before it
  const pull = { moved: 0, peak: 0, from: 0, held: false }
  /** Nobody is made to empty the cup: a short or a clumsy pull still counts for the height it had. */
  const credit = () => {
    const due = pull.from + (1 - pull.from) * 0.18 * Math.pow(pull.peak, 0.7) * clamp(pull.moved / (45 * ML)) - mean()
    if (due > 0) for (const c of cups) c.air = Math.min(1, c.air + due)
    pull.moved = pull.peak = 0
    pull.from = mean()
  }

  const mouth: Receiver = {
    x: 0, y: 0, z: 0, radius: STEEL.top, level: 0,
    take(volume, speed, froth, x, z, broken) {
      const low = cups[1 - state.lead]
      low.volume += volume
      const hit = clamp(speed / 4.4)
      const all = Math.max(total(), 60 * ML)
      // a low pull is worth less than a high one, but it is worth something
      const gain = (volume / all) * hit
      low.air = lerp(low.air, froth, volume / Math.max(low.volume, volume)) + (1 - low.air) * gain * 0.42
      // loose bubbles, a collar, a head, a head that stands: every pull shows
      const most = (12 + 17 * smooth(low.air, 0.13, 0.19) + 22 * smooth(low.air, 0.28, 0.35) + 24 * smooth(low.air, 0.42, 0.48) + 20 * smooth(low.air, 0.52, 0.58)) * ML
      if (low.froth < most) low.froth += volume * (0.02 + 0.3 * hit * hit) * (1 - low.froth / most)
      pull.moved += volume
      low.heat = low.heat - (low.heat - 24) * gain * 0.05
      low.head.hit.value.set(x - low.rim.x, z - low.rim.z, lerp(low.head.hit.value.z, 0.35 + hit, 0.25))
      low.head.coarse.value = Math.max(0, low.head.coarse.value - volume * 9000)
      events.inside += volume
      events.insideSpeed = speed
      events.beads += broken
      const soft = clamp(low.froth / (45 * ML))
      if (speed > 2.2 && rnd() < 0.09 * (1 - soft * 0.75)) { splash(x, low.level + 0.004, z, 1 + Math.floor(rnd() * 2), 1.5 + rnd() * 0.5, 0.32, 0.8); events.splashed++ }
    },
    rim(volume, x, y, z, vx, vy) {
      events.rim += volume
      const low = cups[1 - state.lead]
      splash(x, y + 0.003, z, 3, 0.9 + Math.abs(vy) * 0.12, 0.7)
      // what does not go in or fly off runs down the outside and drips from the base
      drops.add(x + (x - low.rim.x) * 0.12, y - 0.02, z + (z - low.rim.z) * 0.12, vx * 0.1, -0.5, 0, Math.cbrt((volume * 0.6 * 3) / (4 * Math.PI)))
    },
  }
  /** The same pour, into something small standing on the counter. */
  const row: Receiver[] = o.glasses.map((g) => ({
    x: 0, y: 0, z: 0, radius: INNER.top, level: 0,
    take(volume, speed, froth) {
      const high = cups[state.lead]
      const share = volume / Math.max(high.volume + volume, 20 * ML)
      const room = 84 * ML - g.volume - g.froth
      const kept = clamp(room, 0, volume)
      g.air = g.volume > 0 ? lerp(g.air, froth, volume / (g.volume + volume)) : froth
      g.volume += kept
      const head = Math.min(high.froth, high.froth * share * 1.1)
      high.froth -= head
      g.froth = Math.min(17 * ML, g.froth + head * 0.75 + kept * (0.05 + speed * 0.045 * froth))
      g.heat = high.heat
      g.head.hit.value.set(0, 0, 0.8)
      g.mist.value = Math.min(1, g.mist.value + volume * 9000)
      events.glass += volume
      events.glassSpeed = speed
      events.glassAt = o.glasses.indexOf(g)
      if (kept < volume) { events.over += volume - kept; const a = rnd() * 6.28; o.spill(g.root.position.x + Math.cos(a) * 0.027, g.root.position.z + Math.abs(Math.sin(a)) * 0.027, (volume - kept) * 0.34, 0.4) }
      if (rnd() < 0.03) splash(this.x, this.level + 0.004, this.z, 1, 0.9, 0.2, 0.7)
    },
    rim(volume, x, y, z, vx) {
      events.rim += volume
      splash(x, y + 0.002, z, 2, 0.7, 0.5, 0.9)
      drops.add(x + (x - this.x) * 0.2, y - 0.01, z + (z - this.z) * 0.2, vx * 0.1, -0.3, 0, Math.cbrt((volume * 0.7 * 3) / (4 * Math.PI)))
    },
  }))
  const receivers: Receiver[] = [mouth]
  const hooks = {
    receivers, ground: TOP,
    land(volume: number, x: number, z: number, vx: number, vy: number, vz: number) {
      events.missed += volume
      // between the glasses most of it would be a flood, and the hint asks for one long pour
      o.spill(x, z, volume * (state.row ? 0.34 : 1), Math.hypot(vx, vy, vz))
      if (rnd() < 0.7) splash(x, TOP + 0.004, z, 2, 0.5 + Math.abs(vy) * 0.2, 0.35 + Math.abs(vy) * 0.14)
    },
    drop: drops.add,
  }

  const state = {
    lead: 0, lift, sway, src, events, receivers, mouth, hooks, arms,
    /** 0..1 how close to the full stretch, for camera and sound. */
    stretch: 0,
    flow: 0,
    tension: 0,
    total,
    /** When set, the leading lip goes here instead (pouring the row). */
    guide: null as null | { x: number; y: number; z: number },
    other: null as null | { x: number; y: number; z: number },
    /** Pouring into glasses instead of the other tumbler. */
    row: false,
    /** Seconds of tap still to run into the lower tumbler. */
    tap: 0,
    /** 0 a hand holds it, 1 it is standing on the counter. */
    still: [1, 1] as [number, number],
    place(c: number, x: number, y: number, z: number) { const a = arms[c]; a.x.set(x); a.y.set(y); a.z.set(z); a.tilt.set(0); cups[c].lip.set(x, y, z); cups[c].settle(0) },
    step(dt: number, t: number, want: Intent, slow: number) {
      const high = cups[state.lead], low = cups[1 - state.lead]
      const A = arms[state.lead], B = arms[1 - state.lead]
      const s = high.side
      // a full cup is heavier than an empty one
      lift.hz = 3.3 - clamp(high.volume / (330 * ML)) * 0.7
      const falling = jet.report.flying > 4 && !(state.tap > 0)
      lift.target = want.held ? clamp(want.lift, 0, REACH + 0.06) : 0
      if (!want.held) {
        lift.hz = 1.25
        // let go, the wrist turns first; then the hand comes down behind the last of the tea, never ahead of it
        if (!state.row && (state.flow > 0 || falling)) { lift.hz = 3; lift.target = state.flow > 0 ? Math.min(REACH + 0.06, lift.value + Math.max(0, lift.velocity) * 0.1) : clamp((jet.report.top - 1.105) / 0.945, 0, Math.max(0, lift.value)) }
      }
      lift.step(dt)
      sway.target = want.sway
      sway.step(dt)
      wave.target = sway.value
      wave.step(dt)
      const L = Math.max(0, lift.value)
      state.stretch = clamp(L / REACH)
      if (want.held && !state.row) { if (!pull.held) pull.from = pull.moved ? Math.min(pull.from, mean()) : mean(); pull.peak = Math.max(pull.peak, state.stretch) }
      else if (pull.held && pull.moved) credit()
      pull.held = want.held && !state.row
      const calmA = 1 - state.still[state.lead], calmB = 1 - state.still[1 - state.lead]
      receivers.length = 0
      if (state.row) for (let i = 0; i < row.length; i++) {
        const g = o.glasses[i], r = row[i]
        if (!g.root.visible) continue
        r.x = g.root.position.x; r.z = g.root.position.z; r.y = g.root.position.y + CUTTING.height - 0.002; r.level = g.level
        receivers.push(r)
      } else receivers.push(mouth)

      // --- wrist: tip just far enough that the wanted amount stands above the lip
      const ready = want.held && (state.row ? !!state.guide : L > 0.012 && !state.guide) && high.volume > 0.6 * ML
      const ask = (state.row ? 100 : 112) * ML * (state.row ? 1 : clamp(0.35 + L * 5)) * (1 + clamp(want.wrist, -0.85, 1.2)) * (1 + clamp(lift.velocity * (lift.velocity < 0 ? 0.32 : 0.12), -0.75, 0.4))
      const above = Math.pow(ask / 1800, 1 / 1.5)
      const onset = high.math.onset(Math.max(0.2 * ML, high.volume))
      A.tilt.hz = ready ? 2.6 : 3.6
      A.tilt.target = ready ? high.math.onset(Math.max(0.05 * ML, high.volume - above - state.flow * 0.075)) : (state.row ? Math.max(0.1, Math.min(onset - 0.16, 1.2)) : Math.max(0.05, Math.min(onset - 0.4, 0.5) * clamp(L * 3 + (want.held ? 0.5 : 0)))) * calmA
      A.tilt.step(dt)
      const tilt = clamp(A.tilt.value, -0.2, 1.93)
      const over = high.volume - high.math.holds(tilt)
      let flow = over > 0 && tilt > 0.1 ? 1800 * Math.pow(over, 1.5) : 0
      flow = Math.min(flow, 150 * ML)

      // --- where the leading lip is
      const nx = drift(t * 0.7, 11) * 0.004 * calmA, nz = drift(t * 0.6, 12) * 0.005 * calmA
      const g = state.guide
      A.x.hz = A.z.hz = g ? (state.row ? 3.7 : 2.8) : 3
      A.y.hz = g ? 3.2 : 5
      A.x.target = (g ? g.x : s * (0.052 + L * 0.055) + sway.value) + nx
      A.z.target = (g ? g.z : 0.004) + nz
      A.y.target = g ? g.y : 1.115 + 0.05 + L * 1.0 - L * 0.055 + (tilt > 0.5 ? 0.012 : 0)
      A.x.step(dt); A.y.step(dt); A.z.step(dt)
      high.lip.set(A.x.value, A.y.value, A.z.value)
      high.tilt = tilt
      high.lean = damp(high.lean, (0.1 - L * 0.16) * calmA, 4, dt)
      high.settle(dt)

      // --- the other hand watches the rope and goes where it will land, a little late
      const speed = 0.2 + 0.24 * Math.sqrt(clamp(over / (12 * ML), 0, 2)) + 0.1 * clamp(tilt - 1.1, 0, 1)
      src.out.set(-s * Math.max(0.5, Math.sin(tilt)), Math.min(0, Math.cos(tilt)) - 0.12, 0).normalize()
      const rimY = 1.115 - L * 0.055
      const vy0 = src.out.y * speed + src.velocity.y
      const fall = Math.max(0.01, (vy0 + Math.sqrt(Math.max(0, vy0 * vy0 + 2 * G * Math.max(0.01, A.y.value - rimY)))) / G)
      const pours = ready || flow > 0
      const catching = pours || falling
      const seen = catching && !(state.tap > 0) ? jet.landing(mouth.y, 0.075) : null
      const guessX = A.x.value + (pours ? (src.out.x * speed + src.velocity.x * 0.75) * fall : -s * 0.1)
      const guessZ = A.z.value + (pours ? src.velocity.z * 0.75 * fall : 0)
      const landX = seen?.ok ? seen.x : guessX, landZ = seen?.ok ? seen.z : guessZ
      const b = state.other
      const meet = 0.12 * s * (1 - smooth(fall, 0.02, 0.12))
      B.x.hz = B.z.hz = catching ? 3.6 : 2.2
      B.x.target = b ? b.x : clamp((catching && !pours && !seen?.ok ? B.x.value : landX) - (pours ? meet * 0.3 : 0), Math.min(-s * 0.03, -s * 0.42), Math.max(-s * 0.03, -s * 0.42)) + drift(t * 0.5, 21) * 0.004 * calmB
      B.z.target = (b ? b.z : clamp(landZ, -0.12, 0.12) + 0.004) + drift(t * 0.45, 22) * 0.004 * calmB
      B.y.hz = 2.4
      B.y.target = (b ? b.y : rimY) + drift(t * 0.4, 23) * 0.003 * calmB
      B.tilt.hz = 2
      B.tilt.target = b ? 0 : 0.1 + L * 0.12
      B.x.step(dt); B.y.step(dt); B.z.step(dt); B.tilt.step(dt)
      low.tilt = B.tilt.value
      low.lean = damp(low.lean, (b ? 0.08 : 0.3) * calmB, 3, dt)
      // the springs above place the mouth; the cup itself hangs from its lip
      const st = Math.sin(low.tilt), ct = Math.cos(low.tilt)
      low.lip.set(B.x.value - low.side * STEEL.top * ct, B.y.value - STEEL.top * st, B.z.value)
      low.settle(dt)
      mouth.x = low.rim.x; mouth.y = low.rim.y - STEEL.top * 0.12; mouth.z = low.rim.z; mouth.level = low.level

      // --- tea leaves
      const lt = dt * slow
      if (flow > 0) {
        const gone = Math.min(high.volume, flow * lt)
        flow = gone / Math.max(lt, 1e-6)
        high.volume -= gone
        const share = gone / Math.max(high.volume + gone, 1e-7)
        const carried = high.froth * Math.min(1, share * 0.8)
        high.froth -= carried
        low.froth += carried * 0.7
      }
      if (high.volume < 0.3 * ML) high.froth = damp(high.froth, 0, 1.5, dt)
      state.flow = flow
      src.velocity.set((high.lip.x - was.x) / dt, (high.lip.y - was.y) / dt, (high.lip.z - was.z) / dt).clampLength(0, 3)
      was.copy(high.lip)
      if (state.tap > 0 && flow <= 0) {
        // the boiler's tap: same tea, same physics, nobody's wrist
        if (!tapping) { tapping = true; jet.clear() }
        state.tap = Math.max(0, state.tap - dt)
        src.at.copy(o.tap)
        src.velocity.set(0, 0, 0)
        src.out.set(0.05, -1, 0.05).normalize()
        src.speed = 0.42
        src.flow = 105 * ML * smooth(state.tap, 0, 0.35)
        src.froth = 0
        state.flow = src.flow
      } else {
        tapping = false
        src.at.copy(high.lip)
        src.at.x -= s * 0.0012 * Math.cos(tilt)
        src.speed = speed
        src.flow = flow
        src.froth = high.air
      }
      src.rough = damp(src.rough, clamp(Math.hypot(src.velocity.x, src.velocity.z) * 0.7 + Math.abs(lift.velocity) * 0.12), 6, dt)
      hooks.ground = o.ground()
      jet.step(lt, src, hooks)
      drops.step(lt)

      for (const c of cups) {
        c.head.life.value += dt * (0.35 + (c === low && flow > 0 ? 0.8 : 0))
        c.froth *= Math.exp(-dt * 0.006)
        c.heat = damp(c.heat, 30, 0.002, dt)
        const f = clamp(c.froth / (52 * ML))
        c.head.foam.value = damp(c.head.foam.value, f, 5, dt)
        c.head.coarse.value = damp(c.head.coarse.value, 1, 0.03, dt)
        c.head.hit.value.z = damp(c.head.hit.value.z, 0, 7, dt)
        c.head.spin.value += dt * (c === low ? flow * 9000 : 0.02)
      }

      // --- whoever holds the tea goes up next
      if (!g && !b && !state.row && L < 0.09 && flow <= 0 && low.volume > high.volume + 12 * ML && lift.velocity < 0.4 && !falling) { events.swapped++; state.swap() }
    },
    /** A few drops that left the rope: they fall beside it, slower, where the lamp finds them. */
    spray(n: number) {
      const low = mouth.y + 0.3, high = src.at.y - 0.12
      for (let i = 0; i < n; i++) {
        const y = lerp(high, low, (i + rnd()) / n), on = jet.landing(y, 0)
        if (!on.ok) continue
        const a = rnd() * Math.PI * 2, far = rnd.range(0.012, 0.05)
        drops.add(on.x + Math.cos(a) * far, y, on.z + Math.sin(a) * far, Math.cos(a) * 0.22, -Math.sqrt(2 * G * Math.max(0.01, src.at.y - y)) * rnd.range(0.35, 0.75), Math.sin(a) * 0.22, rnd.range(0.0008, 0.0021))
      }
    },
    /** The other hand leads from now on. */
    swap() {
        state.lead = 1 - state.lead
        const carry = state.guide
        state.guide = null; state.other = null
        void carry
        was.copy(cups[state.lead].lip)
        const n = arms[state.lead]
        // hand over from mouth-tracking to lip-tracking without a jump
        n.x.value = cups[state.lead].lip.x; n.y.value = cups[state.lead].lip.y; n.z.value = cups[state.lead].lip.z
        const f2 = arms[1 - state.lead], fc = cups[1 - state.lead]
        f2.x.value = fc.rim.x; f2.y.value = fc.rim.y; f2.z.value = fc.rim.z
        src.velocity.set(0, 0, 0)
    },
  }
  return state
}
export type Pouring = ReturnType<typeof pouring>
