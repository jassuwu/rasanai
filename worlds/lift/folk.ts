import * as THREE from 'three/webgpu'
import { people, person, type Person, type PersonId } from '@core/people'
import { clamp, damp, drift, random, smooth } from '@core/feel'
import { CAR } from './car.ts'
import { ROLES, visitorHabit, type Habit } from './cast.ts'
import { RUN_SECONDS, type Rider } from './doc.ts'
import { eyes } from './eyes.ts'
import { kit, type Held } from './kit.ts'
import { LAYER, layer } from './mirror.ts'
import { SCREEN } from './panel.ts'
import { steel } from './steel.ts'

/** What a body is attending to. `via` 1 is by way of the steel, which is how decent people do it. */
export interface Look { kind: 'numbers' | 'floor' | 'ahead' | 'phone' | 'who' | 'point' | 'door'; id?: string; via?: 0 | 1 }

export interface World {
  now: number
  /** height of the car's floor in the building, and the shake of it */
  y: number
  a: number
  /** how far the doors are open, and which floor they are at */
  open: number
  floor: number
  /** the floor whose landing the camera sees: yours if you are out on it, or the lift's */
  shown: number
  level: boolean
  /** the last person to come in, and when they crossed the threshold */
  newcomer: { id: string; at: number }
  stalled: number
  moving: number
  me: string
  /** where the car's floor and the landing are, in the frame the camera is in */
  carBase: number
  landBase: number
  /** the camera is on the landing */
  outside: boolean
  /** drawn once behind shut doors, so that nothing is new when they part */
  rehearse: boolean
}

const { doorZ } = CAR
const TOP = /suit|kurta|shirt|dress|sari|saree|jacket|hoodie|coat|sweater|jumper|cardigan|blazer|top|uniform|vest|scrubs|overalls|robe|abaya/, LEGS = /jeans|trousers|skirt|pants|shorts|leggings|chinos/
const WORDS: [RegExp, string][] = [[/black|charcoal/, '#17171b'], [/denim|jeans/, '#2b3850'], [/white|cream/, '#b9b4a8'], [/violet|purple/, '#4a3560'], [/\bred|maroon|wine/, '#6d1f1c'], [/pink/, '#a35a6a'], [/yellow|mustard/, '#a8842a'], [/green|olive/, '#3e4a35'], [/navy|blue/, '#27344f'], [/beige|khaki|\btan\b|oatmeal|tweed/, '#8e7a5c'], [/brown/, '#4b3526'], [/grey|gray/, '#5b5b5d'], [/dark/, '#1b1b1e'], [/suit|pinstripe/, '#1d1d22'], [/kurta/, '#b9b4a8']]
const shade = (s: string, or: string) => new THREE.Color(WORDS.find(([r]) => r.test(s))?.[1] ?? or)
/** The colours somebody is from across a brushed wall: what they wear on top, and what they wear below. */
export function colours(words: string) {
  const bits = words.split(',')
  const top = bits.find((b) => TOP.test(b)) ?? '', legs = bits.find((b) => LEGS.test(b)) ?? (/suit|kurta|dress|sari|robe|abaya|uniform/.test(top) ? top : '')
  return [shade(top, '#4a4744'), shade(legs, '#2a2826')] as const
}

