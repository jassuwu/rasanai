import * as THREE from 'three/webgpu'
import { people, person, type BoneName, type ClipName, type Person, type PersonId } from '@core/people'
import { clamp, drift, random, smooth, spring } from '@core/feel'
import type { Stage } from '@core/stage'
import { arm, sampleWave, shape, type Arm, type HandShape } from './arm.ts'
import { doorOpen, EXITS } from './coach.ts'
import { CAB, COACH, EYE, SPEED, windows } from './plan.ts'
import { formation, type Train } from './train.ts'
import { lights } from './tsl.ts'
import type { Wave } from './waves.ts'

/**
 * How somebody has a doorway: hanging out of it on one straight arm, leaning, sitting with the legs out, standing against
 * the frame, talking to somebody, holding a child by the waist, being held, swung out round the rail beside the door.
 */
type How = 'hang' | 'lean' | 'sit' | 'stand' | 'talk' | 'hold' | 'held' | 'swing'

/** People at the doors and in the windows: a few at a time, moved up the train as it goes by. */
export interface Place {
  /** Along the train from its nose, negative. */
  x: number
  at: 'door' | 'window' | 'cab'
  /** -1 leans out toward where the train is going, 1 the other way. */
  lean: number
  /** At a window: which way they sit facing, along the train. */
  face: 1 | -1
  who: number
  kind: 'rider' | 'child' | 'driver'
  how: How
  /** Who shares the doorway. */
  mate: Place | null
  /** Waves because somebody else in the doorway does, this long after them. */
  after: { who: Place; wait: number } | null
  /** One of a whole doorway full of people. */
  full: boolean
  /** The last open door of the train. Whoever stands there waves until they are out of sight. */
  tail: boolean
  wave: Wave | null
  /** Seconds since the arm began to rise, or -1. */
  going: number
  /** Did the visitor ask for it? */
  answered: boolean
  counted: boolean
  habit: number
}

interface Body {
  person: Person
  arms: { L: Arm; R: Arm }
  place: Place | null
  up: ReturnType<typeof spring>
  out: ReturnType<typeof spring>
  heart: number
  /** What each hand holds, and whose face they are looking at. */
  hold: { L: THREE.Vector3; R: THREE.Vector3 }
  other: THREE.Vector3
}

const FIRST_CHOICE: PersonId[] = ['kabir', 'nila', 'arjun', 'asha', 'ravi', 'kavya', 'rohan', 'tara', 'amma', 'farah', 'gopal', 'meera'] as unknown as PersonId[]
const CHILDREN = ['aman', 'zoya'] as unknown as PersonId[]
const DRIVER = 'appa' as PersonId
const has = (id: string): id is PersonId => id in people
/** The last open door, and the one with everybody in it, three seconds before. */
const END = formation[formation.length - 1].x - COACH.door
const CROWDED = formation[formation.length - 3].x + COACH.door
/** Up the line and down it: how far away somebody is still a person, and how far they are at the end of the train. */
const FROM = -75, TO = 26, LAST = 110

const UP = new THREE.Vector3(0, 1, 0), AHEAD = new THREE.Vector3(0, 0, 1), ACROSS = new THREE.Vector3(1, 0, 0)
const eye = new THREE.Vector3(0, EYE - 0.05, 0)
const ahead = new THREE.Vector3()
const v = new THREE.Vector3(), w = new THREE.Vector3(), pole = new THREE.Vector3(), q = new THREE.Quaternion(), roll = new THREE.Quaternion(), back = new THREE.Quaternion()
const open: HandShape = { along: new THREE.Vector3(0, 1, 0), palm: new THREE.Vector3(0, 0, 1), curl: [0.12, 0.05, 0.03, 0.06, 0.1] }
const grip: HandShape = { along: new THREE.Vector3(), palm: new THREE.Vector3(), curl: [0, 0, 0, 0, 0] }
const read: HandShape = { along: new THREE.Vector3(), palm: new THREE.Vector3(), curl: [0, 0, 0, 0, 0] }
const now = { x: 0, y: 0, hand: new Float32Array(63) as Float32Array | null }

