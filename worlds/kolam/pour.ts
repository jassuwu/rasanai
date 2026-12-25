// The half second: a thumb rolling flour off two fingers. Flow, fall, weight of the hand, and the line it leaves.
import * as THREE from 'three/webgpu'
import { hand, type Hand, type HandPose } from '@core/hand'
import { clamp, damp, drift, smooth, spring } from '@core/feel'
import type { Pointer } from '@core/pointer'
import { makeArm } from './arm'
import type { Flour } from './flour'
import { GRAVITY, type Grains } from './grains'
import type { Guide } from './guide'
import { CLUMP, spreadOf, type Stroke } from './strokes'
import { makeFall, makeFollow } from './trail'

/** Fingers together and pointing down, thumb lying across them. */
const HELD: HandPose = {
  thumb: { out: 30, drop: 44, roll: 66, mcp: 14, ip: 24 },
  index: { mcp: 50, pip: 40, dip: 18, spread: -1 }, middle: { mcp: 53, pip: 45, dip: 20, spread: 0 },
  ring: { mcp: 58, pip: 58, dip: 28, spread: -1 }, pinky: { mcp: 56, pip: 60, dip: 30, spread: -4 }, cup: 0.5, wrist: 18,
}

/** Fingers side by side and nearly straight, the way one wipes a crumb off a table. */
const BRUSH: HandPose = {
  thumb: { out: 26, drop: 14, roll: 20, mcp: 14, ip: 16 },
  index: { mcp: 20, pip: 16, dip: 8, spread: -1 }, middle: { mcp: 22, pip: 17, dip: 8, spread: 0 },
  ring: { mcp: 24, pip: 20, dip: 10, spread: -1 }, pinky: { mcp: 26, pip: 24, dip: 12, spread: -3 }, cup: 0.3, wrist: 8,
}

export interface Pour {
  hand: Hand
  sleeve: THREE.SkinnedMesh
  /** the side of the hand on the ground instead of a pinch over it: where, and 0..1 how far down */
  brush: { x: number; z: number; low: number } | null
  /** 0..1, how freely it is running right now */
  flow: number
  /** metres per second over the ground */
  speed: number
  /** where the flour is landing */
  at: THREE.Vector3
  pouring: boolean
  height: number
  /** the pinch that is left, 0..1 */
  left: number
  /** the body has sat down; until then no flour falls */
  settled: boolean
  /** 1 takes the hand out of the picture */
  away: number
  update(dt: number, time: number, hour: number): void
  on(f: { start?(): void; point?(x: number, z: number, mm3: number, kind: number): void; end?(s: Stroke): void }): void
}

interface Falling { x: number; z: number; r: number; m: number; at: number }