let index = 0
export class Body {
  readonly root = new THREE.Group()
  readonly at = new THREE.Vector2()
  readonly v = new THREE.Vector2()
  /** 0 faces the doors, positive turns to the person's own left */
  heading = 0
  who: Person | null = null
  held: Held | null = null
  habit: Habit
  readonly head = new THREE.Vector3(0, -5, 0)
  /** where to look to look them in the eye, if that is known better than from the head */
  eye: THREE.Vector3 | null = null
  readonly target = new THREE.Vector3(0, 1.6, -1)
  look: Look = { kind: 'numbers' }
  /** set from outside: another client's eyes, or a reaction */
  force: { look: Look; until: number } | null = null
  /** a real person's own word on where they are looking */
  told: Look | null = null
  toldPoint = new THREE.Vector3()
  phone = false
  reachFor: THREE.Vector3 | null = null
  reachUntil = 0
  laughing = 0
  smile = 0
  /** seconds of being pleased with somebody, and of saying so with the chin */
  glad = 0
  /** seconds of a smile that was not meant to be seen */
  small = 0
  private brief = false
  /** who they smiled at. They will look back at them once, from the landing */
  kept = ''
  private back = 0
  /** the landing they are on, or were last level with */
  private floor = -1
  /** what to look at after `force` */
  then: { look: Look; until: number } | null = null
  /** a real person on a landing: whether they have their back to the doors, how near the doors they stand, and which way round they came */
  about = false
  stand = -1.3
  turnBy(way: number) { this.heading += way * 0.06 }
  /** until when they are looking at a phone that is off, and seconds left of a fist held to the mouth */
  pretend = 0
  throat = 0
  private readonly mouth = new THREE.Vector3()
  private nodding = 0
  /** somebody held the door for them, and they have not forgotten it */
  fond = ''
  thank(id: string, via: 0 | 1, now: number, seconds: number) { this.then = null; this.fond = id; this.glad = seconds; if (!via) this.nodding = 0.62; this.force = { look: glance(this, id, via), until: now + seconds * 1000 } }
  lean = 0
  seen = 0
  entered = 0
  readonly seed: number
  readonly rnd: ReturnType<typeof random>
  private slot: number
  private walking: 'walk' | 'stroll' | '' = ''
  private idle = 0
  private step = 0
  private turnTo = 0
  private wasInside = false
  private gone = false
  private yieldX = 0
  private yieldZ = 0
  private sag = 0
  private sagV = 0
  private nextAct = 0
  private pace = 1
  private posed = ''
  private pretending = false
  private pocketed = false
  /** a step out of your spot to reach for something, and back */
  private readonly errand = new THREE.Vector2()
  errandUntil = 0
  errandTo(x: number, z: number, until: number) { this.errand.set(x, z); this.errandUntil = until }
  onStep: ((b: Body, hard: number) => void) | null = null

  constructor(public id: string, public rider: Rider, readonly mine: boolean, now = 0) {
    this.seed = [...id].reduce((h, c) => Math.imul(h ^ c.charCodeAt(0), 16777619), 2166136261) >>> 0
    this.rnd = random(this.seed)
    this.habit = ROLES[rider.k]?.habit ?? visitorHabit
    this.slot = index++ % 9
    this.pace = this.rnd.range(0.9, 1.12)
    this.place(now)
  }

  get real() { return this.rider.r === 1 }
  get inside() { return this.at.y > -0.05 }
  get ready() { return !!this.who }
  get settled() { return this.v.length() < 0.05 && Math.cos(this.heading - this.turnTo) > 0.98 }

  async load(scene: THREE.Object3D, prepare?: (o: THREE.Object3D, soon?: boolean) => Promise<unknown>) {
    const id = (Object.hasOwn(people, this.rider.w) ? this.rider.w : Object.keys(people)[this.seed % Object.keys(people).length]) as PersonId
    // your own is only ever seen from across the steel
    const p = eyes(await person(id, { seed: (this.seed % 9973) + 1, light: this.mine }))
    if (this.gone) { p.dispose(); return }
    this.root.add(p.root)
    // whoever is out of my sight may still be in the steel
    p.root.traverse((x) => { x.frustumCulled = false })
    const k = ROLES[this.rider.k]?.kit
    if (k && k !== 'none') this.held = await kit(k, p, this).catch((e) => { console.warn(String(e)); return null })
    // what they carry has not been seen before, and must not stop the lift when it is
    if (prepare && this.held) for (const o of [this.root, ...this.held.loose]) await prepare(o, true)
    if (this.gone) { p.dispose(); return }
    this.who = p
    if (this.held?.loose.length) scene.add(...this.held.loose)
    if (this.mine) layer(this.root, LAYER.mirror)
    const [c, l] = colours(people[id].look)
    ;(steel.coat.array as THREE.Vector4[])[this.slot].set(c.r, c.g, c.b, 1)
    ;(steel.legs.array as THREE.Vector4[])[this.slot].set(l.r, l.g, l.b, 1)
    scene.add(this.root)
  }

