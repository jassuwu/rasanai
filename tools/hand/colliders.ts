import type { CapsuleSpec, JointSpec, PadSpec } from '../../src/core/hand/asset.ts'
import { type Q4, type V3, add, dot, len, mix, mul, norm, qinv, qrot, sub } from './math.ts'
import { FINGERS } from '../../src/core/hand/types.ts'
import { jointName } from './rigging.ts'

interface Skin { position: Float32Array; normal: Float32Array; owner: (i: number) => number }

/** Capsule radii from the skin itself: the median distance from bone axis to the vertices that bone owns. */
export function capsules(j: JointSpec[], s: Skin): CapsuleSpec[] {
  const at = (n: string) => j.findIndex((x) => x.name === n), out: CapsuleSpec[] = []
  const N = s.position.length / 3
  const P = (i: number): V3 => [s.position[i * 3], s.position[i * 3 + 1], s.position[i * 3 + 2]]
  const add1 = (a: number, b: number, finger: string, r: number, pa = 0, pb = 0) => {
    const A = j[a].p as V3, B = j[b].p as V3, d = sub(B, A)
    const p0 = add(A, mul(d, pa)), p1 = add(A, mul(d, 1 - pb))
    out.push({ joint: a, to: b === a ? a : b, finger, a: qrot(qinv(j[a].q as Q4), sub(p0, A)), b: qrot(qinv(j[b].q as Q4), sub(p1, B)), r })
  }
  const radius = (a: number, b: number) => {
    const A = j[a].p as V3, B = j[b].p as V3, d = sub(B, A), l = dot(d, d), ds: number[] = []
    for (let i = 0; i < N; i++) if (s.owner(i) === a) { const p = P(i), t = dot(sub(p, A), d) / l; if (t > 0.1 && t < 0.95) ds.push(len(sub(p, mix(A, B, t)))) }
    ds.sort((x, y) => x - y)
    return ds[ds.length >> 1] ?? 0.008
  }
  for (const f of FINGERS) {
    const n = f === 'thumb' ? 4 : 5
    for (let i = f === 'thumb' ? 0 : 1; i < n - 1; i++) {
      const a = at(jointName(f, i)), b = at(jointName(f, i + 1)), last = i === n - 2
      const r = f === 'thumb' && i === 0 ? 0.0145 : radius(a, b), L = len(sub(j[b].p as V3, j[a].p as V3))
      add1(a, b, f, r, 0, last ? Math.min(0.8, r / L) : 0)
    }
  }
  const w = at('wrist')
  for (const f of FINGERS.slice(1)) add1(at(jointName(f, 0)), at(jointName(f, 1)), 'palm', f === 'pinky' ? 0.0125 : 0.0135)
  void w
  const arm = at('forearm')
  out.push({ joint: arm, to: arm, finger: 'arm', a: [0, 0, 0.012], b: [0, 0, 0.3], r: 0.03 })
  return out
}

/** Contact point on each fingertip: where the pad would touch a table. */
export function pads(j: JointSpec[], s: Skin): Record<string, PadSpec> {
  const at = (n: string) => j.findIndex((x) => x.name === n), out: Record<string, PadSpec> = {}
  const N = s.position.length / 3
  for (const f of FINGERS) {
    const n = f === 'thumb' ? 4 : 5, d = at(jointName(f, n - 2)), q = j[d].q as Q4
    const want = qrot(q, norm([0, -0.84, -0.54]))
    let best = -Infinity, k = 0
    for (let i = 0; i < N; i++) if (s.owner(i) === d) {
      const v = dot(sub([s.position[i * 3], s.position[i * 3 + 1], s.position[i * 3 + 2]], j[d].p as V3), want)
      if (v > best) { best = v; k = i }
    }
    const p: V3 = [s.position[k * 3], s.position[k * 3 + 1], s.position[k * 3 + 2]]
    const local = qrot(qinv(q), sub(p, j[d].p as V3)); local[0] *= 0.3
    out[f] = { joint: d, p: local, n: qrot(qinv(q), want), r: f === 'thumb' ? 0.0085 : f === 'pinky' ? 0.0055 : 0.0068 }
  }
  // middle of the palm: lowest skin under the centre of the metacarpals
  const c = mix(j[at(jointName('middle', 0))].p as V3, j[at(jointName('middle', 1))].p as V3, 0.62)
  let y = 0
  for (let i = 0; i < N; i++) if (s.normal[i * 3 + 1] < -0.5 && Math.hypot(s.position[i * 3] - c[0], s.position[i * 3 + 2] - c[2]) < 0.012) y = Math.min(y, s.position[i * 3 + 1])
  out.palm = { joint: at('wrist'), p: [c[0], y, c[2]], n: [0, -1, 0], r: 0 }
  return out
}
