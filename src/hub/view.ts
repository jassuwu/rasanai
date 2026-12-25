import * as THREE from 'three/webgpu'
import { clamp, damp, drift, lerp } from '@core/feel'
import type { Layout } from './block/layout.ts'
import type { Room } from './block/rooms.ts'

/** Metres from the opposite window to the wall. */
export const ACROSS = 22
const PI2 = Math.PI / 180
/** How far into a crossing the last slow push begins. */
const LAND = 0.8
/** Field of view with your nose at somebody's window. */
const WIDE = 84

/** Someone leaning on a sill across the street. */
export function view(camera: THREE.PerspectiveCamera, L: Layout, reduced: boolean, spare = 1) {
  const eye = new THREE.Vector3(0, L.tall ? L.roof - 2 : 6.7, ACROSS)
  const home = { h: 21.4, y: 6.7 }
  const look = new THREE.Vector2()
  const quick = new THREE.Vector2()
  let lean = 0
  let near = 0
  const toward = new THREE.Vector2()
  /** What keeps the held spot under the hand, on top of where the head would be. */
  const slip = new THREE.Vector2()
  /** The hold of the hand so far: since when, how fast the head was going, and where that left it. */
  const hold = { of: null as unknown, since: 0, vx: 0, vy: 0, x: 0, y: 0 }
  let inside: null | { at: THREE.Vector3; since: number } = null
  let aspect = 1
  let fov = 46
  let flight: null | { k: number; seconds: number; back: boolean; from: THREE.Vector3; turn: THREE.Vector3; fov: number; to: THREE.Vector3; via: THREE.Vector3; via2: THREE.Vector3; wide: number; done: () => void } = null
  const p = new THREE.Vector3()

  const v = {
    eye,
    /** -1..1 on both axes: where the attention is. */
    aim: new THREE.Vector2(),
    /** 0 sitting back, 1 leaning out, 2 peering at something. */
    want: 0,
    /** The window that has your attention: the head goes there before the body does. */
    peer: null as null | { x: number; y: number },
    /** A spot on the wall, and where on the screen the hand rests on it. The view closes in around it and does not slide away. */
    grip: null as null | { x: number; y: number; nx: number; ny: number },
    /** 1 follows a hand. Lower is a gaze that has nowhere to be. */
    pace: 1,
    /** Tall blocks: how far down the page we are, 0 roof .. 1 street. */
    scroll: 0,
    crane: 0,
    /** For pictures: hold a crossing at this point instead of letting it run. */
    hold: -1,
    get flying() { return !!flight || !!inside },
    get progress() { return inside ? 1 : flight ? (flight.back ? 1 - flight.k : flight.k) : 0 },
    size(w: number, h: number) {
      aspect = w / h
      // On a phone held sideways the whole block would be the size of a stamp, so stand closer and look around instead.
      home.h = L.tall ? 8.5 / aspect : Math.min(Math.max(21.4, 30.6 / aspect), Math.max(11, h / 30))
      home.y = home.h * 0.313
      if (!L.tall) home.h *= spare
      fov = (2 * Math.atan(home.h / 2 / ACROSS)) / PI2
    },
    get metresTall() { return home.h },
    get top() { return Math.max(L.roof + 3.3 - home.h / 2, home.h / 2 - 4.2) },
    get bottom() { return Math.min(v.top, home.h / 2 - home.h * 0.235) },
    /** Where the eyes are right now, behind or ahead of the head. */
    get lookX() { return quick.x },
    get lookY() { return quick.y },
    /** Pull the street along by this much of the screen's height, the way a thumb does. */
    pull(x: number, y: number) {
      const room = reach()
      v.aim.x = clamp(v.aim.x - (x * home.h) / room.x, -1, 1)
      v.aim.y = clamp(v.aim.y + (y * home.h) / (v.aim.y > 0 || y > 0 ? room.up : room.down), -1, 1)
    },
    settle() { place(1, 0) },
    /** Back at your own window at once, whatever you were doing. */
    home() { flight = null; inside = null; v.grip = null; slip.set(0, 0); place(1, 0) },
    fly(r: Room, back: boolean, seconds: number) {
      const wide = WIDE
      const t = Math.tan((wide * PI2) / 2)
      const [cl, cb, cr, ct] = r.cut
      const w = (cr - cl) * r.w, h = (ct - cb) * r.h
      // Far enough in that the window frame has gone past you, which leaves a little of the picture to spare on each side.
      const dist = Math.min(h / 2 / t, w / 2 / (t * aspect)) * 0.6
      const spareX = w / 2 - dist * t * aspect * 1.03, spareY = h / 2 - dist * t * 1.03
      const midX = r.at.x + ((cl + cr) / 2 - 0.5) * r.w, midY = r.at.y + ((cb + ct) / 2 - 0.5) * r.h
      const to = new THREE.Vector3(clamp(r.way.x, midX - spareX, midX + spareX), clamp(r.way.y, midY - spareY, midY + spareY), r.at.z + dist)
      // Somebody in a hurry turns round halfway home, so start from wherever the head is, looking wherever it looks.
      const midway = !back && !!flight
      const from = midway ? camera.position.clone() : eye.clone()
      const turn = back ? new THREE.Vector3() : new THREE.Vector3(camera.rotation.x, camera.rotation.y, camera.rotation.z)
      const { o } = r
      inside = null
      v.grip = null
      slip.set(0, 0)
      return new Promise<void>((done) => {
        flight = {
          k: 0, seconds, back, from, turn, to, fov: midway ? camera.fov : fov, wide, done,
          via: new THREE.Vector3(lerp(from.x, o.x, 0.25), lerp(from.y, o.y, 0.12), midway ? lerp(from.z, o.z + 4.4, 0.4) : ACROSS * 0.66),
          via2: new THREE.Vector3(r.way.x, r.way.y + 0.05, o.z + 4.4),
        }
        if (back) step(0, 0)
      })
    },
    update: step,
  }

  /** How far the head can go before there is nothing more to see on that side. */
  const room = { x: 1, up: 1, down: 1.35 }
  function reach() {
    const half = (home.h / 2) * (1 - (lean * 3.6) / ACROSS)
    room.x = Math.max(0.7, L.span + 1.1 - half * aspect)
    room.up = Math.max(0.6, L.roof + 2.6 - (home.y + half))
    return room
  }

  function rest(t: number, out: THREE.Vector3) {
    if (L.tall) {
      out.set(clamp(look.x, -1, 1) * 0.16, lerp(v.top, v.bottom, v.scroll) + v.crane, ACROSS)
    } else {
      const { x, up, down } = reach()
      out.set(look.x * x, home.y - lean * 0.75 + look.y * (look.y > 0 ? up : down) + v.crane, ACROSS - lean * 3.6)
    }
    if (!reduced) out.add(breathe(t))
    return out
  }

  const speed = new THREE.Vector2()
  const air = new THREE.Vector3()
  const breathe = (t: number) => air.set(drift(t * 0.11, 3) * 0.12, drift(t * 0.13, 8) * 0.07 + Math.sin(t * 1.15) * 0.008, 0)

  function place(dt: number, t: number) {
    const slow = reduced ? 30 : 2.3 * v.pace
    look.x = damp(look.x, v.aim.x, slow, dt)
    look.y = damp(look.y, v.aim.y, slow, dt)
    quick.x = damp(quick.x, v.aim.x, 7 * v.pace, dt)
    quick.y = damp(quick.y, v.aim.y, 7 * v.pace, dt)
    lean = damp(lean, reduced ? 0.5 : v.want, 1.7 * v.pace, dt)
    near = damp(near, v.peer && !reduced && !L.tall ? 1 : 0, v.peer ? 6 : 2.5, dt)
    if (v.peer) { toward.x = damp(toward.x, v.peer.x, 5, dt); toward.y = damp(toward.y, v.peer.y, 5, dt) }
    rest(t, eye)
    const dx = toward.x - eye.x, dy = toward.y - eye.y
    eye.x += dx * 0.035 * near; eye.y += dy * 0.035 * near; eye.z -= 0.75 * near
    const turn = reduced || L.tall ? 0 : 1
    const rx = (quick.y - look.y) * 0.012 * turn + dy * 0.0016 * near, ry = -(quick.x - look.x) * 0.016 * turn - dx * 0.0016 * near
    const g = v.grip
    if (g) {
      const tan = home.h / 2 / ACROSS
      if (reduced) air.set(0, 0, 0)
      else breathe(t)
      const x = g.x - eye.z * (g.nx * tan * aspect - ry) - eye.x + air.x, y = g.y - eye.z * (g.ny * tan + rx) - eye.y + air.y
      if (hold.of !== g) { hold.of = g; hold.since = -dt; hold.vx = speed.x; hold.vy = speed.y; hold.x = x - slip.x; hold.y = y - slip.y }
      hold.since += dt
      // Whatever way the head still had comes to an end softly.
      const glide = (1 - Math.exp(-9 * hold.since)) / 9
      slip.set(x - hold.x + hold.vx * glide, y - hold.y + hold.vy * glide)
    } else { slip.x = damp(slip.x, 0, 1.3, dt); slip.y = damp(slip.y, 0, 1.3, dt) }
    eye.x += slip.x; eye.y += slip.y
    if (dt > 0) speed.set((eye.x - camera.position.x) / dt, (eye.y - camera.position.y) / dt).clampLength(0, 6)
    camera.position.copy(eye)
    camera.rotation.set(rx, ry, reduced ? 0 : drift(t * 0.17, 21) * 0.0016)
    camera.fov = fov
    camera.updateProjectionMatrix()
  }

  function step(dt: number, t: number) {
    if (!flight) {
      if (!inside) return place(dt, t)
      // Through the glass, and still going, ever more slowly, until the room itself takes over.
      inside.since += dt
      camera.position.copy(inside.at)
      return creep(inside.since)
    }
    const f = flight
    f.k = v.hold >= 0 ? v.hold : Math.min(1, f.k + dt / f.seconds)
    let k = f.back ? 1 - f.k : f.k
    if (f.back) { rest(t, f.from); look.x = damp(look.x, v.aim.x, 1.2, dt); look.y = damp(look.y, v.aim.y, 1.2, dt); lean = damp(lean, v.want, 1.2, dt) }
    // Slow to leave, quick over the street, slow again only once inside.
    const e = f.back ? k * k * k * (k * (k * 6 - 15) + 10) : lerp(k * k * (3 - 2 * k), 1 - Math.pow(1 - k, 2.2) * (1 - k * k * 0.2), k * k * 0.55)
    const s = 1 - e
    p.set(0, 0, 0).addScaledVector(f.from, s * s * s).addScaledVector(f.via, 3 * s * s * e).addScaledVector(f.via2, 3 * s * e * e).addScaledVector(f.to, e * e * e)
    const calm = 1 - e
    p.x += Math.sin(k * 7.3) * 0.05 * calm; p.y += Math.sin(k * 9.7 + 1) * 0.05 * calm
    camera.position.copy(p)
    const w = e * e * e
    camera.fov = lerp(f.fov, f.wide, w)
    const heading = Math.sin(Math.PI * Math.min(1, e * 1.05)) * 0.5
    const dx = f.to.x - p.x, dy = f.to.y - p.y, dz = Math.max(3, p.z - f.to.z)
    const kept = f.back ? 0 : s * s * s
    camera.rotation.set((dy / dz) * heading + f.turn.x * kept, (-dx / dz) * heading + f.turn.y * kept, (-(f.to.x - f.from.x) * 0.0022) * Math.sin(Math.PI * k) + f.turn.z * kept)
    if (!f.back) creep(Math.max(0, f.k - LAND) * f.seconds)
    else camera.updateProjectionMatrix()
    if (f.k >= 1 && v.hold < 0) {
      if (f.back) eye.copy(p)
      else inside = { at: f.to.clone(), since: (1 - LAND) * f.seconds }
      flight = null
      f.done()
    }
  }

  function creep(seconds: number) {
    camera.fov = (flight ? camera.fov : WIDE) - 9 * (1 - Math.exp(-(seconds * seconds) / (seconds + 1.2) / 5))
    camera.updateProjectionMatrix()
  }
  return v
}
export type View = ReturnType<typeof view>