  /** Puts them where the record says they are, without walking there. */
  place(now: number) {
    const r = this.rider
    if (r.s === 1 && r.p && now - r.t > 3500) { this.at.set(r.p[0], r.p[1]).add(this.jitter()); this.heading = this.turnTo = this.facing(); this.wasInside = true }
    else { this.at.copy(this.waitSpot()); this.heading = this.turnTo = Math.PI }
    this.v.set(0, 0)
  }
  private jitter() { return JIT.set(((this.seed % 97) / 97 - 0.5) * 0.06, ((this.seed % 89) / 89 - 0.5) * 0.06) }
  /** nobody stands quite square to the doors: corners turn in a little */
  private facing() { return (this.rider.p ? this.rider.p[0] * 0.16 : 0) + ((this.seed % 61) / 61 - 0.5) * 0.22 }
  private waitSpot() {
    const s = this.seed % 2 ? 1 : -1
    return this.rider.r && this.mine ? WAIT.set(0.06, -2.15) : WAIT.set(s * (0.42 + (this.seed % 7) * 0.03), -1.25 - (this.seed % 5) * 0.09)
  }

  update(dt: number, w: World, all: readonly Body[]) {
    const r = this.rider
    const now = w.now
    const t = (now - r.t) / 1000

    // ---------- where to ----------
    let speed = 0.42 * this.pace
    let run = false
    const goal = GOAL
    this.root.visible = true
    if (r.s === 0) {
      goal.copy(this.waitSpot())
      this.turnTo = Math.PI
      if (this.mine) this.onLanding(goal, now)
      if (r.n) {
        // from round the corner, coat flying
        const k = clamp(t / RUN_SECONDS)
        const side = this.seed % 2 ? 1 : -1
        if (t < 0) this.root.visible = false
        const x = side * 4.6 * (1 - k) ** 1.15, z = -1.7 + 0.95 * smooth(k, 0.55, 1)
        if (k < 1) { this.v.set((x - this.at.x) / dt, (z - this.at.y) / dt); if (t < 0 || this.v.length() > 9) this.v.set(0, 0); this.at.set(x, z); this.turnTo = Math.atan2(-this.v.x, -this.v.y); run = k > 0.01 }
        goal.set(0.05, -0.75)
      }
    } else if (r.s === 1 && r.p) {
      if (t < 0) goal.copy(this.waitSpot())
      else {
        this.jitter()
        goal.set(r.p[0] + JIT.x, r.p[1] + JIT.y)
        if (this.at.y < 0.12) { goal.set(clamp(this.at.x, -0.24, 0.24), 0.2); speed = 1.12 * this.pace; this.wasInside = false }
        else if (!this.wasInside) speed = 0.98 * this.pace
        const d = Math.hypot(goal.x - this.at.x, goal.y - this.at.y)
        // and if somebody is in the way, near enough will have to do
        if (!this.wasInside && this.at.y > 0.12 && (d < 0.16 || (d < 0.45 && t > 2.5 && this.v.length() < 0.06))) { this.wasInside = true; this.entered = now }
        if (now < this.errandUntil && this.wasInside) { goal.copy(this.errand); speed = 1.05 }
        // you begin to turn round before you get there, or the last you see of it is a wall
        this.turnTo = this.wasInside ? this.facing() : d > (this.mine ? 0.85 : 0.3) || this.at.y < 0.12 ? Math.atan2(-(goal.x - this.at.x), -(goal.y - this.at.y)) : this.facing()
      }
    } else {
      // out: to the doorway, over the sill, and round the corner
      const side = this.seed % 3 ? 1 : -1
      speed = 1.18 * this.pace
      if (t < 0) { if (r.p) goal.set(r.p[0], r.p[1]); this.turnTo = 0 }
      else if (this.mine) {
        this.turnTo = 0
        if (this.at.y > 0.3) goal.set(clamp(this.at.x, -0.2, 0.2), 0.2)
        else if (this.at.y > -0.7) goal.set(0.04, this.stand)
        else this.onLanding(goal.copy(this.waitSpot()), now)
      } else {
        if (this.at.y > 0.32) goal.set(clamp(this.at.x, -0.22, 0.22), 0.22)
        else if (this.at.y > -0.95) goal.set(this.at.x * 0.6, -1.1)
        else goal.set(side * 5, -1.7)
        // once, over the shoulder, at whoever it was
        const past = this.at.x * side
        if (this.kept && this.at.y < -0.85 && past > 0.12) { if (this.back === 0) { this.back = 1.15; this.small = 0.9 } if (this.back > 0) speed = 0.62 }
        this.back = this.back > 0 ? Math.max(-1, this.back - dt || -1) : this.back
        this.turnTo = Math.atan2(-(goal.x - this.at.x), -(goal.y - this.at.y))
        if (Math.abs(this.at.x) > 3.6) this.root.visible = false
      }
    }

    // ---------- getting there without touching anybody ----------
    let gx = goal.x - this.at.x, gz = goal.y - this.at.y
    const gap = Math.hypot(gx, gz)
    let vx = 0, vz = 0
    if (gap > 0.004) {
      const v = Math.min(speed, gap * 2.7)
      vx = (gx / gap) * v
      vz = (gz / gap) * v
    }
    const busy = r.s === 2 || (r.s === 1 && !this.wasInside)
    let px = 0, pz = 0
    for (const b of all) {
      if (b === this || !b.root.visible || Math.abs(b.at.y - this.at.y) > 0.8) continue
      const dx = this.at.x - b.at.x, dz = this.at.y - b.at.y
      const d = Math.hypot(dx, dz)
      const other = b.v.length() > 0.25 && (b.rider.s === 2 || !b.wasInside)
      const room = busy && other ? 0.5 : busy || other ? 0.47 : 0.4
      if (d < room && d > 1e-3) {
        const k = (room - d) / room
        // whoever is standing gives way more than whoever is walking
        const give = busy ? 0.7 : other ? 1.6 : 0.5
        px += (dx / d) * k * give
        pz += (dz / d) * k * give
        // slide past, not into
        if (busy && gap > 0.2) { const s = Math.sign(dx * -gz + dz * gx) || 1; vx += (-gz / gap) * s * k * 0.5; vz += (gx / gap) * s * k * 0.5 }
      }
    }
    this.yieldX = damp(this.yieldX, px, 5, dt)
    this.yieldZ = damp(this.yieldZ, pz, 5, dt)
    vx += this.yieldX
    vz += this.yieldZ
    if (!run) {
      const k = 1 - Math.exp(-dt * 7)
      this.v.x += (vx - this.v.x) * k
      this.v.y += (vz - this.v.y) * k
      this.at.x += this.v.x * dt
      this.at.y += this.v.y * dt
      this.keepIn()
    }
    const going = this.v.length()
    // turning on the spot takes a moment and is never the long way round
    let dh = this.turnTo - this.heading
    dh = Math.atan2(Math.sin(dh), Math.cos(dh))
    this.heading += clamp(dh * Math.min(1, dt * 4.4), -dt * 3.6, dt * 3.6)

    // nobody is drawn where nobody could see them
    if (r.s === 0) this.floor = r.f
    else if (this.at.y > -0.1) this.floor = w.floor
    if (this.at.y > -0.1 ? w.outside && w.open < 0.01 && !w.rehearse : (!w.outside && w.open < 0.01 && !w.rehearse) || this.floor !== w.shown) this.root.visible = this.mine
    this.gait(dt, going, run, Math.abs(dh))
    // knees: everybody in the car sinks and lifts together
    const n = 3
    for (let i = 0; i < n; i++) { const h = dt / n; this.sagV += (-w.a * 0.9 - this.sag * 95 - this.sagV * 8.5) * h; this.sag += this.sagV * h }
    this.root.position.set(this.at.x, this.floorY(w) + (this.inside ? clamp(this.sag, -0.035, 0.02) : 0), this.at.y)
    this.root.rotation.y = Math.PI + this.heading

    if (!this.who) return
    this.attend(dt, w, all)
    const p = this.who
    p.face({ smile: this.smile, talk: this.rider.k === 'rehearsing' && this.look.kind !== 'who' && drift(now * 0.0004, this.seed % 100) > -0.1 ? 0.35 : 0 })
    this.throat = Math.max(0, this.throat - dt)
    if (this.reachFor && now < this.reachUntil) p.reach('R', this.reachFor, 1)
    else if (this.throat > 0.35 && !this.held?.hands) p.reach('R', this.mouth.set(this.head.x - Math.sin(this.heading) * 0.13, this.head.y - 0.13, this.head.z - Math.cos(this.heading) * 0.13), 1)
    else if (!this.held?.hands) p.reach('R', null)
    this.held?.before?.(dt, w, this)
    p.update(dt)
    this.root.updateMatrixWorld(true)
    p.bone('head').getWorldPosition(this.head)
    this.head.y += 0.07
    this.held?.after?.(dt, w, this)
    const slot = (steel.who.array as THREE.Vector4[])[this.slot]
    slot.set(this.at.x, this.at.y, p.height, this.inside && this.root.visible ? 1 : 0)
  }

