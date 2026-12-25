// Metres. The stove top is y = 0, the counter lies below it, the wall stands behind.
import { Quaternion, Vector3 } from 'three/webgpu'

/** A tall screen cannot hold a stove and a dabba side by side: the dabba comes round to the front and the handle turns toward you. */
export const TALL = typeof innerWidth === 'number' && innerWidth / innerHeight < 0.85

export const R = 0.088
export const DEPTH = 0.056
export const CURVE = 2.6
export const WALL = 0.0032
export const COUNTER = -0.085
export const WALL_Z = -0.36
export const STOVE = { x0: -0.47, x1: 0.165, z0: -0.2, z1: 0.165 }
export const POT = new Vector3(-0.285, 0.044, -0.075)
export const POT_R = 0.098
export const POT_H = 0.088

/** Surface of the dal, and how wide it is there. */
export const DAL_Y = 0.108
export const DAL_R = 0.0915

/** Where the pan sits when nobody touches it: bottom of the bowl, resting in the trivet. */
export const PAN_REST = new Vector3(0, 0.037, 0)

/** Low evening sun, from the scene toward the light. */
export const SUN = new Vector3(-0.45, 0.88, -0.66).normalize()

export const bowl = (r: number) => DEPTH * Math.pow(r / R, CURVE)
export const bowlSlope = (r: number) => (CURVE * DEPTH / R) * Math.pow(r / R, CURVE - 1)

export interface Pan {
  pos: Vector3
  q: Quaternion
  inv: Quaternion
  vel: Vector3
  acc: Vector3
}
export const pan: Pan = { pos: PAN_REST.clone(), q: new Quaternion(), inv: new Quaternion(), vel: new Vector3(), acc: new Vector3() }