/** Turns one joint about an axis of the body, whatever the joints below it have done. The way it faces, unless told. */
function tip(who: Person, bone: BoneName, angle: number, axis = AHEAD) {
  const b = who.bone(bone)
  q.identity()
  for (let o = b.parent; o && o !== who.root; o = o.parent) q.premultiply(o.quaternion)
  b.quaternion.premultiply(roll.setFromAxisAngle(axis, angle).multiply(q).premultiply(back.copy(q).invert()))
}

/**
 * three writes the number of points of a face into its shader, so ten people compiled ten copies of the same skin.
 * Spare points that no triangle uses make the numbers equal, and the copies one.
 */
function alike(cast: Person[]) {
  const parts = new Map<string, Set<THREE.BufferGeometry>>()
  for (const p of cast) for (const [name, m] of Object.entries(p.parts)) if (m?.geometry.morphAttributes.position && m.geometry.index) {
    if (!parts.has(name)) parts.set(name, new Set())
    parts.get(name)!.add(m.geometry)
  }
  for (const set of parts.values()) {
    const n = Math.max(...[...set].map((g) => g.attributes.position.count))
    const longer = (a: THREE.BufferAttribute | THREE.InterleavedBufferAttribute) => {
      const k = a.itemSize, flat = !(a as THREE.InterleavedBufferAttribute).isInterleavedBufferAttribute
      const out = new (flat ? a.array.constructor as Float32ArrayConstructor : Float32Array)(n * k)
      if (flat) out.set(a.array as Float32Array)
      else for (let i = 0; i < a.count; i++) for (let j = 0; j < k; j++) out[i * k + j] = a.getComponent(i, j)
      return new THREE.BufferAttribute(out, k, flat && a.normalized)
    }
    for (const g of set) if (g.attributes.position.count < n) {
      for (const [name, a] of Object.entries(g.attributes)) g.setAttribute(name, longer(a))
      for (const list of Object.values(g.morphAttributes)) for (let i = 0; i < list!.length; i++) list![i] = longer(list![i]) as THREE.BufferAttribute
    }
  }
}

