import * as THREE from 'three/webgpu'
import { clamp, damp, random, smooth } from '@core/feel'
import { join, smooth as eased } from '@core/net'
import { people, person, type Person, type PersonId } from '@core/people'
import type { Stage } from '@core/stage'
import type { Drops } from './drops'
import type { Film } from './film'
import { P } from './place'
import { smoker } from './smoker'
import type { Waves } from './waves'

/** What each visitor tells the others: who they look like, where their head is turned, whether an arm is out. */
interface Me { who: PersonId; look: number[]; arm: number }

/** Every grown-up the library knows. */
const CAST = (Object.keys(people) as PersonId[]).filter((id) => people[id].age > 15)
const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z)
/** Dry places to stand, best company first. The last number is which way they half face. */
const SPOTS = [
  { at: V(-1.38, P.walkY, -0.36), face: 2.75 }, { at: V(1.32, P.walkY, -0.1), face: -2.85 }, { at: V(-1.98, P.walkY, 0.02), face: 2.6 },
  { at: V(1.98, P.walkY, 0.5), face: -2.4 }, { at: V(-2.45, P.walkY, 0.6), face: 2.3 }, { at: V(-1.3, P.walkY, 0.78), face: 2.9 },
]

const AWAY = -30
const DOORWAY = V(P.laneL - 6.2 + 4.22, 0.28, P.farZ + 0.02)

type Mode = 'coming' | 'shaking' | 'standing' | 'going' | 'gone'
interface Figure {
  id: string; body: Person; spot: number; mode: Mode; t: number; path: THREE.Vector3[]; leg: number; speed: number; yaw: number; stride: number
  gaze: THREE.Vector3; hides: number; seed: number; fidget: number; real: boolean; looksUp: number
}

/** Strangers send these. */
const num = (v: unknown, most: number) => (typeof v === 'number' && Number.isFinite(v) ? Math.max(-most, Math.min(most, v)) : 0)

