import * as THREE from 'three/webgpu'
import type { Head } from '@core/camera'
import { clamp, damp, drift, lerp, remap, smooth, spring3, spring, story } from '@core/feel'
import type { Pointer } from '@core/pointer'
import type { Stage } from '@core/stage'
import type { Title } from '@core/title'
import { CUTTING, INNER, type FullGlass } from './glass.ts'
import type { Holder } from './hands.ts'
import type { Jet } from './jet.ts'
import { TOP } from './place.ts'
import { REACH, type Intent, type Pouring } from './pour.ts'
import type { Sound } from './sound.ts'
import type { Steam } from './steam.ts'
import type { Takers } from './takers.ts'
import { tea } from './tea.ts'
import { STEEL, type Tumbler } from './tumbler.ts'

export type Phase = 'arrive' | 'pull' | 'row' | 'taken' | 'yours' | 'again'
const ML = 1e-6
/** Air in the tea at which it is right: four good pulls, or a few more bad ones. */
const RIGHT = 0.58

/**
 * The shared head follows at its own fixed speed. Asked for a place a little ahead of where it should be, by exactly what
 * its springs will lose, it goes there faster; at speed 1 it is asked for the plain place and nothing changes.
 */
function hurried(h: Head) {
  const eye = spring3(h.eye, 1.1), target = spring3(h.target, 1.1), fov = spring(h.fov, 0.8)
  const ahead = (x: number, v: number, to: number, hz: number, own: number) => { const w = hz * Math.PI * 2, W = own * Math.PI * 2; return x + (2 * v) / W + (w * w * (to - x) - 2 * w * v) / (W * W) }
  return {
    follow(dt: number, speed: number) {
      for (const [s, to] of [[eye, h.eye], [target, h.target]] as const) {
        s.hz = 1.1 * speed; s.target.copy(to); s.step(dt)
        to.set(ahead(s.value.x, s.velocity.x, to.x, s.hz, 1.1), ahead(s.value.y, s.velocity.y, to.y, s.hz, 1.1), ahead(s.value.z, s.velocity.z, to.z, s.hz, 1.1))
      }
      fov.hz = 0.8 * speed; fov.target = h.fov; fov.step(dt)
      h.fov = ahead(fov.value, fov.velocity, h.fov, fov.hz, 0.8)
    },
  }
}

