// The hand on the rail. It rides along, falls behind, catches up, and when the floor goes it closes.
import * as THREE from 'three/webgpu'
import { positionGeometry } from 'three/tsl'
import { hand, type HandPose } from '@core/hand'
import { clamp, damp, smooth, spring } from '@core/feel'
import type { Body } from './body.ts'
import type { Rail } from './place.ts'

const f = (mcp: number, pip: number, dip: number, spread: number) => ({ mcp, pip, dip, spread })
const t = (out: number, drop: number, roll: number, mcp: number, ip: number) => ({ out, drop, roll, mcp, ip })
/** Along the top of a wide rail: two fingers on it, two over the far edge, the thumb down this side. */
const REST: HandPose = { thumb: t(30, 34, 44, 12, 14), index: f(11, 16, 8, 4), middle: f(12, 19, 10, 0), ring: f(18, 26, 13, -4), pinky: f(25, 30, 15, -10), cup: 0.3, wrist: 0 }
/** Round a pipe: across it, and loose. */
const LOOSE: HandPose = { thumb: t(30, 46, 62, 20, 22), index: f(42, 50, 26, 3), middle: f(47, 54, 28, 0), ring: f(50, 57, 30, -4), pinky: f(56, 54, 30, -7), cup: 0.5, wrist: 4 }
const CLOSED: HandPose = { thumb: t(34, 52, 72, 30, 34), index: f(54, 62, 34, 1), middle: f(58, 66, 36, 1), ring: f(58, 68, 38, -4), pinky: f(68, 66, 38, -5), cup: 0.6, wrist: 8 }
/** Fitted to the glass in the kitchen: every pad on it, and nothing through it. */
const GLASS: HandPose = { thumb: t(68, 75, 110, 18, 37), index: f(29, 61, 33, 3), middle: f(31, 64, 35, 0), ring: f(25, 63, 35, -4), pinky: f(13, 57, 31, -7), cup: 0.1, wrist: 6 }
const HOOK: HandPose = { thumb: t(22, 26, 46, 18, 20), index: f(30, 84, 42, 2), middle: f(32, 88, 45, 0), ring: f(34, 88, 45, -3), pinky: f(40, 84, 42, -6), cup: 0.3, wrist: 4 }

