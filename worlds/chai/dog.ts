import * as THREE from 'three/webgpu'
import { attribute, bumpMap, float, mx_fractal_noise_float, positionLocal, vec3 } from 'three/tsl'
import { clamp, damp, drift, random, smooth } from '@core/feel'
import { edgelight, own } from './place.ts'

/** A bone with meat on it: from here to there, this thick to that thick, and how far it melts into the next. */
type Bone = [a: number[], b: number[], ra: number, rb: number, melt?: number, flat?: number]

/** A skin drawn once round all of the bones, so that nothing looks assembled. */
export function skin(bones: Bone[], cell: number, paint: (x: number, y: number, z: number, out: number[]) => void) {
  const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9]
  for (const [a, b, ra, rb] of bones) for (let e = 0; e < 3; e++) { lo[e] = Math.min(lo[e], a[e] - ra, b[e] - rb); hi[e] = Math.max(hi[e], a[e] + ra, b[e] + rb) }
  const n = lo.map((l, e) => { lo[e] = l - cell * 2; return Math.ceil((hi[e] - l + cell * 4) / cell) + 1 }), [X, Y, Z] = n
  const flatly = new Float64Array(bones.flatMap(([a, b, ra, rb, melt = 0.03, flat = 1]) => [a[0], a[1], a[2], b[0] - a[0], b[1] - a[1], (b[2] - a[2]) * flat, ra, rb, melt, flat]))
  const far = (x: number, y: number, z: number) => {
    let d = 1
    for (let o = 0; o < flatly.length; o += 10) {
      const ux = flatly[o + 3], uy = flatly[o + 4], uz = flatly[o + 5], ra = flatly[o + 6], rb = flatly[o + 7], melt = flatly[o + 8], flat = flatly[o + 9], px = x - flatly[o], py = y - flatly[o + 1], pz = (z - flatly[o + 2]) * flat
      const k = Math.max(0, Math.min(1, (px * ux + py * uy + pz * uz) / (ux * ux + uy * uy + uz * uz)))
      const qx = px - ux * k, qy = py - uy * k, qz = pz - uz * k
      const f = Math.sqrt(qx * qx + qy * qy + qz * qz) - (ra + (rb - ra) * k), h = Math.max(0, melt - Math.abs(d - f)) / melt
      d = Math.min(d, f) - h * h * melt * 0.25
    }
    return d
  }
  const v = new Float32Array(X * Y * Z), id = new Int32Array(X * Y * Z).fill(-1), at = (i: number, j: number, k: number) => i + X * (j + Y * k)
  // most of the box is air or dog, and one look from the middle of a block is enough to know which
  const S = 4
  for (let K = 0; K < Z; K += S) for (let J = 0; J < Y; J += S) for (let A = 0; A < X; A += S) {
    const m = far(lo[0] + (A + 1.5) * cell, lo[1] + (J + 1.5) * cell, lo[2] + (K + 1.5) * cell), skip = Math.abs(m) > cell * 3
    for (let k = K; k < Math.min(Z, K + S); k++) for (let j = J; j < Math.min(Y, J + S); j++) for (let i = A; i < Math.min(X, A + S); i++) v[at(i, j, k)] = skip ? m : far(lo[0] + i * cell, lo[1] + j * cell, lo[2] + k * cell)
  }
  const P: number[] = [], N: number[] = [], C: number[] = [], I: number[] = [], c = [0, 0, 0]
  for (let k = 0; k < Z - 1; k++) for (let j = 0; j < Y - 1; j++) for (let i = 0; i < X - 1; i++) {
    let sx = 0, sy = 0, sz = 0, w = 0
    for (let e = 0; e < 12; e++) {
      const ax = e >> 2, s = e & 1, t = (e >> 1) & 1, o = [0, 0, 0]
      o[(ax + 1) % 3] = s; o[(ax + 2) % 3] = t
      const p = v[at(i + o[0], j + o[1], k + o[2])], q = v[at(i + o[0] + +(ax === 0), j + o[1] + +(ax === 1), k + o[2] + +(ax === 2))]
      if (p < 0 === q < 0) continue
      const m = p / (p - q); sx += o[0] + (ax === 0 ? m : 0); sy += o[1] + (ax === 1 ? m : 0); sz += o[2] + (ax === 2 ? m : 0); w++
    }
    if (!w) continue
    const x = lo[0] + (i + sx / w) * cell, y = lo[1] + (j + sy / w) * cell, z = lo[2] + (k + sz / w) * cell, g = cell * 0.5
    id[at(i, j, k)] = P.length / 3
    const f = far(x, y, z), nx = far(x + g, y, z) - f, ny = far(x, y + g, z) - f, nz = far(x, y, z + g) - f, l = Math.hypot(nx, ny, nz) || 1
    P.push(x, y, z); N.push(nx / l, ny / l, nz / l); paint(x, y, z, c); C.push(c[0], c[1], c[2])
  }
  for (let k = 1; k < Z - 1; k++) for (let j = 1; j < Y - 1; j++) for (let i = 1; i < X - 1; i++) {
    const p = v[at(i, j, k)] < 0
    const quad = (q: number, a: number, b: number, c2: number, d: number) => { if (p === q < 0) return; const s = [id[a], id[b], id[c2], id[d]]; if (p) I.push(s[0], s[1], s[2], s[0], s[2], s[3]); else I.push(s[0], s[2], s[1], s[0], s[3], s[2]) }
    quad(v[at(i + 1, j, k)], at(i, j - 1, k - 1), at(i, j, k - 1), at(i, j, k), at(i, j - 1, k))
    quad(v[at(i, j + 1, k)], at(i - 1, j, k - 1), at(i - 1, j, k), at(i, j, k), at(i, j, k - 1))
    quad(v[at(i, j, k + 1)], at(i - 1, j - 1, k), at(i, j - 1, k), at(i, j, k), at(i - 1, j, k))
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); g.setAttribute('coat', new THREE.Float32BufferAttribute(C, 3)); g.setIndex(I)
  return g
}