export async function makePour(o: {
  scene: THREE.Scene; camera: THREE.PerspectiveCamera; pointer: Pointer; flour: Flour; grains: Grains; guide: Guide
  /** how far from the middle of the pattern a hand has any business being */
  reach: () => number
}): Promise<Pour> {
  const h = await hand({ side: 'right', skin: 'brown', sleeve: 'none', pose: HELD })
  h.skin.dusting.value = 0.26
  h.skin.dustColor.value.set('#f3ece0')
  o.scene.add(h.root)
  const arm = makeArm(h)
  o.scene.add(arm.mesh)

  const ground = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0)
  const want = new THREE.Vector3(0.12, 0, 0.12), trail = makeFollow(o.guide), fall = makeFall()
  const target = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0), forward = new THREE.Vector3(-1, 0, -0.45).normalize()
  const pinch = new THREE.Vector3(), a = new THREE.Vector3(), b = new THREE.Vector3(), slip = new THREE.Vector3(), last = new THREE.Vector3()
  const landing: Falling[] = []
  const lift = spring(0.075, 3.1, 0.08)
  const rub = spring(0.3, 9, 0.15)
  let who = 10000, open = false, owed = 0, asking = 0, there = false, far = false, shown = false, phase = 0, hot = 0, fresh = true, stroke: Stroke = [], sinceX = 0, sinceZ = 0, since = 0, sinceT = 0
  let listeners: Parameters<Pour['on']>[0] = {}
  const within = (v: THREE.Vector3) => { const l = Math.hypot(v.x, v.z), most = o.reach(); if (l > most) { v.x *= most / l; v.z *= most / l } return v }
  const finish = () => { p.pouring = false; if (stroke.length) listeners.end?.(stroke); stroke = [] }

  const p: Pour = {
    hand: h, sleeve: arm.mesh, brush: null, flow: 0, speed: 0, at: new THREE.Vector3(), pouring: false, height: 0.075, left: 1, away: 1, settled: false,
    on(f) { listeners = { ...listeners, ...f } },
    update(dt, time, hour) {
      const { pointer } = o
      // a finger that means it is followed closely; a hand that only looks may take its time
      pointer.smoothing = pointer.down ? 34 : 18
      if (!pointer.touched) want.set(0.2, 0, 0.16)
      else if (p.away < 0.3) {
        // a real finger must not hide the flour, so the drawn hand works just above it
        const over = pointer.type === 'touch' ? 116 / innerHeight : 0
        pointer.at.y += over
        if (pointer.onPlane(o.camera, ground, a)) want.copy(a)
        pointer.at.y -= over
      }
      within(want)
      // Nothing falls until the body has settled. Whoever presses early finds it pouring under the pointer when it has.
      // A tap somewhere else sends the hand there first; it does not trail flour on the way.
      const asked = pointer.down && p.away < 0.04 && p.settled
      if (asked && asking === 0) {
        if (p.pouring) finish()
        // where the finger really is, not where the smoothed one still thinks it is
        const { x, y } = pointer.at, over = pointer.type === 'touch' ? 116 / innerHeight : 0
        pointer.at.set(pointer.raw.x, pointer.raw.y + over)
        far = !!pointer.onPlane(o.camera, ground, a) && Math.hypot(within(a).x - trail.x, a.z - trail.z) > 0.07
        if (far) want.set(a.x, 0, a.z)
        pointer.at.set(x, y)
      }
      asking = asked ? asking + dt : 0
      there = asked && (there || !far || (asking > 0.06 && trail.off < 0.015) || asking > 0.6)
      const down = there
      if (down && !p.pouring) {
        p.pouring = true; stroke = []; who = 100 + ((who + 1) % 9000); since = 0; sinceT = 0; listeners.start?.()
      }

      trail.step(dt, want.x, want.z, down, asked)
      const run = trail.run
      const k = down ? 1 : 0
      hot = damp(hot, k, down ? 40 : 16, dt)
      lift.target = down ? 0.024 + smooth(run, 0.1, 0.9) * 0.012 : 0.062 + drift(time * 0.4, 5) * 0.004
      lift.step(dt)
      p.height = lift.value

      // keep the gap between the fingertips, not the wrist, over the point
      target.set(trail.x + slip.x + p.away * 0.9, p.away * 0.05, trail.z + slip.z + p.away * 0.55)
      const { brush } = p
      if (!!brush !== open) { open = !!brush; h.pose(open ? BRUSH : HELD, open ? 0.24 : 0.5) }
      if (brush) h.reach(target.set(brush.x, 0, brush.z), up, { tip: 'middle', press: -0.002 - (1 - brush.low) * lift.value, pitch: 4, forward, lag: 0.03 })
      else h.reach(target, up, { tip: 'index', press: -(lift.value + slip.y), pitch: -8, forward, lag: 0.026 })
      phase += dt * (hot > 0.05 ? 5.2 + 5 * clamp(run / 0.4) : 0.35)
      rub.target = 0.34 + Math.sin(phase * 6.2832) * (hot > 0.05 ? 0.2 : 0.035)
      h.curl('thumb', brush ? null : clamp(rub.step(dt), 0, 1))
      arm.aim(o.camera, p.away)
      if (p.away < 0.5 && p.settled) shown = true
      h.root.visible = arm.mesh.visible = !shown || p.away < 0.985
      h.update(dt)
      arm.dress()
      h.tip('index', a); h.tip('thumb', b)
      pinch.copy(a).add(b).multiplyScalar(0.5)
      if (fresh) { fresh = false; last.copy(pinch) }
      if (p.away < 0.02) slip.x = clamp(slip.x + (trail.x - pinch.x) * Math.min(1, dt * 14), -0.06, 0.06)
      if (p.away < 0.02) slip.z = clamp(slip.z + (trail.z - pinch.z) * Math.min(1, dt * 14), -0.06, 0.06)
      const y = Math.max(0.004, pinch.y - 0.006)
      const air = Math.sqrt((2 * y) / GRAVITY)
      fall.step(dt, pinch.x, pinch.z, air)
      p.speed = fall.speed
      p.at.set(fall.x, 0, fall.z)

      // --- letting go. A thumb gives a steady trickle, and more when it hurries; it can never quite keep up with a fast hand
      p.left = down ? Math.max(0, p.left - (p.flow * dt * (0.4 + p.speed * 2.2)) / 15) : Math.min(1, p.left + dt * 1.6)
      const run01 = clamp(p.speed / 0.26), calm = 1 - 0.75 * run01
      const beads = 1 + (0.26 * Math.sin(phase * 6.2832 + 0.6) + 0.18 * drift(time * 9, 2)) * calm
      p.flow = hot * smooth(p.left, 0, 0.2) * beads
      const rate = p.flow * (190 + 1360 * run01 + 1500 * clamp((p.speed - 0.4) / 2.6)) // cubic mm per second
      const mm = Math.max(1, p.speed * 1000)
      if (p.flow > 0.02) {
        const wide = spreadOf(rate / mm, y)
        owed += (rate * dt) / CLUMP
        const n = Math.min(320, Math.floor(owed))
        owed -= n
        for (let i = 0; i < n; i++) {
          // spread evenly over the frame, along the way the landing point went, so a fast line is thin but has no gaps
          const u = (i + Math.random()) / n, t = u * dt, ang = Math.random() * 6.2832, stray = Math.random() < 0.05 ? 2.6 : 1
          const r = Math.sqrt(-Math.log(1 - Math.random() * 0.985)) * wide * stray, dx = Math.cos(ang) * r, dz = Math.sin(ang) * r
          landing.push({ x: fall.px + (fall.x - fall.px) * (1 - u) + dx, z: fall.pz + (fall.z - fall.pz) * (1 - u) + dz, r: stray > 1 ? 0.0007 : 0.0012, m: stray > 1 ? 0.14 : CLUMP, at: time + air - t })
          const x = last.x + (pinch.x - last.x) * (1 - u), z = last.z + (pinch.z - last.z) * (1 - u), yy = last.y - 0.006 + (pinch.y - last.y) * (1 - u)
          for (let g = n > 90 ? 1 : 0; g < 2; g++) {
            const j = 0.0014
            o.grains.add(x + (Math.random() - 0.5) * 2 * j, yy + (Math.random() - 0.5) * 0.004, z + (Math.random() - 0.5) * 2 * j,
              fall.vx * 0.35 + dx / air + (Math.random() - 0.5) * 0.03, -Math.random() * 0.12, fall.vz * 0.35 + dz / air + (Math.random() - 0.5) * 0.03, 0.00016 + Math.random() ** 3 * 0.00034, air * 1.15)
          }
        }
        if (Math.random() < dt * 26 * p.flow) o.grains.puff(p.at.x, 0.003, p.at.z, (Math.random() - 0.5) * 0.12 + fall.vx * 0.1, 0.05 + Math.random() * 0.05, (Math.random() - 0.5) * 0.12 + fall.vz * 0.1, 0.004 + Math.random() * 0.005, 1.1)
      }
      for (let i = landing.length - 1; i >= 0; i--) {
        const f = landing[i]
        if (f.at > time) continue
        o.flour.drop(f.x, f.z, f.r, f.m, hour)
        if (Math.random() < 0.09) { const t = Math.random() * 6.2832, s = 0.05 + Math.random() * 0.14; o.grains.add(f.x, 0.001, f.z, Math.cos(t) * s, 0.1 + Math.random() * 0.22, Math.sin(t) * s, 0.00018 + Math.random() * 0.00012, 0.14) }
        landing[i] = landing[landing.length - 1]
        landing.pop()
      }

      // --- writing it down
      if (p.pouring) {
        since += rate * dt; sinceT += dt
        const moved = Math.hypot(p.at.x - sinceX, p.at.z - sinceZ)
        if (since > 0.5 && (stroke.length === 0 || moved > 0.003 || sinceT > 0.09)) {
          stroke.push(Math.round(p.at.x * 1e4), Math.round(p.at.z * 1e4), Math.round(since * 10) / 10)
          const kind = stroke.length > 3 ? o.guide.cover(p.at.x, p.at.z, sinceX, sinceZ, who, since < moved * 1200) : o.guide.cover(p.at.x, p.at.z, p.at.x, p.at.z, who)
          listeners.point?.(p.at.x, p.at.z, since, kind)
          sinceX = p.at.x; sinceZ = p.at.z; since = 0; sinceT = 0
        }
        if ((!down && hot < 0.03) || stroke.length > 1100) {
          finish()
          p.pouring = down
        }
      }
      last.copy(pinch)
    },
  }
  return p
}
