// bun tools/hand/pose.ts [pose ...]   where do the fingers touch, and which of them are inside each other?
//   --solve   nudge the pose until the contacts it is meant to have are real, and print it
import { readFileSync } from 'node:fs'
import { inflateRawSync } from 'node:zlib'
import * as THREE from 'three/webgpu'
import { decode } from '../../src/core/hand/asset.ts'
import { DOF, FIST, POSES, flatten, slot } from '../../src/core/hand/poses.ts'
import { makeRig } from '../../src/core/hand/rig.ts'
import type { PoseName } from '../../src/core/hand/types.ts'

const raw = inflateRawSync(readFileSync(new URL('../../public/lib/hand/hand.bin', import.meta.url)))
const asset = decode(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength) as ArrayBuffer, 'right'), rig = makeRig(asset, 'right', new THREE.Object3D())
const caps = asset.capsules.map((c) => ({ c, a: new THREE.Vector3(), b: new THREE.Vector3() })).filter((x) => x.c.finger !== 'arm')
const V = () => new THREE.Vector3()
const d1 = V(), d2 = V(), rr = V()
/** closest distance between two segments */
function gap(p1: THREE.Vector3, q1: THREE.Vector3, p2: THREE.Vector3, q2: THREE.Vector3) {
  d1.subVectors(q1, p1); d2.subVectors(q2, p2); rr.subVectors(p1, p2)
  const a = d1.dot(d1), e = d2.dot(d2), f = d2.dot(rr), c = d1.dot(rr), b = d1.dot(d2), den = a * e - b * b
  let s = den > 1e-12 ? Math.min(1, Math.max(0, (b * f - c * e) / den)) : 0, t = (b * s + f) / e
  if (t < 0) { t = 0; s = Math.min(1, Math.max(0, -c / a)) } else if (t > 1) { t = 1; s = Math.min(1, Math.max(0, (b - c) / a)) }
  return Math.hypot(p1.x + d1.x * s - p2.x - d2.x * t, p1.y + d1.y * s - p2.y - d2.y * t, p1.z + d1.z * s - p2.z - d2.z * t)
}
const pads = Object.fromEntries(Object.keys(asset.pads).map((k) => [k, { p: V(), n: V() }]))
function go(dof: Float32Array) {
  rig.arm.setFromAxisAngle(new THREE.Vector3(1, 0, 0), dof[slot.wrist] * Math.PI / 180); rig.solve(dof)
  for (const k of caps) { k.a.fromArray(k.c.a).applyQuaternion(rig.Q[k.c.joint]).add(rig.P[k.c.joint]); k.b.fromArray(k.c.b).applyQuaternion(rig.Q[k.c.to]).add(rig.P[k.c.to]) }
  for (const [k, p] of Object.entries(asset.pads)) { pads[k].p.fromArray(p.p).applyQuaternion(rig.Q[p.joint]).add(rig.P[p.joint]); pads[k].n.fromArray(p.n).applyQuaternion(rig.Q[p.joint]) }
}
function overlaps() {
  const out: [string, string, number][] = []
  for (let i = 0; i < caps.length; i++) for (let j = i + 1; j < caps.length; j++) {
    const A = caps[i], B = caps[j]; if (A.c.finger === B.c.finger) continue
    // neighbours share flesh at the root
    if ((A.c.finger === 'palm' || B.c.finger === 'palm') && [A, B].some((x) => x.c.finger !== 'palm' && caps.findIndex((y) => y.c.finger === x.c.finger) === caps.indexOf(x))) continue
    const g = gap(A.a, A.b, B.a, B.b) - A.c.r - B.c.r; if (g < 0) out.push([`${A.c.finger}${i}`, `${B.c.finger}${j}`, g * 1000])
  }
  return out
}