const both = (f: (s: number) => Bone[]) => [...f(1), ...f(-1)]
export const BODY: Bone[] = [
  [[0, 0.115, -0.13], [0, 0.35, 0.03], 0.088, 0.082], [[0, 0.33, 0.055], [0, 0.24, 0.05], 0.07, 0.056, 0.05], [[0, 0.37, 0.035], [0, 0.5, 0.062], 0.064, 0.043, 0.06],
  ...both((s) => [
    [[s * 0.07, 0.115, -0.115], [s * 0.1, 0.085, 0.035], 0.068, 0.038], [[s * 0.1, 0.085, 0.04], [s * 0.098, 0.03, -0.05], 0.034, 0.022], [[s * 0.1, 0.02, -0.04], [s * 0.108, 0.018, 0.085], 0.02, 0.022, 0.015],
    [[s * 0.048, 0.31, 0.045], [s * 0.05, 0.16, 0.078], 0.038, 0.021], [[s * 0.05, 0.16, 0.078], [s * 0.052, 0.03, 0.08], 0.021, 0.0165, 0.012], [[s * 0.052, 0.018, 0.085], [s * 0.054, 0.016, 0.115], 0.02, 0.019, 0.012],
  ]),
  [[0, 0.05, -0.2], [0.13, 0.03, -0.25], 0.024, 0.021], [[0.13, 0.03, -0.25], [0.235, 0.028, -0.17], 0.021, 0.01, 0.02],
]
/** Measured from the top of the neck. */
export const HEAD: Bone[] = [
  [[0, -0.075, -0.024], [0, 0.02, -0.008], 0.044, 0.042], [[0, 0.036, 0.008], [0, 0.04, 0.03], 0.053, 0.047, 0.04], [[0, 0.02, 0.045], [0, 0.006, 0.124], 0.035, 0.0215, 0.022], [[0, 0, 0.04], [0, -0.012, 0.105], 0.026, 0.012, 0.012],
  ...both((s) => [[[s * 0.037, 0.066, -0.004], [s * 0.066, 0.128, 0.002], 0.031, 0.011, 0.01, 3], [[s * 0.064, 0.122, 0.003], [s * 0.078, 0.098, 0.03], 0.0135, 0.006, 0.01, 1.4]]),
]
const TAN = [0.36, 0.19, 0.085], PALE = [0.6, 0.5, 0.38], DARK = [0.07, 0.045, 0.032]
const coat = (pale: number, dark: number, out: number[]) => { for (let e = 0; e < 3; e++) out[e] = (TAN[e] + (PALE[e] - TAN[e]) * pale) * (1 - dark) + DARK[e] * dark }
export const paintBody = (x: number, y: number, z: number, out: number[]) => coat(clamp(Math.max(smooth(z - Math.abs(x) * 0.8, 0.055, 0.1) * smooth(y, 0.14, 0.2), smooth(y, 0.1, 0.03) * (z > 0 ? 1 : 0.2), smooth(x, 0.19, 0.22))), smooth(z + y * 0.45, 0.0, -0.1) * 0.35, out)
export const paintHead = (x: number, y: number, z: number, out: number[]) => coat(clamp(smooth(y + z * 0.1, 0.012, -0.012) + smooth(Math.abs(x), 0.012, 0.004) * smooth(z, 0.03, 0.06) * 0.7), clamp(smooth(z, 0.075, 0.125) * 0.85 + smooth(y, 0.085, 0.12) * 0.7), out)

