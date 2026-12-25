import * as THREE from 'three/webgpu'
import { maps } from '@core/assets'
import { clamp, smooth } from '@core/feel'
import type { Hand } from '@core/hand'
import { float, mix, mx_noise_float, normalMap, smoothstep, texture, uniform, uv, vec2, vec3 } from './tsl'

const AROUND = 30, ROLL = 14, ROWS = 58
/** Metres from wrist to elbow, and how far up the forearm the sleeve has been pushed. */
export const FORE = 0.262
const CUT = 0.15
const hash = (n: number) => { const x = Math.sin(n * 127.1) * 43758.5453; return x - Math.floor(x) }
const ease = (t: number) => t * t * (3 - 2 * t)
/** Smooth noise that closes on itself round the arm. */
const crumple = (a: number, s: number, turns: number) => {
  const x = a * turns, i = Math.floor(x), j = Math.floor(s), u = ease(x - i), v = ease(s - j)
  const h = (p: number, q: number) => hash((((i + p) % turns) + turns) % turns + (j + q) * 41)
  return (h(0, 0) * (1 - u) + h(1, 0) * u) * (1 - v) + (h(0, 1) * (1 - u) + h(1, 1) * u) * v - 0.5
}

/**
 * The rest of the arm. The hand comes with a forearm that stops short of the elbow, and here you see all of it, so a
 * shirt sleeve, rolled twice, carries on round the elbow and up to a shoulder you never see.
 */
