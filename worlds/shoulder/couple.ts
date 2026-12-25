import * as THREE from 'three/webgpu'
import { hand } from '@core/hand'
import { clamp, damp, drift, smooth, spring3 } from '@core/feel'
import type { Stage } from '@core/stage'
import { hem, jumper } from './collar.ts'
import { EYE, EYES, GLASS, LOW, REST } from './dims.ts'
import { headOf } from './face.ts'
import { Figure, clip, garment, weave } from './figure.ts'
import { hair as makeHair } from './hair.ts'
import { hard } from './hard.ts'
import { sat } from './jeans.ts'
import { fluff, strip, wool } from './knit.ts'
import { THEM, YOU, type Joint } from './pose.ts'
import type { Rail } from './rail.ts'
import type { Them } from './them.ts'
import type { You } from './you.ts'

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z)
const at = (name: string) => `${import.meta.env.BASE_URL}worlds/shoulder/${name}.cloth`
const Q = (x: number, y: number, z: number, order: THREE.EulerOrder = 'ZXY') => new THREE.Quaternion().setFromEuler(new THREE.Euler(x, y, z, order))

/** Their body when they hold it up themselves. */
const UP: Partial<Record<Joint, [number, number, number]>> = {
  hips: [0.525, 0.56, -0.02], waist: [0.525, 0.725, 0.0], chest: [0.52, 0.895, -0.055], neck: [0.512, 1.045, -0.045],
  shoulderL: [0.355, 0.965, -0.08], elbowL: [0.375, 0.71, -0.13], shoulderR: [0.685, 0.965, -0.09], elbowR: [0.715, 0.71, -0.14],
}
/** How far from the joint the neck of your coat is cut. */
const NECK = 0.168
/** Turn of the sleeping head: tipped onto you, chin down, face a little towards your collar. */
const ASLEEP = Q(-0.5, 0.24, 0.6)

