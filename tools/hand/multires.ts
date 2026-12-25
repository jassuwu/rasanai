// Evaluates a Blender multires sculpt: Catmull-Clark limit surface plus tangent-space grid displacement.
import { type Blend, type View, layers } from './blend.ts'
import { type V3, add, cross, len, mul, norm, sub } from './math.ts'

export interface Quads { pos: Float64Array; quads: Int32Array; uv: Float64Array; /** 1 on vertices that already exist one subdivision level down */ coarse: Uint8Array }

export function baseMesh(b: Blend, me: View) {
  const nv = me.int('totvert'), nf = me.int('totpoly'), nl = me.int('totloop'), buf = b.buf
  const at = (cd: string, name: string) => b.at(layers(me, cd).find((l) => l.name === name)!.data)!.at
  const pos = new Float64Array(nv * 3), p = at('vdata', 'position')
  for (let i = 0; i < nv * 3; i++) pos[i] = buf.readFloatLE(p + i * 4)
  const cv = new Int32Array(nl), c = at('ldata', '.corner_vert')
  for (let i = 0; i < nl; i++) cv[i] = buf.readInt32LE(c + i * 4)
  const off = new Int32Array(nf + 1), o = b.at(me.ptr('poly_offset_indices'))!.at
  for (let i = 0; i <= nf; i++) off[i] = buf.readInt32LE(o + i * 4)
  const uv = new Float64Array(nl * 2), u = at('ldata', 'UVMap')
  for (let i = 0; i < nl * 2; i++) uv[i] = buf.readFloatLE(u + i * 4)
  const md = layers(me, 'ldata').find((l) => l.type === 19)
  return { nv, nf, nl, pos, cv, off, uv, md: md ? b.at(md.data)! : null }
}

