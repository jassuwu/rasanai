// Cloth on the CPU: a few hundred points cost less here than a compute pass costs in latency, and shadows and pre-pass get it for free.
import * as THREE from 'three/webgpu'
import { wind, type Air } from './wind.ts'

export interface ClothOptions {
  columns: number; rows: number
  /** Where a point starts, and with `rest` what shape the cloth wants to be. */
  place(u: number, v: number, out: THREE.Vector3): void
  /** Real fabric size, metres. Wider than the space it hangs in makes folds. */
  size: [number, number]
  pinned(column: number, row: number): boolean
  /** Kilograms per square metre. */
  weight: number
  drag?: number
  bend?: number
  damping?: number
  substeps?: number
  passes?: number
  uv?: [number, number]
  /** How unevenly it was cut: one edge a little longer than the other, then the other. Ribbon curls because of this. */
  curl?: number
}

export class Cloth {
  p: Float32Array; q: Float32Array; pin: Float32Array; fixed: Uint8Array; n: Float32Array
  geometry = new THREE.BufferGeometry()
  columns: number; rows: number
  /** Keep everything on this side of a plane: walls, sills. */
  walls: { x: number; y: number; z: number; d: number }[] = []
  /** Round things it may not pass through. */
  balls: { c: THREE.Vector3; r: number }[] = []
  /** Anything else in the way: gets the position array and an offset into it. */
  collide: ((p: Float32Array, a: number) => void) | null = null
  /** Mean speed relative to still air, for the sound. */
  liveliness = 0
  private links: Int32Array; private rest: Float32Array; private soft: Float32Array; private left = 0; private v = new THREE.Vector3(); private air: Float32Array; private turn = 0
  constructor(private o: ClothOptions) {
    const { columns: C, rows: R } = o
    this.columns = C; this.rows = R
    const N = C * R, uv = new Float32Array(N * 2), v = new THREE.Vector3()
    this.p = new Float32Array(N * 3); this.q = new Float32Array(N * 3); this.pin = new Float32Array(N * 3); this.n = new Float32Array(N * 3); this.fixed = new Uint8Array(N); this.air = new Float32Array(N * 3)
    for (let r = 0; r < R; r++) for (let c = 0; c < C; c++) {
      const i = r * C + c
      o.place(c / (C - 1), r / (R - 1), v)
      this.p.set([v.x, v.y, v.z], i * 3)
      this.fixed[i] = o.pinned(c, r) ? 1 : 0
      uv[i * 2] = (c / (C - 1)) * (o.uv?.[0] ?? 1); uv[i * 2 + 1] = (1 - r / (R - 1)) * (o.uv?.[1] ?? 1)
    }
    this.q.set(this.p); this.pin.set(this.p)
    const links: number[] = [], rest: number[] = [], soft: number[] = []
    const dx = o.size[0] / (C - 1), dy = o.size[1] / (R - 1), bend = o.bend ?? 0.05
    const add = (a: number, b: number, l: number, k: number) => { links.push(a, b); rest.push(l); soft.push(k) }
    for (let r = 0; r < R; r++) for (let c = 0; c < C; c++) {
      const i = r * C + c
      if (c + 1 < C) add(i, i + 1, dx, 1)
      if (r + 1 < R) add(i, i + C, dy * (1 + (o.curl ?? 0) * (c / (C - 1) - 0.5) * Math.sin(r * 0.42 + (o.curl ?? 0) * 40)), 1)
      if (c + 1 < C && r + 1 < R) { add(i, i + C + 1, Math.hypot(dx, dy), 0.35); add(i + 1, i + C, Math.hypot(dx, dy), 0.35) }
      if (c + 2 < C) add(i, i + 2, dx * 2, -bend)
      if (r + 2 < R) add(i, i + 2 * C, dy * 2, -bend)
    }
    this.links = new Int32Array(links); this.rest = new Float32Array(rest); this.soft = new Float32Array(soft)
    const idx: number[] = []
    for (let r = 0; r < R - 1; r++) for (let c = 0; c < C - 1; c++) { const i = r * C + c; idx.push(i, i + C, i + 1, i + 1, i + C, i + C + 1) }
    const g = this.geometry
    g.setAttribute('position', new THREE.BufferAttribute(this.p, 3).setUsage(THREE.DynamicDrawUsage))
    g.setAttribute('normal', new THREE.BufferAttribute(this.n, 3).setUsage(THREE.DynamicDrawUsage))
    g.setAttribute('uv', new THREE.BufferAttribute(uv, 2))
    g.setIndex(idx)
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e3)
    this.normals()
  }

  /** Move a pinned point. */
  hold(i: number, x: number, y: number, z: number) { this.pin[i * 3] = x; this.pin[i * 3 + 1] = y; this.pin[i * 3 + 2] = z }

  step(dt: number, air: Air) {
    const sub = this.o.substeps ?? 2
    const h0 = 1 / (60 * sub)
    this.left = Math.min(this.left + dt, 0.05)
    // Air is sampled once a frame, on a third of the points in turn: it changes slowly, and it is the expensive part.
    const N = this.fixed.length, A = this.air
    this.turn = (this.turn + 1) % 3
    for (let i = this.turn; i < N; i += 3) { const k = i * 3; wind(air, this.p[k], this.p[k + 1], this.p[k + 2], this.v); A[k] = this.v.x; A[k + 1] = this.v.y; A[k + 2] = this.v.z }
    let moving = 0
    while (this.left >= h0 * 0.999) { this.left -= h0; moving = this.sub(h0) }
    this.liveliness += (moving - this.liveliness) * Math.min(1, dt * 8)
    this.normals()
    this.geometry.attributes.position.needsUpdate = true
    this.geometry.attributes.normal.needsUpdate = true
  }

  /** A push at a point, metres per second, fading out over `reach` metres. */
  shove(at: THREE.Vector3, v: THREE.Vector3, reach: number) {
    const h = 1 / (60 * (this.o.substeps ?? 2)), { p, q, fixed } = this
    for (let i = 0; i < fixed.length; i++) {
      if (fixed[i]) continue
      const a = i * 3, k = Math.exp(-((p[a] - at.x) ** 2 + (p[a + 1] - at.y) ** 2 + (p[a + 2] - at.z) ** 2) / (reach * reach)) * h
      q[a] -= v.x * k; q[a + 1] -= v.y * k; q[a + 2] -= v.z * k
    }
  }

  settle(seconds: number, air: Air) { for (let t = 0; t < seconds; t += 1 / 60) { air.time += 1 / 60; this.step(1 / 60, air) } }

  private sub(h: number) {
    const { p, q, n, fixed, pin, air } = this
    const N = fixed.length, k = (0.6 * (this.o.drag ?? 1.2)) / this.o.weight, keep = 1 - (this.o.damping ?? 0.4) * h
    let sum = 0
    for (let i = 0; i < N; i++) {
      const a = i * 3
      if (fixed[i]) {
        for (let c = 0; c < 3; c++) { q[a + c] = p[a + c]; p[a + c] = pin[a + c] }
        continue
      }
      let vx = ((p[a] - q[a]) / h) * keep, vy = ((p[a + 1] - q[a + 1]) / h) * keep, vz = ((p[a + 2] - q[a + 2]) / h) * keep
      vy -= 9.81 * h
      const rx = air[a] - vx, ry = air[a + 1] - vy, rz = air[a + 2] - vz
      const f = rx * n[a] + ry * n[a + 1] + rz * n[a + 2]
      // Pressure across the cloth, solved implicitly so a light ribbon in a strong wind stays calm numerically.
      const push = f - f / (1 + k * Math.abs(f) * h)
      const skin = Math.min(0.5, k * 0.035 * h * (0.4 + Math.hypot(rx, ry, rz)))
      vx += n[a] * push + rx * skin; vy += n[a + 1] * push + ry * skin; vz += n[a + 2] * push + rz * skin
      sum += Math.abs(vx) + Math.abs(vy) + Math.abs(vz)
      q[a] = p[a]; q[a + 1] = p[a + 1]; q[a + 2] = p[a + 2]
      p[a] += vx * h; p[a + 1] += vy * h; p[a + 2] += vz * h
    }
    const L = this.links, R = this.rest, S = this.soft, passes = this.o.passes ?? 4
    for (let s = 0; s < passes; s++) {
      for (let j = 0; j < R.length; j++) {
        const i0 = L[j * 2], i1 = L[j * 2 + 1], a = i0 * 3, b = i1 * 3
        const w0 = fixed[i0] ? 0 : 1, w1 = fixed[i1] ? 0 : 1, w = w0 + w1
        if (!w) continue
        const dx = p[b] - p[a], dy = p[b + 1] - p[a + 1], dz = p[b + 2] - p[a + 2]
        const d = Math.sqrt(dx * dx + dy * dy + dz * dz) + 1e-9
        const stiff = S[j]
        // Bending links only push apart: cloth folds, it does not stretch into a plank.
        if (stiff < 0 && d > R[j]) continue
        const c = (((d - R[j]) / d) * (stiff < 0 ? -stiff : stiff)) / w
        p[a] += dx * c * w0; p[a + 1] += dy * c * w0; p[a + 2] += dz * c * w0
        p[b] -= dx * c * w1; p[b + 1] -= dy * c * w1; p[b + 2] -= dz * c * w1
      }
      for (const wall of this.walls) for (let i = 0; i < N; i++) { const a = i * 3, d = p[a] * wall.x + p[a + 1] * wall.y + p[a + 2] * wall.z - wall.d; if (d < 0) { p[a] -= wall.x * d; p[a + 1] -= wall.y * d; p[a + 2] -= wall.z * d } }
      if (this.collide) for (let i = 0; i < N; i++) if (!fixed[i]) this.collide(p, i * 3)
      for (const ball of this.balls) for (let i = 0; i < N; i++) {
        if (fixed[i]) continue
        const a = i * 3, dx = p[a] - ball.c.x, dy = p[a + 1] - ball.c.y, dz = p[a + 2] - ball.c.z, d2 = dx * dx + dy * dy + dz * dz
        if (d2 < ball.r * ball.r) { const m = ball.r / Math.sqrt(d2 + 1e-9) - 1; p[a] += dx * m; p[a + 1] += dy * m; p[a + 2] += dz * m }
      }
    }
    return sum / N
  }

  private normals() {
    const { p, n, columns: C, rows: R } = this
    for (let r = 0; r < R; r++) for (let c = 0; c < C; c++) {
      const l = (r * C + Math.max(0, c - 1)) * 3, e = (r * C + Math.min(C - 1, c + 1)) * 3, u = (Math.max(0, r - 1) * C + c) * 3, d = (Math.min(R - 1, r + 1) * C + c) * 3
      const ax = p[e] - p[l], ay = p[e + 1] - p[l + 1], az = p[e + 2] - p[l + 2], bx = p[u] - p[d], by = p[u + 1] - p[d + 1], bz = p[u + 2] - p[d + 2]
      const x = ay * bz - az * by, y = az * bx - ax * bz, z = ax * by - ay * bx, m = 1 / (Math.sqrt(x * x + y * y + z * z) + 1e-12), i = (r * C + c) * 3
      n[i] = x * m; n[i + 1] = y * m; n[i + 2] = z * m
    }
  }
}