  /** You: a few steps in, looking at the place, until you turn round for the lift. */
  private onLanding(goal: THREE.Vector2, now: number) {
    if (this.about) { goal.set(0.04, this.stand); this.turnTo = 0 } else this.turnTo = Math.PI
    if (now < this.errandUntil) goal.copy(this.errand)
  }

  /** walls, and the sides of the doorway */
  keepIn() {
    if (this.at.y > 0.02) {
      const lim = CAR.w / 2 - 0.24
      this.at.x = clamp(this.at.x, -lim, lim)
      this.at.y = Math.min(this.at.y, CAR.d - 0.22)
    } else if (this.at.y > -0.4) this.at.x = clamp(this.at.x, -CAR.gap + 0.26, CAR.gap - 0.26)
  }

  private floorY(w: World) { return this.at.y > -0.1 ? w.carBase : w.landBase }

  /** Steps come from the ground covered, so feet and floor agree. */
  private gait(dt: number, going: number, run: boolean, turning: number) {
    const p = this.who
    if (!p) return
    const want = going > 0.6 ? 'walk' : going > 0.11 || turning > 0.5 ? 'stroll' : ''
    if (want !== this.walking) {
      this.walking = want
      if (want) p.play(want, { fade: want === 'walk' ? 0.22 : 0.3, speed: 1 })
      else { this.nextAct = 0 }
    }
    if (want) {
      const a = p.play(want, {})
      a.timeScale = run ? 2.1 : want === 'walk' ? clamp(going / p.pace('walk'), 0.5, 1.8) : clamp(going / p.pace('stroll') + turning * 0.35, 0.4, 1.3)
      this.step += going * dt + turning * dt * 0.25
      const stride = run ? 1.05 : want === 'walk' ? 0.66 : 0.3
      if (this.step > stride) { this.step = 0; this.onStep?.(this, run ? 1 : clamp(going * 0.7, 0.2, 0.8)) }
      this.idle = 0
    } else this.idle += dt
  }

