// The first film, the one that is already dry when you arrive: poured on the palm, run up two fingers, spread by a
// nine year old. `lm` are map positions of the joints.
import { CELL, GH, GW, MAP, fbm, noise2 } from './field'

export interface Marks { [joint: string]: [number, number] }

const seg = (x: number, z: number, a: [number, number], b: [number, number], ra: number, rb: number) => {
  const dx = b[0] - a[0], dz = b[1] - a[1], t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz)))
  return Math.hypot(x - a[0] - dx * t, z - a[1] - dz * t) - (ra + (rb - ra) * t)
}
const blend = (a: number, b: number, k: number) => { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * k * 0.25 }
const mix = (a: [number, number], b: [number, number], t: number): [number, number] => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]

export function firstPour(m: Marks, allowed: (x: number, z: number) => boolean): Float32Array {
  const g = new Float32Array(GW * GH)
  const s = Math.sign(m['index-finger-phalanx-proximal'][0] - m['pinky-finger-phalanx-proximal'][0]) || 1
  const I0 = m['index-finger-phalanx-proximal'], I1 = m['index-finger-phalanx-intermediate'], I2 = m['index-finger-phalanx-distal']
  const M0 = m['middle-finger-phalanx-proximal'], M1 = m['middle-finger-phalanx-intermediate'], M2 = m['middle-finger-phalanx-distal']
  const R0 = m['ring-finger-phalanx-proximal'], P0 = m['pinky-finger-phalanx-proximal'], W = m['wrist']
  const heel: [number, number] = [W[0] - s * 0.014, W[1] - 0.034]
  const base: [number, number] = [W[0] + s * 0.014, W[1] - 0.04]
  for (let j = 0; j < GH; j++) for (let i = 0; i < GW; i++) {
    const x = MAP.x0 + (i + 0.5) * CELL, z = MAP.z0 + (j + 0.5) * CELL
    let d = seg(x, z, heel, [P0[0] + s * 0.004, P0[1] + 0.004], 0.0125, 0.0105)
    d = blend(d, seg(x, z, heel, [R0[0], R0[1] - 0.001], 0.015, 0.0115), 0.012)
    d = blend(d, seg(x, z, base, [M0[0], M0[1] - 0.004], 0.0155, 0.0115), 0.012)
    d = blend(d, seg(x, z, base, [I0[0] - s * 0.001, I0[1] - 0.003], 0.012, 0.0105), 0.012)
    // Two fingers, each gone up a different way.
    let f = seg(x, z, I0, mix(I1, I2, 0.55), 0.0078, 0.0064)
    f = Math.min(f, seg(x, z, M0, mix(M1, M2, 0.86), 0.0080, 0.0062))
    d = blend(d, f, 0.006)
    if (d > 0.004) continue
    d += fbm(x, z, 0.018, 3) * 0.0032 + noise2(x, z, 0.006, 9) * 0.0005
    if (d > 0 || !allowed(x, z)) continue
    const inn = -d
    const edge = 1 - Math.exp(-inn / 0.0024)
    const pool = 1 + 0.42 * Math.exp(-((x - s * 0.002) ** 2 / 0.022 ** 2 + (z - (W[1] - 0.062)) ** 2 / 0.024 ** 2))
    const streak = 1 + fbm(x * 1.7, z * 0.45, 0.006, 21) * 0.3 + fbm(x, z, 0.02, 31) * 0.22
    g[j * GW + i] = Math.max(0.000055, 0.00025 * edge * pool * streak)
  }
  return g
}
