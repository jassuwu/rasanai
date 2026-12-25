// Everybody else at the counter: a pen each, over the same sheet, now.
import * as THREE from 'three/webgpu'
import { join, smooth, type Room } from '@core/net'
import { damp } from '@core/feel'
import { valid, type Line } from './book'
import { decoder, MOST_POINTS } from './ink/codec'
import type { Field } from './ink/field'
import { PENS } from './ink/pens'
import { stroke, warmBall, type Stroke } from './ink/stroke'
import type { Pad } from './pad'
import { buildPen } from './pens3d'

export interface Here { p: number[]; k: number; n: number }
export type Msg = { a: number; l?: Omit<Line, 'd'>; d?: string; e?: 1 } | { bell: 1 } | { tear: number; at: number }

interface Guest {
  id: string
  pen: THREE.Group | null
  kind: number
  tip: THREE.Vector3
  dir: THREE.Vector3
  hover: number
  live: Live[]
  shown: number
}
interface Live { a: number; line: Line; feed: (s: string) => void; x: number[]; y: number[]; t: number[]; p: number[]; at: number; clock: number; ink: Stroke | null; done: boolean; age: number }

export function people(scene: THREE.Scene, f: Field, pad: Pad, o: { name: string;  sheet(): number; onLine(l: Line): void; onBell(): void; onTear(n: number, at: number): void }) {
  const room: Room<Here, Msg> = join<Here, Msg>('penpad' + o.name, { hz: 15 })
  const guests = new Map<string, Guest>()
  const pool = new Map<number, THREE.Group[]>()
  const up = new THREE.Vector3(0, 1, 0), v = new THREE.Vector3(), lean = new THREE.Vector3(0.42, 0.8, 0.36).normalize(), last = new THREE.Vector3()

  const lend = (k: number) => {
    const g = pool.get(k)?.pop() ?? buildPen(PENS[k])
    scene.add(g)
    return g
  }
  const back = (g: Guest) => { if (g.pen) { g.pen.removeFromParent(); pool.set(g.kind, [...(pool.get(g.kind) ?? []), g.pen]); g.pen = null } }

  const guest = (id: string) => {
    let g = guests.get(id)
    if (!g) { g = { id, pen: null, kind: -1, tip: new THREE.Vector3(), dir: lean.clone(), hover: 1, live: [], shown: 0 }; guests.set(id, g) }
    return g
  }
  room.on('join', (p) => { guest(p.id) })
  room.on('leave', (p) => { const g = guests.get(p.id); if (g) { for (const l of g.live) finish(g, l); back(g); guests.delete(p.id) } })
  room.on('msg', (m, from) => {
    if (!m || typeof m !== 'object') return
    if ('bell' in m) return o.onBell()
    if ('tear' in m) { if (Number.isInteger(m.tear) && Number.isFinite(m.at)) o.onTear(m.tear, m.at); return }
    if (!Number.isInteger(m.a)) return
    const g = guest(from)
    let l = g.live.find((x) => x.a === m.a)
    if (!l) {
      const line = { ...m.l, d: 'AA' } as Line
      if (!valid(line) || g.live.length > 3) return
      line.d = ''
      const x: number[] = [], y: number[] = [], t: number[] = [], p: number[] = []
      l = { a: m.a, line, x, y, t, p, at: 0, clock: 0, ink: null, done: false, age: 0, feed: decoder(!!line.p, (a, b, c, d) => { if (x.length < MOST_POINTS) { x.push(a); y.push(b); t.push(c); p.push(d) } }) }
      g.live.push(l)
    }
    if (typeof m.d === 'string' && m.d.length < 4000 && l.line.d.length < 20000) { l.line.d += m.d; l.feed(m.d); l.age = 0 }
    if (m.e) l.done = true
  })

  function finish(g: Guest, l: Live) {
    g.live.splice(g.live.indexOf(l), 1)
    while (l.at < l.x.length) step(l)
    l.ink?.end()
    if (l.line.d.length > 1) o.onLine(l.line)
  }
  function step(l: Live) {
    const i = l.at++
    if (l.line.n !== o.sheet()) return
    if (!l.ink) {
      const pen = PENS[l.line.k]
      l.ink = stroke(f, pen, { seed: (l.line.s % 1000) / 1000, ball: pen.kind === 'ball' ? (l.line.w ? { dist: l.line.w[0], turn: l.line.w[1] / 10, caught: false } : warmBall()) : undefined, tilt: l.line.l === undefined ? undefined : l.line.l / 100 })
    }
    l.ink.add(l.x[i], l.y[i], l.t[i] - l.t[0], l.p[i])
  }

  return {
    room,
    /** Did anybody's ink land this frame that pushes wet ink about? */
    update(dt: number) {
      for (const g of guests.values()) {
        const peer = room.peers.get(g.id)
        if (!peer) continue
        const s = smooth(peer, dt) as Partial<Here>
        const k = Number.isInteger(peer.state.k) ? peer.state.k : -1
        const here = peer.state.n === o.sheet() && k >= 0 && k < PENS.length && !!s.p
        if (k !== g.kind || !here) { back(g); g.kind = k }
        if (here && !g.pen) { g.pen = lend(k); g.shown = 0 }
        let writing = false
        const l = g.live[0]
        if (l) {
          l.age += dt
          // a sixth of a second behind, so that the line never stutters
          if (l.clock > 0 || l.done || (l.t.length && l.t[l.t.length - 1] - l.t[0] > 0.12)) l.clock += dt * (l.t.length - l.at > 24 ? 1.35 : 1)
          while (l.at < l.x.length && l.t[l.at] - l.t[0] <= l.clock) step(l)
          if (l.at > 0) {
            const i = l.at - 1, j = Math.min(l.at, l.x.length - 1)
            const q = l.t[j] > l.t[i] ? Math.min(1, Math.max(0, (l.clock - (l.t[i] - l.t[0])) / (l.t[j] - l.t[i]))) : 0
            if (g.pen) { last.copy(g.tip); pad.toWorld(l.x[i] + (l.x[j] - l.x[i]) * q, l.y[i] + (l.y[j] - l.y[i]) * q, g.tip) }
            writing = true
          }
          if ((l.done && l.at >= l.x.length) || l.age > 6) finish(g, l)
        }
        if (!g.pen || !s.p) continue
        if (!writing) { last.copy(g.tip); g.hover = damp(g.hover, 1, 9, dt); pad.toWorld(s.p[0], s.p[1], v); v.y += 0.009 * g.hover + (s.p[2] ?? 0) / 1000; if (g.shown === 0) g.tip.copy(v); else g.tip.lerp(v, 1 - Math.exp(-dt * 14)) } else g.hover = 0
        g.shown = Math.min(1, g.shown + dt * 3)
        v.subVectors(g.tip, last)
        g.dir.addScaledVector(v, -7).lerp(lean, 1 - Math.exp(-dt * 9)).normalize()
        g.pen.position.copy(g.tip)
        g.pen.position.y += (1 - g.shown) ** 2 * 0.12
        g.pen.quaternion.setFromUnitVectors(up, g.dir)
      }
    },
    get count() { return room.peers.size },
  }
}
export type People = ReturnType<typeof people>