  /** What to do with your hands and eyes in a lift. The same for everyone watching, because it only asks the clock. */
  private attend(dt: number, w: World, all: readonly Body[]) {
    const p = this.who!
    const now = w.now
    const s = now / 1000
    // the ones with nothing to hold find somewhere to put their hands
    if (now < this.pretend !== this.pretending) { this.pretending = now < this.pretend; this.nextAct = 0 }
    const pockets = !this.walking && !this.held?.hands && !this.phone && !this.pretending && !this.throat && (this.rider.k === 'headphones' || (this.rider.k === 'curious' && people[p.id].sex === 'm')) && !(this.force && now < this.force.until)
    if (pockets !== this.pocketed) { this.pocketed = pockets; p.pose('handsInPockets', pockets ? 1 : 0) }
    if (!this.walking && s > this.nextAct) {
      const fresh = this.nextAct === 0
      this.nextAct = s + this.rnd.range(5, 13)
      const phone = this.phone || this.pretending || (this.rider.k === 'phone' && !w.stalled)
      if (phone) p.play('phone', { fade: 0.45 })
      else if (!this.held?.hands && this.rnd() < 0.3 + this.habit.nerves * 0.35 && !fresh) p.play(this.rnd.pick(this.habit.nerves > 0.5 && !pockets ? ['touchFace', 'shiftWeight', 'nervous'] as const : pockets ? ['shiftWeight'] as const : ['shiftWeight', 'shiftWeight', 'touchFace'] as const), { fade: 0.7, loop: false })
      else p.play(this.rnd.pick(people[p.id].sex === 'f' ? ['standB', 'standD', 'standF'] as const : ['stand', 'standC', 'standE'] as const), { fade: 0.9 })
    }

    let look = this.told
    if (!look) {
      // a new thing to look at every couple of seconds, by the server's clock
      const beat = 2.1 + (this.seed % 13) * 0.11
      const n = Math.floor(s / beat + (this.seed % 100) * 0.01)
      const h = hash(n, this.seed)
      const b = this.habit
      const sum = b.numbers * (1 + w.moving) + b.phone + b.floor + b.glance + b.ahead
      let x = h * sum
      look = PLAIN.numbers
      if ((x -= b.numbers * (1 + w.moving)) > 0) { look = PLAIN.floor; if ((x -= b.floor) > 0) { look = PLAIN.ahead; if ((x -= b.ahead) > 0) { look = PLAIN.phone; if (b.phone === 0 || (x -= b.phone) > 0) {
        const o = this.someone(all, hash(n, this.seed + 5))
        // a glance is short, and most of the beat is spent pretending it did not happen
        const into = (s / beat + (this.seed % 100) * 0.01) % 1
        look = o && into < 0.42 ? glance(this, o.id) : PLAIN.numbers
      } } } }
      if (this.rider.k === 'phone' && look.kind === 'ahead') look = PLAIN.phone
      // someone is coming in: everyone looks, and then everyone has looked quite enough
      const since = (now - w.newcomer.at) / 1000
      const lag = (this.seed % 11) * 0.035
      if (w.newcomer.id !== this.id && since > lag - 0.7 && since < 0.55 + lag) look = glance(this, w.newcomer.id, 0)
      else if (since > 0 && since < 2.6 + lag * 4) look = this.seed % 3 ? PLAIN.numbers : PLAIN.floor
      if (this.pretending) look = PLAIN.phone
      if (this.rider.s === 2) look = this.back > 0 ? glance(this, this.kept, 0) : PLAIN.door
      if (w.stalled > 0) {
        const q = w.stalled - lag * 3
        if (q < 0.5) look = PLAIN.ahead
        else if (q < 4.5 + (this.seed % 5) * 0.4) look = PLAIN.numbers
        else if (hash(Math.floor(s / 1.7), this.seed) < 0.62) { const o = this.someone(all, hash(Math.floor(s / 1.7), this.seed + 9)); if (o) look = glance(this, o.id) }
        else look = PLAIN.floor
      }
      if (!this.settled && this.walking === 'walk' && this.back <= 0) look = PLAIN.door
      if (this.then && this.force && now >= this.force.until) { this.force = this.then; this.then = null }
      if (this.force && now < this.force.until && (this.settled || this.glad > 0)) look = this.force.look
    }
    this.look = look
    this.aim(look, all, this.target)
    // the chin goes with the eyes, a little, for the numbers and for the phone
    if (look.kind !== this.posed) { if (this.posed === 'numbers') p.pose('lookUp', 0); if (this.posed === 'phone') p.pose('headDown', 0); if (look.kind === 'numbers') p.pose('lookUp', 0.12); if (look.kind === 'phone') p.pose('headDown', 0.35); this.posed = look.kind }
    p.lookAt(this.target, this.walking === 'walk' && !this.told && !this.glad && this.back <= 0 ? 0.5 : 1)
    const up = this.laughing > 0 ? 0.85 : this.glad > 0 ? 0.62 : this.small > 0 ? SMALL : 0
    if (up) this.brief = up === SMALL
    // it is there at once, and gone as soon as they notice
    this.smile = damp(this.smile, up, up > this.smile ? (this.laughing > 0 ? 7 : this.brief ? 9 : 4.5) : this.brief ? 3.4 : 1.1, dt)
    this.small = Math.max(0, this.small - dt)
    this.laughing = Math.max(0, this.laughing - dt)
    this.glad = Math.max(0, this.glad - dt)
    if (this.nodding > 0) { const was = this.nodding; this.nodding -= dt; if (was > 0.42 && this.nodding <= 0.42) p.pose('headDown', 0.3); if (this.nodding <= 0) p.pose('headDown', look.kind === 'phone' ? 0.35 : 0) }
  }

