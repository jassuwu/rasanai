import * as THREE from 'three/webgpu'
import { people, person, type Person, type PersonId } from '@core/people'
import { clamp, damp, random, smooth } from '@core/feel'
import { follow, leaf, plain } from './matter.ts'
import { printed } from './own.ts'
import { PHONE } from './phone.ts'
import { TABLE_Y } from './room.ts'
import type { Loss } from './nose.ts'

interface Seat { at: [number, number, number]; turn: number; want: string[]; near?: boolean; stands?: boolean; book: boolean; nosy: number; slow: number }

/** Where people are, in order of who would be missed most. */
const SEATS: Seat[] = [
  { at: [0.31, 0, -2.12], turn: -Math.PI / 2, want: ['kabir', 'dev'], near: true, book: true, nosy: 0.5, slow: 0.1 },
  { at: [-1.5, 0, -3.14], turn: Math.PI / 2, want: ['nila'], near: true, book: true, nosy: 0.42, slow: 0.35 },
  { at: [0.1, 0.16, -13.0], turn: 0, want: ['amma'], stands: true, book: true, nosy: 0.62, slow: 0.2 },
  { at: [3.55, 0, -4.55], turn: -Math.PI / 2, want: ['gopal'], book: true, nosy: 0.72, slow: 0.5 },
  { at: [-4.55, 0, -4.3], turn: Math.PI / 2, want: ['appa'], book: true, nosy: 0.66, slow: 0.7 },
  { at: [0.31, 0, -5.2], turn: -Math.PI / 2, want: ['meera', 'arjun'], book: true, nosy: 0.8, slow: 0.45 },
]

export interface Readers {
  /** where voices come from, whether or not somebody is there to own them */
  mouths: THREE.Vector3[]
  cast: { p: Person; seat: Seat }[]
  step(room: number, real: number, n: { p: number; climbing: boolean; near?: number }, eye: THREE.Vector3): void
  /** how the room takes it */
  react(kind: Loss | 'big' | 'calm', who?: number): void
  /** something passes just over the head of the nearest one */
  over(wait: number): void
  /** something has come down on the head of the nearest one. He has not noticed */
  capped(): void
  /** one of them does one thing */
  does(who: number, act: Act): void
  /** the one across the table behind her book: 1 out of sight, 0.6 only the eyes, 0 it lies on the table again */
  guard(k: number): void
  /** everybody follows something with their eyes */
  watch(what: THREE.Vector3, seconds: number): void
  /** the leaves that only show while they turn */
  leaves: THREE.Mesh[]
  onPage: (at: THREE.Vector3) => void
  seats: { x: number; z: number }[]
  /** so that a blessing comes out of the right mouth */
  women: boolean[]
}

