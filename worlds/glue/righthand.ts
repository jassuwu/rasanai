// The hand that does things. It keeps one job at a time: hover, pinch, press, or hold the bottle.
import * as THREE from 'three/webgpu'
import type { Hand, HandPose } from '@core/hand'
import { damp, smooth } from '@core/feel'

const READY: HandPose = { thumb: { out: 36, drop: 38, roll: 60, mcp: 8, ip: 10 }, index: { mcp: 40, pip: 36, dip: 14, spread: 1 }, middle: { mcp: 44, pip: 48, dip: 22, spread: -2 }, ring: { mcp: 48, pip: 54, dip: 26, spread: -5 }, pinky: { mcp: 46, pip: 52, dip: 26, spread: -9 }, cup: 0.4, wrist: 10 }
const PINCH: HandPose = { thumb: { out: 24, drop: 43, roll: 80, mcp: 12, ip: 25 }, index: { mcp: 50, pip: 45, dip: 35, spread: -5 }, middle: { mcp: 70, pip: 78, dip: 36, spread: -2 }, ring: { mcp: 76, pip: 86, dip: 40, spread: -4 }, pinky: { mcp: 78, pip: 86, dip: 40, spread: -7 }, cup: 0.5, wrist: 14 }
/** The same pinch with the other fingers out of the way behind. */
const SHOW: HandPose = { ...PINCH, middle: { mcp: 28, pip: 28, dip: 14, spread: -1 }, ring: { mcp: 22, pip: 26, dip: 13, spread: -5 }, pinky: { mcp: 14, pip: 24, dip: 12, spread: -12 } }
/** How the pulling hand reaches in: as far round to the far side as it goes, how steeply it comes down there, and its roll. */
export const REACH = { far: -0.65, near: 2.15, low: 0.24, high: 0.5, roll: 0.3, turn: 0.62, over: 0.5 }

// Held up to a window from the right: the thumb on your side of the film, the finger behind it, the back of the hand to the garden.
const UPWARD = new THREE.Vector3(-0.85, 0.35, -0.4).normalize(), BACK = new THREE.Vector3(0.5, 0.2, -0.8).normalize()