export function company(st: Stage, film: Film, spray: Drops, field: Waves, sole: (at: THREE.Vector3, k: number) => void) {
  const figures: Figure[] = []
  const taken = new Array(SPOTS.length).fill(false)
  const waiting = new Map<string, Promise<unknown>>()
  const r = random(((Math.random() * 1e9) | 0) + 1)
  let room: ReturnType<typeof join<Me, { turn?: number }>> | null = null
  let connected = 0
  let stranger: Figure | null = null
  let spare: Person | null = null
  let lull = 0
  // the man across the road: how long he keeps out of the spray, when he last looked up, and whether he has looked at you
  const cigarette = smoker(film), him = { back: 0, up: 5, you: 34, meets: 0 }, cover = [V(0, 0, 0), V(0, 0, 0)], spot = V(0, 0, 0)
  const head = V(0, 0, 0)

  const dress = (b: Person) => { b.root.rotation.order = 'YXZ'; b.root.traverse((o) => { o.frustumCulled = true }); st.scene.add(b.root) }

  async function arrive(id: string, who: PersonId, running: boolean) {
    const spot = taken.indexOf(false)
    if (spot < 0 || waiting.has(id)) return
    taken[spot] = true
    const work = person(typeof who === 'string' && Object.hasOwn(people, who) ? who : 'nila')
    waiting.set(id, work)
    const body = await work.catch(() => null)
    if (!body) { taken[spot] = false; waiting.delete(id); return }
    if (!waiting.has(id)) { taken[spot] = false; body.dispose(); return }
    dress(body)
    const s = SPOTS[spot]
    const side = s.at.x < 0 ? -1 : 1
    const f: Figure = {
      id, body, spot, mode: running ? 'coming' : 'standing', t: 0, leg: 0, speed: 0, yaw: s.face, stride: 0, hides: 0, seed: r() * 100, fidget: 4 + r() * 8, real: true, looksUp: 0,
      path: [V(-1.6 + (spot % 3) * 0.8 + r() * 0.3, 0, -13 - (spot % 2)), V(-1.2 + side * 0.7 + (spot >> 1) * side * 0.55, 0, -6.2), V(s.at.x + side * 0.25, 0, -2.0), V(s.at.x + side * 0.22, P.walkY, -1.05), s.at.clone()], gaze: V(0, 1.4, -8),
    }
    if (running) { body.root.position.copy(f.path[0]); f.leg = 1; f.yaw = Math.atan2(f.path[1].x - f.path[0].x, f.path[1].z - f.path[0].z); body.pose('huddle', 1); body.play('walk', { speed: 1.9, fade: 0 }) } else { body.root.position.copy(s.at); settle(f) }
    body.root.rotation.y = f.yaw
    figures.push(f)
  }

  function settle(f: Figure) {
    f.body.pose('huddle', 0)
    f.body.reach('R', null)
    f.body.play(people[f.body.id].sex === 'f' ? 'standB' : 'standC', { fade: 0.7 })
    if (r() < 0.4) f.body.pose('handsInPockets', 1)
  }

  function depart(id: string) {
    waiting.delete(id)
    const f = figures.find((x) => x.id === id)
    if (f) leave(f)
  }
  function leave(f: Figure) {
    if (f.mode === 'going') return
    f.mode = 'going'; f.t = 0; f.leg = 0
    const side = f.real ? (f.body.root.position.x < 0 ? -1 : 1) : 0
    const from = f.body.root.position
    f.path = f.real
      ? [V(from.x + side * 0.1, P.walkY, -0.95), V(from.x + side * 0.5, 0, -2.1), V(-1.2 + side * 0.5, 0, -6.4), V(-1.7, 0, -14), V(-1.3, 0, -26)]
      : [V(from.x + 0.3, P.walkY, -7.2), V(from.x + 1.3, 0, -6.2), V(-2.6, 0, -7.6), V(-2.0, 0, -15), V(-1.3, 0, -27)]
    f.body.pose('handsInPockets', 0)
    f.body.pose('lookUp', 0)
    f.body.play('walk', { fade: 0.6, speed: 0.85 })
    if (f.real) taken[f.spot] = false
  }

  const flat = new THREE.Quaternion(), now = new THREE.Quaternion(), arm = V(0, 0, 0), fingers = V(0, 0, 0), over2 = V(0, 0, 0)
  /** Lays the raised hand over the hair. Left alone it goes on up in line with the arm, which reads as antlers. */
  function roof(f: Figure) {
    const hand = f.body.bone('handR'), first = hand.children.find((c) => (c as THREE.Bone).isBone)
    if (!first) return
    hand.updateWorldMatrix(true, true)
    hand.getWorldPosition(arm); first.getWorldPosition(fingers).sub(arm).normalize()
    over2.set(Math.cos(f.yaw) * 0.8 + Math.sin(f.yaw) * 0.45, 0.12, -Math.sin(f.yaw) * 0.8 + Math.cos(f.yaw) * 0.45).normalize()
    flat.setFromUnitVectors(fingers, over2)
    hand.getWorldQuaternion(now)
    flat.multiply(now)
    now.slerp(flat, f.hides)
    hand.quaternion.copy(hand.parent!.getWorldQuaternion(flat).invert()).multiply(now)
  }

  function step(f: Figure) {
    const p = f.body.root.position
    const wet = p.z < P.edgeZ
    if (wet || f.mode === 'coming') {
      field.push(p.x, p.z, 0.05, 1.1)
      for (let i = 0; i < (f.speed > 1.8 ? 12 : 4); i++) spray.add(p.x + (r() - 0.5) * 0.14, p.y + 0.02, p.z + (r() - 0.5) * 0.14, (r() - 0.5) * 1.6, 0.5 + r() * (f.speed > 1.8 ? 1.6 : 0.7), (r() - 0.5) * 1.6, 0.0006 + r() * 0.0014, 0.7)
    }
    sole(p, f.speed > 1.8 ? 1 : 0.55)
  }

  const self = {
    figures,
    get real() { return 1 + (room?.peers.size ?? 0) },
    get stranger() { return stranger },
    /** Seconds the longest-standing person here has been here, by the server's clock. */
    since(mine: number) {
      if (!room?.online) return mine
      let first = Infinity
      for (const q of room.peers.values()) first = Math.min(first, q.joined)
      return first < Infinity ? Math.max(mine, (room.now() - first) / 1000) : mine
    },
    enter() {
      const who = CAST[Math.floor(Math.random() * CAST.length)]
      room = join<Me, { turn?: number }>('awning', { cap: SPOTS.length + 1, hz: 10 })
      room.set({ who, look: [0, 0], arm: 0 })
      connected = st.time
      room.on('join', (q) => { void arrive(q.id, q.state?.who ?? CAST[q.id.charCodeAt(0) % CAST.length], st.time - connected > 2.5) })
      room.on('leave', (q) => depart(q.id))
    },
    /** For tests: somebody who is not there, never used when a visitor plays. */
    async pretend(n: number, running = false) { for (let i = 0; i < n; i++) await arrive('test' + i, CAST[i], running) },
    async across() {
      const id = ('ravi' in people ? 'ravi' : 'dev') as PersonId
      const body = await person(id, { light: true, seed: 5 })
      dress(body)
      body.root.position.y = AWAY // out of sight and not hidden, so that his shaders are ready
      spare = body
    },
    /** The man across the road runs for his doorway, or is already in it. */
    runIn(already = false) {
      if (stranger || !spare) return
      const b = spare
      const f: Figure = { id: 'across', body: b, spot: -1, mode: already ? 'standing' : 'coming', t: 0, leg: 1, speed: 0, yaw: 0.35, stride: 0, gaze: V(-1, 3, 0), hides: 0, seed: 3, fidget: 6, real: false, looksUp: 0,
        path: [V(-1.9, 0, -19), V(-2.3, 0, -8.4), V(-3.6, 0, -6.1), V(DOORWAY.x + 0.25, P.walkY, -7.05), DOORWAY] }
      if (already) { b.root.position.copy(DOORWAY); b.play('waiting', { fade: 0 }) } else { b.root.position.copy(f.path[0]); f.yaw = 0; b.pose('huddle', 1); b.play('walk', { speed: 1.9, fade: 0 }) }
      b.root.rotation.y = f.yaw
      stranger = f
      figures.push(f)
    },
    tell(yaw: number, pitch: number, armOut: number) { room?.set({ look: [+yaw.toFixed(2), +pitch.toFixed(2)], arm: +armOut.toFixed(1) }) },
    /** 0 raining, 1 it has eased: heads go up. */
    ease(v: number) { lull = v },
    /** Spray, or wind: he steps back out of it for a while. */
    shy(seconds: number) { him.back = Math.max(him.back, seconds) },
    strangerGoes() { if (stranger && stranger.mode === 'standing') leave(stranger) },
    update(dt: number, time: number) {
      for (let i = figures.length - 1; i >= 0; i--) {
        const f = figures[i], b = f.body, p = b.root.position
        f.t += dt
        if (f.mode === 'coming' || f.mode === 'going') {
          const to = f.path[f.leg]
          const dx = to.x - p.x, dz = to.z - p.z, d = Math.hypot(dx, dz)
          const top = f.mode === 'coming' ? 2.45 : 0.85 * b.pace('walk')
          const last = f.leg === f.path.length - 1
          f.speed = damp(f.speed, last && f.mode === 'coming' ? Math.min(top, 0.5 + d * 2.4) : top, f.mode === 'coming' ? 6 : 1.6, dt)
          const want = Math.atan2(dx, dz)
          let turn = ((want - f.yaw + Math.PI * 3) % (Math.PI * 2)) - Math.PI
          f.yaw += clamp(turn, -5 * dt, 5 * dt)
          p.x += Math.sin(f.yaw) * f.speed * dt; p.z += Math.cos(f.yaw) * f.speed * dt
          p.y = damp(p.y, p.z > P.kerbZ || p.z < P.farKerbZ && p.x < P.laneL ? P.walkY : 0, 12, dt)
          const before = Math.floor(f.stride)
          f.stride += (f.speed * dt) / (f.speed > 1.8 ? 0.8 : 0.62)
          if (Math.floor(f.stride) !== before) step(f)
          // running through rain you lean into it and hold something over your head, until the last few steps
          const near = last ? smooth(d, 0.5, 1.3) : 1, hide = f.mode === 'coming' ? near * smooth(f.speed, 0.8, 1.6) : 0
          b.root.rotation.x = damp(b.root.rotation.x, 0.24 * hide, 5, dt)
          if (f.mode === 'coming') {
            b.bone('head').getWorldPosition(head)
            const over = cover[f.real ? 1 : 0].copy(head).addScaledVector(spot.set(Math.sin(f.yaw) * 0.9 - Math.cos(f.yaw), 0, Math.cos(f.yaw) * 0.9 + Math.sin(f.yaw)), 0.1)
            over.y += 0.115
            f.hides = hide
            b.reach('R', hide > 0.05 ? over : null, hide)
          }
          if (f.mode === 'coming') { b.play('walk', { speed: clamp(f.speed / b.pace('walk'), 0.6, 2.5) }); f.gaze.set(p.x + dx, 0.7, p.z + dz - 1) } else f.gaze.set(p.x + Math.sin(f.yaw) * 4, 1.5 + lull * 1.6, p.z + Math.cos(f.yaw) * 4)
          if (d < 0.32 || (last && d < 0.1)) {
            if (!last) f.leg++
            else if (f.mode === 'coming') { f.mode = 'shaking'; f.t = 0; f.speed = 0; settle(f) } else { f.mode = 'gone' }
          }
          b.lookAt(f.gaze, 0.7)
        } else if (f.mode === 'shaking' || f.mode === 'standing') {
          const s = f.real ? SPOTS[f.spot] : { at: spot.copy(DOORWAY), face: 0.35 }
          b.root.rotation.x = damp(b.root.rotation.x, 0, 7, dt)
          if (!f.real) {
            him.back -= dt
            if (him.back > 0) { s.at.x -= 0.1; s.at.z -= 0.36 }
          }
          if (s) {
            const slow = f.real || f.t < 1 ? 5 : 1.9
            p.x = damp(p.x, s.at.x, slow, dt); p.z = damp(p.z, s.at.z, slow, dt); p.y = damp(p.y, s.at.y, 10, dt)
            const turn = ((s.face - f.yaw + Math.PI * 3) % (Math.PI * 2)) - Math.PI
            f.yaw += turn * (1 - Math.exp(-3 * dt))
          }
          let shake = 0
          if (f.mode === 'shaking') {
            // the shrug of a wet dog, politely
            const k = f.t - 0.55
            if (k > 0 && k < 0.9) {
              const e = Math.sin((k / 0.9) * Math.PI)
              shake = Math.sin(k * 34) * 0.1 * e
              b.bone('head').getWorldPosition(head)
              for (let n = 0; n < 5; n++) { const a = r() * 6.283; spray.add(head.x + Math.cos(a) * 0.13, head.y + 0.06 - r() * 0.45, head.z + Math.sin(a) * 0.13, Math.cos(a) * (0.6 + r()), r() * 0.8, Math.sin(a) * (0.6 + r()), 0.0005 + r() * 0.001, 0.8) }
            }
            if (f.t > 0.9 && f.t < 0.9 + dt * 1.5) b.play(people[b.id].sex === 'f' ? 'touchHair' : 'scratchHead', { loop: false, fade: 0.4 })
            if (f.t > 4) f.mode = 'standing'
          }
          b.root.rotation.y = f.yaw + shake
          if (f.real || lull) f.looksUp = damp(f.looksUp, lull, 0.9 + (f.seed % 1) * 1.2, dt)
          b.pose('lookUp', smooth(f.looksUp, 0.3, 0.9) * 0.8)
          // a visitor's head goes where that visitor is looking
          const q = f.real ? room?.peers.get(f.id) : null
          if (q) {
            const e: any = eased(q as any, dt)
            const yaw = num(e.look?.[0], 7), pitch = num(e.look?.[1], 1.4)
            f.gaze.set(p.x - Math.sin(yaw) * 5, 1.55 + Math.tan(pitch) * 5, p.z - Math.cos(yaw) * 5)
            const arm = num(e.arm, 1)
            b.reach('R', arm > 0.3 ? armAt(f, p) : null, arm)
          } else if (!f.real && !lull) {
            // he watches the rain, and the smoke; now and then the sky it comes out of; and once, you
            him.up -= dt; him.you -= dt
            if (him.you < 0 && him.meets === 0) { him.meets = 1; him.you = 4.2 } else if (him.you < 0 && him.meets === 1) { him.meets = 2; b.face({ smile: 0 }) }
            if (him.up < -3.4) him.up = 13 + r() * 9
            const you = him.meets === 1 && him.you < 4.2, sky = him.up < 0 && !you
            if (you) { f.gaze.copy(P.eye); b.face({ smile: 0.35 * smooth(him.you, 0.2, 1) * smooth(him.you, 4, 2.6) }) } else if (sky) f.gaze.set(p.x + 1.2, 6.5, p.z + 3.2)
            else { f.fidget -= dt; if (f.fidget < 0) { f.fidget = 3 + r() * 5; f.gaze.set(p.x + 1 + r() * 7, 0.3 + r() * 1.4, p.z + 3 + r() * 5) } }
            f.looksUp = damp(f.looksUp, sky ? 1 : 0, 2, dt)
          } else {
            f.fidget -= dt
            if (f.fidget < 0) { f.fidget = 3 + r() * 9; const a = (r() - 0.5) * 1.9; f.gaze.set(p.x + Math.sin(f.yaw + a) * 6, 0.6 + r() * 2.6, p.z + Math.cos(f.yaw + a) * 6) }
          }
          b.lookAt(f.gaze, 0.85)
        }
        if (f.mode !== 'shaking' && f.mode !== 'standing') b.root.rotation.y = f.yaw
        if (!f.real) { cigarette.update(dt, time, b, f.yaw, f.mode === 'standing') }
        b.update(dt)
        if (f.mode === 'coming' && f.hides > 0.05) roof(f)
        if (f.mode === 'gone') { figures.splice(i, 1); if (f === stranger) { stranger = null; b.root.position.y = AWAY } else { b.root.removeFromParent(); b.dispose() } }
      }
    },
  }
  const arms = new Map<string, THREE.Vector3>()
  function armAt(f: Figure, p: THREE.Vector3) {
    let a = arms.get(f.id)
    if (!a) arms.set(f.id, (a = V(0, 0, 0)))
    return a.set(p.x + 0.1, 1.24, P.edgeZ - 0.04)
  }
  return self
}
export type Company = ReturnType<typeof company>