export async function readers(scene: THREE.Scene): Promise<Readers> {
  const rnd = random(14)
  const all = Object.keys(people) as PersonId[]
  const used = new Set<PersonId>()
  const cast: Readers['cast'] = []
  const take = (s: Seat) => ([...s.want, ...all] as PersonId[]).find((id) => all.includes(id) && !used.has(id))
  const ids = SEATS.map((seat) => { const id = take(seat); if (id) used.add(id); return id })
  const came = await Promise.all(ids.map((id, i) => (id ? person(id, { light: true, seed: 11 + i * 7 }) : null)))
  for (const [i, seat] of SEATS.entries()) {
    const p = came[i]
    if (!p) break
    p.root.position.set(...seat.at); p.root.rotation.y = seat.turn
    if (seat.stands) p.play('standB', { fade: 0 }); else { p.play('sitBreathe', { fade: 0 }); p.pose('seated', 1) }
    p.pose('headDown', seat.stands ? 0.8 : 1)
    if (!seat.stands) p.pose('slump', 0.75)
    opaque(p); even(p.parts.head.geometry)
    // The nearest one sits with his back to the sun and is the one whose face matters. All of them get the same map by hand, so it stays one shader.
    for (const m of [p.parts.head.material].flat() as THREE.MeshStandardMaterial[]) { m.envMap = scene.environment; m.envMapIntensity = [0.36, 0.26, 0.14, 0.4][i] ?? 0.14 }
    // the sun only ever reaches the nearest of them
    p.root.traverse((o) => { o.castShadow = i === 0 && (o === p.parts.body || o === p.parts.head) })
    scene.add(p.root)
    if (!seat.stands) {
      // the clip decides where a sitting person is; the chair decides where they ought to be
      for (let i = 0; i < 4; i++) p.update(1 / 30)
      p.root.updateMatrixWorld(true)
      const hips = p.bone('hips').getWorldPosition(new THREE.Vector3())
      p.root.position.x += seat.at[0] - hips.x; p.root.position.z += seat.at[2] - hips.z
    }
    cast.push({ p, seat })
  }

  // --- what they are reading
  const L = printed(512, 760, WORDS, 'of the humours', '64', 9), R = printed(512, 760, WORDS.split(' ').reverse().join(' '), 'of the humours', '65', 10)
  const open = bookGeometry()
  const pageM = plain({ map: spread(L, R), rough: 0.88 })
  const leafG = strip(), leafM = leaf(R, L, 0.34)
  const state = cast.map(({ p, seat }, i) => {
    const fwd = new THREE.Vector3(Math.sin(seat.turn), 0, Math.cos(seat.turn)), right = new THREE.Vector3(-fwd.z, 0, fwd.x)
    const reach = seat.stands ? 0.36 : 0.39
    const y = seat.stands ? 1.147 : TABLE_Y
    const at = new THREE.Vector3(...seat.at).addScaledVector(fwd, reach); at.y = y
    const b = new THREE.Mesh(open, pageM); b.position.copy(at); b.rotation.y = seat.turn + Math.PI + rnd.range(-0.06, 0.06); b.castShadow = b.receiveShadow = true
    scene.add(b)
    const lf = new THREE.Mesh(leafG.clone(), leafM); lf.castShadow = lf.receiveShadow = true; lf.frustumCulled = false
    b.add(lf); follow(lf)
    const hands = { L: at.clone().addScaledVector(right, -0.17).addScaledVector(fwd, -0.05), R: at.clone().addScaledVector(right, 0.17).addScaledVector(fwd, -0.05) }
    hands.L.y = hands.R.y = y + 0.045
    p.reach('L', hands.L, 1); p.reach('R', hands.R, 1)
    return { p, seat, b, lf, at, fwd, right, hands, homeR: hands.R.clone(), look: 0, want: 0, after: 0, phase: -1, next: rnd.range(4, 16) + i * 3, face: 0, shake: -1, target: new THREE.Vector3(),
      cap: false, guard: 0, guardTo: 0, lie: b.quaternion.clone(), homeL: hands.L.clone(), act: null as Act | null, t: 0, on: null as THREE.Vector3 | null, onFor: 0, fist: fingers(p) }
  })
  for (const s of state) for (let i = 0; i < 20; i++) s.p.update(1 / 30)
  // hers is the only one that is ever seen from outside
  if (state[1]) state[1].b.add(new THREE.Mesh(coverGeometry(), plain({ map: cover(), rough: 0.6, grit: 0.12, fine: 300 })))

  const mouths = [[0.42, 1.2, -2.12], [-1.6, 1.2, -3.1], [0.1, 1.72, -12.9], [3.5, 1.2, -4.5], [-4.5, 1.2, -4.3], [2.6, 1.4, -10.6]].map((v) => new THREE.Vector3(...(v as [number, number, number])))
  const v = new THREE.Vector3(), eyeAt = new THREE.Vector3(), reach = new THREE.Vector3(), eL = new THREE.Vector3(), eR = new THREE.Vector3(), turn = new THREE.Quaternion(), held = new THREE.Vector3(), grip = new THREE.Vector3(), chest = new THREE.Vector3(), lips = { pucker: 0, stretch: 0 }
  let now = 0
  /** Where a wrist goes to have its hand near the mouth: metres ahead of the lips, above them, and to the right. */
  const at = (s: { p: Person }, ahead: number, above: number, right: number) => {
    s.p.bone('eyeL').getWorldPosition(eL); s.p.bone('eyeR').getWorldPosition(eR)
    reach.copy(eL).add(eR).multiplyScalar(0.5); reach.y += above - 0.068
    eL.sub(eR).setY(0).normalize()
    reach.addScaledVector(eL, -right); reach.x += -eL.z * (ahead + 0.02); reach.z += eL.x * (ahead + 0.02)
  }

  const doing = (i: number, act: Act, wait = 0) => { const s = state[i]; if (!s) return; s.act = act; s.t = -wait; s.want = 1; s.after = Math.max(s.after, wait + LASTS[act]); if (act !== 'yawn') s.face = 0; s.shake = -1 }
  const api: Readers = {
    over(wait) { doing(0, 'duck', wait) },
    capped() { doing(0, 'capped'); if (state[0]) state[0].cap = true },
    does(who, act) { doing(who, act) },
    guard(k) { const s = state[1]; if (!s) return; s.guardTo = k; if (k > 0) { s.want = 1; s.after = Math.max(s.after, 30) } },
    leaves: state.map((s) => s.lf), mouths, cast, seats: SEATS.map((s) => ({ x: s.at[0], z: s.at[2] })), women: SEATS.map((_, i) => (cast[i] ? people[cast[i].p.id].sex === 'f' : i === 1 || i === 2 || i === 5)),
    onPage() {},
    watch(what, seconds) { for (const s of state) { s.on = what; s.onFor = seconds + rnd.range(0, 0.5); s.after = Math.max(s.after, s.onFor + 0.4); s.want = 1 } },
    react(kind, who = 0) {
      for (const s of state) {
        const far = s.seat.nosy
        if (kind === 'big') { s.cap = false; s.after = 26 + rnd.range(0, 9); s.want = 1; s.face = 1 } else if (kind === 'calm') { s.after = rnd.range(0, 3.5); s.face = 0 } else {
          // looked up for nothing: a beat, then back to the page, a little annoyed
          s.after = s.look > 0.2 ? rnd.range(0.9, 2.6) + s.seat.slow : 0
          s.face = s.look > 0.2 && rnd.chance(0.75) ? -1 : 0
          if (s.look > 0.4 && rnd.chance(0.35)) s.shake = 0
        }
        void far
      }
      const stare = (i: number, wait: number) => state.forEach((s, k) => { if (k === i || !state[i]) return; s.on = mouths[i]; s.onFor = wait + rnd.range(0, 0.6); s.want = 1; s.after = Math.max(s.after, s.onFor + rnd.range(0.4, 1.1)) })
      if (kind === 'big') state.forEach((s, i) => doing(i, 'duck', s.at.distanceTo(HERE) / 17))
      if (kind === 'bless') { doing(who, 'bless'); stare(who, 2.2) }
      if (kind === 'phone') { doing(1, 'phone'); stare(1, 2.6) }
      if (kind === 'shush') doing(1, 'shush')
      if (kind === 'cough') { doing(0, 'cover', 0.1); state.forEach((s) => { s.want = 1; s.after = Math.max(s.after, rnd.range(1.4, 2.6)) }) }
      // they are catching
      if (kind === 'yawn') { doing(0, 'yawn', 0.25); doing(1, 'yawn', 3.9); doing(5, 'yawn', 4.9); doing(3, 'yawn', 5.6); doing(4, 'yawn', 6.6) }
      if (kind === 'fade' && state[0].look > 0.2) state[0].shake = -0.0001 - 0.7
    },
    step(room, real, n, eye) {
      eyeAt.copy(eye); now += real
      state.forEach((s, i) => {
        const { p } = s
        if (n.climbing && n.p > s.seat.nosy * (1 - (n.near ?? 0) * 0.45)) s.want = 1
        else if (s.after > 0) { s.after -= room; if (s.after <= 0) s.want = 0 } else if (!n.climbing) s.want = 0
        s.look = damp(s.look, s.want, s.want > s.look ? 3.2 : 1.9, room)
        if (s.shake > -1) { s.shake += room; if (s.shake > 1.3) s.shake = -1 }
        if (s.onFor > 0) s.onFor -= room; else s.on = null
        s.target.copy(s.on ?? eyeAt)
        if (s.shake >= 0) s.target.addScaledVector(s.right, Math.sin(s.shake * 9) * 0.5 * smooth(s.shake, 0, 0.2) * smooth(s.shake, 1.3, 0.8))
        if (s.look > 0.02) p.lookAt(s.target, smooth(s.look)); else p.lookAt(null)
        // with a page on his head he reads down his nose, and very straight
        p.pose('headDown', (s.seat.stands ? 0.8 : s.cap ? 0.26 : 1) * (1 - s.look)); if (!s.seat.stands) p.pose('slump', s.act === 'phone' && s.t > 1.1 && s.t < 3 ? 1 : (0.75 - s.look * 0.45) * (s.cap ? 0.4 : 1))
        const wow = s.face > 0 ? s.look : 0
        // what the book is really for
        const hid = i === 1 && s.guardTo < 0.9 ? smooth(s.guard, 0.05, 0.3) * 0.4 : 0
        lips.pucker = lips.stretch = 0
        // --- what they do about it
        let hand = 0, jaw = 0, shut = 0, smile = 0, brow = 0, back = 0, shrink = 0, fist = 0
        const a = s.t
        if (s.act) {
          s.t += real
          if (a >= 0) switch (s.act) {
            case 'yawn':
              jaw = smooth(a, 0.05, 1.0) * smooth(a, 3.0, 2.2); shut = smooth(a, 0.5, 1.1) * smooth(a, 3.2, 2.5); back = jaw * 0.9; brow = jaw * 0.8
              hand = smooth(a, 1.35, 1.9) * smooth(a, 3.5, 2.9); at(s, 0.045, -0.05, 0.095); break
            case 'shush':
              hand = smooth(a, 0.1, 0.55) * smooth(a, 2.9, 2.25); brow = hand * 0.8; fist = hand; jaw = hand * 0.06; at(s, 0.04, -0.108, 0.004); break
            case 'bless':
              // sure of himself, for about a second
              smile = smooth(a, 0, 0.3) * smooth(a, 2.0, 1.4) * 0.3; jaw = Math.max(0, Math.sin(a * 13)) * 0.35 * smooth(a, 0.02, 0.1) * smooth(a, 0.75, 0.6)
              s.target.y -= 0.9 * smooth(a, 0.35, 0.6) * smooth(a, 1.0, 0.75)
              brow = smooth(a, 1.5, 1.9) * smooth(a, 3.4, 2.8); hand = smooth(a, 0.05, 0.45) * smooth(a, 2.9, 2.2); p.bone('armL').getWorldPosition(reach); p.bone('armR').getWorldPosition(eR); chest.subVectors(eR, reach); chest.set(chest.z, 0, -chest.x).normalize(); reach.lerp(eR, 0.7).addScaledVector(chest, 0.185); reach.y -= 0.12; break
            case 'phone':
              brow = smooth(a, 0.05, 0.2) * smooth(a, 3.6, 3); jaw = smooth(a, 0.05, 0.2) * smooth(a, 1.6, 0.9) * 0.4; shrink = smooth(a, 0.25, 0.6) * smooth(a, 3.8, 3); smile = smooth(a, 2.0, 2.4) * smooth(a, 3.9, 3.3) * 0.3
              hand = smooth(a, 1.35, 1.75) * smooth(a, 3.6, 3.0); reach.copy(PHONE).addScaledVector(s.fwd, -0.07).addScaledVector(s.right, -0.01); reach.y += 0.026; break
            case 'cover':
              hand = smooth(a, 0.1, 0.5) * smooth(a, 2.9, 2.3); back = hand * 0.35; shrink = smooth(a, 0, 0.1) * smooth(a, 1.4, 0.6) * 0.7; brow = hand * 0.5; at(s, 0.045, -0.05, 0.095); break
            case 'duck':
              shrink = smooth(a, 0, 0.1) * smooth(a, 2.4, 1.3); shut = smooth(a, 0, 0.07) * smooth(a, 0.42, 0.26); jaw = smooth(a, 0.28, 0.42) * smooth(a, 2.2, 1.2) * 0.4; break
            case 'capped':
              // one slow blink, as for anybody who has been sneezed at
              shut = smooth(a, 1.6, 1.74) * smooth(a, 2.1, 1.92); break
            case 'hide':
              // a hand goes up to a mouth that is not to be seen
              smile = smooth(a, 0.1, 0.6) * smooth(a, 5.4, 4.6) * 0.4; hand = smooth(a, 0.35, 0.8) * smooth(a, 4.6, 3.9); shrink = hand * (0.12 + Math.abs(Math.sin(a * 11)) * 0.1 * smooth(a, 1.2, 1.6) * smooth(a, 2.8, 2.3)); at(s, 0.045, -0.05, 0.095); break
            case 'mouths': {
              // ge-sund-heit, with everything but the voice
              const beat = (t: number, w: number) => smooth(a, t, t + w * 0.45) * smooth(a, t + w, t + w * 0.55)
              brow = smooth(a, 0.1, 0.4) * smooth(a, 3.9, 3.1) * 0.8; jaw = beat(0.5, 0.5) * 0.5 + beat(1.0, 0.75) * 0.6 + beat(1.75, 0.85) * 0.85
              lips.pucker = beat(0.95, 0.75) * 0.9; lips.stretch = beat(1.75, 0.85) * 0.8; smile = smooth(a, 2.7, 3.1) * smooth(a, 4.7, 4.0) * 0.3
              s.target.y -= 1.1 * smooth(a, 2.6, 2.9) * smooth(a, 3.4, 3.1); break
            }
          }
          if (a > LASTS[s.act]) s.act = null
        }
        p.pose('lookUp', back); p.pose('huddle', shrink)
        p.face({ browUp: Math.max(brow, wow * 0.7 * (1 - Math.min(1, Math.max(smile, hid) * 3)), s.look * (n.climbing ? 0.35 : 0)), jawOpen: Math.max(jaw, wow * (0.1 + s.seat.slow * 0.3)), smile: Math.max(smile, hid), pucker: lips.pucker, stretch: lips.stretch, blinkL: shut, blinkR: shut })
        if (s.cap && shut < 0.4) { const low = 0.42 * (1 - s.look); p.face({ blinkL: Math.max(shut, low), blinkR: Math.max(shut, low) }) }

        // --- pages
        s.next -= room
        // nobody turns a page any more when they are waiting for something
        const bored = s.guard === 0 && s.next < 0 && s.look < 0.1 && !n.climbing && !((n.near ?? 0) > 0.55)
        const caught = s.guard === 0 && i <= 1 && n.climbing && n.p > 0.34 && s.phase < 0 && (i === 1)
        if (s.phase < 0 && (bored || caught)) { s.phase = 0; s.next = rnd.range(14, 34) }
        if (s.phase >= 0) {
          const before = s.phase
          // it slows with the room, and the room stops with it standing straight up
          s.phase += room * (n.climbing && s.phase > 0.44 ? 0.5 : 0.85)
          if (before < 0.12 && s.phase >= 0.12) api.onPage(s.at)
          if (s.phase >= 1) s.phase = -1
        }
        const k = s.phase < 0 ? 0 : smooth(s.phase)
        if (s.phase >= 0 || s.lf.visible) { follow(s.lf); curlLeaf(s.lf.geometry, s.phase < 0 ? 0.02 : 0.02 + k * (Math.PI - 0.06), s.phase < 0 ? 0 : Math.sin(k * Math.PI)) }
        s.lf.visible = s.phase >= 0
        if (s.phase >= 0) {
          const a = k * Math.PI, w = smooth(s.phase, 0, 0.12) * smooth(s.phase, 1, 0.82)
          v.copy(s.at).addScaledVector(s.right, Math.cos(a) * 0.13).addScaledVector(s.fwd, 0.03); v.y += Math.sin(a) * 0.13 + 0.05
          s.hands.R.copy(s.homeR).lerp(v, w)
        } else s.hands.R.lerp(s.homeR, 1 - Math.exp(-6 * room))
        if (hand > 0) { s.hands.R.copy(s.homeR).lerp(reach, hand); s.hands.R.addScaledVector(s.fwd, Math.sin(hand * Math.PI) * 0.05) }
        if (s.guard > 0.001 || s.guardTo > 0) {
          s.guard = damp(s.guard, s.guardTo, s.guardTo > s.guard ? 11 : 2.6, real)
          // between her eyes and whoever did that; at 0.6 the eyes come out over the top of it
          const up = smooth(s.guard, 0, 0.55), peek = smooth(s.guard, 0.98, 0.62)
          p.bone('eyeL').getWorldPosition(eL); p.bone('eyeR').getWorldPosition(eR); eL.lerp(eR, 0.5)
          v.copy(eye).sub(eL).setY(0).normalize().lerp(s.fwd, 0.3).normalize()
          held.copy(eL).addScaledVector(v, 0.25); held.y -= 0.015 + peek * 0.128 - Math.sin(now * 13) * 0.0022 * peek * hid
          by.copy(v).negate(); by.y = 0.16; by.normalize(); bz.set(0, -1, 0).addScaledVector(by, by.y).normalize(); bx.crossVectors(by, bz).normalize()
          turn.setFromRotationMatrix(m1.makeBasis(bx, by, bz))
          s.b.position.copy(s.at).lerp(held, up); s.b.position.y += Math.sin(up * Math.PI) * 0.05; s.b.quaternion.copy(s.lie).slerp(turn, up)
          const side = bx.dot(s.right) > 0 ? 1 : -1
          grip.copy(v)
          v.copy(held).addScaledVector(bx, side * 0.185).addScaledVector(bz, 0.05).addScaledVector(by, -0.024); s.hands.R.copy(s.homeR).lerp(v, up)
          v.copy(held).addScaledVector(bx, side * -0.185).addScaledVector(bz, 0.05).addScaledVector(by, -0.024); s.hands.L.copy(s.homeL).lerp(v, up)
          if (s.guardTo === 0 && s.guard < 0.002) { s.guard = 0; s.b.position.copy(s.at); s.b.quaternion.copy(s.lie); s.hands.L.copy(s.homeL) }
        }
        p.update(room)
        if (fist > 0.02) { for (const f of s.fist) f.bone.quaternion.multiply(turn.setFromAxisAngle(f.axis, f.angle * fist)); turned(p, UP[0], UP[1], fist) }
        else if (hand > 0.02 && s.act && s.guard < 0.1) turned(p, (s.act === 'phone' ? FLAT : OVER)[0], (s.act === 'phone' ? FLAT : OVER)[1], hand, s.act === 'phone' ? s.fwd : s.act === 'bless' ? chest : undefined)
        if (s.guard > 0.02) { const w = smooth(s.guard, 0.05, 0.5); turned(p, HOLD[0], HOLD[1], w, grip); turned(p, HOLD_L[0], HOLD_L[1], w, grip, 'L') }
      })
      cast.forEach((c, i) => { c.p.bone('head').getWorldPosition(v); if (Number.isFinite(v.x + v.y + v.z)) mouths[i].copy(v) })
    },
  }
  return api
}

