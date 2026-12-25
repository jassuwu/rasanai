import { Vector3 } from 'three/webgpu'

/** Frame-rate independent approach. `rate` is roughly how many times per second it closes most of the gap. */
export function damp(from: number, to: number, rate: number, dt: number) {
  return to + (from - to) * Math.exp(-rate * dt)
}
export function dampV(v: Vector3, to: Vector3, rate: number, dt: number) {
  const k = 1 - Math.exp(-rate * dt)
  v.x += (to.x - v.x) * k
  v.y += (to.y - v.y) * k
  v.z += (to.z - v.z) * k
  return v
}
export const clamp = (x: number, a = 0, b = 1) => (x < a ? a : x > b ? b : x)
export const lerp = (a: number, b: number, k: number) => a + (b - a) * k
export const remap = (x: number, a: number, b: number, c = 0, d = 1) => c + (d - c) * clamp((x - a) / (b - a))
export const smooth = (x: number, a = 0, b = 1) => { const k = clamp((x - a) / (b - a)); return k * k * (3 - 2 * k) }
export const ease = {
  in: (k: number) => k * k * k,
  out: (k: number) => 1 - (1 - k) ** 3,
  inOut: (k: number) => (k < 0.5 ? 4 * k * k * k : 1 - (-2 * k + 2) ** 3 / 2),
  back: (k: number) => 1 + 2.7 * (k - 1) ** 3 + 1.7 * (k - 1) ** 2,
}

/** A spring with mass. `hz` is how quick it is, `bounce` 0 settles without overshoot, 1 never settles. */
export interface Spring { value: number; velocity: number; target: number; hz: number; bounce: number; step(dt: number): number; kick(v: number): void; set(v: number): void }
export function spring(value = 0, hz = 3, bounce = 0): Spring {
  return {
    value, velocity: 0, target: value, hz, bounce,
    step(dt) {
      const n = Math.max(1, Math.ceil(dt * this.hz * 12))
      const h = dt / n
      const w = this.hz * Math.PI * 2
      const c = 2 * w * (1 - this.bounce)
      for (let i = 0; i < n; i++) {
        this.velocity += (w * w * (this.target - this.value) - c * this.velocity) * h
        this.value += this.velocity * h
      }
      return this.value
    },
    kick(v) { this.velocity += v },
    set(v) { this.value = this.target = v; this.velocity = 0 },
  }
}
export interface Spring3 { value: Vector3; velocity: Vector3; target: Vector3; hz: number; bounce: number; step(dt: number): Vector3; set(v: Vector3): void }
export function spring3(value = new Vector3(), hz = 3, bounce = 0): Spring3 {
  return {
    value: value.clone(), velocity: new Vector3(), target: value.clone(), hz, bounce,
    step(dt) {
      const n = Math.max(1, Math.ceil(dt * this.hz * 12))
      const h = dt / n
      const w = this.hz * Math.PI * 2
      const c = 2 * w * (1 - this.bounce)
      const { value: p, velocity: v, target: t } = this
      for (let i = 0; i < n; i++) {
        v.x += (w * w * (t.x - p.x) - c * v.x) * h
        v.y += (w * w * (t.y - p.y) - c * v.y) * h
        v.z += (w * w * (t.z - p.z) - c * v.z) * h
        p.addScaledVector(v, h)
      }
      return p
    },
    set(v) { this.value.copy(v); this.target.copy(v); this.velocity.set(0, 0, 0) },
  }
}

/** Seeded random. Same seed, same scene, on every machine. */
export function random(seed: number | string = 1) {
  let s = typeof seed === 'number' ? seed >>> 0 : [...seed].reduce((h, c) => Math.imul(h ^ c.charCodeAt(0), 16777619), 2166136261) >>> 0
  const next = () => {
    s = (s + 0x6d2b79f5) >>> 0
    let t = Math.imul(s ^ (s >>> 15), 1 | s)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
  return Object.assign(next, {
    range: (a: number, b: number) => a + (b - a) * next(),
    int: (a: number, b: number) => a + Math.floor(next() * (b - a + 1)),
    pick: <T>(list: readonly T[]) => list[Math.floor(next() * list.length)],
    normal: () => Math.sqrt(-2 * Math.log(1 - next())) * Math.cos(6.283185 * next()),
    chance: (p: number) => next() < p,
  })
}

/** Smooth 1-D wandering in -1..1. Different seeds never correlate. */
export function wander(t: number, seed = 0) {
  const i = Math.floor(t)
  const f = t - i
  const k = f * f * f * (f * (f * 6 - 15) + 10)
  return lerp(hash(i, seed), hash(i + 1, seed), k)
}
/** Two octaves of it: a hand, a breath, a handheld camera. */
export const drift = (t: number, seed = 0) => (wander(t, seed) * 0.7 + wander(t * 2.17 + 9.1, seed + 31) * 0.3)
function hash(i: number, seed: number) {
  let h = Math.imul((i | 0) ^ Math.imul(seed + 101, 374761393), 668265263)
  h = Math.imul(h ^ (h >>> 13), 1274126177)
  return ((h ^ (h >>> 16)) >>> 0) / 2147483648 - 1
}

/** Script a scene as plain async code that runs on scene time. */
export interface Story {
  wait(seconds: number): Promise<void>
  until(test: () => boolean, atMost?: number): Promise<boolean>
  over(seconds: number, f: (k: number) => void, curve?: (k: number) => number): Promise<void>
}
export function story(stage: { tick(f: (dt: number, t: number) => void, order?: number): () => void; readonly time: number }): Story {
  return {
    wait: (seconds) => new Promise((done) => {
      const end = stage.time + seconds
      const off = stage.tick(() => { if (stage.time >= end) { off(); done() } }, -50)
    }),
    until: (test, atMost = Infinity) => new Promise((done) => {
      const end = stage.time + atMost
      const off = stage.tick(() => { if (test()) { off(); done(true) } else if (stage.time >= end) { off(); done(false) } }, -50)
    }),
    over: (seconds, f, curve = (k) => k * k * (3 - 2 * k)) => new Promise((done) => {
      const from = stage.time
      const off = stage.tick(() => {
        const k = clamp((stage.time - from) / seconds)
        f(curve(k))
        if (k >= 1) { off(); done() }
      }, -50)
    }),
  }
}