export async function grip(b: Body, scene: THREE.Object3D) {
  const h = await hand({ side: 'right', skin: 'brown', sleeve: 'none', pose: REST })
  scene.add(h.root)
  // the forearm is inside a sleeve, and so is the hair on it
  const bare = (positionGeometry as any).z.lessThan(0.07)
  h.material.maskNode = bare
  h.root.traverse((c: any) => { if (c.name === 'hair') c.material.maskNode = bare })
  h.elbow = new THREE.Vector3()
  const at = new THREE.Vector3(), dir = new THREE.Vector3(), want = new THREE.Vector3(), up = new THREE.Vector3(), out = new THREE.Vector3(), ahead = new THREE.Vector3(), right = new THREE.Vector3()
  const a = new THREE.Vector3(), c = new THREE.Vector3(), prev = new THREE.Vector3(), best = new THREE.Vector3(), bestDir = new THREE.Vector3()
  const Y = new THREE.Vector3(0, 1, 0)
  const slide = spring(0, 2.4, 0.12)
  let on: Rail | null = null
  let locked = 0
  let closed = false
  let first = true
  let soft = 1
  let shape = 'rail'
  let across = 0
  const idle = () => (on && on.radius < 0.027 ? LOOSE : REST)
  let lent = false
  const become = (n: string, p: HandPose, s: number) => { if (shape !== n) { shape = n; h.pose(p, s) } }
  const o = {
    hand: h,
    /** What the palm hears. */
    speed: 0, press: 0, mat: 'wood' as Rail['mat'],
    at,
    /** Last known elbow, from the arm. */
    elbow: new THREE.Vector3(),
    onGrab: (_: Rail['mat']) => {},
    get holding() { return on !== null },
    cut() { first = true; on = null; locked = 0; closed = false; lent = false; shape = 'rail'; across = 0; h.pose(REST, 0) },
    /** Somebody else is using the hand: a wrist, and what it is closed round. Null gives it back. */
    take(wrist: THREE.Vector3 | null, q: THREE.Quaternion | null, as: 'glass' | 'rest', lag: number) {
      if (!wrist || !q) { if (lent) { lent = false; become('rail', idle(), 0.6) } return }
      lent = true
      become(as, GLASS, 0.3)
      h.place(wrist, q, lag)
    },
    /** Fingers hooked behind a handle. */
    hold(point: THREE.Vector3, normal: THREE.Vector3, forward: THREE.Vector3, lag: number) {
      lent = true
      become('hook', HOOK, 0.28)
      h.reach(point, normal, { tip: 'palm', forward, lag })
    },
    update(dt: number, rails: Rail[], heading: THREE.Vector3) {
      if (lent) { h.elbow!.copy(o.elbow); h.update(dt); o.speed = 0; o.press = 0; first = false; return }
      ahead.copy(heading)
      right.crossVectors(ahead, Y).normalize()
      const lead = 0.36 + b.alarm * 0.06
      want.set(b.hip.x, b.hip.y, b.hip.z).addScaledVector(ahead, lead).addScaledVector(right, 0.34)
      // the nearest stretch of any rail to where the hand would like to be
      let near = 0.42, found: Rail | null = null, s = 0
      for (const rail of rails) {
        let run = 0
        for (let i = 0; i < rail.points.length - 1; i++) {
          a.copy(rail.points[i]); c.copy(rail.points[i + 1]).sub(a)
          const len = c.length()
          const flat = c.x * c.x + c.z * c.z
          const k = clamp(((want.x - a.x) * c.x + (want.z - a.z) * c.z) / (flat + 1e-9), i ? 0 : (rail.start ?? 0.04) / len, i === rail.points.length - 2 ? 1 - (rail.stop ?? 0.05) / len : 1)
          const px = a.x + c.x * k, pz = a.z + c.z * k
          const d = Math.hypot(px - want.x, pz - want.z)
          // nobody takes hold of a rail behind their hip, or across their chest. The one already held is let go a little later.
          const kept = rail === on
          const front = (px - b.hip.x) * ahead.x + (pz - b.hip.z) * ahead.z, beside = (px - b.hip.x) * right.x + (pz - b.hip.z) * right.z
          if (d - (kept ? 0.1 : 0) < near && front > (kept ? -0.14 : 0.02) && beside > 0.06) { near = d - (kept ? 0.1 : 0); found = rail; s = run + len * k }
          run += len
        }
      }
      const falling = b.missing ? b.air > 0.085 : b.alarm > 0.985
      if (falling && !closed) {
        closed = true
        locked = 1.7
        h.pose(CLOSED, 0.085)
        if (found) { o.onGrab(found.mat); slide.velocity += 0.7; s += 0.06 }
      }
      if (locked > 0) { locked -= dt; if (locked <= 0 || !found) { closed = false; locked = 0; h.pose(idle(), 0.9) } }
      if (found !== on) { on = found; if (on) slide.set(s); if (!closed) h.pose(idle(), first ? 0 : 0.35) }
      if (first) slide.set(s)
      const gripNow = locked > 0 ? smooth(locked / 0.3) : 0
      if (on) {
        o.mat = on.mat
        // skin drags a little, so the hand comes along in soft pulls rather than on wheels
        slide.target = gripNow > 0.5 ? slide.target : s
        slide.step(dt)
        let run = slide.value
        for (let i = 0; i < on.points.length - 1; i++) {
          a.copy(on.points[i]); c.copy(on.points[i + 1]).sub(a)
          const len = c.length()
          if (run <= len || i === on.points.length - 2) { best.copy(a).addScaledVector(c, clamp(run / len)); bestDir.lerp(c.divideScalar(len), first ? 1 : 1 - Math.exp(-dt * 12)).normalize(); break }
          run -= len
        }
        soft = damp(soft, 0, 9, dt)
        up.copy(Y).addScaledVector(bestDir, -bestDir.y).normalize()
        out.crossVectors(bestDir, up).normalize()
        // thumb on this side, fingers over the far one
        // and the moment it has to hold you, the whole hand turns across
        across = damp(across, gripNow > 0.3 ? 0.95 : on.radius < 0.027 ? 0.6 : 0.16, gripNow > 0.3 ? 16 : 3, dt)
        dir.copy(bestDir).addScaledVector(out, across).normalize()
        at.copy(best).addScaledVector(up, on.radius + 0.004 - b.alarm * 0.002 + soft * 0.03)
        up.addScaledVector(out, -0.34).normalize()
        h.reach(at, up, { tip: 'palm', forward: dir, lag: 0.045 })
        o.speed = damp(o.speed, first ? 0 : at.distanceTo(prev) / Math.max(dt, 1e-3), 14, dt)
        o.press = 0.35 + gripNow * 0.65
      } else {
        soft = 1
        // no rail: the hand goes out in front, low, the way it does in the dark
        const reach = b.swinging ? 0.04 : 0
        at.set(b.hip.x, b.hip.y + 0.1 + b.alarm * 0.1, b.hip.z).addScaledVector(ahead, 0.3 + reach).addScaledVector(right, 0.27)
        up.copy(Y).addScaledVector(ahead, 0.35).normalize()
        dir.copy(ahead).addScaledVector(right, -0.12).normalize()
        h.reach(at, up, { tip: 'palm', forward: dir, lag: 0.16 })
        o.speed = damp(o.speed, 0, 14, dt)
        o.press = 0
      }
      // the skin knows before you do
      h.skin.goosebumps.value = damp(h.skin.goosebumps.value, b.alarm > 0.4 ? 1 : 0, b.alarm > 0.4 ? 2.5 : 0.35, dt)
      prev.copy(at)
      h.elbow!.copy(o.elbow)
      if (first) h.snap()
      h.update(dt)
      first = false
    },
  }
  return o
}
export type Grip = Awaited<ReturnType<typeof grip>>
