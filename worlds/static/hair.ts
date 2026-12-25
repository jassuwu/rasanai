import * as THREE from 'three/webgpu'
import { clamp, random, smooth, wander } from '@core/feel'
import type { Hand } from '@core/hand'
import type { Charge } from './charge'
import { GLASS } from './place'
import type { Strands } from './strands'

/**
 * Hair on the forearm and the back of the hand. Each one lies the way arm hair lies until the pull on it is more
 * than it can ignore. Every hair has its own idea of how much that is, which is why they go one at a time.
 */
export interface Hair {
  /** 0..1, how many are standing. */
  up: number
  /** 0..1 near the wrist, and near the elbow. */
  wrist: number
  /** `near` 0..1: an arm that reaches in gathers the field onto itself, so closeness counts more than distance alone. */
  step(dt: number, t: number, near: number): void
}


export function hair(hand: Hand, field: Charge, s: Strands, count: number): Hair {
  const g = hand.mesh.geometry
  const pos = g.attributes.position
  const nor = g.attributes.normal
  const si = g.attributes.skinIndex
  const sw = g.attributes.skinWeight
  const ix = g.index!
  const r = random('arm')

  // --- choose where they grow: the back of the forearm, thinning over the wrist, a few on the hand and the finger backs
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), n = new THREE.Vector3(), p = new THREE.Vector3()
  const wanted = (x: number, z: number, ny: number, nx: number) => {
    if (z > 0.252) return 0
    const top = smooth(ny + 0.35 * Math.abs(nx), -0.05, 0.45) * (1 - 0.4 * smooth(ny, 0.6, 0.95))
    const inner = smooth(ny, -0.1, -0.7)
    if (z > 0.02) return (top * smooth(z, 0.0, 0.07) * (0.55 + 0.45 * smooth(z, 0.03, 0.09)) * (1 - 0.35 * smooth(z, 0.12, 0.2)) + inner * 0.03)
    if (z > -0.075) return smooth(ny, 0.25, 0.8) * (0.1 + 0.3 * smooth(x, -0.01, 0.03))
    if (z > -0.115) return smooth(ny, 0.6, 0.95) * 0.35
    return 0
  }
  const tris: number[] = []
  const heap: number[] = []
  let total = 0
  for (let t = 0; t < ix.count; t += 3) {
    a.fromBufferAttribute(pos, ix.getX(t)); b.fromBufferAttribute(pos, ix.getX(t + 1)); c.fromBufferAttribute(pos, ix.getX(t + 2))
    n.fromBufferAttribute(nor, ix.getX(t))
    p.copy(a).add(b).add(c).multiplyScalar(1 / 3)
    const w = wanted(p.x, p.z, n.y, n.x)
    if (w < 0.002) continue
    const area = b.sub(a).cross(c.sub(a)).length() / 2
    total += area * w
    tris.push(t); heap.push(total)
  }
  const N = Math.min(count, s.root.length / 4)
  const home = new Float32Array(N * 3)
  const up = new Float32Array(N * 3)
  const lie = new Float32Array(N * 3)
  const len = new Float32Array(N)
  const nerve = new Float32Array(N)
  const quick = new Float32Array(N)
  const zone = new Float32Array(N)
  /** a lean of its own, so that standing hairs stand apart */
  const stray = new Float32Array(N * 3)
  const joints = new Uint8Array(N * 4)
  const weights = new Float32Array(N * 4)
  // spring state: how far it has stood up, and how fast
  const lift = new Float32Array(N)
  const speed = new Float32Array(N)
  const pull = new Float32Array(N * 3)
  const force = new Float32Array(N)

  for (let i = 0; i < N; i++) {
    const at = r() * total
    let lo = 0, hi = heap.length - 1
    while (lo < hi) { const mid = (lo + hi) >> 1; if (heap[mid] < at) lo = mid + 1; else hi = mid }
    const t = tris[lo]
    let u = r(), v = r()
    if (u + v > 1) { u = 1 - u; v = 1 - v }
    const ia = ix.getX(t), ib = ix.getX(t + 1), ic = ix.getX(t + 2)
    const wa = 1 - u - v
    a.fromBufferAttribute(pos, ia).multiplyScalar(wa).addScaledVector(b.fromBufferAttribute(pos, ib), u).addScaledVector(c.fromBufferAttribute(pos, ic), v)
    n.fromBufferAttribute(nor, ia).multiplyScalar(wa).addScaledVector(b.fromBufferAttribute(nor, ib), u).addScaledVector(c.fromBufferAttribute(nor, ic), v).normalize()
    home.set([a.x, a.y, a.z], i * 3)
    up.set([n.x, n.y, n.z], i * 3)
    // it grows toward the little finger and down the arm toward the hand, never quite combed
    const swirl = Math.sin(a.z * 34 + a.x * 20) * 0.35
    b.set(0.75 + swirl + r.normal() * 0.2, -0.12, a.z > 0 ? -0.85 + r.normal() * 0.22 : -0.6 + r.normal() * 0.25)
    b.addScaledVector(n, -b.dot(n)).normalize()
    lie.set([b.x, b.y, b.z], i * 3)
    const fore = smooth(a.z, 0.0, 0.1)
    len[i] = (0.0046 + 0.0098 * fore) * (0.55 + 0.8 * r()) * (r.chance(0.1) ? 1.4 : 1) * (1 - 0.34 * smooth(n.y, 0.5, 0.95))
    nerve[i] = 0.55 + 0.9 * r() ** 1.3
    quick[i] = 26 + 26 * r()
    zone[i] = a.z
    c.set(r.normal(), r.normal(), r.normal()).addScaledVector(n, -c.dot(n))
    stray.set([c.x * 0.2, c.y * 0.2, c.z * 0.2], i * 3)
    let best = ia
    if (u > wa && u > v) best = ib; else if (v > wa) best = ic
    for (let k = 0; k < 4; k++) { joints[i * 4 + k] = si.getComponent(best, k); weights[i * 4 + k] = sw.getComponent(best, k) }
    s.from[i * 4 + 3] = (0.00004 + 0.000026 * r()) * (0.8 + 0.4 * fore)
    s.to[i * 4 + 3] = 0.6 + 0.8 * r()
  }
  for (let i = N; i < s.root.length / 4; i++) s.root[i * 4 + 3] = 0

  const bones = hand.mesh.skeleton.bones
  const inverses = hand.mesh.skeleton.boneInverses
  const mats = bones.map(() => new THREE.Matrix4())
  const flat = new Float32Array(bones.length * 16)
  const e = new THREE.Vector3()
  let slice = 0

  const me: Hair = {
    up: 0, wrist: 0,
    step(dt, t, close) {
      const gather = 1 + 1.7 * close * close
      for (let j = 0; j < bones.length; j++) { mats[j].multiplyMatrices(bones[j].matrixWorld, inverses[j]); flat.set(mats[j].elements, j * 16) }
      const turn = 6
      slice = (slice + 1) % turn
      let standing = 0
      let near = 0
      let nearOf = 0
      const h = Math.min(dt, 1 / 30)
      for (let i = 0; i < N; i++) {
        const i3 = i * 3
        const i4 = i * 4
        const x = home[i3], y = home[i3 + 1], z = home[i3 + 2]
        const nx = up[i3], ny = up[i3 + 1], nz = up[i3 + 2]
        const lx = lie[i3], ly = lie[i3 + 1], lz = lie[i3 + 2]
        let px = 0, py = 0, pz = 0, ux = 0, uy = 0, uz = 0, dx = 0, dy = 0, dz = 0
        for (let k = 0; k < 4; k++) {
          const w = weights[i4 + k]
          if (w < 0.004) continue
          const m = joints[i4 + k] * 16
          const m0 = flat[m], m1 = flat[m + 1], m2 = flat[m + 2], m4 = flat[m + 4], m5 = flat[m + 5], m6 = flat[m + 6], m8 = flat[m + 8], m9 = flat[m + 9], m10 = flat[m + 10]
          px += w * (m0 * x + m4 * y + m8 * z + flat[m + 12]); py += w * (m1 * x + m5 * y + m9 * z + flat[m + 13]); pz += w * (m2 * x + m6 * y + m10 * z + flat[m + 14])
          ux += w * (m0 * nx + m4 * ny + m8 * nz); uy += w * (m1 * nx + m5 * ny + m9 * nz); uz += w * (m2 * nx + m6 * ny + m10 * nz)
          dx += w * (m0 * lx + m4 * ly + m8 * lz); dy += w * (m1 * lx + m5 * ly + m9 * lz); dz += w * (m2 * lx + m6 * ly + m10 * lz)
        }
        // a quarter of them ask the glass each frame; none of them moves fast enough for that to show
        if (i % turn === slice) {
          field.pull(px - GLASS.x, py - GLASS.y, pz - GLASS.z, e)
          const f = e.length() * gather
          force[i] = f
          const q = f > 1e-5 ? gather / f : 0
          pull[i3] = e.x * q; pull[i3 + 1] = e.y * q; pull[i3 + 2] = e.z * q
        }
        const f = force[i]
        // below its own threshold a hair only stirs; past it, it goes
        const over = f / (0.3 * nerve[i])
        const want = over < 1 ? over * over * 0.14 : 0.14 + 0.86 * (1 - Math.exp(-(over - 1) * 2.6))
        const w = quick[i]
        speed[i] += ((want - lift[i]) * w * w - speed[i] * w * 0.72) * h
        lift[i] = clamp(lift[i] + speed[i] * h, -0.1, 1.25)
        const k = lift[i]
        standing += k
        if (zone[i] < 0.1) { near += k; nearOf++ }
        const live = k * 0.09
        const j1 = wander(t * 5.5 + i * 1.7, i & 63) * live
        const j2 = wander(t * 6.1 + i * 2.3, (i & 63) + 64) * live
        // the field leaves the skin at a right angle, and so does whatever it pulls on; only the tip looks toward the glass
        const ex = pull[i3], ey = pull[i3 + 1], ez = pull[i3 + 2]
        const rootUp = 0.3 + 0.9 * k
        const tipUp = 0.06 + 0.92 * k
        const s0 = stray[i3] * k, s1 = stray[i3 + 1] * k, s2 = stray[i3 + 2] * k
        const o = i4
        s.root[o] = px; s.root[o + 1] = py; s.root[o + 2] = pz; s.root[o + 3] = len[i]
        s.skin[o] = ux; s.skin[o + 1] = uy; s.skin[o + 2] = uz
        const flatness = 1 - 0.85 * Math.min(1, k)
        s.from[o] = dx * flatness + ux * rootUp + ex * 0.1 * k + j1 * 0.4 + s0
        s.from[o + 1] = dy * flatness + uy * rootUp + ey * 0.1 * k + j2 * 0.4 + s1
        s.from[o + 2] = dz * flatness + uz * rootUp + ez * 0.1 * k + s2
        s.to[o] = dx * flatness * 1.05 + ux * tipUp + ex * 0.4 * k + j1 + s0 * 1.6
        s.to[o + 1] = dy * flatness * 1.05 + uy * tipUp + ey * 0.4 * k + j2 + s1 * 1.6
        s.to[o + 2] = dz * flatness * 1.05 + uz * tipUp + ez * 0.4 * k + s2 * 1.6
      }
      me.up = standing / N
      me.wrist = nearOf ? near / nearOf : 0
      s.touch()
    },
  }
  return me
}