export async function sleeve(colour: string) {
  const cloth = await maps('rough_linen', { repeat: 1 })
  const n = ROWS * (AROUND + 1)
  const g = new THREE.BufferGeometry()
  const pos = new THREE.BufferAttribute(new Float32Array(n * 3), 3), nor = new THREE.BufferAttribute(new Float32Array(n * 3), 3), at = new Float32Array(n * 2), idx: number[] = []
  pos.setUsage(THREE.DynamicDrawUsage); nor.setUsage(THREE.DynamicDrawUsage)
  // rows: a few tucked inside, the roll, then the arm
  const along = new Float32Array(ROWS), out = new Float32Array(ROWS), ripple = new Float32Array(n)
  for (let i = 0; i < ROWS; i++) {
    const k = i / (ROLL - 1)
    along[i] = i < 3 ? [0.03, 0.012, 0.001][i] : i < ROLL ? ((i - 3) / (ROLL - 4)) * 0.044 : 0.046 + Math.pow((i - ROLL) / (ROWS - 1 - ROLL), 1.15)
    out[i] = i < 2 ? -0.004 : i < ROLL ? 0.0058 * Math.pow(Math.sin(clamp(k * 1.08) * Math.PI), 0.35) + (i > 7 && i < 11 ? 0.0012 : 0) : 0
    for (let a = 0; a <= AROUND; a++) {
      const s = along[i], w = a / AROUND
      ripple[i * (AROUND + 1) + a] = i < ROLL ? crumple(w, i * 0.35, 5) * 0.0026 : crumple(w, s * 9 + Math.sin(w * Math.PI * 2) * 0.6, 5) * 0.0095 + crumple(w + 0.3, s * 24 + Math.sin(w * Math.PI * 2) * 2.2, 7) * 0.0115
      at[(i * (AROUND + 1) + a) * 2] = w; at[(i * (AROUND + 1) + a) * 2 + 1] = i < ROLL ? s : 0.046 + s * 0.5
      if (i < ROWS - 1 && a < AROUND) { const e = i * (AROUND + 1) + a, f = e + AROUND + 1; idx.push(e, f, e + 1, e + 1, f, f + 1) }
    }
  }
  g.setAttribute('position', pos); g.setAttribute('normal', nor); g.setAttribute('uv', new THREE.BufferAttribute(at, 2)); g.setIndex(idx)

  const wet = uniform(0)
  const m = new THREE.MeshPhysicalNodeMaterial({ side: THREE.DoubleSide, metalness: 0, sheen: 0.4, sheenRoughness: 0.6 })
  m.name = 'sleeve'
  {
    const u = uv(), c = new THREE.Color(colour)
    const soak = smoothstep(0.26, 0.02, u.y.add(mx_noise_float(vec2(u.x.mul(9), u.y.mul(30))).mul(0.05))).mul(wet)
    const hemline = smoothstep(0.0016, 0.0004, u.y.sub(0.036).abs()).mul(0.35)
    m.colorNode = vec3(c.r, c.g, c.b).mul(mx_noise_float(vec2(u.x.mul(14), u.y.mul(60))).mul(0.12).add(1)).mul(float(1).sub(hemline)).mul(mix(float(1), float(0.45), soak))
    m.roughnessNode = mix(float(0.9), float(0.5), soak)
    m.normalNode = normalMap(texture(cloth.normalMap, vec2(u.x.mul(1.4), u.y.mul(5))), vec2(0.45))
  }
  const mesh = new THREE.Mesh(g, m)
  mesh.castShadow = mesh.receiveShadow = true
  mesh.frustumCulled = false

  const W = new THREE.Vector3(), U = new THREE.Vector3(), E = new THREE.Vector3(), D = new THREE.Vector3(), p = new THREE.Vector3(), q = new THREE.Vector3(), t = new THREE.Vector3(), nn = new THREE.Vector3(), b = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0.35).normalize()
  const HOME = new THREE.Vector3(0.35, -0.5, 1).normalize()
  let bone = -1
  return {
    mesh, wet,
    /** Fits the cloth to where the forearm really is this frame, which is not quite where it was asked to be. */
    update(h: Hand, elbow: THREE.Vector3, shoulder: THREE.Vector3) {
      const caps = h.capsules()
      if (bone < 0) { let most = 0; caps.forEach((c, i) => { const l = c.a.distanceTo(c.b); if (l > most) { most = l; bone = i } }) }
      const arm = caps[bone]
      h.joint('wrist').getWorldPosition(W)
      U.copy(arm.b).sub(arm.a).normalize()
      if (U.dot(D.copy(elbow).sub(W)) < 0) U.negate()
      E.copy(W).addScaledVector(U, FORE)
      D.copy(shoulder).sub(E)
      const up2 = D.length(), l1 = FORE - CUT, c = 0.075
      D.divideScalar(up2)
      const total = l1 + up2 + 0.3 - 0.046
      for (let i = 0; i < ROWS; i++) {
        const s = i < ROLL ? along[i] : 0.046 + (along[i] - 0.046) * total
        const k = s - l1
        if (k < -c) { p.copy(W).addScaledVector(U, CUT + s); t.copy(U) } else if (k > c) {
          p.copy(E).addScaledVector(D, Math.min(k, up2)); t.copy(D)
          // and past the shoulder back to a chest you never see, or the empty end of it would show
          if (k > up2) { p.addScaledVector(HOME, k - up2); t.copy(HOME) }
        } else {
          const v = (k + c) / (2 * c)
          // a soft corner: the point of the elbow, blunted by cloth
          p.copy(E).addScaledVector(U, -c * (1 - v) * (1 - v)).addScaledVector(D, c * v * v)
          t.copy(U).multiplyScalar(1 - v).addScaledVector(D, v).normalize()
        }
        nn.copy(up).addScaledVector(t, -up.dot(t)).normalize()
        b.crossVectors(t, nn)
        const bend = Math.exp(-((k / 0.055) ** 2))
        const base = 0.0494 - 0.004 * smooth(s, 0.12, 0.4) + out[i], least = s < 0.06 ? 0.0475 : 0.03
        for (let a = 0; a <= AROUND; a++) {
          const o = i * (AROUND + 1) + a, w = (a / AROUND) * Math.PI * 2, x = Math.cos(w), y = Math.sin(w)
          // cloth hangs away from the arm underneath, and bunches on the inside of the bend
          const r = Math.max(i < 2 ? 0 : least, base + ripple[o] * smooth(s, 0, 0.09) + (i < ROLL ? ripple[o] : 0) + Math.max(0, -x) * 0.008 * smooth(s, 0.04, 0.16) + bend * Math.max(0, x) * Math.sin(s * 170 + y * 2) * 0.0045)
          q.copy(p).addScaledVector(nn, x * r).addScaledVector(b, y * r)
          pos.setXYZ(o, q.x, q.y, q.z)
        }
      }
      pos.needsUpdate = true
      g.computeVertexNormals()
      for (let i = 0; i < ROWS; i++) {
        const e = i * (AROUND + 1), f = e + AROUND
        q.fromBufferAttribute(nor, e).add(t.fromBufferAttribute(nor, f)).normalize()
        nor.setXYZ(e, q.x, q.y, q.z); nor.setXYZ(f, q.x, q.y, q.z)
      }
      nor.needsUpdate = true
      mesh.visible = h.root.visible
    },
  }
}
