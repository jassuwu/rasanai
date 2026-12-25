import * as THREE from 'three/webgpu'
import { attribute, bumpMap, float, mix, mx_noise_float, smoothstep, vec2 } from 'three/tsl'
import { sunside, tone } from './place.ts'

const RINGS = 40
const SIDES = 28

/** Wool from somewhere on the forearm to a shoulder nobody sees. Rebuilt each frame round the bend of the elbow. */
export function sleeve(o: { wool: string; rib: string; from: number; cuff: number; elbow: number; loose?: number }) {
  const count = (RINGS + 1) * (SIDES + 1)
  const position = new THREE.BufferAttribute(new Float32Array(count * 3), 3).setUsage(THREE.DynamicDrawUsage)
  const normal = new THREE.BufferAttribute(new Float32Array(count * 3), 3).setUsage(THREE.DynamicDrawUsage)
  const cloth = new THREE.BufferAttribute(new Float32Array(count * 2), 2)
  const index: number[] = []
  for (let r = 0; r <= RINGS; r++) for (let s = 0; s <= SIDES; s++) {
    const i = r * (SIDES + 1) + s
    cloth.setXY(i, s / SIDES, r / RINGS)
    if (r < RINGS && s < SIDES) index.push(i, i + SIDES + 1, i + 1, i + 1, i + SIDES + 1, i + SIDES + 2)
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', position); g.setAttribute('normal', normal); g.setAttribute('uv', cloth); g.setIndex(index)
  const m = new THREE.MeshPhysicalNodeMaterial({ roughness: 1, sheen: 0.5, sheenRoughness: 0.55, side: THREE.DoubleSide })
  m.sheenColor.set(o.rib)
  const u = attribute('uv', 'vec2') as any
  // plain knitting: little plaited columns, tighter at the cuff
  const col = u.x.mul(48), row = u.y.mul(140)
  const v = col.fract().sub(0.5)
  const stitch = row.add(v.abs().mul(1.5)).fract().sub(0.5).abs().mul(2)
  const knit = stitch.oneMinus().mul(v.abs().mul(-1.7).add(1))
  const ribbing = u.x.mul(30).fract().sub(0.5).abs().mul(2)
  const cuffK = smoothstep(0.13, 0.115, u.y)
  // every third column sinks, so the wool still reads as knitted from an arm's length away
  const furrow = smoothstep(0.0, 0.5, u.x.mul(16).fract().sub(0.5).abs().mul(2))
  const height = mix(knit.mul(0.55).add(0.45).mul(furrow), ribbing.mul(1.5), cuffK)
  m.colorNode = mix(tone(o.wool).mul(0.34), tone(o.wool).mul(1.12), height).mul(mx_noise_float((vec2 as any)(u.x.mul(9), u.y.mul(22))).mul(0.22).add(1))
  m.normalNode = bumpMap(height.mul(0.0017), float(1))
  m.emissiveNode = sunside(tone(o.wool).mul(height.mul(0.35).add(0.2)))
  const mesh = new THREE.Mesh(g, m)
  mesh.frustumCulled = false
  mesh.castShadow = mesh.receiveShadow = true
  const a = new THREE.Vector3(), b = new THREE.Vector3(), p = new THREE.Vector3(), q = new THREE.Vector3(), t = new THREE.Vector3(), n = new THREE.Vector3(), w = new THREE.Vector3(), start = new THREE.Vector3()
  const loose = o.loose ?? 1
  let fore = 0, upper = 0, corner = 0
  /** Straight along each bone and round the elbow, so the arm inside is never cut off at the corner. */
  const at = (k: number, out: THREE.Vector3, elbow: THREE.Vector3, shoulder: THREE.Vector3) => {
    const d = k * (fore + upper)
    if (d < fore - corner) return out.copy(start).lerp(elbow, d / fore)
    if (d > fore + corner) return out.copy(elbow).lerp(shoulder, (d - fore) / upper)
    const c = (d - fore + corner) / (2 * corner)
    a.copy(elbow).lerp(start, (corner / fore) * (1 - c)); b.copy(elbow).lerp(shoulder, (corner / upper) * c)
    return out.copy(a).lerp(b, c)
  }
  return {
    mesh,
    set(wrist: THREE.Vector3, elbow: THREE.Vector3, shoulder: THREE.Vector3) {
      start.copy(wrist).lerp(elbow, o.from)
      fore = Math.max(1e-3, start.distanceTo(elbow)); upper = Math.max(1e-3, elbow.distanceTo(shoulder)); corner = Math.min(fore, upper, 0.085) * 0.9
      const P = position.array as Float32Array
      let i = 0
      for (let r = 0; r <= RINGS; r++) {
        const k = r / RINGS
        const s = k * k * 0.35 + k * 0.65
        at(s, p, elbow, shoulder); at(Math.min(1, s + 0.02), q, elbow, shoulder)
        t.copy(q).sub(p)
        if (t.lengthSq() < 1e-9) t.copy(shoulder).sub(elbow)
        t.normalize()
        n.set(0, 1, 0).addScaledVector(t, -t.y)
        if (n.lengthSq() < 0.01) n.set(0, 0, 1).addScaledVector(t, -t.z)
        n.normalize(); w.crossVectors(t, n)
        const swell = Math.min(1, k * 3.2)
        const bunch = Math.exp(-(((k - 0.17) / 0.12) ** 2))
        const base = o.cuff + (o.elbow - o.cuff) * swell + bunch * 0.006 * loose
        const curl = r === 0 ? -0.003 : 0
        for (let c = 0; c <= SIDES; c++, i++) {
          const ang = (c / SIDES) * Math.PI * 2
          const fold = k > 0.1 ? (Math.sin(k * 74 + Math.sin(ang * 2) * 1.6) * 0.0042 * bunch + Math.sin(k * 41 + ang * 2 + 1) * 0.0034 * swell + Math.sin(ang * 5 + k * 19) * 0.0016) * loose : 0
          const sag = -Math.max(0, -Math.sin(ang)) * -0.006 * swell * loose
          const rr = base + fold + curl + sag
          const x = Math.cos(ang) * rr, y = Math.sin(ang) * rr
          P[i * 3] = p.x + w.x * x + n.x * y; P[i * 3 + 1] = p.y + w.y * x + n.y * y; P[i * 3 + 2] = p.z + w.z * x + n.z * y
        }
      }
      g.computeVertexNormals()
      const N = normal.array as Float32Array
      for (let r = 0; r <= RINGS; r++) { const c = r * (SIDES + 1) * 3, d = c + SIDES * 3; for (let e = 0; e < 3; e++) { const m2 = (N[c + e] + N[d + e]) / 2; N[c + e] = N[d + e] = m2 } }
      position.needsUpdate = true
      normal.needsUpdate = true
    },
  }
}