export async function couple(st: Stage, mark: (n: string) => void = () => {}) {
  const coarse = matchMedia('(pointer: coarse)').matches
  const { scene } = st
  // Four hands of one skin: the other three wear the first one's.
  const one = hand({ side: 'left', skin: 'brown', pose: { cup: 0.5, wrist: -4, thumb: { out: 30, drop: 22, roll: 38, mcp: 18, ip: 28 }, index: { mcp: 18, pip: 30, dip: 14, spread: 3 }, middle: { mcp: 24, pip: 36, dip: 17, spread: 0 }, ring: { mcp: 29, pip: 42, dip: 19, spread: -3 }, pinky: { mcp: 32, pip: 45, dip: 20, spread: -7 } } })
  const [youCoat0, themCoat, youLegs, themLegs, youShoes, themShoes, bagG, navy, tweed, denim, cord, canvas, theirs, mine, lap, own, ownL, wiper] = await Promise.all([
    garment(at('you-coat')), garment(at('them-coat')), garment(at('you-legs')), garment(at('them-legs')), garment(at('you-shoes')), garment(at('them-shoes')), garment(at('bag')),
    weave({ id: 'knitted_fleece', metres: 0.22, tint: [0.2, 0.265, 0.42], normal: 1.1, sheen: '#5b6f94', sheenAmount: 0.55, fuzz: 0.7, flat: 0.8 }),
    weave({ id: 'wool_boucle', metres: 0.29, tint: [0.98, 0.84, 0.66], normal: 1, sheen: '#8a7a62', sheenAmount: 0.35, fuzz: 0.4, turn: 0.02 }),
    weave({ id: 'denim_fabric_03', metres: 0.21, tint: [0.3, 0.33, 0.42], normal: 0.8, sheenAmount: 0.15, fuzz: 0.15, jeans: true }),
    weave({ id: 'ribbed_corduroy', metres: 0.28, tint: [0.42, 0.24, 0.14], normal: 1.3, sheen: '#8a5a3a', sheenAmount: 0.6, fuzz: 0.5, turn: Math.PI / 2 }),
    weave({ id: 'rough_linen', metres: 0.16, tint: [0.62, 0.5, 0.33], normal: 1.4, sheenAmount: 0.1, fuzz: 0.1, flat: 1 }),
    headOf('nila', { trim: true }), headOf('dev'),
    one,
    one.then((like) => hand({ side: 'right', skin: 'brown', pose: { cup: 0.2, wrist: 2, thumb: { out: 24, drop: 12, roll: 30, mcp: 8, ip: 10 }, index: { mcp: 3, pip: 13, dip: 7, spread: 3 }, middle: { mcp: 4, pip: 15, dip: 8, spread: 0 }, ring: { mcp: 6, pip: 17, dip: 9, spread: -3 }, pinky: { mcp: 8, pip: 18, dip: 9, spread: -8 } }, like })),
    one.then((like) => hand({ side: 'left', skin: 'brown', pose: { cup: 0.25, wrist: 2, index: { mcp: 6, pip: 20, dip: 10, spread: 3 }, middle: { mcp: 8, pip: 22, dip: 11, spread: 0 }, ring: { mcp: 11, pip: 24, dip: 12, spread: -2 }, pinky: { mcp: 14, pip: 25, dip: 12, spread: -6 }, thumb: { out: 20, drop: 14, roll: 32, mcp: 10, ip: 14 } }, like })),
    one.then((like) => hand({ side: 'right', skin: 'brown', pose: { cup: 0.35, wrist: -6, thumb: { out: 16, drop: 20, roll: 38, mcp: 16, ip: 24 }, index: { mcp: 30, pip: 42, dip: 20, spread: 2 }, middle: { mcp: 36, pip: 48, dip: 24, spread: 0 }, ring: { mcp: 41, pip: 52, dip: 26, spread: -2 }, pinky: { mcp: 44, pip: 54, dip: 28, spread: -5 } }, like })),
  ])
  mark('fetched')
  sat(youLegs, YOU); sat(themLegs, THEM, { deep: 1.2, seed: 40 })
  // The neck of your coat, cut round where the collar is sewn on.
  const nk = YOU.neck, front = (x: number, y: number, z: number) => z + 0.322 + smooth(Math.abs(x + 0.02), 0.045, 0.1) * 0.2 + smooth(y, 0.6, 0.66), youCoat = clip(youCoat0, (x, y, z) => Math.min(
    Math.hypot(x - nk[0], y - nk[1], z - nk[2]) - NECK,
    // and the front, falling open between the knees
    front(x, y, z)))
  const root = new THREE.Group()
  scene.add(root)
  const me = new Figure(root, YOU), her = new Figure(root, THEM)
  me.wear(youCoat, navy); her.wear(themCoat, tweed)
  me.wear(hem(youCoat, (x, y, z) => Math.abs(Math.hypot(x - nk[0], y - nk[1], z - nk[2]) - NECK) < 0.004), navy)
  // The front edge, and the cuffs, which came out of the simulation a little chewed.
  const cuff = (w: readonly number[], x: number, y: number, z: number) => Math.hypot(x - w[0], y - w[1], z - w[2]) < 0.1 && front(x, y, z) > 0.014
  me.wear(hem(youCoat, (x, y, z) => y < 0.72 && z < -0.2 && !cuff(YOU.wristL, x, y, z) && !cuff(YOU.wristR, x, y, z), 0.003, 6), navy)
  for (const w of [YOU.wristL, YOU.wristR]) me.wear(hem(youCoat, (x, y, z) => cuff(w, x, y, z), 0.0036, 14), navy)
  // Your lap is coat, also where the coat has crept up: whatever shows through a gap there is more of the same.
  const low: THREE.Object3D[] = [me.wear(clip(youLegs, (_x, _y, z) => -0.285 - z), denim), me.wear(clip(youLegs, (_x, _y, z) => z + 0.285), navy), her.wear(themLegs, cord)]
  const leather = hard('shoe', { color: [0.05, 0.03, 0.02], rough: 0.4, blotch: [60, 0.5], grain: [60, 60, 60, 0.15], sole: { color: [0.02, 0.018, 0.016], y: 0.026 } })
  const bag = her.wear(bagG, canvas)
  low.push(me.wear(youShoes, leather), her.wear(themShoes, leather), bag)

  // --- buttons and the other small facts of a coat
  const horn = hard('button', { color: '#1b120c', rough: 0.26 })
  const button = new THREE.LatheGeometry([V2(0, 0.0012), V2(0.0045, 0.0012), V2(0.0058, 0.0024), V2(0.0092, 0.0026), V2(0.0104, 0.0012), V2(0.01, 0), V2(0, 0)], 28)
  const dots: { m: THREE.Mesh; limb: THREE.Bone; p: THREE.Vector3; q: THREE.Quaternion }[] = []
  const sew = (f: Figure, g: THREE.BufferGeometry, limb: number, from: THREE.Vector3, dir: THREE.Vector3, scale = 1) => {
    const hit = nearest(g, from, dir)
    if (!hit) return
    const m = new THREE.Mesh(button, horn)
    m.castShadow = m.receiveShadow = true
    m.scale.setScalar(scale)
    const q = new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), hit.n)
    root.add(m)
    dots.push({ m, limb: f.limbs[limb], p: hit.p.addScaledVector(hit.n, 0.0004).sub(f.rest[(limb === 0 ? 'hips' : limb === 1 ? 'waist' : 'chest') as Joint]), q })
  }
  for (const y of [0.98, 0.9, 0.815, 0.735]) sew(me, youCoat, 1, V(-0.028, y, -0.4), V(0.0, 0, 1), 1.15)
  for (const y of [0.86, 0.78]) sew(her, themCoat, 1, V(0.42, y, -0.5), V(0.06, 0, 1), 1.1)

  // --- scarf: twice round, one end forgotten down the front
  const scarfM = wool([0.14, 0.02, 0.017], { fuzz: 0.3, deep: 0.5 })
  const neckRest = her.rest.neck.clone()
  const scarfRoot = new THREE.Group()
  root.add(scarfRoot)
  {
    const path: THREE.Vector3[] = []
    const turns = 1.85, n = 40
    for (let i = 0; i <= n; i++) {
      const k = i / n, a = -0.6 + k * Math.PI * 2 * turns
      const r = 0.092 + 0.012 * Math.sin(a * 2 + 1) + k * 0.014 - smooth(k, 0.9, 1) * 0.034   // the end is tucked in behind the rest
      path.push(V(Math.sin(a) * r * 1.03, -0.03 + 0.016 * Math.sin(k * Math.PI * 1.7) - 0.02 * Math.cos(a) + (k - 0.5) * 0.026, -Math.cos(a) * r * 0.97 + 0.008))
    }
    const g = strip({ path, out: (t, p) => V(p.x, 0.05 + 0.03 * Math.sin(t * 11), p.z), wide: (t) => 0.037 + 0.008 * Math.sin(t * 9), thick: (t) => 0.02 + 0.004 * Math.sin(t * 13 + 1), stitch: 0.005, seg: 320, round: 72, seed: 3, rolls: 0.0085 })
    const m = new THREE.Mesh(g, scarfM)
    m.castShadow = m.receiveShadow = true
    scarfRoot.add(m, fluff(g, [0.3, 0.06, 0.042], { count: coarse ? 4000 : 11000, length: 0.0075, seed: 4 }))
    const tail = strip({
      path: [V(0.03, -0.0, -0.098), V(0.035, -0.045, -0.118), V(0.04, -0.12, -0.128), V(0.05, -0.2, -0.13), V(0.055, -0.26, -0.15)],
      out: () => V(0.1, 0.1, -1), wide: (t) => 0.05 + 0.012 * t, thick: () => 0.012, stitch: 0.0056, seg: 130, round: 64, seed: 8,
    })
    const e = new THREE.Mesh(tail, scarfM)
    e.castShadow = e.receiveShadow = true
    scarfRoot.add(e, fluff(tail, [0.3, 0.06, 0.042], { count: coarse ? 1500 : 4000, length: 0.0075, seed: 6 }))
  }

  mark('sewn')
  // --- faces
  if (theirs.person.parts.hair) theirs.person.parts.hair.visible = false
  root.add(theirs.person.root, theirs.crown, mine.person.root, mine.crown)
  const hair = makeHair(st, theirs, { count: coarse ? 24000 : 44000, colour: [0.062, 0.031, 0.017], part: -0.016 })
  mark('hair')
  // You, as the window sees you: a hat pulled down, a collar up. Whoever you are.
  {
    const cap: THREE.Vector2[] = []
    for (let i = 0; i <= 26; i++) { const a = (i / 26) * 1.62; cap.push(V2(Math.sin(a) * 0.104, Math.cos(a) * 0.118 + 0.006)) }
    cap.push(V2(0.111, -0.004), V2(0.1135, 0.012), V2(0.112, 0.034), V2(0.1045, 0.046))
    const g = new THREE.LatheGeometry(cap, 72)
    const u = g.getAttribute('uv') as THREE.BufferAttribute
    for (let i = 0; i < u.count; i++) u.setXY(i, u.getY(i) * 26, u.getX(i) * 84)
    g.computeTangents()
    const hat = new THREE.Mesh(g, wool([0.05, 0.062, 0.055], { fuzz: 0.5 }))
    hat.scale.set(0.93, 1, 1.12)
    hat.position.set(0, 0.018, 0.012)
    hat.rotation.x = 0.16
    mine.crown.add(hat)
    if (mine.person.parts.hair) mine.person.parts.hair.visible = false
    for (const o of [mine.person.root, mine.crown]) o.traverse((x) => { x.layers.set(GLASS) })
  }
  // Your own collar, at the very bottom of what you can see.
  const collarM = wool([0.07, 0.08, 0.1], { fuzz: 0.6 })
  const collar = new THREE.Group()
  {
    // a loop of thick knitting, twice round, lying on the shoulders and lower in front
    const path = Array.from({ length: 64 }, (_, i) => { const a = (i / 63) * Math.PI * 2 * 1.8 + 0.5, r = 0.132 + 0.007 * Math.sin(a * 1.5 + 1) + (i / 63) * 0.006; return V(Math.sin(a) * r * 1.06, -Math.cos(a) * r * 0.46 + 0.006 * Math.sin(a * 2.5) + (i / 63) * 0.012, -Math.cos(a) * r) })
    const m = new THREE.Mesh(strip({ path, out: (_t, p) => V(p.x, 0.09, p.z), wide: (t) => 0.047 + 0.006 * Math.sin(t * 19), thick: (t) => 0.021 + 0.004 * Math.sin(t * 27 + 2), stitch: 0.005, seg: 300, round: 56, seed: 12 }), collarM)
    m.castShadow = m.receiveShadow = true
    collar.add(m, fluff(m.geometry, [0.085, 0.095, 0.12], { count: coarse ? 2000 : 6000, length: 0.006, seed: 7 }))
    // The jumper it belongs to, so that there is somebody in the coat. It starts inside the loop and ends far under the cloth.
    me.wear(jumper(youCoat0, nk, (a, r) => -0.036 - Math.cos(a) * r * 0.46), collarM)
    root.add(collar)
  }

  // --- hands
  for (const h of [lap, own, ownL, wiper]) h.mesh.geometry = cuffed(h.mesh.geometry, 0.045)
  root.add(lap.root, own.root, ownL.root, wiper.root)
  wiper.root.traverse((x) => { x.layers.set(EYES) })
  // Laps and hands lie under the window's sill. The reflection cannot see them, so it need not have shaders for them.
  for (const o of [...low, lap.root, own.root, ownL.root]) o.traverse((x) => { x.layers.set(LOW) })
  lap.life = 0.35; own.life = 0.5; ownL.life = 0.5
  const palmUp = Q(-0.22, 0.2, Math.PI * 0.92, 'YXZ'), onSleeve = Q(-0.1, 1.3, -0.1, 'YXZ')
  const flat = Q(-0.035, 0.1, -0.05, 'YXZ'), flatL = Q(0.01, -0.24, 0.05, 'YXZ'), flatR = Q(-0.06, 0.32, -0.1, 'YXZ')

  // what loose hair lands on
  const solids = { shoulder: { a: V(), b: V(), r: 0.082 }, chest: { a: V(), b: V(), r: 0.1 }, scarf: { a: V(), b: V(), r: 0.1 }, theirs: { a: V(), b: V(), r: 0.085 } }
  hair.solids.push(solids.shoulder, solids.chest, solids.scarf, solids.theirs)

  const v = V(), w = V(), q = new THREE.Quaternion(), q2 = new THREE.Quaternion(), qh = new THREE.Quaternion(), I = new THREE.Quaternion()
  const centre = V(), trail = spring3(V(), 2.2, 0.3), youTurn = new THREE.Quaternion(), wristT = V(), mouth = V(), lapWas = V()
  const upJ = {} as Record<Joint, THREE.Vector3>
  for (const k of Object.keys(THEM) as Joint[]) upJ[k] = V(...(UP[k] ?? (THEM[k] as [number, number, number])))
  const eul = new THREE.Euler()
  let blinkMe = 0
  const face = { turn: 1.68, twist: 0.7, eyes: V() }, back = new THREE.Matrix4(), bx = V(), by = V(), bz = V()
  const lapRest = V(0.3, 0.662, -0.39), sleeveAt = V(0.252, 0.75, -0.3)
  theirs.person.lookAt(null)

  return {
    root, me, her, hair, face, wiper, theirs, mine, lap, own, bag, head: centre, solids,
    /** World point near their mouth, for the breath. */
    mouth,
    /** Where you look when you look at them. Not where the head is just now: a camera that follows every nod is a camera. */
    eyes(to: THREE.Vector3) { to.set(0.442, 1.206, -0.075) },
    update(dt: number, t: number, y: You, s: Them, rail: Rail) {
      const S = y.shoulder, C = y.chest
      // ---------- you
      const breathe = y.air * 0.0035
      const mv = (k: Joint, a: number, b = a, c = a) => me.at[k].copy(me.rest[k]).add(v.set(C.x * a, C.y * b, C.z * c))
      mv('hips', 0.06, 0.1); mv('waist', 0.45, 0.4); mv('chest', 0.9); mv('neck', 1.05)
      mv('shoulderL', 1, 1); me.at.shoulderR.copy(me.rest.shoulderR).add(S)
      me.at.chest.z -= breathe * 1.4; me.at.waist.z -= breathe * 1.8
      mv('elbowL', 0.6, 0.5); mv('elbowR', 0.6, 0.5)
      mv('wristL', 0.1, 0.12); mv('wristR', 0.12, 0.14)
      me.update()
      own.place(v.copy(me.at.wristR).add(w.set(0, -0.003, -0.004)), flat, 0.05); own.elbow = me.at.elbowR; own.update(dt)
      ownL.place(v.copy(me.at.wristL).add(w.set(0, -0.004, -0.004)), flatL, 0.05); ownL.elbow = me.at.elbowL; ownL.update(dt)
      collar.position.copy(me.at.neck).add(v.set(0, -0.03, 0)); collar.quaternion.copy(me.chest)

      // your face, only for the glass
      eul.set(y.pitch * 0.72 + 0.12, y.yaw * 0.9, y.roll * 1.2 + 0.05 * s.lean * (s.state === 'asleep' ? 1 : 0.3), 'YXZ')
      youTurn.setFromEuler(eul)
      w.set(EYE.x + S.x * 0.92, EYE.y + 0.016 + S.y * 0.8, EYE.z + 0.075 + S.z * 0.9)
      mine.update(dt)
      mine.place(w, youTurn, me.chest)
      blinkMe = damp(blinkMe, Math.sin(t * 0.83) + Math.sin(t * 0.37 + 1) > 1.62 ? 1 : 0.12, 16, dt)
      mine.person.face({ blinkL: blinkMe, blinkR: blinkMe, smileL: 0.1 + 0.2 * s.lean, smileR: 0.12 + 0.26 * s.lean, browInnerUp: 0.14 * s.lean, squint: 0.12 * s.lean })

      // ---------- them: between holding themselves up and having given up
      const k = clamp(s.lean, -0.08, 1.05), kk = smooth(k, 0, 1) * 0.5 + k * 0.5
      const air = s.air * (0.6 + s.depth * 0.7)
      const sway = rail.pull * -0.016
      for (const j of ['waist', 'chest', 'neck', 'shoulderL', 'elbowL', 'shoulderR', 'elbowR', 'hips'] as Joint[]) {
        const part = j === 'hips' ? 0 : j === 'waist' ? 0.4 : j.startsWith('elbow') ? 0.55 : 1
        her.at[j].copy(upJ[j]).lerp(her.rest[j], kk)
        her.at[j].add(v.set(S.x * 0.6 * kk + sway * (1 - kk), S.y * 0.45 * kk, S.z * 0.5 * kk).multiplyScalar(part))
        her.at[j].y += rail.bounce * 0.5 * part
      }
      // To look round at somebody the shoulders go too, about the spine.
      const round = Math.max(0, s.glance) * face.twist, co = Math.cos(round), si = Math.sin(round), pivot = her.at.chest
      for (const j of ['shoulderL', 'elbowL', 'shoulderR', 'elbowR'] as Joint[]) {
        const o = her.at[j], x = o.x - pivot.x, z = o.z - pivot.z, part = j.startsWith('elbow') ? 0.4 : 1
        o.x += (pivot.x + x * co + z * si - o.x) * part; o.z += (pivot.z - x * si + z * co - o.z) * part
      }
      const sag = s.heavy * 0.012
      for (const j of ['chest', 'neck', 'shoulderL', 'shoulderR'] as Joint[]) { her.at[j].y += air * 0.0055 - sag; her.at[j].z -= air * 0.004 + sag * 0.6 }
      her.at.waist.z -= air * 0.005
      her.at.shoulderL.y += air * 0.002; her.at.shoulderR.y += air * 0.003 + s.shiver * Math.sin(t * 31) * 0.0009

      // --- the head. Sitting: on top of its own neck, hanging as far as sleep has let it. Resting: on you.
      eul.set(-s.nod * 1.25 - 0.02 - Math.max(0, -s.glance) * 0.16, s.glance * 0.72 + drift(t * 0.23, 31) * 0.03, 0.05 + k * 0.32, 'ZXY')
      q.setFromEuler(eul)
      if (s.glance > 0) { eul.y = s.glance * face.turn; q.setFromEuler(eul) }
      v.set(0, 0.142, -0.022).applyQuaternion(q)
      centre.copy(her.at.neck).add(v)
      const contact = smooth(k, 0.55, 1)
      // Resting place: slides down and forward a little as they give you the rest of their weight.
      w.copy(REST)
      w.x += (1 - s.settle) * 0.012 - s.heavy * 0.012 + s.nuzzle * -0.007
      w.y += (1 - s.settle) * 0.014 - s.heavy * 0.017 + s.lift + air * 0.0011 - s.nuzzle * 0.003
      w.z += (1 - s.settle) * 0.016 - s.heavy * 0.012
      trail.target.copy(S); trail.step(dt)
      w.addScaledVector(S, 0.55).addScaledVector(trail.value, 0.42)
      w.y += rail.shiver * 0.12
      // falling is an arc about the hips, not a slide
      const arc = Math.sin(clamp(k) * Math.PI) * 0.018 * contact
      centre.lerp(w, contact)
      centre.y += arc
      const roll = s.nuzzle * 0.1 + s.heavy * 0.09, tuck = s.heavy * 0.09 - s.lift * 3
      qh.copy(ASLEEP).multiply(q2.setFromEuler(eul.set(-tuck + air * 0.006, s.nuzzle * 0.12 + drift(t * 0.09, 33) * 0.02, roll + (S.x - trail.value.x) * 3, 'XYZ')))
      q.slerp(qh, contact)
      theirs.update(dt)
      theirs.place(centre, q, her.chest)
      const f = s.frown, rem = s.state === 'asleep' && s.depth > 0.5 ? Math.max(0, drift(t * 0.21, 51)) : 0
      const lid = clamp(s.lids)
      theirs.watch(face.eyes, s.look)
      theirs.person.face({
        // sorry, and not very sorry. First, because it sets the cheeks and lids too, and theirs have more to do.
        smile: s.smile, talk: s.talk, wide: s.look * 0.22,
        blinkL: clamp(lid - rem * 0.03 * Math.abs(Math.sin(t * 7))), blinkR: clamp(lid - rem * 0.03 * Math.abs(Math.sin(t * 7.3))),
        browDown: f * 0.75, browInnerUp: f * 0.35 + s.sorry * 0.1, mouthPress: f * 0.45, noseSneer: f * 0.16,
        jawOpen: s.state === 'asleep' ? 0.05 + s.depth * 0.09 + air * 0.02 - f * 0.05 : s.state === 'waking' && s.since > 0.9 && s.since < 1.7 ? 0.06 + 0.05 * Math.abs(Math.sin(s.since * 9)) : s.nod * 0.12,
      })
      // A cheek that is being lain on. Awake, the smile knows by itself what it does to cheeks and lids.
      if (contact > 0) theirs.person.face({ cheekSquint: contact * 0.35, squint: f * 0.4 })
      mouth.set(0, -0.075, -0.1).applyQuaternion(q).add(centre)

      // --- hands: one open in the lap, one that wipes a mouth
      wristT.copy(lapRest).add(v.set(S.x * 0.12, 0.0 + air * 0.0014, 0))
      const h = smooth(s.hand)
      if (h > 0) { v.copy(sleeveAt).add(w.set(S.x * 0.3, S.y * 0.2, 0)); wristT.lerp(v, h); wristT.y += Math.sin(h * Math.PI) * 0.03 }
      her.arm('L', wristT, v.set(0.5, -0.8, 0.5).lerp(w.set(0.15, -1, 0.35), kk))
      q2.copy(palmUp).slerp(onSleeve, smooth(h, 0.15, 0.85))
      lap.place(w.copy(her.at.wristL).add(v.set(0, 0, -0.004)), q2, 0.06)
      lap.elbow = her.at.elbowL
      if (h > 0.02) for (const [i, name] of (['index', 'middle', 'ring', 'pinky'] as const).entries()) lap.curl(name, 0.22 + smooth(h, 0.8, 1) * (0.16 - i * 0.015) + (y.rough > 0.1 ? 0.05 : 0))
      else {
        // cold closes it a little; deep sleep makes a finger answer something in a dream
        const dream = s.depth > 0.5 ? smooth(drift(t * 0.33, 91), 0.55, 0.8) * (0.5 + 0.5 * Math.sin(t * 13)) : 0
        lap.curl('index', s.shiver > 0.2 ? 0.35 * s.shiver : dream > 0.02 ? 0.12 + dream * 0.14 : null)
        lap.curl('middle', s.shiver > 0.2 ? 0.35 * s.shiver : dream > 0.02 ? 0.14 + dream * 0.09 : null)
        lap.curl('ring', s.shiver > 0.2 ? 0.35 * s.shiver : null); lap.curl('pinky', s.shiver > 0.2 ? 0.35 * s.shiver : null)
      }
      lap.update(dt)
      lapWas.copy(her.at.wristL)
      const wipe = smooth(s.wipe)
      wristT.set(...THEM.wristR)
      if (wipe > 0) {
        v.copy(mouth).add(w.set(0.098 + Math.sin(t * 7) * 0.018 * wipe, -0.034, -0.02).applyQuaternion(q))
        wristT.lerp(v, wipe)
        wristT.y += Math.sin(wipe * Math.PI) * 0.02
      }
      her.arm('R', wristT, v.set(0.7, -0.7, 0.2))
      her.update()
      // The back of the hand goes across the mouth, palm out, the fingers loosely shut.
      bz.set(0.95, -0.12, -0.12).applyQuaternion(q).normalize(); by.set(0.1, 0.1, 1).applyQuaternion(q); bx.crossVectors(by, bz).normalize(); by.crossVectors(bz, bx)
      q2.copy(flatR).slerp(qh.setFromRotationMatrix(back.makeBasis(bx, by, bz)), smooth(wipe, 0.1, 0.9))
      for (const [i, name] of (['index', 'middle', 'ring', 'pinky'] as const).entries()) wiper.curl(name, wipe > 0.02 ? 0.12 + wipe * (0.34 + i * 0.05) : null)
      wiper.place(w.copy(her.at.wristR).add(v.set(0, 0, -0.004)), q2, 0.06); wiper.elbow = her.at.elbowR; wiper.update(dt)

      // --- things that hang on them
      scarfRoot.position.copy(her.at.neck).add(v.set(0, 0.016 - s.heavy * 0.004, -0.006).applyQuaternion(her.chest))
      eul.set(-0.34 * kk, 0, 0.42 * kk); scarfRoot.quaternion.setFromEuler(eul)
      scarfRoot.scale.setScalar(1 + air * 0.006)
      for (const d of dots) { d.m.position.copy(d.p).applyQuaternion(d.limb.quaternion).add(d.limb.position); d.m.quaternion.copy(d.limb.quaternion).multiply(d.q) }

      solids.shoulder.a.copy(me.at.shoulderR); solids.shoulder.b.copy(me.at.elbowR)
      solids.chest.a.copy(me.at.chest); solids.chest.b.copy(me.at.neck)
      solids.scarf.a.copy(scarfRoot.position).add(v.set(0, -0.05, 0)); solids.scarf.b.copy(scarfRoot.position).add(v.set(0, -0.026, 0))
      solids.theirs.a.copy(her.at.shoulderR); solids.theirs.b.copy(her.at.chest)
      // breath out through the nose stirs whatever hangs in front of it
      hair.breath.set(0, -0.35, -1).applyQuaternion(q2.copy(theirs.crown.quaternion).invert().multiply(theirs.crown.quaternion)).multiplyScalar(s.air < 0.5 ? 0 : Math.sin(s.breathing * Math.PI * 2) * 0.35)
      hair.wind = damp(hair.wind, rail.doors * 0.9 + (rail.mix.tunnel > 0.1 && rail.mix.tunnel < 0.8 ? 0.5 : 0), 2, dt)
      hair.upright.value = 1 - contact
      // What it leaves behind takes a while to come, and longer to go.
      const slept = s.state === 'asleep' || s.state === 'waking' ? smooth(s.asleepFor, 6, 60) * 0.7 + 0.3 : 0
      hair.mess.value = s.state === 'awake' || s.state === 'nodding' ? damp(hair.mess.value, 0, 0.06, dt) : Math.max(hair.mess.value, slept)
      theirs.mark.value = hair.mess.value
      hair.update(dt, t)
      void neckRest; void I
    },
  }
}
/** The same hand without the forearm nobody can see, so that it never pokes through a sleeve. */
function cuffed(g: THREE.BufferGeometry, keep: number) {
  const o = new THREE.BufferGeometry(), p = g.getAttribute('position'), ix = g.index!, out: number[] = []
  for (const k of Object.keys(g.attributes)) o.setAttribute(k, g.attributes[k])
  o.morphAttributes = g.morphAttributes; o.morphTargetsRelative = g.morphTargetsRelative
  for (const s of g.groups.length ? g.groups : [{ start: 0, count: ix.count, materialIndex: 0 }]) {
    const from = out.length
    for (let i = s.start; i < s.start + s.count; i += 3) {
      const a = ix.getX(i), b = ix.getX(i + 1), c = ix.getX(i + 2)
      if (Math.min(p.getZ(a), p.getZ(b), p.getZ(c)) < keep) out.push(a, b, c)
    }
    if (out.length > from) o.addGroup(from, out.length - from, s.materialIndex)
  }
  o.setIndex(out)
  o.boundingBox = g.boundingBox; o.boundingSphere = g.boundingSphere
  return o
}
const V2 = (x: number, y: number) => new THREE.Vector2(x, y)