export type Act = 'yawn' | 'shush' | 'bless' | 'phone' | 'cover' | 'duck' | 'capped' | 'hide' | 'mouths'
const LASTS: Record<Act, number> = { yawn: 3.7, shush: 3.0, bless: 3.6, phone: 4, cover: 3, duck: 2.6, capped: 2.4, hide: 5.5, mouths: 4.9 }
const HERE = new THREE.Vector3(-0.56, 1.1, 0)

/** One finger straightens and three fold away, for when it is held to the lips. */
function fingers(p: Person) {
  p.root.updateMatrixWorld(true)
  const across = p.bone('index1R').getWorldPosition(new THREE.Vector3()).sub(p.bone('little1R').getWorldPosition(new THREE.Vector3())).normalize()
  const q = new THREE.Quaternion()
  return (['index', 'middle', 'ring', 'little'] as const).flatMap((f) => ([1, 2, 3] as const).map((j) => {
    const bone = p.bone(`${f}${j}R`)
    return { bone, axis: across.clone().applyQuaternion(bone.getWorldQuaternion(q).invert()).normalize(), angle: (f === 'index' ? [-0.12, -0.3, -0.2] : [1.15, 1.45, 0.9])[j - 1] }
  }))
}

const ah = new THREE.Vector3(), bx = new THREE.Vector3(), by = new THREE.Vector3(), bz = new THREE.Vector3(), hq = new THREE.Quaternion(), pq = new THREE.Quaternion(), m1 = new THREE.Matrix4(), m2 = new THREE.Matrix4()
const frame = (out: THREE.Matrix4) => { bz.crossVectors(bx, by).normalize(); by.crossVectors(bz, bx); return out.makeBasis(bx, by, bz) }
/**
 * Turns a hand. `along` is where the fingers point and `little` the way from the first finger to the last,
 * both as (their left, up, ahead); ahead is where the face looks, or the body with `body`.
 */
