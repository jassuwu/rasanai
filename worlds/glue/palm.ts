// The skin of the left palm as the glue sees it: a map to paint on, points that follow the hand, and a surface to land on.
import * as THREE from 'three/webgpu'
import type { Hand } from '@core/hand'
import type { Skin } from './film'
import type { Give } from './give'
import { MAP } from './field'

const LC = 0.001
const LW = Math.ceil(MAP.w / LC), LH = Math.ceil(MAP.h / LC)
/** Heights to land on, over the posed hand. */
const HX = -0.12, HZ = -0.23, HC = 0.0014, HW = 180, HH = 200

export interface Attached { n: number; uv: Float32Array; fix: Float32Array; p: Float32Array; m: Float32Array; si: Uint8Array; sw: Float32Array; out: Skin }

export type Palm = ReturnType<typeof makePalm>

export function makePalm(h: Hand) {
  const patch = h.palmPatch()
  const g = patch.geometry
  const P = g.attributes.position.array as Float32Array, N = g.attributes.normal.array as Float32Array
  const SI = g.attributes.skinIndex.array as Uint8Array, SW = g.attributes.skinWeight.array as Float32Array
  const T = g.index!.array
  const F = T.length / 3
  const lookup = new Int32Array(LW * LH).fill(-1)
  const bary = new Float32Array(LW * LH * 3)
  // The part of a finger that faces you wins over the part that turns away.
  const depth = new Float32Array(LW * LH).fill(1)
  for (let f = 0; f < F; f++) raster(P, T, f, MAP.x0, MAP.z0, LC, LW, LH, (o, a, b, c, y) => {
    if (y >= depth[o]) return
    depth[o] = y; lookup[o] = f; bary[o * 3] = a; bary[o * 3 + 1] = b; bary[o * 3 + 2] = c
  }, 0.08)

  const cell = (x: number, z: number) => {
    const i = Math.floor((x - MAP.x0) / LC), j = Math.floor((z - MAP.z0) / LC)
    if (i < 0 || j < 0 || i >= LW || j >= LH) return -1
    if (lookup[j * LW + i] >= 0) return j * LW + i
    for (let r = 1; r < 4; r++) for (let b = -r; b <= r; b++) for (let a = -r; a <= r; a++) {
      const o = (j + b) * LW + i + a
      if (i + a >= 0 && j + b >= 0 && i + a < LW && j + b < LH && lookup[o] >= 0) return o
    }
    return -1
  }

  const facing = (x: number, z: number) => {
    const i = Math.floor((x - MAP.x0) / LC), j = Math.floor((z - MAP.z0) / LC)
    if (i < 0 || j < 0 || i >= LW || j >= LH) return 0
    const o = j * LW + i, f = lookup[o]
    if (f < 0) return 0
    return -(N[T[f * 3] * 3 + 1] * bary[o * 3] + N[T[f * 3 + 1] * 3 + 1] * bary[o * 3 + 1] + N[T[f * 3 + 2] * 3 + 1] * bary[o * 3 + 2])
  }

  /** What the hand's corrective shapes add to plain skinning in the pose it settled in, in its own space. */
  const bulge = new Float32Array(P.length)

  /** Fix points of the map to the skin. */
  function attach(uv: Float32Array, n = uv.length / 2, capacity = n): Attached {
    const a: Attached = {
      n, uv, fix: new Float32Array(capacity * 3), p: new Float32Array(capacity * 3), m: new Float32Array(capacity * 3), si: new Uint8Array(capacity * 4), sw: new Float32Array(capacity * 4),
      out: { p: new Float32Array(capacity * 3), n: new Float32Array(capacity * 3) },
    }
    const sum = new Float32Array(64)
    for (let v = 0; v < n; v++) {
      const o = cell(uv[v * 2], uv[v * 2 + 1])
      if (o < 0) continue
      const f = lookup[o]
      // Exact weights at the point itself, not at the middle of its cell.
      const ia = T[f * 3], ib = T[f * 3 + 1], ic = T[f * 3 + 2]
      const w = weights(P[ia * 3], P[ia * 3 + 2], P[ib * 3], P[ib * 3 + 2], P[ic * 3], P[ic * 3 + 2], uv[v * 2], uv[v * 2 + 1])
      sum.fill(0)
      ;[ia, ib, ic].forEach((q, k) => {
        for (let c = 0; c < 3; c++) { a.p[v * 3 + c] += P[q * 3 + c] * w[k]; a.m[v * 3 + c] += N[q * 3 + c] * w[k] }
        for (let c = 0; c < 4; c++) sum[SI[q * 4 + c]] += SW[q * 4 + c] * w[k]
        for (let c = 0; c < 3; c++) a.fix[v * 3 + c] += bulge[q * 3 + c] * w[k]
      })
      const l = Math.hypot(a.m[v * 3], a.m[v * 3 + 1], a.m[v * 3 + 2]) || 1
      for (let c = 0; c < 3; c++) a.m[v * 3 + c] /= l
      let total = 0
      for (let c = 0; c < 4; c++) {
        let best = 0
        for (let q = 1; q < 64; q++) if (sum[q] > sum[best]) best = q
        a.si[v * 4 + c] = best; a.sw[v * 4 + c] = Math.max(0, sum[best]); total += Math.max(0, sum[best]); sum[best] = 0
      }
      for (let c = 0; c < 4; c++) a.sw[v * 4 + c] /= total || 1
    }
    return a
  }

  /** The skin's own triangles, wherever it faces up enough: anything drawn on these can never sink into it. */
  function shell(least: number): { at: Attached; index: number[] } {
    const id = new Int32Array(P.length / 3).fill(-1), from: number[] = [], index: number[] = []
    const take = (q: number) => { if (id[q] < 0) { id[q] = from.length; from.push(q) } return id[q] }
    for (let f = 0; f < F; f++) {
      const a = T[f * 3], b = T[f * 3 + 1], c = T[f * 3 + 2]
      if (N[a * 3 + 1] > -least || N[b * 3 + 1] > -least || N[c * 3 + 1] > -least) continue
      index.push(take(a), take(b), take(c))
    }
    const n = from.length
    const at: Attached = {
      n, uv: new Float32Array(n * 2), fix: new Float32Array(n * 3), p: new Float32Array(n * 3), m: new Float32Array(n * 3), si: new Uint8Array(n * 4), sw: new Float32Array(n * 4),
      out: { p: new Float32Array(n * 3), n: new Float32Array(n * 3) },
    }
    from.forEach((q, v) => {
      at.uv[v * 2] = P[q * 3]; at.uv[v * 2 + 1] = P[q * 3 + 2]
      for (let c = 0; c < 3; c++) { at.p[v * 3 + c] = P[q * 3 + c]; at.m[v * 3 + c] = N[q * 3 + c]; at.fix[v * 3 + c] = bulge[q * 3 + c] }
      // Heaviest first, which is how they are read.
      const w = [0, 1, 2, 3].sort((a, b) => SW[q * 4 + b] - SW[q * 4 + a])
      w.forEach((k, c) => { at.si[v * 4 + c] = SI[q * 4 + k]; at.sw[v * 4 + c] = SW[q * 4 + k] })
    })
    return { at, index }
  }

  const bones = h.mesh.skeleton.bones, inverse = h.mesh.skeleton.boneInverses
  const mats = new Float32Array(bones.length * 16)
  const m4 = new THREE.Matrix4()
  const gx = new THREE.Vector3(), gy = new THREE.Vector3(), gz = new THREE.Vector3()

  /** Once a frame, before anything asks where the skin is. */
  function update() {
    for (let i = 0; i < bones.length; i++) m4.multiplyMatrices(bones[i].matrixWorld, inverse[i]).toArray(mats, i * 16)
    h.root.matrixWorld.extractBasis(gx, gy, gz)
  }

  const L = new Float32Array(3)
  /** Where those points are now, in the world, with the skin pulled up wherever the glue is pulling it. */
  function follow(a: Attached, give?: Give | null) {
    const { p, m, si, sw } = a, op = a.out.p, on = a.out.n
    for (let v = 0; v < a.n; v++) {
      const i = v * 3, s = v * 4
      const x = p[i], y = p[i + 1], z = p[i + 2], nx = m[i], ny = m[i + 1], nz = m[i + 2]
      let X = 0, Y = 0, Z = 0, A = 0, B = 0, C = 0
      for (let k = 0; k < 4; k++) {
        const w = sw[s + k]
        if (w < 0.004) break
        const o = si[s + k] * 16
        X += w * (mats[o] * x + mats[o + 4] * y + mats[o + 8] * z + mats[o + 12])
        Y += w * (mats[o + 1] * x + mats[o + 5] * y + mats[o + 9] * z + mats[o + 13])
        Z += w * (mats[o + 2] * x + mats[o + 6] * y + mats[o + 10] * z + mats[o + 14])
        A += w * (mats[o] * nx + mats[o + 4] * ny + mats[o + 8] * nz)
        B += w * (mats[o + 1] * nx + mats[o + 5] * ny + mats[o + 9] * nz)
        C += w * (mats[o + 2] * nx + mats[o + 6] * ny + mats[o + 10] * nz)
      }
      const l = 1 / (Math.sqrt(A * A + B * B + C * C) || 1)
      if (!give || !give.at(a.uv[v * 2], a.uv[v * 2 + 1], L)) L.fill(0)
      L[0] += a.fix[i]; L[1] += a.fix[i + 1]; L[2] += a.fix[i + 2]
      {
        X += gx.x * L[0] + gy.x * L[1] + gz.x * L[2]
        Y += gx.y * L[0] + gy.y * L[1] + gz.y * L[2]
        Z += gx.z * L[0] + gy.z * L[1] + gz.z * L[2]
      }
      op[i] = X; op[i + 1] = Y; op[i + 2] = Z
      on[i] = A * l; on[i + 1] = B * l; on[i + 2] = C * l
    }
    return a.out
  }

  // --- something to land on: the posed palm as heights, taken when the hand has settled
  const high = new Float32Array(HW * HH).fill(NaN)
  const posed = new Float32Array(P.length)
  function settle() {
    high.fill(NaN)
    h.root.updateMatrixWorld(true)
    patch.follow(posed, null, 'root')
    update()
    const q = new THREE.Vector3(), t = new THREE.Vector3(), m = new THREE.Matrix4(), root = h.root.matrixWorld.clone().invert()
    for (let v = 0; v < P.length / 3; v++) {
      t.set(0, 0, 0)
      for (let c = 0; c < 4; c++) if (SW[v * 4 + c]) t.addScaledVector(q.fromArray(P, v * 3).applyMatrix4(m.fromArray(mats, SI[v * 4 + c] * 16)), SW[v * 4 + c])
      t.applyMatrix4(root)
      for (let c = 0; c < 3; c++) bulge[v * 3 + c] = posed[v * 3 + c] - t.getComponent(c)
    }
    for (let f = 0; f < F; f++) raster(posed, T, f, HX, HZ, HC, HW, HH, (o, _a, _b, _c, y) => { if (!(high[o] <= y)) high[o] = y }, 0.01)
  }
  const inv = new THREE.Matrix4(), rootE = h.root.matrixWorld.elements
  /** Nothing to land on above this. */
  const TOP = 0.1
  let desk = 0
  function land() { inv.copy(h.root.matrixWorld).invert() }
  /** Film rests on skin, or on the desk around it. Writes the point and normal it should be at. */
  function contact(x: number, y: number, z: number, gap: number, out: Float32Array): boolean {
    if (y > TOP) return false
    const e = inv.elements
    const lx = e[0] * x + e[4] * y + e[8] * z + e[12], ly = e[1] * x + e[5] * y + e[9] * z + e[13], lz = e[2] * x + e[6] * y + e[10] * z + e[14]
    const fx = (lx - HX) / HC - 0.5, fz = (lz - HZ) / HC - 0.5
    const i = Math.floor(fx), j = Math.floor(fz)
    if (i >= 0 && j >= 0 && i < HW - 1 && j < HH - 1) {
      const o = j * HW + i, a = high[o], b = high[o + 1], c = high[o + HW], d = high[o + HW + 1]
      const u = fx - i, v = fz - j
      const s = (a * (1 - u) + b * u) * (1 - v) + (c * (1 - u) + d * u) * v
      if (s === s && ly > s - gap && ly < s + 0.012) {
        const dx = ((b - a) * (1 - v) + (d - c) * v) / HC, dz = ((c - a) * (1 - u) + (d - b) * u) / HC
        const l = 1 / Math.sqrt(1 + dx * dx + dz * dz)
        const nx = dx * l, ny = -l, nz = dz * l
        const m = rootE
        out[3] = m[0] * nx + m[4] * ny + m[8] * nz; out[4] = m[1] * nx + m[5] * ny + m[9] * nz; out[5] = m[2] * nx + m[6] * ny + m[10] * nz
        const deep = (ly - s + gap) * l
        out[0] = x + out[3] * deep; out[1] = y + out[4] * deep; out[2] = z + out[5] * deep
        return true
      }
    }
    if (y < desk + gap) { out[0] = x; out[1] = desk + gap; out[2] = z; out[3] = 0; out[4] = 1; out[5] = 0; return true }
    return false
  }

  const marks: Record<string, [number, number]> = {}
  bones.forEach((b, i) => { m4.copy(inverse[i]).invert(); marks[b.name] = [m4.elements[12], m4.elements[14]] })

  /** Map position of a ray's hit on the palm, for the finger that paints. */
  const ray = { x: 0, z: 0 }
  function unmap(px: number, py: number, pz: number, a: Attached): boolean {
    let best = 0.0001, at = -1
    const p = a.out.p
    for (let v = 0; v < a.n; v++) { const d = (p[v * 3] - px) ** 2 + (p[v * 3 + 1] - py) ** 2 + (p[v * 3 + 2] - pz) ** 2; if (d < best) { best = d; at = v } }
    if (at < 0) return false
    ray.x = a.uv[at * 2]; ray.z = a.uv[at * 2 + 1]
    return true
  }

  return { patch, attach, shell, follow, update, settle, land, contact, facing, marks, unmap, found: ray, has: (x: number, z: number) => cell(x, z) >= 0, set desk(y: number) { desk = y } }
}

