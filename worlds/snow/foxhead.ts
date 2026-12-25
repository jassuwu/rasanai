// The fox's head: one still piece that the neck carries. Nose to -z, sizes in the fox's own measure.
import * as THREE from 'three/webgpu'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { clamp, smooth } from '@core/feel'
import type { Light } from './light.ts'
import { type Hair, Pelt, curve } from './pelt.ts'
import { Fn, attribute, cameraPosition, dot, float, length, mix, normalWorld, normalize, positionWorld, smoothstep, varying, vec2, vec3, vec4, looks } from './tsl.ts'

export const RUST = new THREE.Color('#b0561f'), CREAM = new THREE.Color('#e8dfd2'), BLACK = new THREE.Color('#191210'), EAR = new THREE.Color('#7d6a5e')

/** Nape to nose: ahead, half as wide, up to the brow, down to the jaw. */
const SKULL = [
  [-0.036, 0.02, 0.018, 0.018], [-0.022, 0.042, 0.036, 0.034], [0.01, 0.053, 0.043, 0.039], [0.044, 0.048, 0.0395, 0.0355], [0.07, 0.034, 0.0295, 0.031],
  [0.091, 0.0222, 0.0185, 0.0245], [0.116, 0.0155, 0.0128, 0.0196], [0.138, 0.0126, 0.0102, 0.0162], [0.151, 0.0092, 0.0068, 0.0115], [0.156, 0.002, 0.001, 0.003],
]
const LAST = SKULL.length - 1, [AHEAD, WIDE, BROW, JAW] = [0, 1, 2, 3].map((q) => SKULL.map((r) => r[q]))
const skull = (x: number, an: number, out: THREE.Vector3) => { const s = Math.sin(an); return out.set(Math.cos(an) * curve(WIDE, x), -s * curve(s > 0 ? JAW : BROW, x), -curve(AHEAD, x)) }
const EYE = { x: 3.86, an: -0.62, r: 0.0092, sunk: 0.0046, slant: 0.5 }