const X = V(), Y = V(), web = V()
/** what each pose is for, as a cost in millimetres */
const wish: Partial<Record<PoseName, () => number>> = {
  pinch: () => { const t = pads.thumb, i = pads.index; X.subVectors(i.p, t.p); return X.length() * 1000 * 2 + (1 + t.n.dot(i.n)) * 16 },
  holdMatch: () => { const t = pads.thumb, i = pads.index, m = pads.middle; X.subVectors(i.p, t.p); return Math.abs(X.length() * 1000 - 2.2) * 2 + (1 + t.n.dot(i.n)) * 9 + (1 + X.normalize().dot(t.n) * -1) * 6 + Math.max(0, m.p.distanceTo(i.p) * 1000 - 19) },
  holdPen: () => { // three pads round a 4 mm barrel that rests in the web
    const mid = Y.addVectors(pads.thumb.p, pads.index.p).multiplyScalar(0.5), k = rig.P[rig.index.get('index-finger-phalanx-proximal')!]; web.copy(k).add(X.set(-0.012, 0.002, 0.004)); const ax = V().subVectors(mid, web).normalize()
    const off = (p: THREE.Vector3) => { const r = V().subVectors(p, mid); r.addScaledVector(ax, -r.dot(ax)); return r }
    const a = off(pads.thumb.p), b = off(pads.index.p), side = V().copy(pads.middle.p).addScaledVector(V().set(-1, 0, 0).applyQuaternion(rig.Q[rig.index.get('middle-finger-tip')!]), 0.006), c = off(side)
    return Math.abs(a.length() - 0.004) * 1500 + Math.abs(b.length() - 0.004) * 1500 + Math.abs(c.length() - 0.0045) * 1000 + (1 + pads.thumb.n.dot(pads.index.n)) * 4 + pads.thumb.p.distanceTo(pads.index.p) * 1000 * 0.5
  },
  grip: () => Math.max(0, pads.thumb.p.distanceTo(pads.middle.p) * 1000 - 24),
  point: () => Math.max(0, pads.thumb.p.distanceTo(rig.P[rig.index.get('middle-finger-phalanx-distal')!]) * 1000 - 17), holdHandle: () => 0, plunge: () => 0,
}
/** sideways reach of each finger, and how far one knuckle can lag its neighbour */
const LIMITS = [[8, -7, 12], [12, -6, 5], [16, -13, 2], [20, -23, 0], [17, 55, 88], [13, 50, 80]]
const side = [8, 12, 16, 20, 17, 13]
const free: Record<string, number[]> = { pinch: [0, 1, 2, 3, 4, 5, 6, 7, 8], holdMatch: [0, 1, 2, 3, 4, 5, 6, 7, 9, 10, ...side], holdPen: [0, 1, 2, 3, 4, 5, 6, 7, 9, 10, 11, ...side], grip: [0, 1, 2, 3, 4, ...side], fist: [0, 1, 2, 3, 4, ...side], point: [0, 1, 2, 3, 4, ...side], holdHandle: [0, 1, 2, 3, 4, ...side], plunge: [12, 16, 20] }

const args = process.argv.slice(2), solve = args.includes('--solve'), names = args.filter((a) => !a.startsWith('--')) as PoseName[]
for (const name of names.length ? names : (Object.keys(POSES) as PoseName[])) {
  const dof = flatten((name as string) === 'fist' ? FIST : POSES[name], new Float32Array(DOF)), start = Float32Array.from(dof)
  if (solve && free[name]) {
    const cost = (d: Float32Array) => { go(d); let c = wish[name]?.() ?? 0; for (const [a, b, g] of overlaps()) { const touch = wish[name] !== wish.point && /thumb/.test(a + b) && /index/.test(a + b) && name !== 'grip' ? 2.4 : 0.7; c += Math.max(0, -g - touch) ** 2 * 3 } for (const k of free[name]!) c += ((d[k] - start[k]) / (k > 4 && k % 4 === 0 ? 6 : 16)) ** 2 * 0.2; c += Math.max(0, -d[4] - 5) + Math.max(0, d[4] - 60) + Math.max(0, d[3] - 50) + Math.max(0, d[2] - 95) + Math.max(0, d[1] - 58) + Math.max(0, 8 - d[0]); for (const [k, lo, hi] of LIMITS) c += Math.max(0, lo - d[k], d[k] - hi) * 2; return c }
    let best = cost(dof), size = 9
    for (let it = 0; it < 9000; it++) { const t = Float32Array.from(dof); for (const k of free[name]!) if (Math.random() < 0.45) t[k] += (Math.random() + Math.random() - 1) * size; const c = cost(t); if (c < best) { best = c; dof.set(t) } if (it % 1500 === 1499) size *= 0.5 }
  }
  go(dof)
  const f = (i: number, n: number) => Array.from(dof.slice(i, i + n), (x) => Math.round(x * 10) / 10).join(', ')
  console.log(`${name}: thumb t(${f(0, 5)}) index f(${f(5, 4)}) middle f(${f(9, 4)}) ring f(${f(13, 4)}) pinky f(${f(17, 4)})\n   thumb-index ${(pads.thumb.p.distanceTo(pads.index.p) * 1000).toFixed(1)} mm, facing ${pads.thumb.n.dot(pads.index.n).toFixed(2)}, thumb-middle ${(pads.thumb.p.distanceTo(pads.middle.p) * 1000).toFixed(1)}; overlaps ${overlaps().filter((o) => o[2] < -0.8).map((o) => `${o[0]}/${o[1]} ${o[2].toFixed(1)}`).join(', ') || 'none'}`)
}