/** Nobody's dog, and everybody's. It has sat across from every stall in this town, and it knows which one drops biscuits. */
export function dog() {
  const root = new THREE.Group(), head = new THREE.Group(), rnd = random('dog')
  const fur = new THREE.MeshStandardNodeMaterial({ roughness: 0.95 })
  {
    const p = positionLocal as any, c = (attribute('coat', 'vec3') as any).mul(mx_fractal_noise_float(p.mul(vec3(75, 34, 75)), 3).mul(0.42).add(0.95))
    fur.colorNode = c
    fur.normalNode = bumpMap(mx_fractal_noise_float(p.mul(vec3(120, 50, 120)), 2).mul(0.003), float(1))
    fur.emissiveNode = edgelight(c, own(1.9))
  }
  const wet = new THREE.MeshStandardNodeMaterial({ color: '#070504', roughness: 0.12 })
  head.add(new THREE.Mesh(skin(HEAD, 0.007, paintHead), fur))
  for (const [x, y, z, r] of [[0, 0.013, 0.145, 0.0105], [0.0255, 0.046, 0.066, 0.0085], [-0.0255, 0.046, 0.066, 0.0085]]) head.add(new THREE.Mesh(new THREE.SphereGeometry(r, 12, 8).translate(x, y, z), wet))
  head.position.set(0, 0.52, 0.075)
  head.rotation.order = 'YXZ'
  const body = new THREE.Mesh(skin(BODY, 0.0135, paintBody), fur)
  root.add(body, head)
  for (const o of [body, ...head.children]) o.receiveShadow = true
  const at = new THREE.Vector3(), aim = new THREE.Vector3(0.3, 1.2, 0.2)
  let wake = 0, next = 0, tilt = 0, yaw = 0, pitch = 0, roll = 0, idle = new THREE.Vector3(0.1, 1.05, 0)
  return {
    root,
    /** Steel on a counter means nothing. A glass set down sometimes means biscuits. */
    hear() { if (wake < -1.5) { wake = 2.8; tilt = rnd() < 0.5 ? 0.42 : -0.42 } },
    step(dt: number, t: number, high: THREE.Vector3 | null, passing: number) {
      wake -= dt
      if ((next -= dt) <= 0) { next = rnd.range(2.5, 6); idle.set(rnd.range(-1, 0.7), rnd.range(0.7, 1.5), rnd.range(-1.6, 0.2)) }
      aim.copy(wake > 0 ? at.set(0.05, 1.1, 0) : high ?? idle)
      if (wake <= 0 && !high && Math.abs(passing) < 3.2) aim.set(passing, 0.8, -4.7)
      root.worldToLocal(at.copy(aim)).sub(head.position)
      yaw = damp(yaw, clamp(Math.atan2(at.x, at.z), -1.25, 1.25), 5, dt)
      pitch = damp(pitch, clamp(-Math.atan2(at.y, Math.hypot(at.x, at.z)), -0.72, 0.3), 5, dt)
      roll = damp(roll, wake > 0.4 && wake < 2.5 ? tilt : 0, 6, dt)
      head.rotation.set(pitch + drift(t * 0.9, 4) * 0.05 + 0.12, yaw, roll)
      body.scale.set(1 + Math.sin(t * 2.1) * 0.008, 1, 1 + Math.sin(t * 2.1) * 0.012)
    },
  }
}
