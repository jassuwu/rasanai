// Two hands and what they know how to do: take a match from the box, strike it, bring it to the wick, carry the
// plate, and stand between the flame and the wind.
import * as THREE from 'three/webgpu'
import { hand, type Hand } from '@core/hand'
import { clamp, damp, smooth, spring3 } from '@core/feel'
import type { Pointer } from '@core/pointer'
import type { Stage } from '@core/stage'
import { BOX, STICK, WICK, type Candle } from './candle.ts'
import type { Flame } from './flame.ts'
import type { Sound } from './sound.ts'

export type Doing = 'nothing' | 'striking' | 'burning' | 'shaking' | 'taking' | 'putting'

export interface Hands {
  readonly doing: Doing
  readonly holding: boolean
  /** 0..1 how well the free hand covers the flame. */
  readonly shield: number
  readonly left: Hand; readonly right: Hand
  /** Where the plate stands when nobody holds it. */
  spot: THREE.Vector3
  strike(): void
  /** Leans on the body being near: the hand goes to the rim, lifts it, slides under. `now` skips all that. */
  take(now?: boolean): void
  /** False when there is nothing in a hand to put down yet. */
  put(at: THREE.Vector3): boolean
  /** One tap does the whole of the next thing, for those who would rather not. */
  help(): void
  drop(): void
  /** Be where the body is, at once. */
  here(): void
  step(dt: number, time: number): void
}

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z)
const Q = () => new THREE.Quaternion()
const UP = V(0, 1, 0)