  private someone(all: readonly Body[], h: number): Body | null {
    let n = 0
    for (const o of all) if (o !== this && o.inside && o.ready) n++
    let k = Math.floor(h * n)
    for (const o of all) if (o !== this && o.inside && o.ready && k-- === 0) return o
    return null
  }

  /** Turns an intention into a point. Looking at somebody in the steel is looking at a place behind the doors. */
  aim(l: Look, all: readonly Body[], out: THREE.Vector3) {
    const x = this.at.x, z = this.at.y
    switch (l.kind) {
      // standing under them, the eyes do the last part, not the neck
      case 'numbers': out.set(0, Math.min(SCREEN.y, this.head.y - 0.07 + Math.hypot(x, z) * 0.4), 0); break
      case 'floor': out.set(x * 0.75 + ((this.seed % 5) - 2) * 0.05, 0.05, Math.max(-0.4, z - 0.85)); break
      case 'ahead': out.set(x * 0.9 + ((this.seed % 7) - 3) * 0.06, 1.42, -1.2); break
      case 'phone': this.held?.eyes?.(out) ?? (this.who!.bone('handR').getWorldPosition(out)); break
      case 'point': out.copy(this.toldPoint); break
      case 'door': out.set(this.at.x * 0.5, 1.35, this.at.y - 2.5); if (this.rider.s === 1) out.set(this.rider.p?.[0] ?? 0, 1.2, (this.rider.p?.[1] ?? 1) + 0.6); break
      case 'who': {
        let o: Body | null = null
        for (const b of all) if (b.id === l.id) o = b
        if (!o) { out.set(0, SCREEN.y, 0); break }
        out.copy(o.eye ?? o.head)
        if (l.via) out.z = 2 * doorZ - out.z
      }
    }
    return out
  }

