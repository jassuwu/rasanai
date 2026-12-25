// What a tap means, from what is under it and what the hands are doing. And the few lines of help, each said once.
import * as THREE from 'three/webgpu'
import type { Pointer } from '@core/pointer'
import type { Stage } from '@core/stage'
import type { Title } from '@core/title'
import type { Body } from './body.ts'
import type { Candle } from './candle.ts'
import type { Flame } from './flame.ts'
import type { Hands } from './hands.ts'
import { DOOR, PLATE_IN, PLATE_OUT, TABLE, TABLE_TOP } from './plan.ts'

const at = new THREE.Vector3(), eye = new THREE.Vector3(), ray = new THREE.Vector3()

export function act(st: Stage, p: Pointer, b: Body, hands: Hands, c: Candle, wick: Flame, t: Title, o: { blow(): void; begun(): boolean }) {
  /** Distance on screen from the pointer to a place, in screen heights. */
  const away = (v: THREE.Vector3, up = 0) => {
    at.copy(v); at.y += up; at.project(st.camera)
    if (at.z > 1) return 9
    return Math.hypot((at.x - p.raw.x) * st.camera.aspect, at.y - p.raw.y) / 2
  }
  const foot = new THREE.Vector2()
  /** The same, but to the nearest part of something upright: a candle is as tall as a hand, not a point. */
  const beside = (v: THREE.Vector3, from: number, to: number) => {
    at.copy(v); at.y += from; at.project(st.camera)
    if (at.z > 1) return 9
    foot.set(at.x * st.camera.aspect, at.y)
    at.copy(v); at.y += to; at.project(st.camera)
    const px = p.raw.x * st.camera.aspect, py = p.raw.y
    const ax = at.x * st.camera.aspect - foot.x, ay = at.y - foot.y
    const k = Math.max(0, Math.min(1, ((px - foot.x) * ax + (py - foot.y) * ay) / Math.max(1e-6, ax * ax + ay * ay)))
    return Math.hypot(foot.x + ax * k - px, foot.y + ay * k - py) / 2
  }
  const near = () => (b.s < 0.12 ? PLATE_IN : b.s > 0.9 ? PLATE_OUT : null)
  const reach = () => { const n = near(); return !!n && !hands.holding && hands.spot.distanceTo(n) < 0.3 }
  /** Is the pointer on the way out, or on the way in? */
  const wants = (): 0 | 1 | null => {
    ray.set(p.raw.x, p.raw.y, 0.5).unproject(st.camera).sub(st.camera.position).normalize()
    eye.copy(st.camera.position)
    if (b.s < 0.5) {
      if (ray.z > -0.05) return null
      // what lies on the table is on the table, whatever is behind it
      const down = ray.y < 0 ? (TABLE_TOP - eye.y) / ray.y : 0
      if (down > 0 && Math.abs(eye.x + ray.x * down - TABLE.x) < 0.75 && Math.abs(eye.z + ray.z * down - TABLE.z) < 0.5) return null
      const k = (-2.6 - eye.z) / ray.z
      const x = eye.x + ray.x * k, y = eye.y + ray.y * k
      return x > DOOR.x0 - 0.12 && x < DOOR.x1 + 0.12 && y < DOOR.h + 0.1 && y > 0 ? 1 : null
    }
    return ray.z > 0.15 ? 0 : null
  }
  type Todo = 'help' | 'strike' | 'take' | 'put' | 'blow' | 'relight' | 'out' | 'in' | null
  function todo(): Todo {
    if (hands.doing === 'striking' || hands.doing === 'burning') return 'help'
    if (hands.doing !== 'nothing') return null
    const way = wants()
    if (hands.holding) {
      const n = near()
      if (beside(c.plate.position, 0.05, 0.16) < 0.075) return wick.level > 0 ? 'blow' : n && !b.walking ? 'relight' : null
      if (n && !b.walking && away(n) < 0.1) return 'put'
    } else if (!b.walking && reach() && beside(hands.spot, 0, 0.16) < 0.14) return wick.level > 0 ? 'take' : 'strike'
    return way === 1 ? 'out' : way === 0 ? 'in' : null
  }
  function perform(w: Todo) {
    if (w === 'help') hands.help()
    else if (w === 'strike') strike()
    else if (w === 'take') { if (!hands.holding) lean(hands.spot); hands.take(); said('take') }
    else if (w === 'put') put()
    else if (w === 'blow') { o.blow(); said('blow') }
    else if (w === 'relight') { put(); later = 0.8 }
    else if (w === 'out') b.go(1)
    else if (w === 'in') b.go(0)
  }
  let later = 0
  /** Nobody can lift a plate off a table from the sofa without leaning over. */
  function lean(n: THREE.Vector3) { const out = b.s > 0.5; b.stoop(at.copy(n).add(ray.set(out ? -0.4 : -0.03, 0.55, out ? 0.3 : 0.54)).clone(), at.copy(n).add(ray.set(0, 0.1, -0.04)).clone(), 9) }
  function put() { const n = near()!; if (hands.put(n)) lean(n) }
  function strike() {
    const n = hands.spot
    const out = b.s > 0.5
    b.stoop(at.copy(n).add(ray.set(out ? -0.36 : -0.02, 0.47, out ? 0.3 : 0.55)).clone(), at.copy(n).add(ray.set(0, 0.13, -0.02)).clone())
    hands.strike()
    said('matches')
  }
  let held = false
  let px = 0
  p.on('down', () => { held = o.begun(); px = p.raw.x })
  p.on('up', () => { if (Math.abs(p.raw.x - px) > 0.2) said('look') })
  p.on('tap', () => { if (held && o.begun()) perform(todo()) })
  window.addEventListener('keydown', (e) => {
    if (!o.begun() || e.repeat || e.metaKey || e.ctrlKey) return
    if (e.code === 'KeyW' || e.code === 'ArrowUp') b.go(1)
    if (e.code === 'KeyS' || e.code === 'ArrowDown') b.go(0)
    if (e.code === 'Space' || e.code === 'Enter') {
      e.preventDefault()
      if (hands.doing !== 'nothing') hands.help()
      else if (hands.holding) { if (wick.level > 0) { if (near()) put() } else perform('relight') }
      else if (reach()) perform(wick.level > 0 ? 'take' : 'strike')
    }
    if (e.code === 'KeyB' && wick.level > 0) o.blow()
  })

  // --- lines
  const done = new Set<string>()
  let line = ''
  /** It has been done, so nobody needs telling, and if it is being said it stops. */
  const said = (k: string) => { done.add(k); if (line === k) { line = ''; t.say('') } }
  const say = (k: string, text: string, seconds = 5) => { if (done.has(k)) return; done.add(k); line = k; t.say(text, seconds); quiet = seconds + 2 }
  let blinded = 0, out = 0, up = false, lit = false
  let quiet = 3.5, was: string = 'nothing', cursor = ''
  const coarse = matchMedia('(pointer: coarse)').matches
  const mouse = () => (p.touched ? p.type === 'mouse' : !coarse)
  return {
    say, said, perform,
    /** The wind had it. */
    lost() { said('shield'); out = 0.01 },
    step(dt: number, now: number, dark: boolean) {
      if (b.s > 0.22) { said('out'); said('door') }
      if (hands.shield > 0.6) said('shield')
      if (hands.doing === 'burning') said('drag')
      if (wick.level > 0.1) { said('wick'); out = 0; if (line === 'again') said('again') } else if (out > 0) out += dt
      if (lit && wick.level === 0 && done.has('blow') && b.s > 0.6) { said('blow'); up = true; quiet = 1.2 }
      lit = wick.level > 0
      if (later > 0) { later -= dt; if (later <= 0) { if (hands.holding) later = 0.05; else strike() } }
      if (p.wheel) { if (p.wheel < -0.4) b.go(1); if (p.wheel > 0.4) b.go(0) }
      if (hands.doing !== was) { was = hands.doing; if (was === 'nothing') b.stoop(null) }
      const w = mouse() && o.begun() ? todo() : null
      const c2 = !w ? '' : w === 'take' || w === 'strike' || w === 'put' || w === 'relight' ? 'grab' : 'pointer'
      if (c2 !== cursor) { cursor = c2; st.canvas.style.cursor = c2 }
      blinded = b.s > 0.9 && hands.holding && wick.level > 0.3 && dark ? blinded + dt : 0
      quiet -= dt
      if (!o.begun() || quiet > 0) return
      if (hands.doing === 'striking') say('drag', mouse() ? 'flick the match along the box' : 'swipe the match along the box', 4)
      else if (hands.doing === 'burning') say('wick', 'now the wick', 3)
      else if (hands.holding && b.s > 0.6 && wick.level > 0 && !done.has('shield')) say('shield', 'hold to put a hand round it', 5)
      else if (blinded > 9 && now < 90 && !done.has('blow')) say('blow', mouse() ? 'click the flame to blow it out' : 'tap the flame to blow it out', 6)
      else if (up && dark && b.s > 0.6 && wick.level === 0) say('up', 'now look up', 4)
      else if (out > 8 && dark && now < 82 && hands.holding) say('again', mouse() ? 'click the candle to light it again' : 'tap the candle to light it again', 5)
      else if (dark && now > 13 && now < 80 && reach() && wick.level === 0) say('matches', b.s < 0.5 ? 'there are matches on the table' : 'the matches are on the stool', 5)
      else if (wick.level > 0 && !hands.holding && reach()) say('take', 'you can take it with you', 5)
      else if (dark && now > 34 && now < 84 && b.s < 0.2) say('out', mouse() ? 'click the door and go out. look up' : 'tap the door and go out. look up', 6)
      else if (!mouse() && !dark) say('look', 'drag to look around', 4)
      else if (!dark && now > -55 && now < -20 && b.s < 0.1) say('door', mouse() ? 'the balcony door is open' : 'tap the door to stand outside', 5)
    },
  }
}
