// Where the hands are and how they hold things. The rig does the bones; this decides what a person would do.
import * as THREE from 'three/webgpu'
import { lights, positionWorld, smoothstep } from 'three/tsl'
import { hand, type Hand, type HandPose } from '@core/hand'
import { NEAR } from './light'
import { touched } from './age'
import { flameAt } from './gleam'

// Both were solved on the rig until thumb and finger met across what they hold: 16.5 mm of box, 2 mm of match.
/** Thumb on the label, one finger behind it, the rest apart underneath: the box is held by its left end so both strikers are free. */
export const HOLD_BOX: HandPose = {
  thumb: { out: 30, drop: 46.1, roll: 93.2, mcp: 21.4, ip: 13.2 }, index: { mcp: 44, pip: 42.4, dip: 31, spread: -8 }, middle: { mcp: 42, pip: 40, dip: 20, spread: -6 },
  ring: { mcp: 46, pip: 46, dip: 26, spread: -10 }, pinky: { mcp: 46, pip: 48, dip: 28, spread: -18 }, cup: 0.5, wrist: 6,
}
/** Pad to pad and nearly straight, the other three folded away: bent any more, thumb and finger make a ring you look through. */
export const HOLD_MATCH: HandPose = {
  thumb: { out: 14, drop: 52, roll: 96.6, mcp: 10, ip: 10 }, index: { mcp: 62, pip: 32, dip: 11.9, spread: -8 }, middle: { mcp: 70, pip: 84, dip: 46, spread: -1 },
  ring: { mcp: 76, pip: 90, dip: 48, spread: -3 }, pinky: { mcp: 80, pip: 86, dip: 46, spread: -6 }, cup: 0.5, wrist: 12,
}

/** A pinch, measured on the rig itself: from thumb to finger, from wrist to pinch, and where between them. */
export interface Grip { across: THREE.Vector3; along: THREE.Vector3; mid: THREE.Vector3; gap: number }

export function measure(h: Hand, finger: 'index' | 'middle' = 'index'): Grip {
  const life = h.life
  h.life = 0
  h.root.position.set(0, 0, 0)
  h.root.quaternion.identity()
  h.snap()
  const a = h.tip('thumb', new THREE.Vector3()), b = h.tip(finger, new THREE.Vector3())
  h.life = life
  const mid = a.clone().lerp(b, 0.5)
  return { across: b.sub(a), along: mid.clone().normalize(), mid, gap: b.length() }
}

const m1 = new THREE.Matrix4(), m2 = new THREE.Matrix4(), x = new THREE.Vector3(), y = new THREE.Vector3(), z = new THREE.Vector3()
function frame(across: THREE.Vector3, along: THREE.Vector3, out: THREE.Matrix4) {
  x.copy(across).normalize()
  y.copy(along).addScaledVector(x, -along.dot(x)).normalize()
  z.crossVectors(x, y)
  return out.makeBasis(x, y, z)
}
/** Turns the hand so that its pinch closes along `across` and its fingers come in along `along`. */
export function turnTo(g: Grip, across: THREE.Vector3, along: THREE.Vector3, out: THREE.Quaternion) {
  return out.setFromRotationMatrix(frame(across, along, m1).multiply(frame(g.across, g.along, m2).transpose()))
}

export async function pair(...glow: THREE.Light[]) {
  const [right, left] = await Promise.all([hand({ side: 'right', skin: 'brown', sleeve: 'sweater', pose: HOLD_MATCH }), hand({ side: 'left', skin: 'brown', sleeve: 'sweater', pose: HOLD_BOX })])
  const box = measure(left)
  const stick = measure(right)
  for (const h of [right, left]) { near(h.root, ...glow); h.skin.glow.value = 2.8 }
  return { right, left, grips: { box, stick } }
}

/** A flame a few centimetres away turns the oil on skin into white streaks. In this eye it stays skin. */
function dull(m: any) {
  const make = m.setupLightingModel
  m.setupLightingModel = () => {
    const model = make()
    const flesh = model.f
    // The flame reaches through the fingers that hold the stick. The folded ones have a palm between them and it.
    const far = positionWorld.sub(flameAt).length()
    const by = smoothstep(0.1, 0.055, far).mul(0.94).add(0.06).add(smoothstep(0.066, 0.036, far).mul(0.9))
    model.f = () => { const f = flesh(); return { ...f, rough: f.rough.max(0.66), shine: f.shine.mul(0.6), depth: f.depth.max(0.0042), glow: f.glow.mul(by) } }
    return model
  }
}

const seen = new Set<THREE.Material>()
/** Close to the flame everything is lit by a softened copy of it, with the hand's own shadow and nothing of the room's. */
export function near(root: THREE.Object3D, ...glow: THREE.Light[]) {
  const own = lights(glow)
  root.traverse((o) => {
    o.layers.set(NEAR)
    const m = o as THREE.Mesh
    if (!m.isMesh) return
    for (const x of Array.isArray(m.material) ? m.material : [m.material]) {
      if (seen.has(x)) continue
      seen.add(x)
      ;(x as any).lightsNode = own
      if (!root.name.startsWith('hand')) continue
      if (x.name === 'skin') dull(x)
      touched(x, undefined, x.name === 'nails', x.name === 'skin')
    }
  })
}
export type { Hand }