export function head(li: Light, skin: THREE.Material) {
  const root = new THREE.Group(), p = new THREE.Vector3(), eyes = [EYE.an, Math.PI - EYE.an].map((an) => skull(EYE.x, an, new THREE.Vector3()))
  const paint = (k: number, an: number, o: Hair) => {
    const x = k * LAST, d = curve(AHEAD, x), low = Math.sin(an), muzzle = smooth(d, 0.07, 0.1), back = smooth(d, 0.07, 0.03)
    skull(x, an, p)
    const eye = Math.min(p.distanceTo(eyes[0]), p.distanceTo(eyes[1])), cheek = Math.exp(-(((low - 0.32) / 0.34) ** 2)) * smooth(d, 0.075, 0.03)
    o.c.copy(RUST).lerp(CREAM, smooth(low, 0.02 - 0.2 * muzzle, 0.3 - 0.22 * muzzle))
    // from the corner of the eye down to the nose
    o.c.lerp(BLACK, 0.8 * Math.exp(-(((low + 0.22) / 0.2) ** 2)) * smooth(d, 0.07, 0.082) * smooth(d, 0.13, 0.108))
    o.c.lerp(BLACK, 0.7 * Math.exp(-(((low - 0.5) / 0.12) ** 2)) * smooth(d, 0.088, 0.1))
    o.c.lerp(BLACK, smooth(eye, 0.0165, 0.0105)).lerp(BLACK, smooth(d, 0.143, 0.149))
    o.len = (0.0022 + 0.009 * back + 0.05 * cheek) * smooth(eye, 0.009, 0.016)
    o.lay = 0.8 - 0.45 * cheek
    o.griz = 0.35 * back * smooth(-low, 0.1, 0.7)
    o.snow = 0.9 * smooth(d, 0.095, 0.125) * smooth(-low, -0.2, 0.4)
  }
  const face = new Pelt(45, 32, [92, 66], 7, -1, skin, paint)
  for (let i = 0; i <= face.nu; i++) for (let j = 0; j <= face.nv; j++) { skull((i / face.nu) * LAST, (j / face.nv) * Math.PI * 2, p); face.set(i, j, p.x, p.y, p.z) }
  face.still(); root.add(face.mesh)

  const ears = [-1, 1].map((sd) => {
    const e = new Pelt(12, 16, [44, 30], 5, 1, skin, (k, an, o) => {
      const front = Math.sin(an), inside = smooth(front, 0.02, 0.25), rim = inside * smooth(Math.abs(Math.cos(an)), 0.45, 0.85)
      o.c.copy(RUST).lerp(BLACK, smooth(k, 0.08, 0.34)).lerp(EAR, inside).lerp(CREAM, rim * 0.75 * smooth(k, 0.95, 0.5))
      o.len = 0.005 + 0.02 * rim * smooth(k, 0.8, 0.2) + 0.012 * inside * smooth(k, 0.35, 0); o.lay = 0.75; o.griz = 0.3 * inside
    })
    for (let i = 0; i <= e.nu; i++) for (let j = 0; j <= e.nv; j++) {
      const k = i / e.nu, an = (j / e.nv) * Math.PI * 2, c = Math.cos(an), s = Math.sin(an), w = Math.max(0.0012, 0.035 * Math.pow(1 - k, 0.74) * (1 + 0.35 * k))
      e.set(i, j, c * w, 0.08 * k - 0.006, -0.62 * w * c * c + 0.3 * w - s * (s > 0 ? 0.0012 : 0.0045 * (1 - k)))
    }
    e.still()
    e.mesh.position.set(sd * 0.031, 0.031, 0.006); e.mesh.rotation.order = 'YXZ'
    root.add(e.mesh)
    return e
  })

  // ---------- eyes and nose: wet, so each keeps a small light
  const wet = new THREE.MeshBasicNodeMaterial()
  const e = varying(attribute('e', 'vec4'))
  wet.colorNode = looks(() => {
    const at = positionWorld, n = normalize(normalWorld), V = normalize(cameraPosition.sub(at)), up = li.skyLight(vec3(0, 1, 0)), sun = li.u.sunColor.mul(li.sunlitFast(li.u.fox.xyz)).mul(dot(n, li.u.sun).mul(0.6).add(0.4).max(0))
    const lids = smoothstep(1.12, 0.86, e.y.abs().div(e.x.mul(e.x).mul(1.3).oneMinus().max(0.02).mul(0.47))).mul(e.w)
    const r = length(e.xy), pupil = smoothstep(1.15, 0.8, length(e.xy.div(vec2(0.2, 0.4))))
    const iris = mix(vec3(0.62, 0.27, 0.035), vec3(0.16, 0.05, 0.01), smoothstep(0.34, 0.62, r)).mul(float(1).sub(pupil.mul(0.97)))
    const skinned = vec3(0.016, 0.011, 0.01)
    const c = mix(skinned, iris, lids).mul(up.mul(1.25).add(sun)).add(up.mul(smoothstep(0.975, 0.993, dot(n, normalize(V.add(vec3(0, 0.75, 0)))))).mul(mix(0.35, 1.1, lids)))
    const air = li.airNode(at, cameraPosition)
    return vec4(mix(c, air.rgb, air.a), 1)
  })
  const bead = (at: THREE.Vector3, X: THREE.Vector3, Y: THREE.Vector3, Z: THREE.Vector3, kind: number) => {
    const g = new THREE.SphereGeometry(1, 20, 14), q = g.attributes.position, tag = new Float32Array(q.count * 4)
    for (let i = 0; i < q.count; i++) tag.set([q.getX(i), q.getY(i), q.getZ(i), kind], i * 4)
    g.setAttribute('e', new THREE.BufferAttribute(tag, 4)); g.deleteAttribute('uv')
    return g.applyMatrix4(new THREE.Matrix4().makeBasis(X, Y, Z).setPosition(at))
  }
  const beads = [EYE.an, Math.PI - EYE.an].map((an) => {
    const o = skull(EYE.x, an, new THREE.Vector3()), f = skull(EYE.x + 0.05, an, new THREE.Vector3()).sub(o).normalize(), u = skull(EYE.x, an + (Math.cos(an) > 0 ? -0.05 : 0.05), new THREE.Vector3()).sub(o)
    u.addScaledVector(f, -u.dot(f)).normalize()
    const n = new THREE.Vector3().crossVectors(f, u); if (n.x * o.x < 0) n.negate()
    // Slanted: the inner corner lies lower than the outer one.
    const X = f.clone().multiplyScalar(Math.cos(EYE.slant)).addScaledVector(u, -Math.sin(EYE.slant)), Y = u.clone().multiplyScalar(Math.cos(EYE.slant)).addScaledVector(f, Math.sin(EYE.slant))
    if (new THREE.Vector3().crossVectors(X, Y).dot(n) < 0) X.negate()
    return bead(o.addScaledVector(n, -EYE.sunk), X.multiplyScalar(EYE.r), Y.multiplyScalar(EYE.r), n.multiplyScalar(EYE.r), 1)
  })
  beads.push(bead(p.set(0, 0.0005, -0.1525), new THREE.Vector3(0.0088, 0, 0), new THREE.Vector3(0, 0.0072, 0), new THREE.Vector3(0, 0, 0.0068), 0))
  const shine = new THREE.Mesh(mergeGeometries(beads), wet)
  shine.frustumCulled = false
  root.add(shine)

  return {
    root, coats: [face, ...ears],
    /** 0 pricked, 1 flat back. */
    ears(back: number) { for (let i = 0; i < 2; i++) { const sd = i ? 1 : -1; ears[i].mesh.rotation.set(0.1 + 0.95 * clamp(back), -sd * (0.42 + 0.5 * back), -sd * 0.24) } },
  }
}
