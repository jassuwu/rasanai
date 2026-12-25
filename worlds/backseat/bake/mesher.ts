import { MeshoptSimplifier } from 'meshoptimizer'
import type { Sdf } from './sdf.ts'

export interface Mesh { position: Float32Array; normal: Float32Array; uv: Float32Array; index: Uint32Array; light?: Uint8Array }

await MeshoptSimplifier.ready

/** Naive surface nets over a sparse grid: smooth, watertight, no slivers worth worrying about. */
export function sculpt(f: Sdf, lo: number[], hi: number[], h: number, o: { error?: number; ratio?: number; soft?: number; uv?: number } = {}): Mesh {
  const nx = Math.ceil((hi[0] - lo[0]) / h) + 1, ny = Math.ceil((hi[1] - lo[1]) / h) + 1, nz = Math.ceil((hi[2] - lo[2]) / h) + 1
  const B = 4
  const field = new Float32Array(nx * ny * nz).fill(9)
  const at = (i: number, j: number, k: number) => i + nx * (j + ny * k)
  const reach = ((B * h * Math.sqrt(3)) / 2) * 1.3
  for (let bk = 0; bk < nz; bk += B) for (let bj = 0; bj < ny; bj += B) for (let bi = 0; bi < nx; bi += B) {
    const d = f(lo[0] + (bi + B / 2) * h, lo[1] + (bj + B / 2) * h, lo[2] + (bk + B / 2) * h)
    const near = Math.abs(d) < reach
    for (let k = bk; k < Math.min(nz, bk + B); k++) for (let j = bj; j < Math.min(ny, bj + B); j++) for (let i = bi; i < Math.min(nx, bi + B); i++)
      field[at(i, j, k)] = near ? f(lo[0] + i * h, lo[1] + j * h, lo[2] + k * h) : d
  }
  const ids = new Int32Array(nx * ny * nz).fill(-1)
  const pos: number[] = []
  const c = new Float64Array(8)
  for (let k = 0; k < nz - 1; k++) for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
    let mask = 0
    for (let q = 0; q < 8; q++) { const v = field[at(i + (q & 1), j + ((q >> 1) & 1), k + (q >> 2))]; c[q] = v; if (v < 0) mask |= 1 << q }
    if (mask === 0 || mask === 255) continue
    let sx = 0, sy = 0, sz = 0, n = 0
    for (let q = 0; q < 8; q++) for (let a = 0; a < 3; a++) {
      const r = q | (1 << a)
      if (r === q) continue
      if ((c[q] < 0) === (c[r] < 0)) continue
      const t = c[q] / (c[q] - c[r])
      sx += (q & 1) + (a === 0 ? t : 0); sy += ((q >> 1) & 1) + (a === 1 ? t : 0); sz += (q >> 2) + (a === 2 ? t : 0); n++
    }
    ids[at(i, j, k)] = pos.length / 3
    pos.push(lo[0] + (i + sx / n) * h, lo[1] + (j + sy / n) * h, lo[2] + (k + sz / n) * h)
  }
  const idx: number[] = []
  const quad = (a: number, b: number, c2: number, d: number, flip: boolean) => { if (a < 0 || b < 0 || c2 < 0 || d < 0) return; if (flip) idx.push(a, c2, b, a, d, c2); else idx.push(a, b, c2, a, c2, d) }
  for (let k = 1; k < nz - 1; k++) for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) {
    const s = field[at(i, j, k)] < 0
    if (s !== field[at(i + 1, j, k)] < 0) quad(ids[at(i, j - 1, k - 1)], ids[at(i, j, k - 1)], ids[at(i, j, k)], ids[at(i, j - 1, k)], !s)
    if (s !== field[at(i, j + 1, k)] < 0) quad(ids[at(i - 1, j, k - 1)], ids[at(i - 1, j, k)], ids[at(i, j, k)], ids[at(i, j, k - 1)], !s)
    if (s !== field[at(i, j, k + 1)] < 0) quad(ids[at(i - 1, j - 1, k)], ids[at(i, j - 1, k)], ids[at(i, j, k)], ids[at(i - 1, j, k)], !s)
  }
  const P = new Float32Array(pos)
  const N = new Float32Array(P.length)
  const e = o.soft ?? h * 0.5
  for (let i = 0; i < P.length; i += 3) {
    let [x, y, z] = [P[i], P[i + 1], P[i + 2]]
    let gx = f(x + e, y, z) - f(x - e, y, z), gy = f(x, y + e, z) - f(x, y - e, z), gz = f(x, y, z + e) - f(x, y, z - e)
    let l = Math.hypot(gx, gy, gz) || 1
    // One Newton step puts the vertex truly on the surface.
    const d = f(x, y, z) / (l / (2 * e))
    if (Math.abs(d) < h) { P[i] = x -= (gx / l) * d; P[i + 1] = y -= (gy / l) * d; P[i + 2] = z -= (gz / l) * d }
    gx = f(x + e, y, z) - f(x - e, y, z); gy = f(x, y + e, z) - f(x, y - e, z); gz = f(x, y, z + e) - f(x, y, z - e)
    l = Math.hypot(gx, gy, gz) || 1
    N[i] = gx / l; N[i + 1] = gy / l; N[i + 2] = gz / l
  }
  return finish(P, N, new Uint32Array(idx), o)
}