  dispose() {
    this.gone = true
    ;(steel.who.array as THREE.Vector4[])[this.slot].w = 0
    if (this.held) for (const o of this.held.loose) o.removeFromParent()
    this.who?.dispose()
    this.root.removeFromParent()
  }
}

/** Shoulders are solid. Run once everybody has moved: the one standing still gives most of the ground. */
const SHOULDER = 0.385
export function separate(all: readonly Body[]) {
  for (let n = 0; n < 3; n++) for (let i = 0; i < all.length; i++) {
    const a = all[i]
    if (!a.root.visible) continue
    for (let k = i + 1; k < all.length; k++) {
      const b = all[k]
      if (!b.root.visible) continue
      let dx = a.at.x - b.at.x, dz = a.at.y - b.at.y
      let d = Math.hypot(dx, dz)
      if (d >= SHOULDER) continue
      if (d < 1e-3) { dx = a.seed % 2 ? 1e-3 : -1e-3; dz = 0; d = 1e-3 }
      const push = (SHOULDER - d) / d * 0.6
      const fa = a.v.lengthSq() > b.v.lengthSq() ? 0.35 : 0.65
      a.at.x += dx * push * fa; a.at.y += dz * push * fa
      b.at.x -= dx * push * (1 - fa); b.at.y -= dz * push * (1 - fa)
      a.keepIn(); b.keepIn()
    }
  }
}

const GOAL = new THREE.Vector2(), WAIT = new THREE.Vector2(), JIT = new THREE.Vector2()
/** Less than this is lost in the brushing of the steel. */
const SMALL = 0.7
const PLAIN = { numbers: { kind: 'numbers' }, floor: { kind: 'floor' }, ahead: { kind: 'ahead' }, phone: { kind: 'phone' }, door: { kind: 'door' } } as const satisfies Record<string, Look>
const glances = new Map<string, Look>()
function glance(_b: Body, id: string, via: 0 | 1 = 1): Look {
  const k = id + via
  let g = glances.get(k)
  if (!g) glances.set(k, (g = { kind: 'who', id, via }))
  return g
}
export { glance }
function hash(n: number, seed: number) {
  let h = Math.imul(n ^ Math.imul(seed + 101, 374761393), 668265263)
  h = Math.imul(h ^ (h >>> 13), 1274126177)
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296
}
