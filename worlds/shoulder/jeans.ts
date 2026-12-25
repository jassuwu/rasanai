import * as THREE from 'three/webgpu'
import { drift, smooth } from '@core/feel'
import type { Body, V3 } from './pose.ts'

/**
 * What a chair does to trousers. The bake gives cloth that hangs well but knows nothing of a day of sitting: folds
 * bunched behind the knee and in the lap, drawn out to nothing over the kneecap. Also measures the legs, so that the
 * material can sew a seam down the outside: `leg` is metres round from the seam, metres on from the kneecap, and wear.
 */
export function sat(g: THREE.BufferGeometry, body: Body, o: { deep?: number; seed?: number } = {}): THREE.BufferGeometry {
  const P = g.getAttribute('position'), N = g.getAttribute('normal'), n = P.count, leg = new Float32Array(n * 3), deep = o.deep ?? 1, seed = o.seed ?? 0
  const p = new THREE.Vector3(), m = new THREE.Vector3(), near = new THREE.Vector3(), axis = new THREE.Vector3(), out = new THREE.Vector3(), up = new THREE.Vector3(), w = new THREE.Vector3()
  const legs = (['L', 'R'] as const).map((s) => ({ hip: V(body[`hip${s}`]), knee: V(body[`knee${s}`]), ankle: V(body[`ankle${s}`]), side: s === 'L' ? -1 : 1 }))
  for (let i = 0; i < n; i++) {
    p.fromBufferAttribute(P, i); m.fromBufferAttribute(N, i)
    let best = 9, at = 0, thigh = true, l = legs[0]
    for (const k of legs) for (const upper of [true, false]) {
      const a = upper ? k.hip : k.ankle, b = k.knee, t = THREE.MathUtils.clamp(w.subVectors(p, a).dot(out.subVectors(b, a)) / out.lengthSq(), 0, upper ? 1.15 : 1)
      const d = near.copy(a).addScaledVector(out, t).distanceTo(p)
      if (d < best) { best = d; at = (1 - t) * out.length(); thigh = upper; l = k }
    }
    axis.subVectors(l.knee, thigh ? l.hip : l.ankle).normalize()
    // Round the leg: 0 on the outside, a quarter turn is the top of the thigh or the front of the shin.
    out.set(l.side, 0, 0).addScaledVector(axis, -axis.x * l.side).normalize(); up.crossVectors(axis, out).multiplyScalar(l.side * (thigh ? 1 : -1))
    if (up.y < 0 && thigh) up.negate()
    if (up.z > 0 && !thigh) up.negate()
    w.subVectors(p, l.knee).addScaledVector(axis, -w.dot(axis))
    const a = Math.atan2(w.dot(up), w.dot(out)), top = Math.sin(a)
    // Sitting rolls the seam a little towards you.
    leg[i * 3] = (a - 0.62) * best; leg[i * 3 + 1] = thigh ? at : -at
    const cap = Math.exp(-((at / 0.075) ** 2)) * smooth(top, -0.1, 0.7)
    leg[i * 3 + 2] = cap
    const wander = drift(p.x * 9 + p.z * 7 + seed, 3) * 1.6
    // Rings that crowd towards the hollow of the knee, and long slack pulls from the lap.
    const hollow = Math.exp(-((at / 0.13) ** 2)) * smooth(top, 0.55, -0.4), lap = thigh ? smooth(at, 0.16, 0.36) : 0
    const ring = crease(at / 0.027 + Math.cos(a) * 0.5 + wander) * hollow * 0.0042 + crease(at / 0.043 + a * 0.55 + wander) * lap * 0.0036
    const pull = crease(a * 1.7 + at * 9 + wander * 0.8) * (thigh ? smooth(at, 0.05, 0.16) * smooth(at, 0.42, 0.2) : smooth(at, 0.08, 0.2)) * 0.003
    const d = (ring + pull) * deep * (1 - cap * 0.8)
    P.setXYZ(i, p.x + m.x * d, p.y + m.y * d, p.z + m.z * d)
  }
  g.setAttribute('leg', new THREE.BufferAttribute(leg, 3))
  const was = N.clone()
  g.computeVertexNormals()
  const now = g.getAttribute('normal')
  let same = 0
  for (let i = 0; i < n; i += 97) same += now.getX(i) * was.getX(i) + now.getY(i) * was.getY(i) + now.getZ(i) * was.getZ(i)
  if (same < 0) for (let i = 0; i < n; i++) now.setXYZ(i, -now.getX(i), -now.getY(i), -now.getZ(i))
  return g
}
const V = (v: V3) => new THREE.Vector3(...v)
/** Cloth folds with a narrow ridge and a wide valley. */
const crease = (x: number) => { const s = 0.5 + 0.5 * Math.sin(x * Math.PI * 2); return s * s * s - 0.31 }