/** Simplify where the shape is calm, then lay uvs in metres along the main axis of each face. */
export function finish(P: Float32Array, N: Float32Array, index: Uint32Array, o: { error?: number; ratio?: number; uv?: number } = {}): Mesh {
  const full = index.length
  const scale = MeshoptSimplifier.getScale(P, 3)
  const target = Math.floor((full * (o.ratio ?? 0.02)) / 3) * 3
  ;[index] = MeshoptSimplifier.simplifyWithAttributes(index, P, 3, N, 3, [0.02, 0.02, 0.02].map((x) => x / scale), null, target, (o.error ?? 0.0006) / scale, [])
  const key = new Map<number, number>()
  const p: number[] = [], n: number[] = [], uv: number[] = [], out: number[] = []
  for (let t = 0; t < index.length; t += 3) {
    const a = index[t], b = index[t + 1], c = index[t + 2]
    const sx = N[a * 3] + N[b * 3] + N[c * 3], sy = N[a * 3 + 1] + N[b * 3 + 1] + N[c * 3 + 1], sz = N[a * 3 + 2] + N[b * 3 + 2] + N[c * 3 + 2]
    const ax = Math.abs(sx), ay = Math.abs(sy), az = Math.abs(sz)
    const m = ax > ay && ax > az ? 0 : ay > az ? 1 : 2
    for (const v of [a, b, c]) {
      const k = v * 3 + m
      let id = key.get(k)
      if (id === undefined) {
        id = p.length / 3
        key.set(k, id)
        const x = P[v * 3], y = P[v * 3 + 1], z = P[v * 3 + 2]
        p.push(x, y, z); n.push(N[v * 3], N[v * 3 + 1], N[v * 3 + 2])
        if (m === 0) uv.push(z * Math.sign(sx || 1), y); else if (m === 1) uv.push(x, z); else uv.push(x, y)
      }
      out.push(id)
    }
  }
  return { position: new Float32Array(p), normal: new Float32Array(n), uv: new Float32Array(uv), index: new Uint32Array(out) }
}

export function join(list: Mesh[]): Mesh {
  const sum = (k: 'position' | 'normal' | 'uv' | 'index') => list.reduce((s, m) => s + m[k].length, 0)
  const r: Mesh = { position: new Float32Array(sum('position')), normal: new Float32Array(sum('normal')), uv: new Float32Array(sum('uv')), index: new Uint32Array(sum('index')) }
  let v = 0, i = 0
  for (const m of list) {
    r.position.set(m.position, v * 3); r.normal.set(m.normal, v * 3); r.uv.set(m.uv, v * 2)
    for (let k = 0; k < m.index.length; k++) r.index[i + k] = m.index[k] + v
    v += m.position.length / 3; i += m.index.length
  }
  return r
}

export function mirrorX(m: Mesh): Mesh {
  const r = { position: m.position.slice(), normal: m.normal.slice(), uv: m.uv.slice(), index: m.index.slice() }
  for (let i = 0; i < r.position.length; i += 3) { r.position[i] *= -1; r.normal[i] *= -1 }
  for (let i = 0; i < r.uv.length; i += 2) r.uv[i] += 0.137
  for (let i = 0; i < r.index.length; i += 3) { const t = r.index[i]; r.index[i] = r.index[i + 1]; r.index[i + 1] = t }
  return r
}

