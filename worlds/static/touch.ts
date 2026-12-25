import * as THREE from 'three/webgpu'
import { clamp, damp, random, smooth, spring, wander } from '@core/feel'
import type { Hand } from '@core/hand'
import type { Pointer } from '@core/pointer'
import type { Stage } from '@core/stage'
import type { Charge } from './charge'
import { GLASS, glassNormal, glassPoint, HX, HY, sag } from './place'
import { between, type Reception } from './reception'
import type { Knob, TV } from './set'
import type { Sparks } from './spark'

/** What the hand is telling everyone else this frame. All the sound is made from these numbers. */
export interface Feel {
  over: 'glass' | 'channel' | 'volume' | 'none'
  /** Metres between skin and glass. */
  gap: number
  /** Metres per second toward the glass. */
  closing: number
  /** 0..1 how near, as the arm would put it. */
  near: number
  touching: boolean
  /** Contact point on the glass and how fast it slides, m/s. */
  x: number
  y: number
  slide: number
  press: number
  /** Charge right under the finger, and what was taken from there this frame. */
  local: number
  taken: number
  /** One entry per little discharge this frame: where (-1..1) and how strong. */
  crackles: { pan: number; power: number }[]
  /** 0..1, what rubbing has put into you. It leaves by the fingertip when you lift it. */
  rub: number
  /** 0..1 on the frame a spark jumps. */
  spark: number
  /** 0..1 on the frame skin lands. */
  landed: number
  /** Detents passed this frame on the channel dial, and the switch at the bottom of the volume. */
  clicked: number
  switched: 0 | 1 | -1
  scrape: number
  volume: number
}

export interface Touch {
  feel: Feel
  /** 0 sitting back, 1 leaning in to look at the gap. */
  lean: number
  finger: THREE.Vector3
  /** 0 before you have sat down: the arm is not in the picture yet. */
  here: number
  /** Somebody has sat down, even if the arm is not up yet. */
  awake: boolean
  /** Put the dial somewhere at once. */
  tune(stop: number): void
  step(dt: number, t: number): void
}

const HOVER = 0.058
const PAD = 0.0062
const TURN = (Math.PI * 2) / 10
const SWEEP = (290 * Math.PI) / 180
const CLICK = 0.055

/** One finger out, the others folded out of its way. Low on the left the arm has to come round, and there they open. */
const POINT = [0, 0.25, 0.5, 0.75, 1].map((k) => {
  const f = (a: number, b: number) => a + (b - a) * k
  return {
    index: { mcp: 12, pip: 15, dip: 7, spread: 1 }, middle: { mcp: f(31, 17), pip: f(37, 22), dip: f(17, 11) },
    ring: { mcp: f(39, 21), pip: f(44, 27), dip: f(20, 13), spread: -2 }, pinky: { mcp: f(41, 22), pip: f(42, 28), dip: f(20, 14), spread: -6 },
    thumb: { out: f(36, 30), drop: f(24, 18), roll: 42, mcp: 14, ip: 12 }, cup: f(0.3, 0.1), wrist: 8,
  }
})

