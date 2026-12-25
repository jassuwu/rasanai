import type * as THREE from 'three/webgpu'

export const FINGERS = ['thumb', 'index', 'middle', 'ring', 'pinky'] as const
export type Finger = (typeof FINGERS)[number]
export type Tip = Finger | 'palm'
export type Side = 'left' | 'right'
export type SkinTone = 'porcelain' | 'fair' | 'olive' | 'brown' | 'deep'
export type Sleeve = 'none' | 'school' | 'sweater' | 'shirt'

/** Degrees. Zero is a dead straight finger lying along -Z. */
export interface FingerPose {
  /** knuckle flexion, negative bends back */
  mcp: number
  pip: number
  dip: number
  /** sideways, positive toward the thumb */
  spread: number
}
export interface ThumbPose {
  /** angle of the thumb metacarpal away from the fingers, in the plane of the palm */
  out: number
  /** how far it drops below the plane of the palm */
  drop: number
  /** roll about its own length; larger turns the pad toward the fingers */
  roll: number
  mcp: number
  ip: number
}
export interface HandPose {
  thumb?: Partial<ThumbPose>
  index?: Partial<FingerPose>
  middle?: Partial<FingerPose>
  ring?: Partial<FingerPose>
  pinky?: Partial<FingerPose>
  /** 0..1, folds the ring and pinky metacarpals in to hollow the palm */
  cup?: number
  /** degrees the hand bends at the wrist relative to the forearm: up is positive */
  wrist?: number
}

export type PoseName =
  | 'rest' | 'open' | 'point' | 'pinch' | 'grip' | 'cup' | 'flat' | 'spread' | 'plunge' | 'wave'
  | 'holdMatch' | 'holdPen' | 'holdHandle'

export interface Capsule {
  /** the joint this segment starts at */
  joint: string
  finger: Finger | 'palm' | 'arm'
  a: THREE.Vector3
  b: THREE.Vector3
  r: number
}

export interface PalmPatch {
  /** welded region in root space (wrist origin, fingers -Z, palm facing -Y); position, normal, uv, skinIndex, skinWeight */
  geometry: THREE.BufferGeometry
  /** metres of skin per one uv unit, the same in u and v */
  scale: number
  /** write the current posed positions (and normals) of the patch, in root space or in world space */
  follow(position: Float32Array, normal?: Float32Array | null, space?: 'root' | 'world'): void
}

export interface SkinUniforms {
  /** 0..1 water or sweat film */
  wetness: { value: number }
  /** 0..1 flour or chalk, settling on raised skin first */
  dusting: { value: number }
  dustColor: { value: THREE.Color }
  /** 0..1 raises follicles on the back of the hand and arm */
  goosebumps: { value: number }
  /** 0..1 arm hair lying flat to standing up */
  hair: { value: number }
  /** -1 cold and pale .. 0 .. 1 hot and red */
  flush: { value: number }
  /** strength of light bleeding through thin flesh */
  glow: { value: number }
}

export interface ReachOptions {
  tip?: Tip
  /** heading of the fingers over the surface; worked out from the elbow when omitted */
  forward?: THREE.Vector3
  /** seconds the hand trails its target, default 0.07 */
  lag?: number
  /** metres the pad sinks into (positive) or hovers over (negative) the surface */
  press?: number
  /** degrees added to the angle between hand and surface */
  pitch?: number
}
