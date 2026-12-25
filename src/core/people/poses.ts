import * as THREE from 'three/webgpu'
import type { ClipName } from './clips.ts'
import type { FaceShape } from './face.ts'
import type { Chain, Rig, Side } from './rig.ts'

export type PoseName =
  | 'seated' | 'asleepLeft' | 'asleepRight' | 'driving' | 'headDown' | 'lookUp' | 'holdStrap' | 'holdStrapLeft' | 'handsInPockets'
  | 'leanBack' | 'slump' | 'huddle'

export interface Hold { at: THREE.Vector3; turn: THREE.Quaternion; pole: THREE.Vector3; /** `at` moves with this bone */ on?: Chain }
export interface Pose {
  /** still frame the pose is built on, and which half of the body takes it */
  still?: { clip: ClipName; time: number; legs: boolean; arms: boolean; trunk: number }
  /** extra turns in body space, degrees: forward, to the person's left, tipped to the person's left */
  turn: [bone: Chain, forward: number, left: number, tip: number][]
  /** whole body, metres and degrees */
  shift?: { at: [number, number, number]; forward: number }
  hold?: Partial<Record<Side, Hold>>
  fingers?: Record<string, THREE.Quaternion>
  face?: Partial<Record<FaceShape, number>>
  /** eyes shut, gaze off, slow breath */
  asleep?: boolean
}

const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z)
const mirror = (p: Pose['turn']): Pose['turn'] => p.map(([b, f, l, t]) => [b, f, -l, -t])

export function pose(name: PoseName, rig: Rig): Pose {
  const P = rig.body.restP
  const s = rig.body.leg / 0.9
  const hand = (side: Side, at: THREE.Vector3, along: THREE.Vector3, palm: THREE.Vector3, pole: THREE.Vector3): Hold => {
    const m = side === 'L' ? 1 : -1
    for (const x of [at, along, palm, pole]) x.x *= m
    return { at, turn: rig.handFacing(side, along, palm, new THREE.Quaternion()), pole }
  }
  const asleep: Pose['turn'] = [['spine1', 3, 0, 3], ['chest', 4, 0, 5], ['neck', 8, 0, 15], ['head', 10, -7, 21]]
  const sleepFace: Pose['face'] = { blinkL: 1, blinkR: 1, jawOpen: 0.06, browInnerUp: 0.1 }
  switch (name) {
    case 'seated':
      return { still: { clip: 'sitBreathe', time: 1, legs: true, arms: true, trunk: 1 }, turn: [] }
    case 'asleepLeft':
      return { turn: asleep, face: sleepFace, asleep: true }
    case 'asleepRight':
      return { turn: mirror(asleep), face: sleepFace, asleep: true }
    case 'driving': {
      // A wheel 38 cm across, its top leaning 25 degrees away. Left hand at ten, right just under three.
      const y = P.chest.y - P.hips.y + 0.6 * s - 0.17, z = 0.47 * s, lean = 25 * (Math.PI / 180)
      const grip = (side: Side, up: number): Hold => {
        const x = Math.cos(up) * 0.19, h = Math.sin(up) * 0.19
        // the rim crosses the palm, so the wrist sits a little outside it and a palm's length behind
        return hand(side, v(x + 0.026, y + h * Math.cos(lean) - 0.004, z + h * Math.sin(lean) - 0.088), v(0.06, 0.06, 1), v(-1, 0.02, 0.06), v(0.55, -1, -0.2))
      }
      return {
        still: { clip: 'sitBreathe', time: 1, legs: true, arms: false, trunk: 1 },
        turn: [['spine', -5, 0, 0], ['spine1', -3, 0, 0], ['neck', 4, 0, 0]],
        hold: { L: grip('L', 0.36), R: grip('R', -0.1) },
        fingers: { ...rig.curl('L', [0.5, 0.6, 0.64, 0.66, 0.68]), ...rig.curl('R', [0.5, 0.58, 0.62, 0.66, 0.68]) },
      }
    }
    case 'headDown':
      return { turn: [['chest', 4, 0, 0], ['neck', 14, 0, 0], ['head', 17, 0, 0]], face: { lidsDown: 0.35 } }
    case 'lookUp':
      return { turn: [['chest', -5, 0, 0], ['neck', -14, 0, 0], ['head', -18, 0, 0]], face: { browUp: 0.15 } }
    case 'holdStrap':
    case 'holdStrapLeft': {
      const side: Side = name === 'holdStrap' ? 'R' : 'L'
      return {
        turn: [['chest', 0, 0, side === 'R' ? 2 : -2]],
        hold: { [side]: hand(side, v(0.21 * s, P.head.y + 0.27 * s, 0.17 * s), v(-0.1, 0.95, 0.12), v(-0.35, 0.05, 0.9), v(0.75, -0.2, 0.65)) },
        fingers: rig.curl(side, [0.6, 0.8, 0.85, 0.88, 0.9]),
      }
    }
    case 'handsInPockets': {
      // the hand goes in at the hip and lies inside the thigh, where no cloth can show it
      const pocket = (side: Side): Hold => ({ ...hand(side, v(0.158 * s, P.hips.y - 0.075 * s, 0.03), v(-0.36, -0.92, 0.04), v(-0.88, 0.34, -0.3), v(0.55, -0.1, -0.85)), on: 'hips' })
      const c: [number, number, number, number, number] = [0.5, 0.45, 0.5, 0.5, 0.55]
      return { turn: [['shoulderL', 0, 0, -1.5], ['shoulderR', 0, 0, 1.5]], hold: { L: pocket('L'), R: pocket('R') }, fingers: { ...rig.curl('L', c), ...rig.curl('R', c) } }
    }
    case 'leanBack':
      return { shift: { at: [0, -0.012, -0.05], forward: -7 }, turn: [['spine', 3, 0, 0], ['chest', 3, 0, 0], ['neck', 3, 0, 0], ['head', 1, 0, 0]] }
    case 'slump':
      return { turn: [['spine', 5, 0, 0], ['spine1', 6, 0, 0], ['chest', 6, 0, 0], ['neck', 4, 0, 0], ['head', -8, 0, 0]] }
    case 'huddle':
      // cold and wet: shoulders up, elbows in, chin down
      return { turn: [['spine1', 3, 0, 0], ['chest', 4, 0, 0], ['shoulderL', 0, 0, -9], ['shoulderR', 0, 0, 9], ['armL', 0, 0, 5], ['armR', 0, 0, -5], ['neck', 7, 0, 0], ['head', -2, 0, 0]], face: { squint: 0.2, mouthPress: 0.25 } }
  }
}