export function touch(st: Stage, p: Pointer, hand: Hand, tv: TV, field: Charge, air: Reception, sparks: Sparks, power: { on: boolean; set(on: boolean): void }): Touch {
  const r = random('touch')
  const plane = new THREE.Plane(new THREE.Vector3(0, 0, 1), -GLASS.z)
  const front = new THREE.Plane(new THREE.Vector3(0, 0, 1), -(GLASS.z + 0.004))
  const hit = new THREE.Vector3()
  const slip = new THREE.Vector2()
  const lastHit = new THREE.Vector2()
  const lastPointer = new THREE.Vector2()
  const now = new THREE.Vector2()
  let fresh = true
  /** Seconds since the glass was let go. */
  let loose = 9

  const at = { x: 0.06, y: -0.02, vx: 0, vy: 0 }
  const want = { x: 0.06, y: -0.02 }
  let gap = 0.2
  let gapV = 0
  let flinch = 0
  let poke = 0
  /** The hand is still on its way to where the button was let go. */
  let finish = 0
  const letGo = new THREE.Vector2()
  let landed = false
  let ember = 0
  /** Skin has been on the glass and is coming off it. */
  let leaving = false
  /** Seconds since the last jump, and how many more the same charge has in it as the finger draws away. */
  let since = 9
  let more = 0
  let sinceSpark = 9
  let hold: Knob | null = null
  let grip = 0
  let tapped: 'channel' | 'volume' | null = null
  let raw = air.dial
  let settled = air.dial
  let vol = 0.44
  let lastVol = 0.44
  let volGoal: number | null = null
  let dialGoal: number | null = null
  const shownVol = spring(0.44, 7, 0.25)
  const shownDial = spring(air.dial, 7, 0.32)
  const normal = new THREE.Vector3(0, 0, 1)
  const target = new THREE.Vector3()
  const skin = new THREE.Vector3()
  const onGlass = new THREE.Vector3()
  const elbow = new THREE.Vector3(0.33, 0.52, 0.52)
  const home = new THREE.Vector3(0.27, 0.6, 0.3)
  const away = new THREE.Vector3(0.45, 0.3, 0.75)
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3()
  const pinch = new THREE.Vector3()
  const q = new THREE.Quaternion(), roll = new THREE.Quaternion(), inv = new THREE.Quaternion()
  const wrist = new THREE.Vector3()
  const lookM = new THREE.Matrix4()
  let kind: Feel['over'] = 'none'
  let posed = ''
  const pose = (n: any, s = 0.4) => { const k = JSON.stringify(n); if (k !== posed) { posed = k; hand.pose(n, s) } }

  const feel: Feel = {
    over: 'none', gap: 1, closing: 0, near: 0, touching: false, x: 0, y: 0, slide: 0, press: 0, local: 0, taken: 0, rub: 0,
    crackles: [], spark: 0, landed: 0, clicked: 0, switched: 0, scrape: 0, volume: vol,
  }

  const knobAt = (x: number, y: number, k: Knob, big = 1.18) => Math.hypot(x - k.centre.x, y - k.centre.y) < k.radius * big
  /** To take hold of a knob you point at it. To keep it, it is enough that either the pointer or the hand is still there. */
  const onKnob = (name: Feel['over'], k: Knob) => !(kind === 'glass' && (p.down || finish > 0)) && (knobAt(hit.x, hit.y, k, kind === name ? 1.45 : 1.18) || (kind === name && knobAt(hit.x + slip.x, hit.y + slip.y, k, 1.3)))

  function setVolume(v: number) {
    const was = vol
    vol = clamp(v)
    // The switch lives in the first few degrees: it resists, then goes.
    if (was > CLICK && vol <= CLICK) { feel.switched = -1; vol = 0; power.set(false) }
    if (was <= CLICK && vol > CLICK) { feel.switched = 1; power.set(true) }
    // where somebody left it, not where it passes on its way down
    if (vol > CLICK && volGoal === null) lastVol = Math.max(0.2, vol)
  }
  function setDial(v: number) {
    const before = Math.floor(settled + 0.5)
    settled = v
    if (Math.floor(settled + 0.5) !== before) feel.clicked = 1
  }

  const aim = new THREE.Raycaster()
  const pressed = new THREE.Vector2()
  const lifted = new THREE.Vector2()
  const lastRaw = new THREE.Vector2()
  let turning = false
  let rested = 9
  const under = new THREE.Vector3()
  /** The knob somebody is pointing at right now, on the picture they are looking at. No smoothing, and a little generous. */
  function pointed(): 'channel' | 'volume' | null {
    aim.setFromCamera(p.raw, st.camera)
    if (!aim.ray.intersectPlane(front, under)) return null
    const [c, v] = [tv.channel, tv.volume].map((k) => Math.hypot(under.x - k.centre.x, under.y - k.centre.y))
    return Math.min(c, v) > tv.channel.radius * 1.7 ? null : c < v ? 'channel' : 'volume'
  }

  function onScreen() {
    aim.setFromCamera(p.raw, st.camera)
    return !!aim.ray.intersectPlane(plane, under) && Math.abs(under.x - GLASS.x) < HX && Math.abs(under.y - GLASS.y) < HY
  }

  /** Clicked while the hand was still on its way: it knows what was meant, and does it when it arrives. */
  let early: Feel['over'] = 'none'
  const meant = new THREE.Vector2()
  let errand = 0
  p.on('down', () => {
    if (me.here < 0.7) { if (me.awake) early = pointed() ?? (onScreen() ? 'glass' : 'none'); meant.set(under.x - GLASS.x, under.y - GLASS.y); return }
    const now = pointed()
    if (now) {
      // Near enough counts as on it, and then it has to stay on it: the picture may still be drifting back under a still pointer.
      kind = now
      const k = tv[now]
      if (knobAt(under.x, under.y, k)) slip.set(0, 0)
      else slip.set(k.centre.x - under.x, k.centre.y - under.y)
    }
    // It moved and pressed in one go: what the hand was holding a moment ago is not what was meant.
    else if ((kind === 'channel' || kind === 'volume') && (p.type === 'touch' || rested < 0.25)) { kind = 'none'; slip.set(0, 0) }
    else if (p.type === 'touch') slip.set(0, 0)
    if (kind === 'channel' || kind === 'volume') {
      hold = kind === 'channel' ? tv.channel : tv.volume
      tapped = kind
      turning = false
      pressed.copy(p.raw)
      lastRaw.copy(p.raw)
      raw = settled
      volGoal = dialGoal = null
    }
  })
  function push(what: 'channel' | 'volume') {
    if (what === 'volume') { volGoal = vol > 0 ? 0 : lastVol; return }
    // The dial is worn. Every other push leaves it hanging between two channels, which is where everything is.
    const base = Math.floor(settled + 0.12)
    dialGoal = settled - base < 0.3 ? base + between(base) : base + 1
    feel.clicked = 1
  }
  p.on('up', () => {
    if (!hold && kind === 'glass' && gap < 0.002) { finish = 0.09; letGo.set(p.raw.x, p.raw.y + (p.type === 'touch' ? 0.1 : 0)) }
    if (hold && tapped && !turning) push(tapped)
    else if (hold === tv.channel) {
      const f = settled - Math.floor(settled)
      dialGoal = f < 0.24 ? Math.floor(settled) : f > 0.76 ? Math.floor(settled) + 1 : null
    } else if (!hold && p.held < 0.24 && gap > 0.012 && (kind === 'glass' || (kind === 'none' && onScreen()))) { kind = 'glass'; poke = 1 }
    hold = null
  })

  p.smoothing = 90

  const me: Touch = {
    feel, lean: 0, finger: skin, here: 0, awake: false,
    tune(stop) { settled = raw = stop; dialGoal = null; shownDial.set(stop); air.dial = stop },
    step(dt, t) {
      feel.crackles.length = 0
      feel.spark = feel.landed = feel.clicked = feel.switched = feel.taken = 0
      feel.scrape = 0
      sinceSpark += dt
      rested = p.still
      const cam = st.camera
      const moved = Math.hypot(p.at.x - lastPointer.x, p.at.y + (p.type === 'touch' ? 0.1 : 0) - lastPointer.y)

      // --- where on the set the pointer is
      // a thumb covers what it points at, so on a touchscreen the hand reaches a little above it
      if (p.type === 'touch') { aim.setFromCamera(lifted.set(p.at.x, p.at.y + 0.1), cam); aim.ray.intersectPlane(plane, hit) }
      else p.ray(cam).ray.intersectPlane(plane, hit)
      let x = hit.x - GLASS.x
      let y = hit.y - GLASS.y
      const held = !fresh && me.here >= 0.7 && kind === 'glass' && (p.down || finish > 0)
      if (held) {
        // The view follows the finger. If the finger then followed the view, every stroke would be counted three times over.
        // So only what the pointer itself has moved counts, and it counts as seen where the finger is.
        under.set(GLASS.x + want.x, GLASS.y + want.y, GLASS.z).project(cam)
        if (p.down) lifted.set(p.at.x, p.at.y + (p.type === 'touch' ? 0.1 : 0)); else lifted.copy(letGo)
        now.copy(lifted)
        lifted.sub(lastPointer).add(c.set(under.x, under.y, 0) as any)
        aim.setFromCamera(lifted, cam)
        if ((now.x !== lastPointer.x || now.y !== lastPointer.y) && aim.ray.intersectPlane(plane, under)) slip.set(under.x - GLASS.x - x, under.y - GLASS.y - y)
        else slip.set(want.x - x, want.y - y)
        loose = 0
        lastPointer.copy(now)
      } else {
        lastPointer.set(p.at.x, p.at.y + (p.type === 'touch' ? 0.1 : 0))
        // Hanging in the air it goes back under the pointer: slowly just after a stroke, at once when you move.
        loose += dt
        const away = kind === 'none' || me.here < 1 ? 9 : kind === 'glass' ? 1.2 + 6 * smooth(loose, 0.3, 1.2) + (moved > 1e-4 ? 5 : 0) : 0
        if (away) slip.multiplyScalar(Math.exp(-dt * away))
        else if (moved > 1e-4) slip.multiplyScalar(Math.exp(-moved * 5))
        else if (Math.hypot(lastHit.x - x, lastHit.y - y) < 0.02) { slip.x += lastHit.x - x; slip.y += lastHit.y - y }
      }
      lastHit.set(x, y)
      fresh = false
      p.ray(cam).ray.intersectPlane(front, hit)
      const wasKind = kind
      if (!hold) {
        // once the skin is on it a stroke belongs to the glass until the button is let go, however far it overshoots
        const on = kind === 'glass' && (p.down || finish > 0)
        const slack = !on ? 0 : gap < 0.002 ? 9 : 0.03
        if (!p.touched || me.here < 0.7) kind = 'none'
        else if (onKnob('channel', tv.channel)) kind = 'channel'
        else if (onKnob('volume', tv.volume)) kind = 'volume'
        else if (Math.abs(x + slip.x) < HX + 0.012 + slack && Math.abs(y + slip.y) < HY + 0.02 + slack) kind = 'glass'
        else kind = 'none'
        if (p.type === 'touch' && !p.down && kind === 'glass' && poke <= 0 && flinch <= 0 && finish <= 0) kind = 'none'
      }
      if (early !== 'none' && me.here >= 0.85) {
        // the view has moved on since that click, so the hand goes where it was meant and not where the pointer is now
        const due = errand < 0.4
        errand += dt
        if (p.down && errand > 0.1) early = 'none'
        else {
          kind = early
          if (early === 'glass') slip.set(clamp(meant.x, -HX + 0.02, HX - 0.02) - x, clamp(meant.y, -HY + 0.02, HY - 0.02) - y)
          if (due && errand >= 0.4) { if (early === 'glass') poke = 1; else push(early) }
          if (errand > 1.1) early = 'none'
        }
      }
      feel.over = kind
      if (kind === 'glass' || wasKind === 'glass') { want.x = clamp(x + slip.x, -HX + 0.012, HX - 0.012); want.y = clamp(y + slip.y, -HY + 0.012, HY - 0.012) }
      // past the edge nothing is owed: the way back begins with the first millimetre back
      if (held) { slip.x = want.x - x; slip.y = want.y - y }

      // --- knobs
      if (hold) {
        // Right and up is more. Only what the hand does after it has taken hold counts, not how fast it got here.
        const wide = cam.aspect / 2
        if (!turning && Math.hypot((p.raw.x - pressed.x) * wide, (p.raw.y - pressed.y) / 2) > 0.014) { turning = true; lastRaw.copy(p.raw) }
        const turnBy = turning ? ((p.raw.x - lastRaw.x) * wide * 0.75 + ((p.raw.y - lastRaw.y) / 2) * 0.55) * 4.4 : 0
        lastRaw.copy(p.raw)
        feel.scrape = clamp(Math.abs(turnBy / Math.max(dt, 1e-3)) / 6)
        if (hold === tv.volume) setVolume(vol + (turnBy * 1.1) / SWEEP)
        else {
          raw += turnBy / TURN * 0.85
          // a detent holds, then lets go; between two of them there is a shallow place where the dial will also rest
          const base = Math.floor(raw)
          const f = raw - base
          setDial(base + (f < 0.18 ? f * 0.35 : f > 0.82 ? 1 - (1 - f) * 0.35 : 0.063 + ((f - 0.18) / 0.64) * 0.874))
        }
      }
      if (kind === 'volume' && p.wheel && !hold) { volGoal = null; setVolume(vol - p.wheel * 0.04) }
      if (kind === 'channel' && p.wheel && !hold) { dialGoal = null; setDial(settled - p.wheel * 0.07); raw = settled }
      if (volGoal !== null) {
        const step = dt * 2.6
        setVolume(Math.abs(volGoal - vol) < step ? volGoal : vol + Math.sign(volGoal - vol) * step)
        feel.scrape = 0.4
        if (vol === volGoal || (volGoal === 0 && vol === 0)) volGoal = null
      }
      if (dialGoal !== null) {
        const step = dt * 2.4
        setDial(Math.abs(dialGoal - settled) < step ? dialGoal : settled + Math.sign(dialGoal - settled) * step)
        if (settled === dialGoal) dialGoal = null
        raw = settled
      }
      shownVol.target = vol
      shownDial.target = settled
      shownVol.step(dt)
      shownDial.step(dt)
      tv.volume.set(-SWEEP / 2 + 0.35 + shownVol.value * SWEEP)
      tv.channel.set(shownDial.value * TURN)
      air.dial = shownDial.value
      feel.volume = vol

      // --- the distance to the glass is the whole game
      const over = kind === 'glass'
      if (!over) poke = 0
      const charge = field.at(want.x, want.y)
      const hush = clamp(field.total * 1.15)
      finish = Math.max(0, finish - dt)
      const pressing = over && (p.down || finish > 0) && flinch <= 0
      let goal = over ? HOVER + 0.0035 * wander(t * 0.7, 5) : 0.17
      if (flinch > 0) { flinch -= dt; goal = 0.05 }
      if (p.wheel && over && !p.down) gap = clamp(gap + p.wheel * 0.006, 0.012, 0.1)
      if (pressing) {
        // Quick across the open air, then the arm notices before the finger does and slows by itself.
        const eager = 1 + clamp(p.speed * 2.2, 0, 7)
        const far = smooth(gap, 0.022, 0.05)
        const wary = 1 - 0.88 * hush * Math.exp(-(((gap - 0.017) / 0.0085) ** 2)) * (1 - clamp((eager - 1.6) / 3))
        const last = smooth(gap, 0.009, 0.0025) * charge
        const speed = (0.045 + 0.17 * far + 0.105 * last + 0.1 * (1 - hush)) * wary * eager
        gapV = damp(gapV, -speed, 24, dt)
      } else if (poke > 0) {
        gapV = damp(gapV, -0.95, 45, dt)
      } else {
        // a spring home, heavier than the finger
        gapV += ((goal - gap) * 60 - gapV * 13) * dt
      }
      gap += gapV * dt
      const breakdown = 0.0035 + 0.0085 * charge
      const fast = -gapV
      if (over && gap < breakdown && fast > 0.13 && charge > 0.3 && sinceSpark > 0.5 && !landed) {
        // You came in too quickly and the air gave way first.
        const strength = clamp(0.35 + charge * 0.5 + fast * 0.25)
        feel.spark = strength
        sinceSpark = 0
        glassPoint(at.x + r.normal() * 0.0018, at.y + r.normal() * 0.0018, onGlass, 0.0002)
        sparks.jump(skin, onGlass, strength, 0.12)
        field.sip(at.x, at.y, 0.022, 0.85)
        gapV = 0.62
        flinch = 0.32
        poke = 0
      }
      if (gap <= 0) {
        if (!landed) { feel.landed = clamp(fast * 4 + 0.2); landed = true }
        gap = 0
        gapV = Math.max(0, gapV)
        if (poke > 0) { poke -= dt * 9; if (poke <= 0) gapV = 0.5 }
      } else if (gap > 0.002) landed = false
      const touching = gap <= 0.0006 && over

      // --- across the glass
      // The charge holds a slow finger back. A quick one tears loose, or half of every stroke would be lost.
      const cling = touching ? 1 + 1.6 * charge * Math.exp(-Math.hypot(at.vx, at.vy) * 5) : 1
      // on its way off the glass it goes straight up, or a hand that hurries away leaves a streak behind it
      const leaves = p.down || finish > 0 ? 1 : smooth(gap, 0.002, 0.009)
      const stiff = (touching ? 95 / cling : 28) * leaves
      const px = at.x, py = at.y
      if (over) { at.x = damp(at.x, want.x, stiff, dt); at.y = damp(at.y, want.y, stiff, dt) }
      const vx = (at.x - px) / Math.max(dt, 1e-3)
      const vy = (at.y - py) / Math.max(dt, 1e-3)
      at.vx = damp(at.vx, vx, 30, dt)
      at.vy = damp(at.vy, vy, 30, dt)
      const slide = Math.hypot(at.vx, at.vy)
      const local = field.at(at.x, at.y)
      const press = touching ? 0.5 + 0.5 * p.pressure : 0

      if (touching) {
        const radius = PAD * (0.86 + 0.28 * press)
        feel.taken = field.drain(at.x, at.y, radius, 34, dt)
        // Rubbing is work, and it goes two ways: into the phosphor at once, and into you a little at a time.
        leaving = true
        feel.rub = clamp(feel.rub + (slide * dt) / 0.9)
        ember = damp(ember, 0.14 + 0.62 * smooth(slide, 0.002, 0.09) + 0.28 * feel.rub * smooth(slide, 0, 0.05), slide > 0.004 ? 16 : 3, dt)
        field.wipe(px, py, at.x, at.y, radius * 1.02, slide > 0.002 || feel.landed ? clamp(0.4 + 0.6 * press) : 0, ember, smooth(feel.rub, 0.3, 0.9) * smooth(slide, 0, 0.05))
        // one discharge for every so much charge taken: the sound and the light both come from this list
        let n = feel.taken * 26 + Math.min(1.6, slide * dt * (110 + 190 * feel.rub))
        n = Math.floor(n) + (r() < n % 1 ? 1 : 0)
        for (let i = 0; i < Math.min(n, 9); i++) {
          const power = clamp(0.12 + 0.5 * r() ** 4 + 0.3 * local * r())
          const away = slide > 0.01 ? Math.atan2(at.vy, at.vx) + r.normal() * 0.9 : r() * 6.283
          const from = radius * (0.7 + 0.3 * r())
          const long = 0.0016 + 0.0075 * power * r()
          glassPoint(at.x + Math.cos(away) * from, at.y + Math.sin(away) * from, a, 0.0003)
          glassPoint(at.x + Math.cos(away + r.normal() * 0.2) * (from + long), at.y + Math.sin(away + r.normal() * 0.2) * (from + long), b, 0.0003)
          sparks.jump(a, b, power * 0.62, 0.1)
          feel.crackles.push({ pan: clamp((at.x / HX) * 0.5 + r.normal() * 0.12, -1, 1), power })
        }
      } else if (leaving) {
        ember = 0
        if (gap > 0.0032 + 0.0015 * feel.rub) {
          leaving = false
          if (feel.rub > 0.1) {
            // everything you rubbed into yourself goes home in one jump
            const strength = 0.5 + 0.5 * feel.rub
            feel.spark = strength
            sinceSpark = 0
            glassPoint(at.x + r.normal() * 0.0015, at.y + r.normal() * 0.0015, onGlass, 0.0002)
            sparks.jump(skin, onGlass, strength, 0.3)
            for (let i = 0; i < 3 + 5 * feel.rub; i++) {
              const turn = r() * 6.283, long = 0.004 + 0.012 * r() * feel.rub
              glassPoint(at.x + Math.cos(turn) * long, at.y + Math.sin(turn) * long, b, 0.0003)
              sparks.jump(onGlass, b, 0.3 + 0.3 * r(), 0.15)
              feel.crackles.push({ pan: clamp((at.x / HX) * 0.5, -1, 1), power: 0.25 + 0.4 * r() })
            }
            field.wipe(at.x, at.y, at.x, at.y, 0.011, 0, 0.9, 0)
            gapV = Math.max(gapV, 0.3)
            more = feel.rub > 0.6 ? 2 : 1
            since = 0
            feel.rub = 0
          }
        }
      } else if (over && gap < 0.03) {
        // corona: it leaks across before you arrive, and you can hear it going
        const prox = smooth(gap, 0.03, 0.004)
        const got = field.sip(at.x, at.y, 0.012 + gap * 0.4, dt * 0.55 * prox)
        feel.taken = got * 0.5
        const n = prox * prox * local * 34 * dt
        if (r() < n) {
          const power = 0.05 + 0.16 * r() ** 2
          feel.crackles.push({ pan: (at.x / HX) * 0.5, power })
          if (gap < 0.011 && r.chance(0.6)) { glassPoint(at.x + r.normal() * 0.004, at.y + r.normal() * 0.004, b, 0.0002); a.copy(skin).lerp(b, 0.04); sparks.jump(a, b, power * 0.9) }
        }
      }
      if (!touching) feel.rub *= Math.exp(-dt * 0.35)
      since += dt
      if (more && since > 0.055 && gap < 0.03) {
        // the arc holds on, longer and thinner each time it is struck again
        since = 0
        glassPoint(at.x + r.normal() * 0.003, at.y + r.normal() * 0.003, onGlass, 0.0002)
        sparks.jump(skin, onGlass, 0.62 + 0.12 * more, 0.18)
        for (let i = 0; i < 2 + more; i++) feel.crackles.push({ pan: clamp((at.x / HX) * 0.5, -1, 1), power: 0.18 + 0.3 * r() })
        more--
      }
      feel.gap = gap
      feel.closing = -gapV
      feel.near = over || gap < 0.09 ? smooth(gap, 0.085, 0.004) : 0
      feel.touching = touching
      feel.x = at.x
      feel.y = at.y
      feel.slide = touching ? slide : 0
      feel.press = press
      feel.local = local

      // --- the arm
      grip = damp(grip, kind === 'channel' || kind === 'volume' ? 1 : 0, 9, dt)
      if (grip > 0.5) {
        const k = (hold ?? (kind === 'volume' ? tv.volume : tv.channel))
        pose('pinch', 0.3)
        const angle = k === tv.volume ? shownVol.value * SWEEP * 0.32 - 0.45 : (((shownDial.value % 1) + 1) % 1) * TURN - TURN / 2
        elbow.lerp(c.set(k.centre.x + 0.17, k.centre.y - 0.24, 0.47), 1 - Math.exp(-dt * 7))
        // fingers toward the panel, forearm home to the elbow, and the turn comes from the wrist
        lookM.lookAt(a.set(0, 0, 0), b.set(-0.24, 0.1, -1), c.set(-0.35, 1, 0))
        q.setFromRotationMatrix(lookM)
        roll.setFromAxisAngle(a.set(0, 0, 1), -angle)
        q.premultiply(roll)
        // put the point where finger and thumb meet on the bar of the knob
        hand.tip('index', a); hand.tip('thumb', b)
        pinch.copy(a).lerp(b, 0.5).sub(hand.root.getWorldPosition(c))
        pinch.applyQuaternion(inv.copy(hand.root.getWorldQuaternion(inv)).invert())
        const reachIn = hold || volGoal !== null || dialGoal !== null ? 0.017 : 0.03
        wrist.copy(k.centre)
        wrist.z += reachIn
        wrist.sub(pinch.applyQuaternion(q))
        hand.elbow = elbow
        hand.place(wrist, q, 0.05)
        skin.copy(hand.tip('index', a))
        me.lean = damp(me.lean, 0, 3, dt)
        onGlass.copy(skin)
        sparks.gap(skin, onGlass, 0)
        gap = Math.max(gap, 0.06)
      } else {
        const idle = kind === 'none'
        // looking away to the left it comes along, or you would be a camera
        const along = clamp(p.at.x * 0.35 * st.steer, -0.3, 0.04)
        pose(flinch > 0.16 ? { index: { mcp: 34, pip: 46, dip: 22 }, middle: { mcp: 52, pip: 62, dip: 30 }, ring: { mcp: 58, pip: 66, dip: 32 }, pinky: { mcp: 58, pip: 60, dip: 30 }, thumb: { out: 34, drop: 28 } }
          : idle ? 'rest' : POINT[Math.round(4 * smooth(-at.x, 0, 0.15) * smooth(-at.y, -0.02, 0.1))], flinch > 0.16 ? 0.07 : 0.4)
        glassNormal(at.x, at.y, normal)
        if (idle) target.copy(away).lerp(c.copy(home).setX(home.x + along), me.here); else glassPoint(at.x, at.y, target, gap)
        // Coming in, the elbow comes along behind the hand, so the first thing anybody sees of the arm is its fingers.
        if (me.here < 1) elbow.copy(target).add(c.set(0.14, -0.22, 0.34)).lerp(c.set(0.42 + along, 0.42, 0.56), smooth(me.here, 0.7, 1))
        else elbow.lerp(idle ? c.set(0.42 + along, 0.42, 0.56) : c.set(0.265 + at.x * (at.x < 0 ? 0.9 : 0.62), 0.585 + at.y * (at.y < 0 ? 0.9 : 0.5), 0.4 + gap * 0.5), 1 - Math.exp(-dt * 11))
        hand.elbow = elbow
        hand.reach(target, idle ? c.set(0, 0.5, 1).normalize() : normal, { tip: 'index', lag: touching ? 0.008 : idle ? 0.16 : 0.022, press: touching ? 0.0009 + 0.0014 * press : 0, pitch: touching ? 0 : 6 })
        hand.tip('index', skin)
        glassPoint(clamp(skin.x - GLASS.x, -HX, HX), clamp(skin.y - GLASS.y, -HY, HY), onGlass, 0.0002)
        const g = Math.max(0, skin.z - GLASS.z - sag(skin.x - GLASS.x, skin.y - GLASS.y))
        const shimmer = !idle && g < 0.05 ? smooth(g, 0.036, 0.008) * clamp(local * 1.3) * (touching ? 0.25 : 1) : 0
        sparks.gap(skin, onGlass, shimmer)
        // A quick jab does not lean you in, and leaving the glass puts you straight back: a knob must not slide away from
        // the pointer that is on its way to it.
        const lean = over && (p.down ? p.held > 0.2 : gap < 0.04 && poke <= 0 && flinch <= 0)
        me.lean = damp(me.lean, lean ? 1 : 0, lean ? (p.down ? 1.5 : 0.7) : idle ? 3 : 0.7, dt)
      }
    },
  }
  return me
}