function turned(p: Person, along: readonly number[], little: readonly number[], w: number, body?: THREE.Vector3, side: 'L' | 'R' = 'R') {
  const hand = p.bone(`hand${side}`)
  hand.updateWorldMatrix(true, true)
  p.bone(`index1${side}`).getWorldPosition(bx); p.bone(`little1${side}`).getWorldPosition(by).sub(bx); p.bone(`index2${side}`).getWorldPosition(bz); bx.subVectors(bz, bx).normalize(); by.normalize()
  frame(m1).transpose()
  if (body) ah.copy(body); else { p.bone('eyeL').getWorldPosition(ah); p.bone('eyeR').getWorldPosition(bz); ah.sub(bz).setY(0).normalize(); ah.set(-ah.z, 0, ah.x) }
  const set = (o: THREE.Vector3, d: readonly number[]) => o.set(ah.z * d[0] + ah.x * d[2], d[1], -ah.x * d[0] + ah.z * d[2]).normalize()
  set(bx, along); set(by, little)
  frame(m2)
  pq.setFromRotationMatrix(m2.multiply(m1)).multiply(hand.getWorldQuaternion(hq))
  hand.quaternion.slerp(hand.parent!.getWorldQuaternion(hq).invert().multiply(pq), w)
}
/** fingers across the covers, the first one on top; the left hand is the same the other way round */
const HOLD = [[1, 0.3, -0.06], [0.3, -1, 0]] as const, HOLD_L = [[-1, 0.3, -0.06], [-0.3, -1, 0]] as const
const UP = [[0.05, 1, -0.1], [0, 0.1, 1]] as const, OVER = [[1, 0.42, -0.12], [0.42, -1, 0]] as const, FLAT = [[-0.34, -0.3, 1], [-1, 0, -0.34]] as const

