// layers of one cloth, kept apart: whatever lies underneath stays underneath. part.ts <id> [write]
import { readFileSync, writeFileSync } from 'node:fs'
import { picture } from './look.ts'
/** Where the half-done work lies: nothing in here is shipped. */
const WORK = new URL('../../../../.shots/chai/cloth/', import.meta.url).pathname
const U = 85, V = 45, GAP = 0.012, NEAR = 0.03, SHAPES = 4, n = U * V, [id] = process.argv.slice(2), write = process.argv.includes('write')
const at = (u: number, v: number) => v * U + u, file = `${WORK}${id}.bin`
const raw = readFileSync(file), I = new Int16Array(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.length))
const T: number[] = []; for (let v = 0; v < V - 1; v++) for (let u = 0; u < U - 1; u++) { const a = at(u, v); T.push(a, a + 1, a + U, a + 1, a + U + 1, a + U) }
const sub = (x: Float64Array, i: number, j: number) => [x[i * 3] - x[j * 3], x[i * 3 + 1] - x[j * 3 + 1], x[i * 3 + 2] - x[j * 3 + 2]]
const face = (x: Float64Array, t: number) => { const e = sub(x, T[t + 1], T[t]), f = sub(x, T[t + 2], T[t]), N = [e[1] * f[2] - e[2] * f[1], e[2] * f[0] - e[0] * f[2], e[0] * f[1] - e[1] * f[0]], l = Math.sqrt(N[0] ** 2 + N[1] ** 2 + N[2] ** 2) || 1e-9; return { e, f, N: N.map((k) => k / l) } }
const blur = (x: Float64Array, times: number) => { for (let q = 0; q < times; q++) { const y = x.slice(); for (let v = 0; v < V; v++) for (let u = 0; u < U; u++) for (let k = 0; k < 3; k++) { const g = (a: number, b: number) => y[at(Math.min(U - 1, Math.max(0, a)), Math.min(V - 1, Math.max(0, b))) * 3 + k]; x[at(u, v) * 3 + k] = g(u, v) * 0.4 + (g(u - 1, v) + g(u + 1, v) + g(u, v - 1) + g(u, v + 1)) * 0.15 } } return x }
type Hit = { i: number; t: number; s: number; N: number[] }
function hits(x: Float64Array, from: number) {
  const cell = 0.04, grid = new Map<number, number[]>(), key = (a: number, b: number, c: number) => (a + 100) * 40000 + (b + 100) * 200 + c + 100
  for (let t = 0; t < T.length; t += 3) { const p = T[t] * 3, k = key(Math.floor(x[p] / cell), Math.floor(x[p + 1] / cell), Math.floor(x[p + 2] / cell)); const l = grid.get(k); if (l) l.push(t); else grid.set(k, [t]) }
  const F = new Map<number, ReturnType<typeof face>>(), out: Hit[] = []
  for (let i = from; i < n; i++) {
    const iu = i % U, iv = Math.floor(i / U), a = Math.floor(x[i * 3] / cell), b = Math.floor(x[i * 3 + 1] / cell), c = Math.floor(x[i * 3 + 2] / cell); let best = NEAR, h: Hit | null = null
    for (let da = -1; da <= 1; da++) for (let db = -1; db <= 1; db++) for (let dc = -1; dc <= 1; dc++) for (const t of grid.get(key(a + da, b + db, c + dc)) ?? []) {
      const o = T[t]; if (Math.abs((o % U) - iu) <= 4 && Math.abs(Math.floor(o / U) - iv) <= 4) continue
      let m = F.get(t); if (!m) F.set(t, (m = face(x, t)))
      const { e, f, N } = m, w = sub(x, i, o), d = w[0] * N[0] + w[1] * N[1] + w[2] * N[2]; if (Math.abs(d) >= best) continue
      const ee = e[0] ** 2 + e[1] ** 2 + e[2] ** 2, ff = f[0] ** 2 + f[1] ** 2 + f[2] ** 2, ef = e[0] * f[0] + e[1] * f[1] + e[2] * f[2], we = w[0] * e[0] + w[1] * e[1] + w[2] * e[2], wf = w[0] * f[0] + w[1] * f[1] + w[2] * f[2], D = ee * ff - ef * ef
      const q = (ff * we - ef * wf) / D, r = (ee * wf - ef * we) / D; if (!(q > -0.1 && r > -0.1 && q + r < 1.1)) continue
      best = Math.abs(d); h = { i, t, s: d, N }
    }
    if (h) out.push(h)
  }
  return out
}
const order = (y: Float64Array, h: Hit) => { const { N } = face(y, h.t), w = sub(y, h.i, T[h.t]); return w[0] * N[0] + w[1] * N[1] + w[2] * N[2] }
for (let s = 0; s < SHAPES; s++) {
  const x = Float64Array.from({ length: n * 3 }, (_, i) => I[s * n * 3 + i] / 8000), first = x.slice(), y = blur(x.slice(), s ? 24 : 14)
  const tell = (l: Hit[]) => `${l.length} close, ${l.filter((h) => { const o = order(y, h); return Math.abs(o) > 0.001 && h.s * Math.sign(o) < 0 }).length} on the wrong side, ${l.filter((h) => Math.abs(h.s) < 0.006).length} touching`
  let l = hits(x, s ? 0 : U * 2); console.log(id, s, 'before:', tell(l))
  if (!write) continue
  for (let r = 0; r < 16; r++) {
    const add = new Float64Array(n * 3)
    for (const h of l) {
      const o = order(y, h); if (Math.abs(o) < 0.001) continue
      const sd = Math.sign(o), lack = GAP - h.s * sd; if (lack <= 0) continue
      for (let k = 0; k < 3; k++) { add[h.i * 3 + k] += h.N[k] * sd * lack * 0.3; for (let e = 0; e < 3; e++) add[T[h.t + e] * 3 + k] -= h.N[k] * sd * lack * 0.1 }
    }
    // a push is shared with the threads around it, or it would be a dent
    blur(add, 2); for (let i = 0; i < n * 3; i++) x[i] += add[i]
    l = hits(x, s ? 0 : U * 2)
  }
  let most = 0; for (let i = 0; i < n; i++) most = Math.max(most, Math.hypot(x[i * 3] - first[i * 3], x[i * 3 + 1] - first[i * 3 + 1], x[i * 3 + 2] - first[i * 3 + 2]))
  console.log(id, s, 'after: ', tell(l), 'moved', most.toFixed(3))
  for (let i = 0; i < n * 3; i++) I[s * n * 3 + i] = Math.round(x[i] * 8000)
}
if (write) {
  writeFileSync(new URL(`../../../../public/worlds/chai/${id}.shawl`, import.meta.url).pathname, Buffer.from(I.buffer))
  picture(`${WORK}${id}-parted.png`, Array.from({ length: SHAPES }, (_, s) => ({ meshes: [{ p: Float32Array.from({ length: n * 3 }, (_, i) => I[s * n * 3 + i] / 8000), i: T, c: [196, 150, 104], two: true }], turn: 0.2 })))
}
