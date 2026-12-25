import { Plane, Raycaster, Vector2, Vector3, type Camera, type Intersection, type Object3D } from 'three/webgpu'
import { damp } from './feel.ts'

/** One smoothed idea of "where the hand is", for mouse, pen and finger alike. */
export interface Pointer {
  /** Raw, -1..1, y up. */
  raw: Vector2
  /** Smoothed the way a wrist would. */
  at: Vector2
  /** Screen heights per second, smoothed. */
  velocity: Vector2
  speed: number
  down: boolean
  /** 0..1. Pens and some touchscreens report it; a mouse ramps up while held. */
  pressure: number
  /** Seconds since it was pressed / since it last moved. */
  held: number
  still: number
  /** Has it been used at all? Before that, scenes may move on their own. */
  touched: boolean
  type: string
  wheel: number
  keys: ReadonlySet<string>
  on(ev: 'down' | 'up' | 'move' | 'tap', f: (p: Pointer) => void): () => void
  ray(camera: Camera): Raycaster
  hit(camera: Camera, on: Object3D | Object3D[], recursive?: boolean): Intersection | null
  onPlane(camera: Camera, plane: Plane, out?: Vector3): Vector3 | null
  smoothing: number
}

export function pointer(stage: { canvas: HTMLElement; tick(f: (dt: number, t: number) => void, order?: number): () => void }): Pointer {
  const caster = new Raycaster()
  const listeners = { down: new Set<any>(), up: new Set<any>(), move: new Set<any>(), tap: new Set<any>() }
  const keys = new Set<string>()
  const prev = new Vector2()
  let travelled = 0
  let real = 0
  let first = true
  let wheel = 0
  const p: Pointer = {
    raw: new Vector2(), at: new Vector2(), velocity: new Vector2(), speed: 0, down: false, pressure: 0, held: 0, still: 0,
    touched: false, type: 'mouse', wheel: 0, keys, smoothing: 18,
    on(ev, f) { listeners[ev].add(f); return () => listeners[ev].delete(f) },
    ray(camera) { caster.setFromCamera(p.at, camera); return caster },
    hit(camera, on, recursive = true) {
      caster.setFromCamera(p.at, camera)
      return (Array.isArray(on) ? caster.intersectObjects(on, recursive) : caster.intersectObject(on, recursive))[0] ?? null
    },
    onPlane(camera, plane, out = new Vector3()) { caster.setFromCamera(p.at, camera); return caster.ray.intersectPlane(plane, out) },
  }
  const place = (e: PointerEvent) => {
    p.raw.set((e.clientX / innerWidth) * 2 - 1, 1 - (e.clientY / innerHeight) * 2)
    p.type = e.pointerType
    if (first || (e.type === 'pointerdown' && e.pointerType === 'touch')) { p.at.copy(p.raw); prev.copy(p.raw); first = false }
  }
  const el = stage.canvas
  el.style.touchAction = 'none'
  window.addEventListener('pointermove', (e) => {
    travelled += Math.abs(e.movementX) + Math.abs(e.movementY)
    place(e)
    p.touched = true
    p.still = 0
    real = e.pressure
    for (const f of listeners.move) f(p)
  }, { passive: true })
  el.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return
    place(e)
    try { el.setPointerCapture(e.pointerId) } catch {}
    p.down = true
    p.touched = true
    p.held = 0
    p.still = 0
    travelled = 0
    real = e.pressure
    for (const f of listeners.down) f(p)
  })
  const up = () => {
    if (!p.down) return
    p.down = false
    for (const f of listeners.up) f(p)
    if (p.held < 0.35 && travelled < 12) for (const f of listeners.tap) f(p)
  }
  window.addEventListener('pointerup', up)
  window.addEventListener('pointercancel', up)
  window.addEventListener('blur', () => { up(); keys.clear() })
  el.addEventListener('contextmenu', (e) => e.preventDefault())
  el.addEventListener('wheel', (e) => { e.preventDefault(); wheel += e.deltaY / 100 }, { passive: false })
  window.addEventListener('keydown', (e) => keys.add(e.code))
  window.addEventListener('keyup', (e) => keys.delete(e.code))

  stage.tick((dt) => {
    p.at.x = damp(p.at.x, p.raw.x, p.smoothing, dt)
    p.at.y = damp(p.at.y, p.raw.y, p.smoothing, dt)
    const vx = ((p.at.x - prev.x) * innerWidth) / innerHeight / 2 / dt
    const vy = (p.at.y - prev.y) / 2 / dt
    prev.copy(p.at)
    p.velocity.x = damp(p.velocity.x, vx, 20, dt)
    p.velocity.y = damp(p.velocity.y, vy, 20, dt)
    p.speed = p.velocity.length()
    p.held = p.down ? p.held + dt : p.held
    p.still += dt
    // A mouse always says 0.5, which means "I don't know".
    const want = !p.down ? 0 : real > 0 && real !== 0.5 ? real : Math.min(1, 0.45 + p.held * 0.8)
    p.pressure = damp(p.pressure, want, 14, dt)
    p.wheel = wheel
    wheel = 0
  }, -100)
  return p
}