function weights(ax: number, az: number, bx: number, bz: number, cx: number, cz: number, x: number, z: number): [number, number, number] {
  const d = (bz - cz) * (ax - cx) + (cx - bx) * (az - cz)
  const a = ((bz - cz) * (x - cx) + (cx - bx) * (z - cz)) / d, b = ((cz - az) * (x - cx) + (ax - cx) * (z - cz)) / d
  return [a, b, 1 - a - b]
}

function raster(P: ArrayLike<number>, T: ArrayLike<number>, f: number, x0: number, z0: number, c: number, W: number, H: number,
  put: (o: number, a: number, b: number, g: number, y: number) => void, slack: number) {
  const a = T[f * 3] * 3, b = T[f * 3 + 1] * 3, g = T[f * 3 + 2] * 3
  const ax = P[a], az = P[a + 2], bx = P[b], bz = P[b + 2], cx = P[g], cz = P[g + 2]
  if (Math.abs((bx - ax) * (cz - az) - (bz - az) * (cx - ax)) < 1e-11) return
  const i0 = Math.max(0, Math.floor((Math.min(ax, bx, cx) - x0) / c - 0.5)), i1 = Math.min(W - 1, Math.ceil((Math.max(ax, bx, cx) - x0) / c - 0.5))
  const j0 = Math.max(0, Math.floor((Math.min(az, bz, cz) - z0) / c - 0.5)), j1 = Math.min(H - 1, Math.ceil((Math.max(az, bz, cz) - z0) / c - 0.5))
  for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
    const w = weights(ax, az, bx, bz, cx, cz, x0 + (i + 0.5) * c, z0 + (j + 0.5) * c)
    if (w[0] < -slack || w[1] < -slack || w[2] < -slack) continue
    put(j * W + i, w[0], w[1], w[2], P[a + 1] * w[0] + P[b + 1] * w[1] + P[g + 1] * w[2])
  }
}
