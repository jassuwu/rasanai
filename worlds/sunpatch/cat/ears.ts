/** An ear is a curved leaf. Head space: x right, y up, z to the nose. `u` -1..1 across, `v` 0..1 root to tip. */
type V = [number, number, number]
export interface Ear { side: 1 | -1 }
export const EARS: Ear[] = [{ side: -1 }, { side: 1 }]
export const EAR_ROOT: V = [0.0222, 0.0300, -0.004]
export function earPoint(e: Ear, u: number, v: number): V {
  const wide = 0.0235 * Math.pow(1 - v, 0.66) * (1 + 0.10 * v)
  const high = 0.050 * v
  // A cup: open to the front and a little outward, its back rounded.
  const a = u * 1.18
  const x = Math.sin(a) * wide * 0.98
  const z = -Math.cos(a) * wide * 0.72 * (1 - v * 0.25) + wide * 0.42
  const lean = 0.14 + v * 0.12
  const X = x * Math.cos(0.42) + z * Math.sin(0.42)
  const Z = -x * Math.sin(0.42) + z * Math.cos(0.42)
  return [e.side * (EAR_ROOT[0] + X + high * Math.sin(lean) - v * v * 0.004), EAR_ROOT[1] - 0.008 + high * Math.cos(lean), EAR_ROOT[2] + Z + high * 0.10 - v * v * 0.004]
}