export async function riders(st: Stage, train: Train, count = 8, light?: THREE.Light[]) {
  const adults = FIRST_CHOICE.filter(has)
  const kids = CHILDREN.filter(has)
  const list = Array.from({ length: count }, (_, i) => adults[i % adults.length])
  const cast = await Promise.all([...list, kids[0] ?? adults[1 % adults.length], DRIVER, ...kids.slice(1, 2)].map((id, i) => person(id, { light: true, seed: i * 13 + 5 })))
  alike(cast)
  const ours = light && (lights as any)(light)
  const bodies: Body[] = cast.map((p) => {
    p.root.visible = false
    for (const m of Object.values(p.parts)) if (m) {
      m.castShadow = false; m.frustumCulled = false
      if (light) for (const x of Array.isArray(m.material) ? m.material : [m.material]) (x as any).lightsNode = ours
    }
    train.root.add(p.root)
    return { person: p, arms: { L: arm(p, 'L'), R: arm(p, 'R') }, place: null, up: spring(0, 1.5, 0.28), out: spring(0, 1.1, 0.15), heart: 0, hold: { L: new THREE.Vector3(), R: new THREE.Vector3() }, other: new THREE.Vector3() }
  })
  const child = bodies[count], cabman = bodies[count + 1]
  if (!kids.length) {
    // Nobody small in the cast yet. A child is not a small adult: the head is nearly full size, and that is what one sees.
    child.person.root.scale.setScalar(0.68)
    child.person.bone('head').scale.setScalar(1.3)
  }
  let places: Place[] = []
  let forTrain = NaN
  let kid: Place | null = null
  let driver: Place | null = null
  /** The body of the child that is held. */
  const small = bodies.length > count + 2 ? count + 2 : -1
  let last = -1
  const lately: string[] = ['', '']
  let supply: Wave[] = []

  /** The same train for everyone: who stands where comes from its number alone. */
  function board(number: number, stored: readonly Wave[]) {
    if (number === forTrain) return
    forTrain = number
    for (const b of bodies) { b.place = null; b.person.root.visible = false }
    const r = random(number * 7 + 3)
    places = []
    let n = 0
    // No two doorways in a row are alike, and nobody has seen them all before the fourth carriage.
    const bag: How[] = []
    let before: How = 'stand', heldAt = 1e9
    const stand = (x: number) => {
      if (Math.abs(x - END) < 1 || (small >= 0 && Math.abs(x - CROWDED) < 1)) return
      if (!bag.length) for (const set of [['hang', 'sit', 'talk', 'lean', 'hold'], ['hang', 'sit', 'stand', 'lean', 'talk']] as How[][]) while (set.length) bag.push(set.splice(r.int(0, set.length - 1), 1)[0])
      let how = bag.shift()!
      if (how === before) { bag.push(how); how = bag.shift()! }
      // There is one child to hold, and it has to be out of sight before it can stand in another doorway.
      if (how === 'hold' && (small < 0 || Math.min(Math.abs(heldAt - x), Math.abs(CROWDED - x)) < 104)) how = before === 'hang' ? 'sit' : 'hang'
      before = how
      const p = make(x, 'door', n++, r)
      p.how = how
      places.push(p)
      if (how === 'talk' || how === 'hold') {
        const m = make(x - 0.01, 'door', n++, r)
        m.how = how === 'hold' ? 'held' : 'talk'
        p.lean = 1; m.lean = -1
        p.mate = m; m.mate = p
        places.push(m)
        if (how === 'hold') heldAt = x
      }
    }
    for (const c of formation) {
      const flip = c.turned ? -1 : 1
      const open = (d: number) => doorOpen(c.kind, c.kind === 'sleeper' ? c.seed : 0, d * flip, flip)
      if (c.kind === 'van' || c.kind === 'cold') { for (const d of [1, -1]) if (open(d) && (r.chance(0.5) || c.kind === 'cold')) stand(c.x + d * COACH.door); continue }
      for (const d of [1, -1]) if (open(d) && r.chance(c.name === 'GS' ? 0.95 : 0.66)) stand(c.x + d * COACH.door)
      for (const i of EXITS) if (r.chance(c.name === 'GS' ? 0.8 : 0.5)) places.push(make(c.x + flip * windows[i], 'window', n++, r, facing(i, flip)))
    }
    // The body of each: the last door and the crowded one have theirs for certain. Everybody else needs somebody who has
    // been out of sight since the last doorway they stood in, or there is nobody at that door. Who waves goodbye has not been
    // seen before.
    const spots: number[][] = Array.from({ length: count }, () => [])
    const give = (p: Place, who: number) => { p.who = who; spots[who].push(p.x); places.push(p) }
    const others = places.sort((a, b) => b.x - a.x)
    places = []
    const end = make(END, 'door', 0, r)
    end.how = 'swing'; end.lean = -1; end.tail = true
    const farewell = Math.min(1, count - 1)
    give(end, farewell)
    if (small >= 0 && count > 4) {
      const up = make(CROWDED, 'door', small, r), arms = make(CROWDED + 0.01, 'door', 0, r)
      up.how = 'held'; arms.how = 'hold'
      up.mate = arms; arms.mate = up
      up.full = arms.full = true
      places.push(up); give(arms, 3)
      for (const [side, who, wait] of [[1, 4, 0.3], [-1, 0, 0.62]] as const) if (side > 0 || count > 5) {
        const p = make(CROWDED, 'door', 0, r)
        p.how = 'swing'; p.lean = side; p.full = true; p.after = { who: up, wait }
        give(p, who)
      }
    }
    let i = 0
    for (const p of others) {
      if (p.how === 'held') { p.who = small; places.push(p); continue }
      for (let k = 0; k < count; k++) { const who = (i + k) % count; if (who !== farewell && spots[who].every((x) => Math.abs(x - p.x) > 72)) { give(p, who); i = who + 1; break } }
    }
    places = places.filter((p) => !p.mate || places.includes(p.mate)).sort((a, b) => b.x - a.x)
    // A seat that faces forward, so that the waving arm is not in front of the face.
    const way = formation[5].turned ? -1 : 1, seat = EXITS.find((i) => facing(i, way) > 0) ?? EXITS[0]
    kid = make(formation[5].x + way * windows[seat], 'window', 0, r, facing(seat, way))
    kid.kind = 'child'
    places = places.filter((p) => p.at !== 'window' || Math.abs(p.x - kid!.x) > 0.5)
    driver = make(CAB.x, 'cab', 0, r, 1)
    driver.kind = 'driver'
    last = -1
    // Newest first, so that the last visitor is always aboard; then a handful of older ones, different every time.
    const fresh = stored.slice(-5).reverse(), old = stored.slice(0, -5)
    supply = [...stored.filter((x) => x.mine).slice(-1), ...fresh]
    for (let i = 0; i < 9 && old.length; i++) supply.push(old.splice(r.int(0, old.length - 1), 1)[0])
    supply = [...new Set(supply)].slice(0, 13)
    // About a third of them wave first, as people on trains do. The rest wait to be asked.
    const early = Math.min(Math.floor(supply.length / 3), 4)
    for (let i = 0; i < early; i++) {
      const p = places[Math.floor(((i + 0.7) / (early + 0.4)) * places.length)]
      if (p && !p.wave && !p.tail && !p.full) p.wave = supply.pop()!
    }
  }
  /** The berths face each other, so whoever has the window looks toward the middle of the bay. */
  const facing = (i: number, flip: number): 1 | -1 => ((i % 2 ? -1 : 1) * flip > 0 ? 1 : -1)
  const make = (x: number, at: Place['at'], who: number, r: ReturnType<typeof random>, face: 1 | -1 = 1): Place => ({ x, at, lean: r.chance(0.55) ? 1 : -1, face, who, kind: 'rider', how: 'lean', mate: null, after: null, full: false, tail: false, wave: null, going: -1, answered: false, counted: false, habit: r() })

  /** Someone near answers. Returns who, so that the eye can go to them. The first one is one person on their own. */
  function answer(nose: number, first: boolean): Place | null {
    // Far enough up the line for the arm to be up when they get here, near enough to be seen. Best is somebody the eye
    // still has time to turn to.
    const near = (p: Place) => { const x = p.x + nose; return x < -19 && x > -54 && p.going < 0 && p.how !== 'hold' && !p.tail && !p.after && !(first && p.full) && !(p.mate && p.mate.going >= 0) && bodies[p.who].place === p }
    const worth = (p: Place) => {
      const how = p.at === 'door' ? p.how : p.at
      return (p.x + nose < -31 ? 3 : 0)
        // Somebody at a window who faces forward has their face toward you, and waves with the arm that is not in front of it.
        + (p.at !== 'window' || p.face > 0 ? 3 : 0)
        // Somebody else than last time, who has their doorway differently.
        + (p.who !== last ? 4 : 0) + (how === lately[0] ? 0 : how === lately[1] ? 1.2 : 2.4) + (p.at === 'door' ? 1 : 0) + p.habit * 0.5
        - (first && p.how === 'talk' ? 9 : 0)
    }
    const pick = (f: (p: Place) => boolean = () => true) => { let best: Place | null = null, k = -1; for (const p of places) if (near(p) && f(p)) { const n = worth(p); if (n > k) { k = n; best = p } } return best }
    const yes = (p: Place) => { p.going = 0; p.answered = true; last = p.who; lately.unshift(p.at === 'door' ? p.how : p.at); lately.length = 2; if (p.how === 'talk' && !first) p.mate!.after = { who: p, wait: 0.42 }; return p }
    const full = pick((p) => p.full)
    if (full) { full.wave ??= supply.shift() ?? null; return yes(full) }
    const taken = pick((p) => !!p.wave)
    if (taken) return yes(taken)
    if (supply.length) {
      const p = pick()
      if (p) { p.wave = supply.shift()!; return yes(p) }
      return null
    }
    if (kid && kid.going < 0 && nose + kid.x < 0) {
      // Nobody real is left to answer. The child moves to the next window that is coming.
      let best: number | null = null
      for (const c of formation) if (c.kind === 'sleeper') for (const i of EXITS) if (facing(i, c.turned ? -1 : 1) > 0) { const x = c.x + (c.turned ? -1 : 1) * windows[i]; const at = x + nose; if (at < -18 && at > -52 && (best === null || x > best) && !places.some((p) => Math.abs(p.x - x) < 0.5)) best = x }
      if (best !== null) { kid.x = best; kid.face = 1; kid.going = 0; kid.answered = true; return kid }
    }
    // Then whoever is there. People on trains do wave back. They carry no wave of their own, so nobody counts them as real.
    const p = pick()
    return p ? yes(p) : null
  }

  function settle(b: Body, p: Place) {
    b.place = p
    b.up.set(0)
    b.out.set(0)
    b.heart = p.habit * 20
    const root = b.person.root
    root.visible = true
    b.person.lookAt(null)
    b.person.face({ smile: 0.15 + p.habit * 0.3, jawOpen: 0, browUp: 0 })
    b.person.reach('L', null); b.person.reach('R', null)
    if (p.at === 'door') {
      b.person.pose('seated', p.how === 'sit' ? 1 : 0)
      const at = Math.floor(p.habit * 50)
      const pick = (list: ClipName[]) => list[at % list.length]
      b.person.play(
        p.how === 'talk' ? pick(p.lean > 0 ? ['talkRelaxed', 'talkRelaxedB', 'talk'] : ['listen', 'listenB'])
        : p.how === 'stand' ? pick(['phone', 'drink', 'standC']) : p.how === 'sit' ? 'standB'
        : pick(['standB', 'standD', 'stand', 'standC']), { fade: 0 })
      b.person.face({ talk: p.how === 'talk' && p.lean > 0 ? 0.8 : 0 })
    } else if (p.at === 'cab') {
      b.person.play('stand', { fade: 0 })
    } else {
      b.person.pose('seated', 1)
    }
  }

  function pose(b: Body, p: Place, nose: number, dt: number) {
    const { person: who } = b
    const root = who.root
    const world = p.x + nose
    const sitting = p.how === 'sit'
    b.heart += dt
    if (p.going < 0 && p.wave && !p.answered && world > -30 && p.how !== 'hold') p.going = 0
    if (p.going < 0 && p.kind === 'child' && world > -34) p.going = 0
    if (p.going < 0 && p.after && p.after.who.going > p.after.wait) { p.going = 0; p.answered = true }
    if (p.going >= 0) p.going += dt
    // They have seen you a moment before the arm moves. Whoever shares the door looks to see what it is about.
    const told = p.going >= 0 || (p.mate !== null && p.mate.going > 0.3)
    const seen = told || (world > -26 && world < 20 && p.habit > 0.35 && p.how !== 'talk')
    const other = p.how === 'talk' && !seen ? bodies[p.mate!.who] : null
    if (other && other.place === p.mate) who.lookAt(other.person.bone('head').getWorldPosition(b.other), 0.8)
    // A head takes a moment to turn, and at this speed you have moved on by then: they look at where you are about to be.
    else who.lookAt(seen ? ahead.set(eye.x - SPEED * 0.24, eye.y, eye.z) : null, seen ? 1 : 0)
    // The mouth is open: they are calling something, and a shut smile is two pixels wide from the fence.
    if (told) who.face({ smile: 1, browUp: 0.35, talk: 0, jawOpen: 0.16 + 0.05 * drift(b.heart * 3.1, p.who + 5), upperLipUp: 0.34 })
    b.up.target = p.going > 0.22 && world < (p.tail ? LAST : 34) ? 1 : 0
    b.out.target = p.going >= 0 ? 1 : p.at === 'door' ? 0.55 : p.at === 'cab' ? 0.45 : 0.3
    b.up.step(dt); b.out.step(dt)
    const out = b.out.value
    const wind = drift(b.heart * 2.1, p.who) * 0.015
    const little = p.kind === 'child' || who.height < 1.5
    const H = COACH.half, F = COACH.floor, L = p.lean, much = 0.55 + p.habit * 0.9
    // The child in the crowded door is lifted when it waves.
    const lift = p.full ? 0.16 * clamp(b.out.value * 2 - 1.1) : 0
    // Round the rail: at the last door only once you are going by, and then further and further to keep you in sight.
    const round = p.how !== 'swing' ? 0 : p.tail ? smooth(world, -4, 15) * smooth(p.going, 0, 0.8) : clamp(out)
    const toYou = p.tail ? -Math.atan2(Math.max(0, world), 9) : 0
    if (p.at === 'door') {
      const put = (x: number, y: number, z: number, nod: number, yaw: number, side: number) => { root.position.set(p.x + x, F + y, H + z); root.rotation.set(nod, yaw, side + wind, 'YXZ') }
      // Feet on the sill against one side of the door, one straight arm, and the whole rest of them out in the wind.
      if (p.how === 'hang') put(-L * 0.2, 0.05, -0.17 + out * 0.03, 0.15 + out * 0.1, L * (0.16 - out * 0.1), -L * (0.17 + out * 0.12))
      else if (sitting) put(-L * 0.13, -0.5, -0.24 + out * 0.06, 0, L * (0.34 - p.habit * 0.3) * (1 - out * 0.4), 0)
      // Shoulder on the frame, in no hurry.
      else if (p.how === 'stand') put(-L * 0.17, 0, -0.2 + out * 0.16, 0.02, L * 0.5 * (1 - out * 0.7), L * 0.055)
      else if (p.how === 'talk') { const t = clamp(p.going * 2.2), k = t * t * (3 - 2 * t); put(-L * (0.32 - k * 0.06), 0, -0.24 + k * 0.27, 0.06 * k - 0.03, L * (1.02 - k * 0.76), L * 0.075 * (1 - k)) }
      else if (p.how === 'hold') put(0.02, 0, -0.41, 0.07, 0.1, 0)
      else if (p.how === 'held') put(-0.02, lift, -0.12, 0.05 + out * 0.05, 0.05 - out * 0.05, 0)
      else if (p.how === 'swing') {
        // Feet at the edge of the sill, one hand on the rail, and all the rest of them outside. Which way they tip belongs to
        // the train, which way they face to you.
        const side = p.tail ? -0.26 + round * 0.74 : 0.1 + round * 0.24, far = (p.tail ? 0.17 : 0.1) + round * (p.tail ? 0.2 : 0.13)
        root.position.set(p.x + L * (0.2 + round * 0.1), F + 0.03, H - 0.16 + round * 0.13)
        root.rotation.order = 'YXZ'
        v.set(far + wind, 0, -L * (side + wind * 1.5))
        root.quaternion.setFromAxisAngle(UP, toYou * 0.72 * round).premultiply(roll.setFromAxisAngle(w.copy(v).normalize(), v.length()))
      }
      else put(-L * (0.1 - out * 0.02), 0.02, -0.17 + out * 0.13, 0.05 + out * 0.07, L * (0.32 - 0.22 * out), -L * (0.03 + out * 0.12) * much)
    } else if (p.at === 'cab') {
      // He stands at the open window with his hand on the sill, and leans out over it when somebody is worth it.
      root.position.set(p.x - 0.03 - out * 0.05, CAB.floor, CAB.side - 0.42 + out * 0.1)
      root.rotation.set(0, 1.0 - out * 0.72, wind * 0.6, 'YXZ')
    } else {
      // On the berth by the one window that has no bars, shoulder on the sill, leaning out into the wind.
      root.position.set(p.x + p.face * 0.06, F + (little ? 0.36 : 0.03), H - 0.46)
      root.rotation.set(0.05, p.face * (Math.PI / 2 - out * 0.16), 0, 'YXZ')
      // Tipping toward the window is a roll about the way they face. The seat stays where it is; it is the waist that bends.
      root.rotateZ(p.face * (0.02 + out * 0.06) + wind)
    }
    root.updateMatrixWorld()
    // Whoever swings goes past the rail they hold. Everybody else hangs away from it.
    const M = p.how === 'swing' ? -L : L
    const rail: 'L' | 'R' = M > 0 ? 'R' : 'L'
    const free: 'L' | 'R' = p.at !== 'door' ? (p.face > 0 ? 'R' : 'L') : p.how === 'held' ? 'R' : rail === 'R' && p.how !== 'talk' ? 'L' : p.how === 'talk' && L < 0 ? 'L' : 'R'
    const hold = (side: 'L' | 'R', x: number, y: number, z: number, weight = 1) => who.reach(side, train.root.localToWorld(b.hold[side].set(x, y, z)), weight)
    const raised = clamp(b.up.value * 1.6)
    if (p.how === 'hold') { const k = p.mate!; for (const [side, e] of [['L', 1], ['R', -1]] as const) hold(side, k.x + e * 0.15, F + 0.86 + lift, H - 0.06) }
    who.update(dt)
    if (p.at === 'cab') {
      const bend = 0.12 + out * 0.62
      tip(who, 'spine', bend * 0.6, ACROSS); tip(who, 'spine1', bend * 0.4, ACROSS)
      tip(who, 'neck', -bend * 0.45, ACROSS); tip(who, 'head', -bend * 0.35, ACROSS)
    } else if (p.at === 'window') {
      const bend = p.face * 0.4 * out
      tip(who, 'spine', bend); tip(who, 'spine1', bend)
      tip(who, 'neck', -bend * 0.7); tip(who, 'head', -bend * 0.7)
    } else if (sitting) {
      // Legs in the wind, each in its own time.
      for (const [side, e] of [['L', 0], ['R', 2.1]] as const) tip(who, `calf${side}` as BoneName, -0.12 - 0.2 * p.habit + Math.sin(b.heart * (2.6 + p.habit) + e) * 0.16, ACROSS)
    }

    // Hands that hold on: round the rail with the knuckles out, or flat on the sill.
    back.copy(root.quaternion).invert()
    const lay = (side: 'L' | 'R', x: number, y: number, z: number, along: [number, number, number], palm: [number, number, number], curl: number, weight = 1) => {
      root.worldToLocal(train.root.localToWorld(w.set(x, y, z)))
      grip.along.set(...along).applyQuaternion(back).normalize(); grip.palm.set(...palm).applyQuaternion(back).normalize()
      grip.curl.fill(curl); grip.curl[0] = curl * 0.6
      b.arms[side].solve(w, pole.set(side === 'L' ? 0.75 : -0.75, -1, -0.25), grip, weight)
    }
    if (p.at === 'cab') {
      lay('L', p.x + 0.2, CAB.low + 0.05, CAB.side - 0.01, [-0.35, -0.12, 1], [0, -1, -0.1], 0.3)
      if (raised < 1) lay('R', p.x - 0.17, CAB.low + 0.05, CAB.side - 0.01, [0.45, -0.12, 1], [0, -1, -0.1], 0.3, 1 - raised)
    } else if (p.at === 'door') {
      const grab = (y: number) => lay(rail, p.x - M * (COACH.doorWide / 2 - 0.005 + round * 0.07), F + y, H + 0.1, [-M * (1 - round * 1.2), 0.22, -0.1 - round * 0.8], [M * (round - 0.2), 0, round - 1], 0.8)
      if (p.how === 'hang') grab(1.16)
      else if (p.how === 'swing') grab(1.12 - round * 0.1)
      else if (p.how === 'lean') grab(0.82 + p.habit * 0.36)
      else if (sitting && p.habit > 0.4) grab(0.5)
    }

    const amount = clamp(b.up.value, 0, 1.06)
    if (amount > 0.002) {
      const a = b.arms[free]
      const t = Math.max(0, p.going - 0.35)
      a.shoulder(v)
      const s = free === 'L' ? 1 : -1
      const r = a.reach
      let shapeNow = open
      if (p.wave) {
        sampleWave(p.wave, t, now)
        if (p.wave.hand) { shape(now.hand!, 0, 'R', read); shapeNow = read; if (free === 'L') { read.along.x *= -1; read.palm.x *= -1 } }
      } else { const f = p.at === 'cab' ? 6.4 : 7.7 + p.habit * 2.6; now.x = Math.sin(t * f) * (0.1 + p.habit * 0.05) + Math.sin(t * 4.1) * 0.02; now.y = Math.abs(Math.cos(t * f)) * 0.03 }
      const dx = now.x * (free === 'L' ? -1 : 1) * 1.45, dy = now.y * 1.3
      // Everything about a wave is meant for whoever it is waved at, so it is worked out facing the visitor and then
      // turned into the body, however that body happens to be sitting.
      const turn = toYou - root.rotation.y
      // Goodbye is a long arm and a slow one.
      const arc = 0.2 + 0.62 * Math.sin(t * 4.5)
      const flip = p.face > 0 ? 1 : -1
      if (p.tail) w.set(s * r * 0.95 * Math.sin(arc), r * 0.95 * Math.cos(arc), r * 0.2)
      else if (p.at === 'cab') w.set(r * -0.42 + dx, r * 0.72 + dy, r * 0.4)
      else if (p.at !== 'door') w.set(flip * r * -0.36 + dx, r * 0.66 + dy, r * 0.54)
      else w.set(s * r * 0.47 + dx, r * 0.74 + dy, r * 0.26)
      w.applyAxisAngle(UP, turn).add(v)
      if (shapeNow === open) {
        // A mouse has no fingers: the hand hangs off the movement the way a loose hand does.
        const lean = p.tail ? s * (arc * 0.8 + 0.3 * Math.sin(t * 4.5 - 1)) : clamp(dx * 2.4, -0.7, 0.7)
        open.along.set(Math.sin(lean), Math.cos(lean), 0.08).normalize()
        open.palm.set(0.05, -0.05, 1).normalize()
      }
      shapeNow.along.applyAxisAngle(UP, turn)
      shapeNow.palm.applyAxisAngle(UP, turn)
      if (p.at !== 'door') pole.set(0, -1, 0.35).applyAxisAngle(UP, turn)
      else pole.set(s * 0.9, -0.8, 0.1)
      a.solve(w, pole, shapeNow, clamp(amount))
    }
  }

  return {
    board, answer, bodies,
    /** The next train boards afresh even if it has the same number. */
    forget() { forTrain = NaN },
    get places() { return places },
    get child() { return kid },
    /** Whoever has the last open door. */
    get tail() { return places.find((p) => p.tail) ?? null },
    /** Somebody whose arm is already up and who is about to come near enough to turn to. Not `but` again, if it can be helped. */
    waving(nose: number, but: number) {
      const near = places.filter((p) => { const x = p.x + nose; return x > -34 && x < -20 && p.answered && p.going > 0.15 && !p.after && !p.tail })
      return near.find((p) => p.full) ?? near.find((p) => p.who !== but) ?? null
    },
    /** The one who can sound the horn. */
    get driver() { return driver },
    get supply() { return supply.length },
    /** Real waves that actually went past somebody who was looking. */
    seen(nose: number) {
      let real = 0, mine = 0
      for (const p of places) if (p.wave && p.going > 0.8 && p.x + nose > -12) { real++; if (p.wave.mine) mine++ }
      return { real, mine }
    },
    /** World position of somebody's head. */
    head(p: Place, to: THREE.Vector3) {
      const b = p.kind === 'child' ? child : p.kind === 'driver' ? cabman : bodies.find((x) => x.place === p)
      if (!b || b.place !== p) return to.set(p.x + train.root.position.x, 0.62 + COACH.floor + 1.3, -10.6 + COACH.half + 0.2)
      b.person.bone('head').getWorldPosition(to)
      return to
    },
    step(dt: number, nose: number) {
      // The last three carriages are looked after until they are small.
      const inside = (p: Place) => { const x = p.x + nose; return x > FROM && x < (p.x < END + 66 ? LAST : TO) }
      for (const b of bodies) if (b.place && !inside(b.place)) { b.place = null; b.person.root.visible = false }
      if (nose > -90 && nose < 600) {
        for (const p of places) if (inside(p)) { const b = bodies[p.who]; if (b.place !== p && !b.place) settle(b, p); if (b.place === p) pose(b, p, nose, dt) }
        if (kid && inside(kid)) { if (child.place !== kid) settle(child, kid); pose(child, kid, nose, dt) }
        if (driver && inside(driver)) { if (cabman.place !== driver) settle(cabman, driver); pose(cabman, driver, nose, dt) }
      }
    },
    /** Everybody drawn once behind the title, so that the first train does not stutter. */
    warm(on: boolean) { for (const b of bodies) if (!b.place) b.person.root.visible = on },
  }
}
export type Riders = Awaited<ReturnType<typeof riders>>