/** Where a thread pushed in from `from` first meets the cloth. */
function nearest(g: THREE.BufferGeometry, from: THREE.Vector3, dir: THREE.Vector3) {
  const ray = new THREE.Ray(from, dir.clone().normalize()), p = g.getAttribute('position'), ix = g.index!
  const a = V(), b = V(), c = V(), hit = V(), n = V()
  let best = 9, out: { p: THREE.Vector3; n: THREE.Vector3 } | null = null
  const o = ray.origin, d0 = ray.direction, P = p.array, I = ix.array
  for (let i = 0; i < ix.count; i += 3) {
    // Nothing further than a thumb from the line can be hit: no triangle of cloth is that big.
    const k = I[i] * 3, x = P[k] - o.x, y = P[k + 1] - o.y, z = P[k + 2] - o.z, along = x * d0.x + y * d0.y + z * d0.z
    if (x * x + y * y + z * z - along * along > 0.0025) continue
    a.fromBufferAttribute(p, ix.getX(i)); b.fromBufferAttribute(p, ix.getX(i + 1)); c.fromBufferAttribute(p, ix.getX(i + 2))
    if (!ray.intersectTriangle(a, b, c, false, hit)) continue
    const d = hit.distanceTo(from)
    if (d < best) { best = d; n.crossVectors(b.sub(a), c.sub(a)).normalize(); if (n.dot(dir) > 0) n.negate(); out = { p: hit.clone(), n: n.clone() } }
  }
  return out
}