/** keep: which base faces to evaluate (a few rings of margin are added so the limit is right at the cut) */
export function evaluate(b: Blend, me: View, level: number, keep: (c: V3) => boolean, displace = 1) {
  const m = baseMesh(b, me)
  const P = (a: ArrayLike<number>, i: number): V3 => [a[i * 3], a[i * 3 + 1], a[i * 3 + 2]]
  const wanted: boolean[] = [], vface: number[][] = Array.from({ length: m.nv }, () => [])
  for (let f = 0; f < m.nf; f++) {
    let c: V3 = [0, 0, 0]; const n = m.off[f + 1] - m.off[f]
    for (let k = m.off[f]; k < m.off[f + 1]; k++) { c = add(c, P(m.pos, m.cv[k])); vface[m.cv[k]].push(f) }
    if (n !== 4) { wanted.push(false); continue }
    wanted.push(keep(mul(c, 1 / n)))
  }
  const use = new Set<number>(); wanted.forEach((w, f) => w && use.add(f))
  for (let r = 0; r < 2; r++) for (const f of [...use]) for (let k = m.off[f]; k < m.off[f + 1]; k++) for (const g of vface[m.cv[k]]) if (m.off[g + 1] - m.off[g] === 4) use.add(g)
  const faces = [...use]

  // each base face carries a (2^l+1)^2 lattice of shared vertex ids, corner 0 at (0,0), corner 1 at (1,0)
  const remap = new Map<number, number>(); let pos: number[] = []
  const vid = (v: number) => { let i = remap.get(v); if (i === undefined) { i = pos.length / 3; remap.set(v, i); pos.push(...P(m.pos, v)) } return i }
  let n = 2
  let grid = faces.map((f) => { const o = m.off[f], a = [0, 1, 2, 3].map((k) => vid(m.cv[o + k])); return [a[0], a[1], a[3], a[2]] })
  const ring = (pos: number[], grid: number[][], n: number) => {
    const N = pos.length / 3, q: number[] = []
    for (const g of grid) for (let v = 0; v < n - 1; v++) for (let u = 0; u < n - 1; u++) q.push(g[v * n + u], g[v * n + u + 1], g[(v + 1) * n + u + 1], g[(v + 1) * n + u])
    return { N, q }
  }
  for (let l = 0; l < level; l++) {
    const { N, q } = ring(pos, grid, n), nf = q.length / 4
    const fp: V3[] = [], edges = new Map<number, { a: number; b: number; f: number[]; id: number }>()
    const ek = (a: number, b: number) => (a < b ? a * N + b : b * N + a)
    const sumF = new Float64Array(N * 3), sumE = new Float64Array(N * 3), val = new Int32Array(N), nfv = new Int32Array(N), bnd = new Uint8Array(N), sumB = new Float64Array(N * 3)
    for (let f = 0; f < nf; f++) {
      let c: V3 = [0, 0, 0]
      for (let k = 0; k < 4; k++) c = add(c, P(pos, q[f * 4 + k]))
      c = mul(c, 0.25); fp.push(c)
      for (let k = 0; k < 4; k++) {
        const a = q[f * 4 + k], bb = q[f * 4 + ((k + 1) % 4)], key = ek(a, bb)
        let e = edges.get(key); if (!e) edges.set(key, (e = { a, b: bb, f: [], id: 0 })); e.f.push(f)
        for (let d = 0; d < 3; d++) sumF[a * 3 + d] += c[d]
        nfv[a]++
      }
    }
    const next: number[] = new Array(N * 3)
    for (const e of edges.values()) {
      const mid = mul(add(P(pos, e.a), P(pos, e.b)), 0.5)
      for (const v of [e.a, e.b]) {
        val[v]++
        for (let d = 0; d < 3; d++) sumE[v * 3 + d] += mid[d]
        if (e.f.length === 1) { bnd[v]++; for (let d = 0; d < 3; d++) sumB[v * 3 + d] += mid[d] }
      }
      e.id = next.length / 3
      const p = e.f.length === 2 ? mul(add(mul(mid, 2), add(fp[e.f[0]], fp[e.f[1]])), 0.25) : mid
      next.push(...p)
    }
    const f0 = next.length / 3
    for (const p of fp) next.push(...p)
    for (let v = 0; v < N; v++) for (let d = 0; d < 3; d++) {
      const s = pos[v * 3 + d], k = val[v]
      next[v * 3 + d] = bnd[v] ? s * 0.5 + (sumB[v * 3 + d] / bnd[v]) * 0.5 : (sumF[v * 3 + d] / nfv[v] + (2 * sumE[v * 3 + d]) / k + (k - 3) * s) / k
    }
    const n2 = n * 2 - 1; let fi = f0
    grid = grid.map((g) => {
      const h = new Array(n2 * n2)
      for (let v = 0; v < n; v++) for (let u = 0; u < n; u++) {
        h[v * 2 * n2 + u * 2] = g[v * n + u]
        if (u < n - 1) h[v * 2 * n2 + u * 2 + 1] = edges.get(ek(g[v * n + u], g[v * n + u + 1]))!.id
        if (v < n - 1) h[(v * 2 + 1) * n2 + u * 2] = edges.get(ek(g[v * n + u], g[(v + 1) * n + u]))!.id
      }
      for (let v = 0; v < n - 1; v++) for (let u = 0; u < n - 1; u++) h[(v * 2 + 1) * n2 + u * 2 + 1] = fi++
      return h
    })
    pos = next; n = n2
  }

  // limit positions and edge tangents
  const { N, q } = ring(pos, grid, n), nxt: Map<number, [number, number]>[] = Array.from({ length: N }, () => new Map())
  for (let f = 0; f < q.length; f += 4) for (let k = 0; k < 4; k++) nxt[q[f + k]].set(q[f + ((k + 1) % 4)], [q[f + ((k + 3) % 4)], q[f + ((k + 2) % 4)]])
  const rings = nxt.map((mp) => {
    // walk edge -> face diagonal -> next edge, counterclockwise in (u,v)
    const e: number[] = [], f: number[] = []; let s = mp.keys().next().value as number
    const has = new Set([...mp.values()].map((x) => x[0]))
    for (const k of mp.keys()) if (!has.has(k)) s = k
    let c = s
    do { const t = mp.get(c); e.push(c); if (!t) return { e, f, open: true }; f.push(t[1]); c = t[0] } while (c !== s)
    return { e, f, open: false }
  })
  const limit = (v: number): V3 => {
    const r = rings[v], k = r.e.length, p = P(pos, v)
    if (r.open) return p
    let s = mul(p, k * k)
    for (const e of r.e) s = add(s, mul(P(pos, e), 4))
    for (const f of r.f) s = add(s, P(pos, f))
    return mul(s, 1 / (k * (k + 5)))
  }
  const tangent = (v: number, toward: number, flip: boolean): V3 => {
    const r = rings[v], k = r.e.length, at = r.e.indexOf(toward)
    if (r.open) return flip ? sub(P(pos, v), P(pos, toward)) : sub(P(pos, toward), P(pos, v))
    const c = Math.cos((2 * Math.PI) / k), A = 1 + c + Math.cos(Math.PI / k) * Math.sqrt(2 * (9 + c))
    let s: V3 = [0, 0, 0]
    for (let i = 0; i < k; i++) {
      const a = Math.cos((2 * Math.PI * (i - at)) / k), b = Math.cos((2 * Math.PI * (i + 1 - at)) / k)
      s = add(s, add(mul(P(pos, r.e[i]), A * a), mul(P(pos, r.f[i]), a + b)))
    }
    return flip ? mul(s, -1) : s
  }

  const out = new Float64Array(N * 3), cnt = new Int32Array(N), first = new Float64Array(N * 3)
  const mdS = m.md ? b.structs[m.md.sdna] : null
  let worst = 0, sum = 0, nSeam = 0
  const g2 = (1 << (level - 1)) + 1
  faces.forEach((f, fi) => {
    const g = grid[fi], half = (n - 1) / 2
    for (let c = 0; c < 4; c++) {
      const loop = m.off[f] + c
      const k = m.md && displace ? b.view(m.md, loop) : null
      const data = k ? b.at(k.ptr('disps')) : null
      const src = data ? Math.sqrt(k!.int('totdisp')) : 0
      for (let y = 0; y < g2; y++) for (let x = 0; x < g2; x++) {
        // blender grid space: (0,0) is the face centre, (1,1) the corner
        const gu = x, gv = y
        const [u, v] = c === 0 ? [half - gv, half - gu] : c === 1 ? [half + gu, half - gv] : c === 2 ? [half + gv, half + gu] : [half - gu, half + gv]
        const id = g[v * n + u]
        let p = limit(id)
        if (data) {
          const du = u < n - 1 ? tangent(id, g[v * n + u + 1], false) : tangent(id, g[v * n + u - 1], true)
          const dv = v < n - 1 ? tangent(id, g[(v + 1) * n + u], false) : tangent(id, g[(v - 1) * n + u], true)
          const step = (src - 1) / (g2 - 1), at = data.at + (y * step * src + x * step) * 12
          const d = [0, 1, 2].map((i) => b.buf.readFloatLE(at + i * 4) * displace)
          const [tx, ty] = c === 0 ? [mul(dv, -1), mul(du, -1)] : c === 1 ? [du, mul(dv, -1)] : c === 2 ? [dv, du] : [mul(du, -1), dv]
          p = add(p, add(add(mul(norm(tx), d[0]), mul(norm(ty), d[1])), mul(norm(cross(du, dv)), d[2])))
        }
        if (cnt[id]) { const e = len(sub(p, P(first, id))); worst = Math.max(worst, e); sum += e; nSeam++ } else first.set(p, id * 3)
        for (let i = 0; i < 3; i++) out[id * 3 + i] += p[i]
        cnt[id]++
      }
    }
  })
  for (let i = 0; i < N; i++) for (let k = 0; k < 3; k++) out[i * 3 + k] /= cnt[i] || 1

  // hand back only the faces that were asked for, compacted
  const map = new Int32Array(N).fill(-1), C2: number[] = [], P2: number[] = [], Q2: number[] = [], U2: number[] = []
  faces.forEach((f, fi) => {
    if (!wanted[f]) return
    const g = grid[fi], o = m.off[f], uv = [0, 1, 2, 3].map((k) => [m.uv[(o + k) * 2], m.uv[(o + k) * 2 + 1]])
    const UV = (u: number, v: number) => { const s = u / (n - 1), t = v / (n - 1); return [0, 1].map((k) => (uv[0][k] * (1 - s) + uv[1][k] * s) * (1 - t) + (uv[3][k] * (1 - s) + uv[2][k] * s) * t) }
    for (let v = 0; v < n - 1; v++) for (let u = 0; u < n - 1; u++) for (const [a, c] of [[0, 0], [1, 0], [1, 1], [0, 1]]) {
      const id = g[(v + c) * n + u + a]
      if (map[id] < 0) { map[id] = P2.length / 3; P2.push(out[id * 3], out[id * 3 + 1], out[id * 3 + 2]); C2.push(+((u + a) % 2 === 0 && (v + c) % 2 === 0)) }
      Q2.push(map[id]); U2.push(...UV(u + a, v + c))
    }
  })
  return { mesh: { pos: Float64Array.from(P2), quads: Int32Array.from(Q2), uv: Float64Array.from(U2), coarse: Uint8Array.from(C2) } as Quads, seam: { worst, mean: sum / nSeam } }
}