/** The window here is much brighter than anything their skin was made for. Without this, light comes through the whole face. */
function opaque(p: Person) {
  for (const m of [p.parts.head, p.parts.body]) {
    const a = m.geometry.attributes.color as THREE.BufferAttribute | undefined
    if (!a || a.itemSize < 2) continue
    for (let i = 0; i < a.count; i++) a.setY(i, Math.max(a.getY(i), 0.72))
    a.needsUpdate = true
  }
}

/** three writes the number of corners into the shader of a face that can move. With spare corners at the end they all have as many. */
function even(g: THREE.BufferGeometry, n = 2048) {
  const have = g.attributes.position.count
  if (have >= n) return
  const pad = (a: THREE.BufferAttribute) => { const out = new (a.array.constructor as any)(n * a.itemSize); out.set(a.array); return new THREE.BufferAttribute(out, a.itemSize, a.normalized) }
  const floats = (a: THREE.BufferAttribute) => { const out = new Float32Array(n * 3); for (let i = 0; i < have; i++) for (let k = 0; k < 3; k++) out[i * 3 + k] = a.getComponent(i, k); return new THREE.BufferAttribute(out, 3) }
  for (const k of Object.keys(g.attributes)) g.setAttribute(k, pad(g.attributes[k] as THREE.BufferAttribute))
  for (const k of Object.keys(g.morphAttributes)) (g.morphAttributes as any)[k] = (g.morphAttributes as any)[k].map(floats)
}