/** A cord along a line of points: piping, stitching, belts of thread, wires. */
export function cord(pts: number[][], r: number, o: { sides?: number; closed?: boolean } = {}): Mesh {
  const sides = o.sides ?? 7
  const n = pts.length
  const p: number[] = [], nn: number[] = [], uv: number[] = [], idx: number[] = []
  let up = [0.123, 0.95, 0.31]
  let run = 0
  const rings = o.closed ? n + 1 : n
  for (let i = 0; i < rings; i++) {
    const q = pts[i % n]
    const a = o.closed ? pts[(i - 1 + n) % n] : pts[Math.max(0, i - 1)], b = o.closed ? pts[(i + 1) % n] : pts[Math.min(n - 1, i + 1)]
    let t = [b[0] - a[0], b[1] - a[1], b[2] - a[2]]
    const l = Math.hypot(...t as [number, number, number]) || 1
    t = t.map((v) => v / l)
    if (i) { const w = pts[(i - 1) % n]; run += Math.hypot(q[0] - w[0], q[1] - w[1], q[2] - w[2]) }
    const du = up[0] * t[0] + up[1] * t[1] + up[2] * t[2]
    let u = [up[0] - t[0] * du, up[1] - t[1] * du, up[2] - t[2] * du]
    const lu = Math.hypot(...u as [number, number, number]) || 1
    u = u.map((v) => v / lu); up = u
    const v = [t[1] * u[2] - t[2] * u[1], t[2] * u[0] - t[0] * u[2], t[0] * u[1] - t[1] * u[0]]
    const taper = o.closed ? 1 : Math.min(1, 0.35 + Math.min(i, n - 1 - i) * 0.65)
    for (let s = 0; s <= sides; s++) {
      const an = (s / sides) * Math.PI * 2, ca = Math.cos(an), sa = Math.sin(an)
      const N = [u[0] * ca + v[0] * sa, u[1] * ca + v[1] * sa, u[2] * ca + v[2] * sa]
      p.push(q[0] + N[0] * r * taper, q[1] + N[1] * r * taper, q[2] + N[2] * r * taper); nn.push(...N); uv.push(run, (s / sides) * r * 6.28)
      if (i < rings - 1 && s < sides) { const A = i * (sides + 1) + s, B = A + sides + 1; idx.push(A, B, A + 1, A + 1, B, B + 1) }
    }
  }
  return { position: new Float32Array(p), normal: new Float32Array(nn), uv: new Float32Array(uv), index: new Uint32Array(idx) }
}

/** Pulls a drawn line onto a surface, so that piping lies on the cushion and not near it. */
export function onto(f: Sdf, pts: number[][], lift = 0): number[][] {
  const e = 0.002
  return pts.map(([x, y, z]) => {
    for (let i = 0; i < 12; i++) {
      const d = f(x, y, z) - lift
      const gx = f(x + e, y, z) - f(x - e, y, z), gy = f(x, y + e, z) - f(x, y - e, z), gz = f(x, y, z + e) - f(x, y, z - e)
      const l = Math.hypot(gx, gy, gz) || 1
      x -= (gx / l) * d * 0.9; y -= (gy / l) * d * 0.9; z -= (gz / l) * d * 0.9
    }
    return [x, y, z]
  })
}

/** Short stitches lying in a groove. */
export function stitches(line: number[][], length = 0.0065, gap = 0.0032, r = 0.0007): Mesh {
  const parts: Mesh[] = []
  let need = 0
  let start: number[] | null = null
  for (let i = 0; i < line.length - 1; i++) {
    const a = line[i], b = line[i + 1]
    const l = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2])
    let at = 0
    while (l - at > need) {
      at += need
      const k = at / l
      const q = [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k]
      if (start) { parts.push(cord([start, [(start[0] + q[0]) / 2, (start[1] + q[1]) / 2, (start[2] + q[2]) / 2], q], r, { sides: 4 })); start = null; need = gap } else { start = q; need = length }
    }
    need -= l - at
  }
  return join(parts)
}
