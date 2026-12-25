import * as THREE from 'three/webgpu'
import type { Look } from '@core/stage'
import type { Room } from '@core/audio'
import type { Hold } from './body.ts'
import type { Bounce } from './bounce.ts'
import type { Grip } from './grip.ts'
import type { Sound } from './sound.ts'

/** The same five lamps light every place, so that nothing recompiles when one night turns into another. */
export interface Rig {
  /** Shadow, 2048. */
  key: THREE.SpotLight
  /** Shadow, 1024. */
  second: THREE.SpotLight
  /** Shadow, 1024. Off unless a place asks for it. */
  side: THREE.SpotLight
  /** What the whole room gives back. Screen-space occlusion darkens its corners. */
  room: THREE.HemisphereLight
  /** Bounce and glow, no shadow. */
  fill: Bounce[]
  /** Strength of the light worked out from the picture, and what it is when nobody touches it. */
  gi: { value: number }
  still: number
}

/** A handrail as a polyline. The hand rides it, and lets go in the gaps between rails. */
export interface Rail {
  points: THREE.Vector3[]; mat: 'wood' | 'metal' | 'rope'; radius: number
  /** Metres at either end that the palm keeps clear of: there is a post in the way. */
  start?: number; stop?: number
}

export interface Live {
  t: number
  dt: number
  /** Progress along the holds, in treads. */
  along: number
  eye: THREE.Vector3
}

/** What a press means when there is nowhere left to walk. */
export interface Act {
  /** True while there is still something here to do. */
  press(noise: Sound): boolean
  release(): void
  readonly over: boolean
  readonly gaze: THREE.Vector3 | null
  frame(dt: number, t: number, g: Grip, noise: Sound, eye: THREE.Vector3, heading: THREE.Vector3, rig: Rig): void
}

export interface Place {
  act?: Act
  name: string
  group: THREE.Group
  holds: Hold[]
  rails: Rail[]
  /** What the floor does to you here. */
  trick: 'early' | 'extra' | 'none'
  /** Index of the hold where it happens. */
  at: number
  look: Partial<Look>
  env: number
  fog?: { color: string; density: number }
  room: Room
  /** Points the shared lamps. Called once on arrival. */
  light(rig: Rig): void
  /** Every frame while you are here. */
  live?(rig: Rig, l: Live): void
  /** Where the eyes want to rest at this point of the walk. True when it has an opinion. */
  gaze?(along: number, out: THREE.Vector3): void
  /** A foot arrived here, this hard. */
  touch?(hold: number, power: number, t: number): void
  sources: Record<string, THREE.Vector3>
  dispose(): void
}

/** Loaded the first time someone asks, shared after that. */
export const once = <T>(make: () => Promise<T>) => { let p: Promise<T> | null = null; return () => (p ??= make()) }

export const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z)

export function aim(l: THREE.SpotLight, from: THREE.Vector3, to: THREE.Vector3, o: { color: string; lux: number; angle: number; soft?: number; near?: number; far?: number; blur?: number }) {
  const d = from.distanceTo(to)
  l.position.copy(from)
  l.target.position.copy(to)
  l.color.set(o.color)
  l.intensity = l.userData.base = o.lux * d * d
  l.angle = o.angle
  l.penumbra = o.soft ?? 0.2
  l.distance = 0
  l.decay = 2
  const s = l.shadow
  s.camera.near = o.near ?? Math.max(0.1, d * 0.3)
  s.camera.far = o.far ?? d * 2
  s.radius = o.blur ?? 3
  s.autoUpdate = true
  l.updateMatrixWorld()
  l.target.updateMatrixWorld()
  s.needsUpdate = true
}

export function glow(l: Bounce, at: THREE.Vector3, color: string, power: number, reach: number, size = 0.5) {
  l.position.copy(at)
  l.color.set(color)
  l.intensity = l.userData.base = power
  l.distance = reach
  l.size = size
}

export function toss(group: THREE.Object3D) {
  group.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh && m.userData.own !== false) m.geometry.dispose() })
}