export async function hands(st: Stage, p: Pointer, c: Candle, wick: Flame, fire: Flame, sound: () => Sound | null, o: { lit(): void; tried(): void; heading(): number; stooped(): number }): Promise<Hands> {
  const [left, right] = await Promise.all([hand({ side: 'left', skin: 'brown', sleeve: 'none' }), hand({ side: 'right', skin: 'brown', sleeve: 'none' })])
  left.elbow = V(); right.elbow = V()
  st.scene.add(left.root, right.root, c.plate, c.box, c.match)

  let doing: Doing = 'nothing', clock = 0
  // the plate on its way up or down: hand to the rim, off the table, and the same backwards
  let move: 'none' | 'take' | 'lift' | 'draw' | 'lower' = 'none', since = 0, under = 1, showP = 0, tip = 0, bent = 0
  let holding = false, carried = 0, shield = 0
  let boxOut = 0, boxWant = 0, heat = 0, tried = 0, contact = false, ember = 0
  let auto = 0, char = 0, warm = 0, showR = 0, showL = 0
  const rim = V(), X2 = V(), rest = V()
  const plate = spring3(V(), 3.2, 0.12), was = V(), plateV = V()
  const spot = V()
  const cam = st.camera
  const f = V(), r = V(), u = V(), W = V(), T = V(), A = V(), B = V(), box = V(), N = V(), X = V(), grip = V(), dir = V(), off = V(), last = V(), aim = V()
  const qa = Q(), qb = Q(), qc = Q(), m4 = new THREE.Matrix4(), e = new THREE.Euler()
  const ray = new THREE.Ray(), plane = new THREE.Plane()
  const tail = V(), fx = V(), fy = V(), fz = V()
  let poseR = ''
  const setR = (n: string, q: Parameters<Hand['pose']>[0], s = 0.3) => { if (poseR !== n) { poseR = n; right.pose(q, s) } }

  /** Fingers along `fore`, back of the hand towards `back`. */
  const facing = (out: THREE.Quaternion, fore: THREE.Vector3, back: THREE.Vector3) => {
    const z = fz.copy(fore).negate().normalize(), y = fy.copy(back).addScaledVector(z, -back.dot(z)).normalize()
    const x = fx.crossVectors(y, z)
    return out.setFromRotationMatrix(m4.makeBasis(x, y, z))
  }
  const between = (h: Hand, k: number, out: THREE.Vector3) => { h.tip('thumb', out); h.tip('index', A); return out.lerp(A, k) }
  const fore = V(), back = V()

  const api: Hands = {
    get doing() { return doing !== 'nothing' ? doing : move === 'lower' ? 'putting' : move !== 'none' ? 'taking' : 'nothing' }, get holding() { return holding }, get shield() { return shield },
    left, right, spot,
    strike() {
      if (doing !== 'nothing' || holding) return
      doing = 'striking'; clock = 0; heat = 0; tried = 0; auto = 0; char = 0; warm = 0; boxWant = 1
      c.char.value = 0; c.match.visible = true
      left.pose('pinch', 0.3); setR('match', 'holdMatch')
      sound()?.boxRattle(spot)
    },
    take(now = false) {
      if (doing !== 'nothing' || holding) return
      holding = true; since = 0; left.pose({ ...PLATE }, 0.2)
      if (now) { move = 'none'; under = showP = 1; jump = true } else { move = 'take'; under = 0 }
    },
    put(at) { if (!holding || move !== 'none') return false; spot.copy(at); move = 'lower'; since = 0; return true },
    help() { if (doing === 'striking' && clock > 0.7) auto = auto || 0.001; if (doing === 'burning') auto = auto || 0.001 },
    here() { if (holding) jump = true },
    drop() { if (doing === 'striking') end() },
    step,
  }
  let jump = false, gripped = false
  const slip = V()
  function end() {
    boxWant = 0; clock = 0; auto = 0
    doing = 'shaking'
  }

  function step(dt: number, time: number) {
    clock += dt
    // seen once behind the title, so that nothing has to be compiled with a match in the hand
    if (doing === 'nothing') c.match.visible = st.frame < 12
    cam.updateMatrixWorld()
    f.set(0, 0, -1).applyQuaternion(cam.quaternion); r.set(1, 0, 0).applyQuaternion(cam.quaternion); u.set(0, 1, 0).applyQuaternion(cam.quaternion)
    const wide = Math.min(1, cam.aspect / 1.2)

    // --- the plate: on something, or in front of the chest and only half following the eyes
    const a = o.heading() * 1
    const mouse = clamp(-p.at.x * 0.7 * (p.type === 'mouse' ? 1 : 0), -0.7, 0.7) * 0.75
    fore.set(-Math.sin(a + mouse), 0, -Math.cos(a + mouse))
    B.crossVectors(fore, UP)
    T.copy(cam.position).addScaledVector(fore, 0.45).addScaledVector(B, -0.1 * wide).addScaledVector(UP, -0.185 + clamp(f.y, -0.7, 0.2) * 0.12)
    since += dt
    carried = damp(carried, holding && move !== 'take' && move !== 'lower' ? 1 : 0, 5, dt)
    // which way the arm comes in over the table
    rim.subVectors(plate.value, cam.position).setY(0).normalize()
    if (move === 'take') {
      plate.hz = 3.4; plate.target.copy(spot)
      if ((since > 0.2 && cam.position.distanceTo(spot) < 1.0 && left.root.position.distanceTo(rest) < 0.05) || since > 0.8) { move = 'lift'; since = 0; sound()?.plateUp(spot) }
    } else if (move === 'lift') {
      plate.hz = 1.8; plate.target.copy(spot).addScaledVector(UP, 0.085)
      if (since > 0.24) { move = 'draw'; since = 0 }
    } else if (move === 'draw') {
      // in towards the chest first, and only then does the body go back up with it
      plate.hz = 2.6; plate.target.copy(T)
      if (plate.value.distanceTo(T) < 0.13 || since > 0.6) move = 'none'
    } else if (move === 'lower') {
      // over its place first, then down
      A.copy(spot).sub(plate.value); const wide = Math.hypot(A.x, A.z)
      // it goes down with the body, not ahead of it
      plate.hz = 2.4; plate.target.copy(T).lerp(X2.copy(spot).addScaledVector(UP, wide > 0.03 && since < 1.8 ? 0.06 : -0.012), smooth(since, 0.05, 0.5))
    } else if (holding) { plate.hz = 2.6; plate.target.copy(T) } else plate.target.copy(spot)
    if (jump) { jump = false; plate.set(plate.target) }
    was.copy(plate.value)
    plate.step(dt)
    if (move === 'lower' && plate.value.y < spot.y + 0.0015) { move = 'none'; holding = false; sound()?.plateDown(spot); plate.set(spot) }
    if (!holding || move === 'take') plate.set(spot)
    // the palm is under it by the time it is a hand's breadth up, and out again before it lands
    const height = plate.value.y - spot.y, over = Math.hypot(plate.value.x - spot.x, plate.value.z - spot.z)
    under = move === 'take' || !holding ? 0 : move === 'none' || move === 'draw' ? damp(under, 1, 14, dt) : Math.max(smooth(height, 0.026, 0.062), smooth(over, 0.03, 0.14))
    tip = damp(tip, move === 'lift' || (move === 'lower' && under < 0.9) ? 0.07 * (1 - under * 0.6) : 0, 12, dt)
    plateV.copy(plate.value).sub(was).divideScalar(Math.max(dt, 1e-4))
    c.plate.position.copy(plate.value)
    // a level hand is never quite level
    e.set(clamp(-plateV.z * 0.05, -0.05, 0.05) + 0.012 * carried * Math.sin(time * 1.3), a * carried, clamp(plateV.x * 0.05, -0.05, 0.05) + 0.01 * carried * Math.sin(time * 1.7 + 1), 'YXZ')
    c.plate.quaternion.setFromEuler(e)
    // lifted by the near side, so the near side is up first
    if (tip > 0.001) c.plate.quaternion.premultiply(qb.setFromAxisAngle(B.crossVectors(rim, UP), -tip))
    c.plate.updateMatrixWorld()

    // --- the working place in front of the face
    W.copy(cam.position).addScaledVector(f, 0.36).addScaledVector(u, -0.035)
    box.copy(W).addScaledVector(r, -0.012 * wide)
    N.copy(u).multiplyScalar(0.92).addScaledVector(f, -0.38).normalize() // striker faces up and back at us
    X.copy(r).multiplyScalar(0.96).addScaledVector(f, 0.28)
    X.addScaledVector(N, -X.dot(N)).normalize()
    boxOut = damp(boxOut, boxWant, boxWant ? 5 : 4.2, dt)

    // --- left hand
    const newL = !left.root.visible, newR = !right.root.visible
    bent = damp(bent, move === 'none' && holding ? smooth(o.stooped(), 0.15, 0.6) : 1, move === 'none' ? 6 : 12, dt)
    showP = damp(showP, holding ? 1 : 0, 9, dt)
    const busyP = holding || showP > 0.03, busyL = boxOut > 0.02 || busyP
    showL = damp(showL, boxWant || holding ? 1 : 0, 6, dt)
    left.elbow!.copy(cam.position).addScaledVector(r, -0.26).addScaledVector(UP, -0.5).addScaledVector(f, 0.02)
    if (busyP && (holding || showP > boxOut)) {
      // over the table the forearm stays above the wood
      // over the low stool outside it stays at the side, or the picture shows where the arm stops
      if (spot.z < -2.5) left.elbow!.addScaledVector(UP, -0.1 * bent).addScaledVector(f, -0.42 * bent)
      else left.elbow!.addScaledVector(UP, 0.05 * bent).addScaledVector(r, 0.2 * bent).addScaledVector(f, -0.2 * bent)
      // palm up under the plate, thumb over the rim; or on the table with the fingertips just under the edge
      dir.copy(rim).applyAxisAngle(UP, -0.32)
      fore.set(-Math.sin(a - 0.5), 0, -Math.cos(a - 0.5)).multiplyScalar(under).addScaledVector(dir, 1 - under).addScaledVector(UP, -0.04 * (1 - under)).normalize()
      facing(qa, fore, back.set(0, -1, 0))
      const away = 1 - smooth(showP)
      A.copy(plate.value).addScaledVector(fore, -0.095 - 0.152 * (1 - under)).addScaledVector(UP, -0.036)
      // never through the wood
      if (under < 1) A.y = Math.max(A.y, spot.y + 0.015 - 0.4 * under)
      A.addScaledVector(UP, away * (-0.32 * under + 0.05 * (1 - under))).addScaledVector(r, -0.12 * away).addScaledVector(rim, -0.45 * away * (1 - under))
      rest.copy(A)
      // an arm is as long as it is: the hand waits for the body
      X2.copy(cam.position).addScaledVector(r, -0.16).addScaledVector(UP, -0.22); A.sub(X2).clampLength(0, 0.56).add(X2)
      // it holds the plate, so it is where the plate is, not a spring's length behind it
      if (!gripped) { gripped = true; if (newL) slip.set(0, 0, 0); else slip.copy(left.root.position).sub(A) }
      slip.multiplyScalar(Math.exp(-9 * dt))
      left.release()
      left.root.position.copy(A).add(slip); left.root.quaternion.slerp(qa, newL ? 1 : 1 - Math.exp(-22 * dt))
    } else if (busyL) {
      fore.copy(f).multiplyScalar(0.72).addScaledVector(r, 0.62).addScaledVector(u, 0.24).normalize()
      facing(qa, fore, back.copy(r).multiplyScalar(-0.55).addScaledVector(u, 0.5).addScaledVector(f, -0.5))
      // the hand goes wherever its finger and thumb have to be
      between(left, 0.5, grip); off.copy(grip).sub(left.root.position)
      A.copy(box).addScaledVector(N, -0.004).addScaledVector(X, -0.017)
      B.setFromMatrixPosition(c.plate.matrixWorld).add(c.boxHome)
      A.lerp(B, 1 - smooth(boxOut, 0.15, 0.95)).sub(off)
      gripped = false
      raise(left, -1)
      const away = smooth(1 - showL) * smooth(1 - boxOut, 0.6, 1)
      home(A, away, -0.2, 0.05)
      left.place(A, qa, 0.03)
    }
    left.root.visible = busyL || st.frame < 12
    if (!busyL) gripped = false

    // --- the box: at home on the plate, or between finger and thumb
    c.plate.localToWorld(B.copy(c.boxHome))
    qb.copy(c.plate.quaternion).multiply(qc.setFromEuler(e.set(0, 0.55, 0)))
    if (boxOut > 0.02) {
      const k = smooth(boxOut, 0.15, 0.95)
      A.crossVectors(X, N).negate() // box: X along, Z out of the striker, Y the label
      m4.makeBasis(X, A.crossVectors(N, X), N)
      qa.setFromRotationMatrix(m4)
      c.box.quaternion.copy(qb).slerp(qa, k)
      between(left, 0.5, grip)
      c.box.position.copy(B).lerp(A.copy(grip).addScaledVector(X, 0.017).addScaledVector(N, 0.004), k)
    } else { c.box.position.copy(B); c.box.quaternion.copy(qb) }

    // --- right hand
    const cover = holding && move === 'none' && p.down && p.held > (p.type === 'mouse' ? 0.05 : 0.3) && wick.level > 0
    shield = damp(shield, cover ? 1 : 0, cover ? 6 : 4, dt)
    right.elbow!.copy(cam.position).addScaledVector(r, 0.28).addScaledVector(UP, -0.5).addScaledVector(f, -0.02)
    const busyR = doing !== 'nothing'
    showR = damp(showR, busyR ? 1 : 0, 5, dt)
    if (busyR) { raise(right, 1); match(dt, time, wide) }
    else if (shield > 0.01) {
      setR('shield', SHIELD)
      fore.copy(UP).multiplyScalar(0.72).addScaledVector(f, 0.66).addScaledVector(r, -0.2).normalize()
      facing(qa, fore, back.copy(r).addScaledVector(f, 0.25))
      A.copy(wick.heart).addScaledVector(r, 0.05 + 0.2 * (1 - shield)).addScaledVector(f, 0.012 - 0.06 * (1 - shield)).addScaledVector(UP, 0.004 - 0.28 * (1 - shield)).addScaledVector(fore, -0.088)
      right.place(A, qa, 0.035)
    }
    right.root.visible = busyR || shield > 0.01 || showR > 0.02 || st.frame < 12
    if (!busyR && shield <= 0.01 && right.root.visible && st.frame >= 12) { A.copy(right.root.position).addScaledVector(u, -dt * 0.9).addScaledVector(r, dt * 0.9).addScaledVector(f, -dt * 1.1); right.place(A, right.root.quaternion, 0.02) }

    if (left.root.visible) { if (newL) left.snap(); left.update(dt) }
    if (right.root.visible) { if (newR) right.snap(); right.update(dt) }
  }

  /**
   * Hands held up to the face have their elbows out at the sides, or the wrists bend like a swan's neck. Only that near:
   * further off the cut end of the arm would come into view.
   */
  function raise(h: Hand, side: number) {
    const k = smooth(0.5 - h.root.position.distanceTo(cam.position), 0, 0.16)
    if (k > 0) h.elbow!.lerp(X2.copy(cam.position).addScaledVector(r, 0.3 * side).addScaledVector(u, -0.32).addScaledVector(f, -0.12), k)
  }

  /** Hands come and go over the wood, from the body, never up through the table. */
  function home(v: THREE.Vector3, k: number, side: number, up: number) {
    if (k > 0) v.addScaledVector(X2.set(f.x, 0, f.z).normalize(), -0.46 * k).addScaledVector(UP, up * k).addScaledVector(r, side * k)
  }

  /** The working hand while there is a match in it. */
  function match(dt: number, time: number, wide: number) {
    const s = sound()
    const burning = doing === 'burning'
    c.plate.localToWorld(tail.copy(WICK))
    // where the head of the match is wanted: under the pointer, on a sheet through the box or through the wick
    const anchor = burning || doing === 'shaking' ? tail : box
    plane.setFromNormalAndCoplanarPoint(A.copy(f).negate(), anchor)
    ray.origin.copy(cam.position)
    ray.direction.set(p.at.x, p.at.y, 0.5).unproject(cam).sub(cam.position).normalize()
    if (!ray.intersectPlane(plane, T)) T.copy(anchor)
    if (doing === 'striking') {
      if (auto > 0) {
        // the scripted flick: in, along, off the end
        auto += dt
        const k = auto < 0.22 ? smooth(auto, 0, 0.22) * 0.0 : (auto - 0.22) / 0.13
        T.copy(box).addScaledVector(N, BOX.d / 2 + 0.001).addScaledVector(X, -0.036 + 0.085 * clamp(k, 0, 1.3))
        if (auto > 0.62) auto = 0
      }
      const nose = smooth(boxOut, 0.5, 1)
      A.copy(box).addScaledVector(r, 0.09).addScaledVector(u, -0.03)
      if (nose < 1) T.lerp(A, 1 - nose)
      // it cannot go through the box
      off.copy(T).sub(box)
      const along = off.dot(X), out = off.dot(N), side = Math.abs(along) < BOX.w / 2 + 0.008
      const top = BOX.d / 2 + 0.0016
      const touching = side && out < top + 0.006 && out > -0.045 && nose > 0.95
      if (touching) T.addScaledVector(N, top - out)
      const speed = Math.abs(along - lastAlong) / Math.max(dt, 1e-4)
      lastAlong = along
      if (touching && clock > 0.5) {
        const v = clamp((speed - 0.03) / 0.55)
        s?.scrape.set(v, 0.9)
        ember = Math.max(ember, v * 0.5)
        if (!contact) { contact = true; tried++ }
        heat += Math.max(0, speed - 0.16) * dt * (auto > 0 ? 26 : 15)
        if (heat > 0.8 + 0.5 * Math.sin(tried * 2.4 + 1) ** 2) ignite()
      } else {
        s?.scrape.set(0, 0)
        if (contact) { contact = false; if (doing === 'striking') o.tried() }
        heat = Math.max(0, heat - dt * 0.7)
      }
      if (clock > 26) end()
    } else if (doing === 'burning') {
      char = Math.min(1, clock / 9.5)
      if (auto > 0) { auto += dt; aim.copy(tail).addScaledVector(UP, -0.004); T.copy(last).lerp(aim, smooth(auto, 0, 0.7)) }
      else {
        // near enough is near enough
        const d = T.distanceTo(tail)
        if (d < 0.055) T.lerp(A.copy(tail).addScaledVector(UP, -0.004), smooth(1 - d / 0.055, 0, 0.7) * 0.85)
      }
      T.y = Math.max(T.y, plate.value.y + 0.03)
      // the arm is only so long: further up it goes less and less
      if (T.y > tail.y + 0.03) T.y = tail.y + 0.03 + (T.y - tail.y - 0.03) * 0.2
      const reach = fire.heart.distanceTo(tail)
      if (reach < 0.024 && wick.level < 0.1 && clock > 0.75) { warm += dt * 2.2; if (warm > 1) { wick.light(0.22); s?.catches(tail); o.lit(); end() } } else warm = Math.max(0, warm - dt)
      if (char > 0.86) end()
    } else {
      // out with two flicks of the wrist, then the dead stick goes on the plate
      T.copy(tail).addScaledVector(r, 0.1).addScaledVector(f, -0.12)
      if (clock > 0.18 && clock < 0.7) T.addScaledVector(u, 0.03 * Math.sin((clock - 0.18) * 24)).addScaledVector(r, 0.02 * Math.sin((clock - 0.18) * 24))
      if (clock > 0.42 && fire.level > 0) fire.out()
      if (clock > 0.8) { c.plate.localToWorld(A.set(0.03, 0.03, 0.02)); T.lerp(A, smooth(clock, 0.8, 1.25)) }
      if (clock > 1.35) { if (c.char.value > 0) c.spend(); c.match.visible = false; doing = 'nothing' }
    }
    if (doing !== 'burning' || auto === 0) last.copy(T)

    // the hand hangs off the match, not the other way round
    fore.copy(f).multiplyScalar(0.7).addScaledVector(r, -0.62).addScaledVector(u, 0.1).normalize()
    facing(qa, fore, back.copy(r).multiplyScalar(0.62).addScaledVector(u, 0.68).addScaledVector(f, -0.1))
    dir.set(-0.12, 0.1, -1).normalize().applyQuaternion(right.root.quaternion)
    between(right, 0.55, grip)
    off.copy(grip).addScaledVector(dir, STICK * (0.82 - (burning ? 0.72 * char : 0))).sub(right.root.position)
    A.copy(T).sub(off)
    home(A, 1 - showR, 0.12, -0.24)
    right.place(A, qa, doing === 'striking' && auto > 0 ? 0.004 : 0.018)
    c.match.position.copy(grip).addScaledVector(dir, -STICK * 0.18)
    c.match.quaternion.setFromUnitVectors(UP, dir)
    c.char.value = Math.max(c.char.value, char)
    ember = damp(ember, doing === 'shaking' && clock > 0.42 && c.char.value > 0 ? 0.6 * Math.exp(-(clock - 0.42) * 3) : 0, 8, dt)
    c.matchEmber.value = ember
    void wide; void time
  }
  let lastAlong = 0
  function ignite() {
    const s = sound()
    s?.scrape.set(0, 0); s?.flare(c.match.position)
    fire.light(0.35)
    doing = 'burning'; clock = 0; heat = 0; auto = 0; contact = false; boxWant = 0
    char = 0.02; warm = 0
  }
  void aim
  return api
}

const f4 = (mcp: number, pip: number, dip: number, spread = 0) => ({ mcp, pip, dip, spread })
/** Fingers fanned out under a plate, thumb along its rim. */
const PLATE = { thumb: { out: 46, drop: -6, roll: 22, mcp: 18, ip: 22 }, index: f4(3, 7, 4, 9), middle: f4(2, 6, 3, 1), ring: f4(3, 7, 4, -8), pinky: f4(6, 9, 5, -16), cup: 0.2, wrist: -8 }
const SHIELD = { thumb: { out: 24, drop: 26, roll: 44, mcp: 10, ip: 10 }, index: f4(20, 22, 12, 0), middle: f4(22, 24, 13, 0), ring: f4(25, 26, 14, 0), pinky: f4(29, 28, 15, 1), cup: 0.7, wrist: -6 }
