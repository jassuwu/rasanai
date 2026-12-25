// The arm behind a snowball: where the wrist is at every moment of a throw and how the hand is turned, seen from the eyes.
import { Matrix4, Quaternion, Vector3 } from 'three/webgpu'
import { clamp, smooth } from '@core/feel'

interface Key { t: number; at: Vector3; q: Quaternion }
export interface Swing { keys: Key[]; /** When the fingers open. */ let: number; end: number }

/** x right, y up, z toward you. `fingers` is where they point, `back` is where the back of the hand looks. */
function key(t: number, at: number[], fingers: number[], back: number[]): Key {
  const z = new Vector3(...fingers).normalize().negate(), x = new Vector3(...back).cross(z).normalize()
  return { t, at: new Vector3(...at), q: new Quaternion().setFromRotationMatrix(new Matrix4().makeBasis(x, new Vector3().crossVectors(z, x), z)) }
}

/** Back beside the ear, over the top, and down across the body: the hand only stops when it is out of sight. */
export const over: Swing = {
  let: 0.135, end: 0.62,
  keys: [
    key(0, [0, 0, 0], [0, 0, -1], [0, 1, 0]),
    key(0.075, [0.27, -0.15, -0.335], [0.12, 0.86, 0.3], [0.1, -0.3, 0.95]),
    key(0.135, [0.17, -0.06, -0.47], [-0.05, 0.86, -0.4], [0, 0.4, 0.9]),
    key(0.2, [0.05, -0.13, -0.55], [-0.2, 0.05, -1], [0.15, 1, 0.05]),
    key(0.34, [-0.07, -0.37, -0.42], [-0.45, -0.6, -0.66], [0.2, 0.7, -0.6]),
    key(0.62, [0.04, -0.72, -0.18], [-0.2, -0.9, -0.4], [0.1, 0.4, -0.9]),
  ],
}
/** On your knees, close by: the palm goes out under it and tips it off. */
export const under: Swing = {
  let: 0.2, end: 0.6,
  keys: [
    key(0, [0, 0, 0], [0, 0, -1], [0, 1, 0]),
    key(0.1, [0.19, -0.24, -0.27], [-0.1, 0.2, -1], [0.1, -1, -0.2]),
    key(0.2, [0.12, -0.17, -0.45], [-0.12, 0.35, -1], [0.1, -1, -0.3]),
    key(0.32, [0.09, -0.16, -0.48], [-0.15, 0.1, -1], [0.3, -0.9, 0]),
    key(0.6, [0.17, -0.3, -0.36], [-0.1, -0.25, -1], [0.5, 0.8, 0]),
  ],
}

const ma = new Vector3(), mb = new Vector3()
/** The first key is wherever the hand happened to be. */
export function follow(s: Swing, t: number, at: Vector3, q: Quaternion) {
  const k = s.keys, n = k.length - 1
  let i = 0
  while (i < n - 1 && t >= k[i + 1].t) i++
  const a = k[i], b = k[i + 1], h = b.t - a.t, u = clamp((t - a.t) / h), u2 = u * u, u3 = u2 * u
  const slope = (j: number, out: Vector3) => (j <= 0 || j >= n ? out.set(0, 0, 0) : out.subVectors(k[j + 1].at, k[j - 1].at).multiplyScalar(h / (k[j + 1].t - k[j - 1].t)))
  slope(i, ma); slope(i + 1, mb)
  at.copy(a.at).multiplyScalar(2 * u3 - 3 * u2 + 1).addScaledVector(ma, u3 - 2 * u2 + u).addScaledVector(b.at, 3 * u2 - 2 * u3).addScaledVector(mb, u3 - u2)
  q.slerpQuaternions(a.q, b.q, u)
}

/** The head goes with it: up a hair as the arm goes back, then down after the ball. Radians. */
export const nodOf = (t: number, end: number) => 0.007 * Math.sin(clamp(t / 0.11) * Math.PI) - 0.02 * smooth(t, 0.08, 0.2) * (1 - smooth(t, 0.22, end))
