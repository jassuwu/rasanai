import * as THREE from 'three/webgpu'
import { bumpMap, faceDirection, float, mix, mx_noise_float, smoothstep, uv } from 'three/tsl'
import type { BoneName, Person } from '@core/people'
import { edgelight, own, tone } from './place.ts'

/** Hand-knitted things for the head and the neck. They sit on the bone they warm, so they turn when he turns. */
function knitted(wool: string, stripe: string, ribs: number, band: number) {
  const m = new THREE.MeshStandardNodeMaterial({ roughness: 1, side: THREE.DoubleSide })
  const s = uv() as any
  const rib = smoothstep(0.05, 0.6, s.x.mul(own(ribs)).fract().sub(0.5).abs().mul(2)) as any
  const row = s.y.mul(own(ribs)).mul(0.62).add(rib.mul(0.5)).fract().sub(0.5).abs().mul(2) as any
  const at = smoothstep(0.035, 0.028, s.y.sub(own(band)).abs()) as any
  const c = mix(tone(wool), tone(stripe), at.mul(0.85)).mul(mx_noise_float(s.mul(90)).mul(0.2).add(1))
  m.colorNode = c.mul(rib.mul(0.5).add(0.5)).mul(row.mul(0.25).add(0.78)).mul(faceDirection.lessThan(0).select(float(0.4), float(1)))
  m.normalNode = bumpMap(rib.mul(0.0028).add(row.mul(0.0008)), float(1))
  m.emissiveNode = edgelight(c, own(1.5))
  return m
}

/** Hangs something measured on the resting body on one of its bones. */
function wear(p: Person, bone: BoneName, g: THREE.BufferGeometry, m: THREE.Material) {
  const { skeleton } = p.parts.body, i = skeleton.bones.findIndex((b) => b.name === bone)
  g.applyMatrix4(skeleton.boneInverses[i])
  g.computeVertexNormals()
  const o = new THREE.Mesh(g, m)
  o.receiveShadow = true
  p.bone(bone).add(o)
  return o
}

const grid = (U: number, V: number, at: (u: number, v: number, out: THREE.Vector3) => void) => {
  const g = new THREE.PlaneGeometry(1, 1, U, V), p = g.attributes.position as THREE.BufferAttribute, v = new THREE.Vector3()
  for (let i = 0; i < p.count; i++) { at(i % (U + 1) / U, Math.floor(i / (U + 1)) / V, v); p.setXYZ(i, v.x, v.y, v.z) }
  return g
}

/** What every winter here is spent in: a woollen cap that covers the ears, the neck and the chin, and leaves a face. */
export function cap(p: Person, wool: string, stripe: string) {
  const skin = p.parts.head.geometry.attributes.position, eyes = p.height * 0.94
  // the head as it is, felt in every direction from its middle, a little generous
  const C = new THREE.Vector3(0, eyes + 0.012, 0.015), dirs: number[] = []
  for (let i = 0; i < skin.count; i += 1) { const x = skin.getX(i) - C.x, y = skin.getY(i) - C.y, z = skin.getZ(i) - C.z, r = Math.hypot(x, y, z); if (r > 0.05 && y > -0.21) dirs.push(x / r, y / r, z / r, r) }
  const size = (d: THREE.Vector3) => {
    let w = 0, s = 0
    for (let i = 0; i < dirs.length; i += 4) { const c = d.x * dirs[i] + d.y * dirs[i + 1] + d.z * dirs[i + 2]; if (c < 0.94) continue; const k = Math.exp((c - 1) * 160) * dirs[i + 3] ** 6; w += k; s += k * dirs[i + 3] }
    return w > 0 ? s / w : 0.1
  }
  // rings, from the edge round the face backwards to the crown
  const F = new THREE.Vector3(0, -0.24, 1).normalize(), up = new THREE.Vector3(0, 1, 0).addScaledVector(F, -F.y).normalize(), right = new THREE.Vector3().crossVectors(up, F)
  const U = 56, V = 34
  const g = grid(U, V, (u, v, out) => {
    const a = u * Math.PI * 2, open = 0.60 + 0.13 * Math.abs(Math.sin(a)) * (Math.sin(a) < 0 ? 1.15 : 0.7)
    const t = Math.min(Math.PI * 0.995, open + (Math.PI - open) * Math.max(0, v - 0.03) / 0.97)
    out.copy(F).multiplyScalar(Math.cos(t)).addScaledVector(right, Math.cos(a) * Math.sin(t)).addScaledVector(up, Math.sin(a) * Math.sin(t))
    // the edge is rolled back on itself, and there is a fold where the neck goes under the shawl
    const roll = Math.sin(Math.min(1, v / 0.11) * Math.PI) * 0.0075 + (v < 0.03 ? -0.007 : 0)
    const r = size(out) + 0.0085 + roll + 0.002 * Math.sin(a * 3 + v * 21)
    out.multiplyScalar(r).add(C)
  })
  return wear(p, 'head', g, knitted(wool, stripe, 46, 0.3))
}

/** A muffler, twice round and pushed down in front. */
export function muffler(p: Person, wool: string, stripe: string) {
  const y0 = p.height * 0.846, U = 72, V = 14
  const turn = (lift: number, out: number, lean: number, seed: number) => grid(U, V, (u, v, o) => {
    const a = u * Math.PI * 2, b = v * Math.PI * 2, s = Math.sin(a), c = Math.cos(a)
    const fat = 1 + 0.14 * Math.sin(a * 3 + seed) + 0.08 * Math.sin(a * 7 + seed * 2), slack = 0.012 * Math.max(0, s)
    const w = (0.016 + 0.004 * Math.sin(a * 5 + b + seed)) * fat, h = 0.043 * fat * (1 + 0.16 * Math.sin(b * 3 + a * 2))
    const R = Math.cos(b) * w
    o.set(c * (0.088 + out + R), y0 + lift + Math.sin(b) * h - lean * Math.max(0, s) + 0.012 * Math.max(0, -s), 0.008 + s * (0.094 + out + slack + R))
  })
  const m = knitted(wool, stripe, 38, 0.27)
  return [wear(p, 'neck', turn(0.012, 0, 0.035, 1), m), wear(p, 'neck', turn(-0.03, 0.02, 0.05, 4), m)]
}