const PW = 0.15, PH = 0.225
/** how much of the sheet one page takes; what is left over is the colour of the covers */
const PAGE = 512 / 1056
function spread(L: THREE.Texture, R: THREE.Texture) {
  const c = document.createElement('canvas'); c.width = 1056; c.height = 760
  const x = c.getContext('2d')!
  x.fillStyle = '#6f4a3c'; x.fillRect(0, 0, 1056, 760); x.drawImage(L.image as HTMLCanvasElement, 0, 0); x.drawImage(R.image as HTMLCanvasElement, 512, 0)
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8
  return t
}
/** Both boards and the back, a finger's width bigger than what is in them. */
function coverGeometry() {
  const W = PW + 0.009, H = PH + 0.018, n = 24, g = new THREE.PlaneGeometry(W * 2, H, n, 1).rotateX(Math.PI / 2).rotateY(Math.PI), P = g.attributes.position
  // the boards lean back from the hinge, and the back stands out round between them
  for (let i = 0; i < P.count; i++) { const x = Math.abs(P.getX(i)); P.setY(i, x < 0.017 ? -0.003 - 0.007 * Math.sqrt(1 - (x / 0.017) ** 2) : 0.0015 - 0.0035 * smooth(x, 0.017, 0.03)) }
  g.computeVertexNormals(); return g
}
function cover() {
  const c = document.createElement('canvas'); c.width = 1024; c.height = 768
  const x = c.getContext('2d')!, r = random(8), S = 54
  x.fillStyle = '#54201f'; x.fillRect(0, 0, 1024, 768)
  for (let i = 0; i < 2600; i++) { x.fillStyle = r.chance(0.5) ? 'rgba(20,4,6,.10)' : 'rgba(190,110,84,.05)'; x.fillRect(r.range(0, 1024), r.range(0, 768), r.range(1, 26), r.range(1, 3)) }
  // where hands have been for sixty years
  for (const [u, v] of [[0, 500], [1024, 500], [0, 768], [1024, 768], [0, 0], [1024, 0]]) { const g = x.createRadialGradient(u, v, 0, u, v, 190); g.addColorStop(0, 'rgba(176,112,84,.42)'); g.addColorStop(1, 'rgba(176,112,84,0)'); x.fillStyle = g; x.fillRect(0, 0, 1024, 768) }
  x.fillStyle = '#3c1416'; x.fillRect(512 - S, 0, S * 2, 768)
  x.strokeStyle = '#b88a45'; x.lineWidth = 5; for (const y of [90, 108, 640, 658]) { x.beginPath(); x.moveTo(512 - S, y); x.lineTo(512 + S, y); x.stroke() }
  x.lineWidth = 4; for (const s of [0, 1]) { x.strokeRect(s * (512 + S) + 26, 28, 512 - S - 52, 712); x.lineWidth = 2; x.strokeRect(s * (512 + S) + 40, 42, 512 - S - 80, 684); x.lineWidth = 4 }
  x.fillStyle = '#cf9f55'; x.textAlign = 'center'; x.font = '600 62px "Iowan Old Style", Palatino, Georgia, serif'
  ;['on', 'keeping', 'a straight', 'face'].forEach((w, i) => x.fillText(w, 512 + S + (512 - S) / 2, 128 + i * 62))
  x.font = '600 34px "Iowan Old Style", Palatino, Georgia, serif'; x.fillText('volume two', 512 + S + (512 - S) / 2, 618)
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8
  return t
}
function bookGeometry() {
  const pos: number[] = [], uvs: number[] = [], idx: number[] = []
  const n = 16
  const y = (k: number) => 0.004 + 0.019 * (0.35 + 0.65 * (1 - Math.exp(-k * 8))) * (1 - 0.14 * k * k)
  for (const s of [-1, 1]) {
    const base = pos.length / 3
    for (let i = 0; i <= n; i++) for (const z of [-1, 1]) { const k = i / n; pos.push(s * k * PW, y(k), (z * PH) / 2); uvs.push(((s > 0 ? k : 1 - k) + (s > 0 ? 1 : 0)) * PAGE, z < 0 ? 1 : 0) }
    for (let i = 0; i < n; i++) { const a = base + i * 2; if (s > 0) idx.push(a, a + 1, a + 2, a + 2, a + 1, a + 3); else idx.push(a, a + 2, a + 1, a + 2, a + 3, a + 1) }
    const quad = (v: number[][], t: number) => { const b = pos.length / 3; for (const q of v) { pos.push(...q); uvs.push(t === 2 ? 1 - PAGE * 0.02 : (t + 0.02) * PAGE, 0.5) } idx.push(b, b + 1, b + 2, b, b + 2, b + 3) }
    const X = s * PW
    const e = [[X, 0.003, PH / 2], [X, 0.003, -PH / 2], [X, y(1), -PH / 2], [X, y(1), PH / 2]]
    quad(s > 0 ? e : [...e].reverse(), s > 0 ? 1 : 0)
    for (const z of [-1, 1]) for (let i = 0; i < n; i += 2) { const k0 = i / n, k1 = (i + 2) / n; const q = [[s * k0 * PW, 0.003, (z * PH) / 2], [s * k1 * PW, 0.003, (z * PH) / 2], [s * k1 * PW, y(k1), (z * PH) / 2], [s * k0 * PW, y(k0), (z * PH) / 2]]; quad(s * z > 0 ? q : [...q].reverse(), s > 0 ? 1 : 0) }
    const o = 0.006, c = [[0, 0.003, PH / 2 + o], [s * (PW + o), 0.003, PH / 2 + o], [s * (PW + o), 0.003, -PH / 2 - o], [0, 0.003, -PH / 2 - o]]
    quad(s > 0 ? c : [...c].reverse(), 2)
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2)); g.setIndex(idx); g.computeVertexNormals()
  return g
}
const N = 12
function strip() {
  const g = new THREE.BufferGeometry()
  const uvs: number[] = [], idx: number[] = []
  for (let i = 0; i <= N; i++) uvs.push(i / N, 1, i / N, 0)
  for (let i = 0; i < N; i++) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 2, a + 1, a + 3) }
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array((N + 1) * 6), 3)); g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array((N + 1) * 6), 3))
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2)); g.setIndex(idx)
  return g
}
function curlLeaf(g: THREE.BufferGeometry, angle: number, bend: number) {
  const P = g.attributes.position.array as Float32Array, Q = g.attributes.normal.array as Float32Array
  let x = 0, y = 0.021
  for (let i = 0; i <= N; i++) {
    const a = clamp(angle + bend * (0.55 - i / N) * 0.9, 0.0, Math.PI)
    for (let k = 0; k < 2; k++) { const o = (i * 2 + k) * 3; P[o] = x; P[o + 1] = y; P[o + 2] = (k ? 1 : -1) * PH / 2; Q[o] = -Math.sin(a); Q[o + 1] = Math.cos(a); Q[o + 2] = 0 }
    x += (Math.cos(a) * PW) / N; y += (Math.sin(a) * PW) / N
  }
  g.attributes.position.needsUpdate = true; g.attributes.normal.needsUpdate = true
}
const WORDS = 'the nose being the outlet of the brain it follows that whatsoever vapour is raised there by study or by sitting long in a close room must seek its way down and out and that a man who is hindered in it shall be heavy and out of temper until it be done for it is well known that a sneeze withheld returns to its place and sits there and that it will choose its own hour and not his and that no art can call it when it does not mean to come'