export function play(o: {
  st: Stage; clock: Parameters<typeof story>[0]; p: Pointer; h: Head; t: Title; hands: Pouring; cups: [Tumbler, Tumbler]; held: [Holder, Holder]; glasses: FullGlass[]; homes: THREE.Vector3[]
  rope: Jet; sound: Sound; steam: Steam; tap: THREE.Vector3; takers(): Takers | null; morning(k: number, hush: number): void; nudge(a: number): void; biscuits(): void; gather(k: number): void
  /** How far the tea has come, 0 to 1: they come closer to see. */
  lean?(k: number): void
  /** Everybody has his glass. */
  toast?(): void
  /** The face of a man who is smiling at you. */
  glad?(): THREE.Vector3 | null
  /** The view stands still during the pull. */
  calm?: boolean
}) {
  const { st, p, h, t: title, hands, cups, held, glasses, homes, sound } = o
  const s = story(o.clock)
  const want: Intent = { held: false, lift: 0, sway: 0, wrist: 0 }
  const stand: [THREE.Vector3, THREE.Vector3] = [new THREE.Vector3(0.105, 0, 0.0), new THREE.Vector3(-0.105, 0, 0.02)]
  const near = [spring(0, 1.35, 0), spring(0, 1.35, 0)]
  const me = { phase: 'arrive' as Phase, want, round: 0, beat: 0, slow: 0.85, breaths: 0, mine: -1, morning: 0, wantMorning: 0, sips: 0 }

  // --- the hand on the mouse
  let anchorX = 0, anchorY = 0, liftFrom = 0
  let wheel = 0
  let presses = 0
  p.on('down', () => { presses++; anchorX = p.at.x; anchorY = p.at.y; liftFrom = hands.lift.value })
  // a phone can be tipped like the cup it stands for
  let gamma = 0, flat = 0, tilts = false
  const listen = () => window.addEventListener('deviceorientation', (e) => { if (e.gamma === null) return; if (!tilts) flat = e.gamma; tilts = true; gamma = e.gamma })
  const D = (window as any).DeviceOrientationEvent
  if (D && matchMedia('(pointer: coarse)').matches) {
    if (typeof D.requestPermission === 'function') title.root.querySelector('.enter')?.addEventListener('click', () => { D.requestPermission().then((r: string) => { if (r === 'granted') listen() }, () => {}) }, { once: true })
    else listen()
  }

  // --- cups that stand on the counter
  const standing = (c: number) => ({ x: stand[c].x, y: TOP + 0.0032 + STEEL.height, z: stand[c].z })
  function rest(c: number, on: boolean) {
    const lead = hands.lead === c
    hands.still[c] = on ? 1 : 0
    if (lead) hands.guide = on ? { ...standing(c), x: stand[c].x - cups[c].side * STEEL.top } : null
    else hands.other = on ? standing(c) : null
  }
  for (const c of [0, 1]) { const q = standing(c); if (hands.lead === c) hands.place(c, q.x - cups[c].side * STEEL.top, q.y, q.z); else hands.place(c, q.x, q.y, q.z); rest(c, true) }

  async function take(c: number, delay = 0) {
    if (delay) await s.wait(delay)
    held[c].hold(false, 'steel')
    near[c].target = 1
    await s.until(() => near[c].value > 0.93, 2)
    held[c].hold(true, 'steel', 0.2)
    sound.steel(0.2, true, stand[c].x)
    await s.wait(0.2)
    rest(c, false)
    sound.steel(0.12, false, stand[c].x)
  }
  async function put(c: number) {
    rest(c, true)
    await s.wait(0.62)
    sound.steel(0.42, false, stand[c].x)
    o.nudge(0.02)
    await s.wait(0.16)
    held[c].hold(false, 'steel', 0.24)
    await s.wait(0.12)
    near[c].target = 0
  }

  // --- the row
  const first = homes[0], last = homes[homes.length - 1]
  const rowAt = (u: number, out: THREE.Vector3) => out.copy(first).lerp(last, u)
  let over = 0
  /** The hand goes from glass to glass and never settles between two, as anyone does who has to wipe the counter after. */
  const hop = (u: number) => {
    const n = homes.length - 1, k = u * n
    if (Math.abs(k - over) > 0.56) over = Math.round(k)
    return clamp((over + clamp(k - over, -0.5, 0.5) * 0.14) / n)
  }
  const along = new THREE.Vector3()
  let rowU = 0
  let poured = 0, touched = 0
  let idleRow = 0
  let rowFrom = 0, rowFor = 0
  /** Where you look while they take: 0 the glasses, 1 whoever is taking them, 2 their faces. */
  let view = 0, seen = 0, met = 0, fond = 0

  // --- the glass that is left
  const cup = spring3(new THREE.Vector3(), 1.5, 0.05)
  const lean = spring(0, 1.5, 0.05)
  const raise = spring(0, 1.1, 0)
  let holding = 0
  /** What stays in the bottom when it is finished. */
  let least = 3 * ML
  let exhale = 0
  const vapour = o.steam.column({ x: 0, y: 0, z: 0, height: 0.34, width: 0.16, density: 0, speed: 0.9 })
  const mineSteam = o.steam.column({ x: 0, y: 0, z: 0, height: 0.2, width: 0.055, density: 0, speed: 0.42 })
  const q = new THREE.Quaternion(), e = new THREE.Euler(), v = new THREE.Vector3(), fwd = new THREE.Vector3()

  async function toRow() {
    me.phase = 'row'
    o.gather(1)
    const spare = 1 - hands.lead
    poured = touched = 0
    idleRow = rowFor = 0
    rowFrom = presses
    stand[0].set(0.42, 0, 0.075); stand[1].set(-0.4, 0, 0.09)
    rowU = hop(clamp(remap(p.at.x, -0.62, 0.62, -0.1, 1.1)))
    rowAt(rowU, along)
    hands.row = true
    hands.guide = { x: along.x, y: TOP + 0.24, z: along.z }
    put(spare)
    if (me.round === 0) { await s.wait(0.9); title.say('now the row', 4) }
    for (let told = 0; told < 2; told++) {
      await s.wait(8)
      if (me.phase !== 'row' || touched) return
      title.say('press, and move along', 4)
    }
  }

  let taking: Promise<unknown> = Promise.resolve()
  /** Every man takes with his own arm, one glass after another, and the three of them do not wait for each other. */
  async function pass(list: number[], back: boolean, touched: (g: FullGlass) => void) {
    const crowd = o.takers()
    if (!crowd) { for (const i of list) { glasses[i].root.visible = back; glasses[i].root.position.copy(homes[i]) } return }
    await Promise.all(crowd.share(list.map((i) => ({ glass: glasses[i], home: homes[i] })), back).map(async ({ man, list }, n) => {
      await s.wait(n * 0.3 + (list.length > 1 ? 0 : 0.35))
      for (const g of list) { await crowd.go(man, g.glass, g.home, back, g.keeps, touched); await s.wait(0.12) }
    }))
  }

  async function leave() {
    me.phase = 'taken'
    want.held = false
    const lead = hands.lead, before = presses
    view = 0
    await s.wait(0.4)
    hands.row = false
    put(lead)
    await s.wait(0.4)
    // yours is the best poured of the ones in the middle
    const full = glasses.map((g, i) => ({ i, v: g.volume, d: Math.abs(i - 3) })).filter((g) => g.v > 2 * ML)
    holding = 0
    // all of it on the counter: nothing to hand out, and the boiler has more
    if (!full.length) return refill()
    me.mine = full.reduce((a, b) => (b.v - b.d * 5 * ML > a.v - a.d * 5 * ML ? b : a)).i
    // a day goes by like this too
    me.wantMorning = Math.min(1, me.wantMorning + 0.2)
    let gone = false
    // afterwards they step back a little with their glasses, and there is the street again
    taking = pass(full.map((g) => g.i).filter((i) => i !== me.mine), false, (g) => { view = Math.max(view, 1); sound.cup(0.24, false, g.root.position.x); o.biscuits() }).then(() => { gone = true; o.toast?.(); o.gather(me.phase === 'taken' ? 0.8 : 0.5) })
    await s.until(() => gone || presses > before, 30)
    if (presses === before) {
      // the thank you: nothing to do but look at them
      view = 2
      await s.until(() => presses > before, full.length > 1 ? 7.4 : 0.4)
      o.gather(0.5)
      if (presses === before) {
        me.phase = 'yours'
        if (me.round === 0) title.say('this one is yours', 4.5)
        // it can also simply be picked up by waiting
        await s.until(() => presses > before, 7)
      }
    }
    me.phase = 'yours'
    await s.until(() => near[0].value < 0.08, 1.5)
    held[0].hold(false, 'glass', 0.01)
    near[0].target = 1
    await s.until(() => near[0].value > 0.94, 2)
    held[0].hold(true, 'glass', 0.24)
    sound.cup(0.12, true, homes[me.mine].x)
    await s.wait(0.24)
    cup.set(glasses[me.mine].root.position)
    least = Math.min(3 * ML, glasses[me.mine].volume * 0.3)
    holding = 1
    sound.cup(0.1, false, homes[me.mine].x)
  }

  async function again() {
    me.phase = 'again'
    const g = glasses[me.mine]
    // down it goes, empty, where it stood
    holding = 2
    cup.target.copy(homes[me.mine])
    await s.until(() => cup.value.distanceTo(homes[me.mine]) < 0.004, 2.5)
    sound.cup(0.3, false, homes[me.mine].x)
    o.biscuits()
    g.root.position.copy(homes[me.mine]); g.root.quaternion.identity()
    holding = 0
    held[0].hold(false, 'glass', 0.24)
    await s.wait(0.12)
    near[0].target = 0
    await s.wait(0.6)
    await taking
    await refill()
  }

  /** The left hand takes its tumbler to the tap, and the empty glasses come home. */
  async function refill() {
    me.phase = 'again'
    if (hands.lead === 1) { hands.swap(); rest(0, true); rest(1, true) }
    o.gather(1)
    await take(1)
    hands.other = { x: o.tap.x + 0.004, y: o.tap.y - 0.022, z: o.tap.z + 0.004 }
    await s.wait(0.9)
    sound.steel(0.1, false, -0.5)
    hands.tap = clamp((350 * ML - hands.total()) / (105 * ML) + 0.3, 0.8, 3.6)
    for (const c of cups) { c.froth = 0; c.air = 0; c.heat = 92; c.head.coarse.value = 0 }
    const gone = glasses.map((_, i) => i).filter((i) => !glasses[i].root.visible || glasses[i].root.position.distanceTo(homes[i]) > 0.03)
    for (const i of gone) { glasses[i].volume = 1.2 * ML; glasses[i].froth = 1.6 * ML; glasses[i].mist.value = 0.3 }
    let home = false
    pass(gone, true, (g) => sound.cup(0.26, false, g.root.position.x)).then(() => { home = true })
    await s.until(() => hands.tap <= 0 && home, 14)
    stand[0].set(0.105, 0, 0); stand[1].set(-0.105, 0, 0.02)
    await s.wait(0.2)
    // rinsed with a flick of the wrist, as everybody does it
    for (const x of glasses) { x.volume = 0; x.froth = 0; x.mist.value = 0 }
    rest(1, false)
    await take(0)
    o.gather(0)
    me.round++
    me.sips = 0
    me.phase = 'pull'
  }

  async function begin() {
    await s.wait(0.35)
    take(1, 0.22)
    await take(0)
    await s.wait(0.25)
    me.phase = 'pull'
    let told = 0
    while (told < 2 && me.phase === 'pull' && hands.events.inside < 30 * ML) {
      await s.wait(7)
      if (me.phase === 'pull' && hands.events.inside < 30 * ML) { title.say('press, and lift', 4); told++ }
    }
  }

  let beatUsed = false
  /** How far the tea has come, 0 to 1. */
  let done = 0
  let enough = false, early = false, pressed = false
  let topFor = 0
  let lastInside = 0, lastGlass = 0, lastRim = 0, lastMissed = 0, lastOver = 0
  let inflow = 0, glassIn = 0
  let wasLift = 0
  let sipping = 0

  function step(dt: number, time: number) {
    const keyUp = p.keys.has('ArrowUp') || p.keys.has('KeyW')
    wheel = damp(wheel, 0, 1.6, dt) - p.wheel * 0.09
    wheel = clamp(wheel, 0, 1.2)
    want.held = false
    want.wrist = tilts ? clamp((-cups[hands.lead].side * (gamma - flat)) / 20, -1, 1.3) : 0
    if (!p.down && tilts) flat = damp(flat, gamma, 0.6, dt)

    // --- the pull
    if (me.phase === 'pull') {
      want.held = p.down || keyUp || wheel > 0.05
      const gain = 0.5 * (innerWidth < innerHeight ? 2.5 : 1.72)
      let drawn = liftFrom * 0.6 + (p.at.y - anchorY) * gain
      // a press on the way down counts from the lowest point, so no reach is lost to a quick hand
      if (p.down && drawn < 0) { anchorY += drawn / gain; drawn = 0 }
      want.lift = keyUp ? REACH : p.down ? drawn : wheel
      want.sway = p.down ? clamp((p.at.x - anchorX) * 0.5 * (innerWidth / innerHeight) * 0.62, -0.34, 0.34) : 0
      const air = Math.max(cups[0].air, cups[1].air)
      done = clamp(air / RIGHT)
      const down = hands.lift.value < 0.06 && hands.flow <= 0 && o.rope.report.flying < 3
      // enough is enough: let go of once, a cup that is right does not go up again
      if (air < RIGHT) enough = false; else if (!want.held) enough = true
      if (enough) want.held = false
      // pressed again before the full cup is in the leading hand: the empty one does not go up, the hands come down first
      const empty = cups[hands.lead].volume < 6 * ML && cups[1 - hands.lead].volume > 40 * ML
      if (want.held && !pressed) early = empty
      pressed = want.held
      if (!empty) early = false
      if (early) want.held = false
      if (enough && down) { idleRow += dt; if (idleRow > 0.45) toRow() } else idleRow = 0
      // nearly everything on the floor: the boiler has more
      if (hands.total() < 95 * ML && !want.held && hands.lift.value < 0.04) again2()
    }

    // --- one beat at the top: the rope whole, a metre long, and everything else quiet
    const top = me.phase === 'pull' && hands.flow > 25 * ML && hands.stretch > 0.8 && Math.abs(hands.lift.velocity) < 0.32
    // it waits for the first thin tea to have landed, so that what is held is one whole rope
    topFor = top ? topFor + dt : 0
    if (top && !beatUsed && o.rope.report.length > 0.82 && (o.rope.report.broken < o.rope.report.flying * 0.14 || topFor > 0.9)) { beatUsed = true; me.beat = 1; hands.spray(11) }
    if (hands.stretch < 0.35) beatUsed = false
    me.beat = Math.max(0, me.beat - dt / (want.held ? 1.4 : 0.12))
    const b = smooth(me.beat, 0, 0.35) * (1 - smooth(me.beat, 0.86, 1))
    me.slow = lerp(0.86, 0.2, b)
    sound.hush(b)
    tea.glow.value = 1 + 2 * b
    tea.beat.value = b
    if (me.phase !== 'pull' && me.phase !== 'row' && me.phase !== 'taken') done = 0
    o.lean?.(done)

    // --- the row
    if (me.phase === 'row') {
      // a press that was meant for one more pull is not a pour
      rowFor += dt
      want.held = (p.down && (presses > rowFrom || rowFor > 1)) || p.keys.has('Space')
      // past either end it stays over the last glass; the first and last get as long as the others
      const u = clamp(remap(p.at.x, -0.62, 0.62, -0.1, 1.1))
      rowU = damp(rowU, hop(u), 20, dt)
      rowAt(rowU, along)
      const side = cups[hands.lead].side
      const y = TOP + CUTTING.height + lerp(0.085, 0.3, clamp((p.at.y + 0.7) / 1.5))
      const fall = Math.sqrt((2 * (y - TOP - CUTTING.height)) / 9.81)
      if (hands.guide) { hands.guide.x = along.x + side * (0.012 + 0.34 * fall); hands.guide.y = y; hands.guide.z = along.z + 0.002 }
      const left = cups[hands.lead].volume
      if (hands.flow > 0) idleRow = 0; else idleRow += dt
      poured = touched = 0
      for (const g of glasses) { if (g.volume > 40 * ML) poured++; if (g.volume > 2 * ML) touched++ }
      // thin glasses are still glasses: whatever was poured is handed round once the hand has stopped
      if (hands.flow <= 0 && o.rope.report.flying < 4 && (left < 3 * ML || (touched && idleRow > (poured === 6 ? 0.5 : touched === 6 ? 2.4 : 4.2)))) leave()
    }

    hands.step(dt, time, want, me.slow)

    // --- hands on steel
    const lift = hands.lift.value
    for (const c of [0, 1]) { near[c].step(dt); held[c].near = near[c].value }
    for (const c of [0, 1]) {
      if (c === 0 && (held[0].thing === 'glass')) continue
      held[c].update(dt, cups[c].root)
    }
    if (wasLift > 0.03 && lift <= 0.03 && me.phase === 'pull') sound.steel(clamp(-hands.lift.velocity * 0.16, 0.03, 0.2), true, 0)
    wasLift = lift

    // --- the glass in your hand
    if (me.mine >= 0 && (me.phase === 'yours' || me.phase === 'again')) {
      const g = glasses[me.mine]
      if (me.phase === 'yours' && holding === 1) {
        const cam = st.camera
        fwd.set(0, 0, -1).applyQuaternion(cam.quaternion); fwd.y *= 0.4; fwd.normalize()
        const breathing = p.down && g.volume > least
        exhale = damp(exhale, breathing ? 1 : 0, breathing ? 2.2 : 3.2, dt)
        if (breathing && p.held > 0.5) me.wantMorning = Math.min(1, me.wantMorning + dt * 0.085)
        // and for whoever only stands there with a warm glass, the sun comes up all the same
        else me.wantMorning = Math.min(1, me.wantMorning + dt * 0.012)
        if (!breathing && sipping <= 0 && exhale > 0.35 && me.breaths >= 0 && !p.down) { sipping = 1; me.breaths++ }
        if (sipping > 0) {
          sipping -= dt / 1.9
          const k = Math.sin(clamp(sipping) * Math.PI)
          raise.target = k > 0.25 ? 1 : 0
          if (k > 0.7) { const d = Math.min(g.volume, dt * 9.5 * ML); g.volume -= d; g.froth = Math.max(1.2 * ML, g.froth - dt * 1.6 * ML) }
          if (sipping <= 0) me.sips++
        } else raise.target = 0
        raise.step(dt)
        const r = raise.value
        cup.target.copy(h.eye).add(v.set(-0.006 + p.at.x * 0.014, -0.118 + r * 0.05 + p.at.y * 0.01, -0.3 + r * 0.1))
        cup.target.y += drift(time * 0.4, 61) * 0.002
        lean.target = Math.min(0.12 + exhale * 0.05 + r * 0.5, Math.max(0.06, g.brim() - 0.07))
        if (g.volume <= least && sipping <= 0) again()
      } else { lean.target = 0; exhale = damp(exhale, 0, 4, dt) }
      if (holding > 0) {
        cup.step(dt)
        lean.step(dt)
        g.root.position.copy(cup.value)
        g.root.quaternion.copy(q.setFromEuler(e.set(lean.value + cup.velocity.z * 0.1, 0.5, -cup.velocity.x * 0.12)))
      }
      if (held[0].thing === 'glass') {
        g.root.updateMatrixWorld()
        proxy.position.copy(g.root.position)
        proxy.quaternion.setFromEuler(e.set(lean.value + cup.velocity.z * 0.1, 0, -cup.velocity.x * 0.12))
        held[0].update(dt, proxy, (el) => { el.set(0.27, Math.max(g.root.position.y - 0.2, TOP + 0.1), g.root.position.z + 0.36) })
      }
      const hot = clamp(g.volume / (30 * ML)) * (me.phase === 'yours' ? 1 : 0)
      mineSteam.move(g.root.position.x, g.level + 0.002, g.root.position.z)
      mineSteam.set(hot * lerp(1.5, 0.35, exhale) * (1 - me.morning * 0.45), lerp(0.24, 0.12, exhale))
      mineSteam.blow(lerp(0.12, 0.3, exhale), -exhale * 2.6)
      vapour.move(h.eye.x + 0.0, h.eye.y - 0.125, h.eye.z - 0.24)
      vapour.set(exhale * 0.5 * smooth(p.held, 0, 0.5), 0.3, 0.12 + exhale * 0.1)
      vapour.blow(0.15, -1.6)
      sound.breathe(p.down ? exhale : exhale * 0.3)
    } else { mineSteam.set(0); vapour.set(0) }
    glasses.forEach((g) => { g.settle(dt); g.froth *= Math.exp(-dt * 0.008); g.head.life.value += dt * 0.35; g.head.coarse.value = damp(g.head.coarse.value, 1, 0.02, dt); g.head.hit.value.z = damp(g.head.hit.value.z, 0, 6, dt); g.mist.value = damp(g.mist.value, g.volume > 8 * ML ? 0.75 : 0, 0.25, dt) })

    // --- where you look
    // for whoever asked for less motion the view stands still, open wide enough for the whole pull
    // a quick lift takes the head up with it; the way down keeps its own time
    rising = damp(rising, me.phase === 'pull' && !o.calm && want.held && (hands.lift.velocity > 0.2 || hands.lift.target - lift > 0.12) ? 1 : 0, hands.lift.velocity > 0.2 ? 30 : 2.5, dt)
    const L = o.calm ? 0.8 : smooth(clamp(lerp(lift, hands.lift.target, lerp(0.4, 0.8, rising)) / REACH))
    // a phone held upright is a slot: open it up, or the stall is two cups and a dark road
    const upright = innerWidth < innerHeight ? 1 : 0
    if (me.phase === 'arrive') { h.eye.set(0.02, 1.47, 0.86); h.target.set(0, 1.14, -0.12); h.fov = 50 + upright * 17; look(0.9, 0.5, dt) }
    else if (me.phase === 'pull') {
      h.eye.set(0.015, lerp(1.45, 1.52, L), lerp(0.8, 1.2, L) - b * 0.03)
      h.target.set(hands.sway.value * 0.15, lerp(1.185, 1.595, L), -0.02)
      h.fov = lerp(50 + upright * 17, 66 + upright * 8, L) - b * 1.6
      look(lerp(0.93, 1.24, L), lerp(lerp(0.55, 0.62, L), 0.3, b), dt, lerp(0.9, 2.2, b))
    } else if (me.phase === 'row' || me.phase === 'taken') {
      const row = me.phase === 'row', x = row ? along.x * (upright ? 1 : 0.42) : homes[3].x * 0.4
      seen = damp(seen, row || !view ? 0 : 1, 2.6, dt); met = damp(met, row || view < 2 ? 0 : 1, 2.6, dt)
      // first their hands, then with the glasses up to their faces
      const up = smooth(seen), to = smooth(met)
      h.eye.set(lerp(x * 0.8 + 0.01, 0.03, to), lerp(row ? 1.35 : 1.33, 1.39, to), lerp(row ? 0.4 : 0.5, 0.42, to))
      h.target.set(lerp(x, 0.05, to), lerp(lerp(row ? 0.985 : 1.0, 1.2, up), 1.44, to), lerp(-0.22, -1, to))
      h.fov = lerp(lerp(upright ? 58 : row ? 41 : 44, 54 + upright * 12, up), 42 + upright * 28, to)
      // and when one of them smiles at you, to him
      const who = to > 0.5 && !o.calm ? o.glad?.() : null
      fond = damp(fond, who ? 1 : 0, who ? 1.5 : 0.9, dt)
      if (who) smiling.copy(who)
      h.target.x += (smiling.x - 0.05) * fond * (0.4 + upright * 0.45); h.target.y += (smiling.y - 0.05 - h.target.y) * fond * 0.6
      h.fov -= fond * (9 + upright * 15)
      look(lerp(lerp(row ? 0.74 : 0.8, 1.05, up), 1.36, to), lerp(0.36, 0.42, up), dt, lerp(1.6, 1.1, up))
    } else if (me.phase === 'yours') {
      seen = met = fond = 0
      const k = holding === 1 ? 1 : 0
      h.eye.set(0.03, lerp(1.32, 1.36, k), lerp(0.4, 0.46, k))
      h.target.set(k ? 0.0 : homes[me.mine].x, k ? 1.285 + me.morning * 0.075 : 0.97, k ? -0.7 : homes[me.mine].z)
      h.fov = lerp(38, 46, k) + upright * 9
      // a smile over a glass is worth looking up for
      const who = k && sipping <= 0 ? o.glad?.() : null
      if (who && !o.calm) { h.target.x = who.x * 0.3; h.target.y += 0.03 }
      if (who) look(who.distanceTo(h.eye), 0.45, dt, 0.8)
      else look(k ? 0.33 : 0.72, k ? 0.2 : 0.3, dt, k ? 2.6 : 1.6)
    } else {
      h.eye.set(-0.05, 1.44, 0.74); h.target.set(-0.26, 1.03, -0.1); h.fov = 45
      look(0.86, 0.45, dt)
    }

    neck.follow(dt, lerp(1, 2.1, rising))

    // --- the light comes up on its own time
    me.morning = damp(me.morning, me.wantMorning, 0.35, dt)
    o.morning(me.morning, b)
    if (me.wantMorning > 0.55 && !engine) { engine = true; sound.catchEngine() }

    // --- everything heard is something that happened
    const inside = hands.events.inside - lastInside, glass = hands.events.glass - lastGlass
    lastInside = hands.events.inside; lastGlass = hands.events.glass
    inflow = damp(inflow, inside / Math.max(dt, 1e-3), 26, dt)
    glassIn = damp(glassIn, glass / Math.max(dt, 1e-3), 26, dt)
    const low = cups[1 - hands.lead]
    const rp = o.rope.report
    sound.pour({ flow: inflow, speed: hands.events.insideSpeed, column: Math.max(0.004, low.rim.y - low.level), radius: STEEL.top, froth: clamp(low.froth / (55 * ML)), beads: clamp(rp.broken / Math.max(6, rp.flying * 0.34)), pan: low.rim.x * 1.6, full: done })
    const g = glasses[hands.events.glassAt]
    sound.glass({ flow: glassIn, speed: Math.max(1.6, hands.events.glassSpeed * 1.5), column: Math.max(0.004, g.root.position.y + CUTTING.height - g.level), radius: INNER.top, froth: clamp(g.froth / (24 * ML)), beads: 0, pan: g.root.position.x * 1.8, loud: 1 })
    const rim = hands.events.rim - lastRim, miss = hands.events.missed - lastMissed + hands.events.over - lastOver
    if (rim > 0.5 * ML) { lastRim = hands.events.rim; sound.splat(0.05 + rim * 6e4, low.rim.x) }
    if (miss > 0.7 * ML) { lastMissed = hands.events.missed; lastOver = hands.events.over; sound.splat(0.1 + miss * 7e4, hands.lead ? 0.1 : -0.1) }
  }
  const smiling = new THREE.Vector3(0.05, 1.44, -1)
  const proxy = new THREE.Object3D()
  const neck = hurried(h)
  let rising = 0
  let engine = false
  let refilling = false
  async function again2() {
    if (refilling) return
    refilling = true
    me.phase = 'again'
    if (hands.lead === 1) hands.swap()
    hands.other = { x: o.tap.x + 0.004, y: o.tap.y - 0.022, z: o.tap.z + 0.004 }
    await s.wait(1.1)
    cups[1].air *= 0.7
    hands.tap = 2.6
    await s.until(() => hands.tap <= 0, 5)
    await s.wait(0.25)
    hands.other = null
    me.phase = 'pull'
    refilling = false
  }
  let focus = 0.9, range = 0.5
  let blur = 0.8
  function look(f: number, r: number, dt: number, soft = 0.9) {
    focus = damp(focus, f, 3.2, dt); range = damp(range, r, 3.2, dt); blur = damp(blur, soft, 2.4, dt)
    st.look({ focus, focusRange: range, bokeh: blur })
  }
  return Object.assign(me, { begin, step, toRow, again })
}
export type Play = ReturnType<typeof play>