export type RightHand = ReturnType<typeof makeRightHand>
export function makeRightHand(h: Hand) {
  // Where thumb and finger meet, in the hand's own space.
  const meet = new THREE.Vector3(), a = new THREE.Vector3(), b = new THREE.Vector3()
  const pinchLocal = new THREE.Vector3(), readyLocal = new THREE.Vector3()
  const measure = (pose: HandPose, out: THREE.Vector3) => {
    h.root.position.set(0, 0, 0); h.root.quaternion.identity(); h.root.updateMatrixWorld(true)
    h.pose(pose, 0); h.snap()
    h.tip('thumb', a); h.tip('index', b)
    out.copy(a).lerp(b, 0.5)
  }
  const life = h.life
  h.life = 0
  measure(READY, readyLocal); measure(PINCH, pinchLocal)
  h.pose(READY, 0); h.snap()
  h.life = life
  h.elbow = new THREE.Vector3(0.36, 0.08, 0.3)

  const at = new THREE.Vector3(0.34, 0.09, 0.3), vel = new THREE.Vector3(), want = new THREE.Vector3(0.34, 0.09, 0.3)
  const Q = new THREE.Quaternion(), goal = new THREE.Quaternion(), m = new THREE.Matrix4()
  const f = new THREE.Vector3(), up = new THREE.Vector3(), x = new THREE.Vector3(), z = new THREE.Vector3(), lead = new THREE.Vector3(), tug = new THREE.Vector3(), arm = new THREE.Vector3()
  let mode: 'ready' | 'pinch' | 'free' = 'ready', closed = 0, turn = 0, turnTo = 0, held = 0, heldTo = 0, fresh = true, shows = false
  const swing = { x: 0, y: 0, vx: 0, vy: 0 }

  // It comes in low and rolls thumb-up as it pulls, so you look into the pinch and not at a wrist.
  const aim = () => {
    // The hand goes ahead of what it pulls, so the line that is letting go stays in sight behind it. A right arm can lie
    // anywhere from over the far side, elbow up, round to straight down, and takes the nearer end of that for the rest.
    const to = Math.atan2(tug.z, tug.x), side = to > 2.6 || to < -2.3 ? REACH.near : Math.min(REACH.near, Math.max(REACH.far, to))
    const lie = 0.85 + (side - 0.85) * Math.min(1, Math.hypot(tug.x, tug.z)), over = smooth(lie, 0.2, -0.9)
    arm.set(Math.cos(lie) * 0.95, REACH.low - turn * 0.17 * (1 - over) + (REACH.high - REACH.low) * over, Math.sin(lie) * 0.95)
    f.copy(arm).negate().normalize()
    if (held > 0) f.lerp(UPWARD, held).normalize()
    up.set(0, 1, 0).lerp(BACK, held); up.addScaledVector(f, -up.dot(f)).normalize()
    z.copy(f).negate(); x.crossVectors(up, z)
    // Edge on when it reaches across, so that it hides as little as a hand can.
    const roll = (REACH.roll + turn * REACH.turn + Math.max(0, lie - 1.2) * 0.55 + over * REACH.over) * (1 - held)
    up.multiplyScalar(Math.cos(roll)).addScaledVector(x, Math.sin(roll)); x.crossVectors(up, z)
    m.makeBasis(x, up, z); goal.setFromRotationMatrix(m)
  }
  return {
    hand: h, at,
    /** Loose, near something it could take. */
    hover(p: THREE.Vector3, way?: THREE.Vector3) { if (mode !== 'ready') { mode = 'ready'; shows = false; h.pose(READY, 0.22) } want.copy(p); turnTo = 0.25; heldTo = 0; if (way) tug.lerp(a.copy(way).multiplyScalar(0.45), 0.12); else tug.multiplyScalar(0.94) },
    /** Closed on this point exactly; the film's own numbers move it, so nothing is smoothed again. `turned` rolls it thumb-up. */
    pinch(p: THREE.Vector3, turned = 0, way?: THREE.Vector3) { if (mode !== 'pinch' || shows) { h.pose(PINCH, shows ? 0.5 : 0.11); mode = 'pinch'; shows = false } want.copy(p); turnTo = turned; heldTo = 0; if (way) tug.lerp(way, 0.1) },
    /** Holding something up to be looked at. */
    show(p: THREE.Vector3) { if (!shows) { shows = true; h.pose(SHOW, mode === 'pinch' ? 0.8 : 0.11) } mode = 'pinch'; want.copy(p); heldTo = 1 },
    /** Someone else places the root this frame. */
    free() { mode = 'free'; shows = false },
    get mode() { return mode },
    cut(p: THREE.Vector3) { at.copy(p); want.copy(p); fresh = true },
    update(dt: number) {
      if (mode !== 'free') {
        closed = damp(closed, mode === 'pinch' ? 1 : 0, 16, dt)
        turn = damp(turn, turnTo, 5, dt); held = damp(held, heldTo, 3, dt)
        lead.copy(at)
        if (mode === 'pinch') { const k = 1 - Math.exp(-46 * dt); at.lerp(want, closed > 0.92 ? 1 : k) }
        else at.lerp(want, 1 - Math.exp(-11 * dt))
        vel.copy(at).sub(lead).divideScalar(Math.max(dt, 1e-3))
        aim()
        if (fresh) { Q.copy(goal); fresh = false } else Q.slerp(goal, 1 - Math.exp(-9 * dt))
        // The wrist swings a little behind whatever the fingers do.
        swing.vx += ((-vel.x * 1.1 - swing.x) * 260 - swing.vx * 17) * dt; swing.x += swing.vx * dt
        swing.vy += ((vel.y * 0.9 - swing.y) * 260 - swing.vy * 17) * dt; swing.y += swing.vy * dt
        const sx = Math.max(-0.35, Math.min(0.35, swing.x)), sy = Math.max(-0.3, Math.min(0.3, swing.y))
        h.root.quaternion.copy(Q)
        h.root.rotateY(sx); h.root.rotateX(-sy)
        meet.copy(readyLocal).lerp(pinchLocal, closed).applyQuaternion(h.root.quaternion)
        h.root.position.copy(at).sub(meet)
        // The forearm carries on the way the hand came, dropping toward the edge of the desk.
        h.elbow!.copy(h.root.position).addScaledVector(z, 0.24); h.elbow!.y -= 0.02 + held * 0.05; h.elbow!.z += 0.05
      }
      h.update(dt)
    },
  }
}
