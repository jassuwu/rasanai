import * as THREE from 'three/webgpu'

/** Exact critically damped step, stable for any dt. Returns nothing; edits x and v in place. */
export function springV(x: THREE.Vector3, v: THREE.Vector3, to: THREE.Vector3, w: number, dt: number) {
  const e = Math.exp(-w * dt)
  for (const k of ['x', 'y', 'z'] as const) {
    const d = x[k] - to[k], t = (v[k] + w * d) * dt
    v[k] = (v[k] - w * t) * e
    x[k] = to[k] + (d + t) * e
  }
}

const dq = new THREE.Quaternion(), dv = new THREE.Vector3()
/** The same step on a rotation; w3 is angular velocity in world axes. */
export function springQ(q: THREE.Quaternion, w3: THREE.Vector3, to: THREE.Quaternion, w: number, dt: number) {
  dq.copy(to).invert().premultiply(q)
  if (dq.w < 0) dq.set(-dq.x, -dq.y, -dq.z, -dq.w)
  const s = Math.hypot(dq.x, dq.y, dq.z), a = 2 * Math.atan2(s, dq.w), k = s > 1e-7 ? a / s : 2
  dv.set(dq.x * k, dq.y * k, dq.z * k)
  const e = Math.exp(-w * dt)
  for (const c of ['x', 'y', 'z'] as const) {
    const d = dv[c], t = (w3[c] + w * d) * dt
    w3[c] = (w3[c] - w * t) * e
    dv[c] = (d + t) * e
  }
  const l = dv.length()
  if (l > 1e-9) { const h = Math.sin(l / 2) / l; dq.set(dv.x * h, dv.y * h, dv.z * h, Math.cos(l / 2)) } else dq.identity()
  q.copy(dq).multiply(to).normalize()
}

/** Under-damped scalar springs stored flat, semi-implicit with substeps so they never blow up. */
export class Springs {
  x: Float32Array; v: Float32Array
  constructor(n: number) { this.x = new Float32Array(n); this.v = new Float32Array(n) }
  step(i: number, to: number, w: number, zeta: number, dt: number) {
    const n = Math.max(1, Math.ceil((w * dt) / 0.4)), h = dt / n
    for (let k = 0; k < n; k++) {
      this.v[i] += (w * w * (to - this.x[i]) - 2 * zeta * w * this.v[i]) * h
      this.x[i] += this.v[i] * h
    }
    return this.x[i]
  }
}

/** Smooth 1D value noise in -1..1, cheap and allocation free. */
export function wobble(t: number, seed: number) {
  const i = Math.floor(t), f = t - i, u = f * f * (3 - 2 * f)
  const h = (n: number) => { const s = Math.sin(n * 127.1 + seed * 311.7) * 43758.5453; return (s - Math.floor(s)) * 2 - 1 }
  return h(i) * (1 - u) + h(i + 1) * u
}
