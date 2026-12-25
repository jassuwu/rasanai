// Sculpt -> cut, repacked, simplified working mesh.
import { MeshoptSimplifier } from 'meshoptimizer'
import type { Quads } from './multires.ts'
import { type Mesh, normals, weldOf } from './surface.ts'

export function cut(q: Quads, far: number): { pos: number[]; uv: number[]; tri: number[]; island: number[]; coarse: number[] } {
  const pos: number[] = [], uv: number[] = [], tri: number[] = [], island: number[] = [], coarse: number[] = [], key = new Map<string, number>()
  // flood fill islands on shared (vertex, uv) corners
  const id = (c: number) => {
    const v = q.quads[c], k = `${v},${Math.round(q.uv[c * 2] * 1e6)},${Math.round(q.uv[c * 2 + 1] * 1e6)}`
    let i = key.get(k)
    if (i === undefined) { key.set(k, (i = pos.length / 3)); pos.push(q.pos[v * 3], q.pos[v * 3 + 1], q.pos[v * 3 + 2]); uv.push(q.uv[c * 2], q.uv[c * 2 + 1]); coarse.push(q.coarse[v]) }
    return i
  }
  for (let f = 0; f < q.quads.length; f += 4) {
    let z = 0; for (let k = 0; k < 4; k++) z += q.pos[q.quads[f + k] * 3 + 2] / 4
    if (z > far) continue
    const a = [0, 1, 2, 3].map((k) => id(f + k)); tri.push(a[0], a[1], a[2], a[0], a[2], a[3])
  }
  const parent = pos.map((_, i) => i); parent.length = pos.length / 3
  const find = (i: number) => { while (parent[i] !== i) i = parent[i] = parent[parent[i]]; return i }
  for (let i = 0; i < tri.length; i += 3) { parent[find(tri[i])] = find(tri[i + 1]); parent[find(tri[i + 1])] = find(tri[i + 2]) }
  const roots = new Map<number, number>()
  for (let i = 0; i < pos.length / 3; i++) { const r = find(i); if (!roots.has(r)) roots.set(r, roots.size); island.push(roots.get(r)!) }
  return { pos, uv, tri, island, coarse }
}

/** Where each island of the source layout lands in the atlas: hand islands side by side on top, arm pieces below at lower density. */
const PLACE = {
  back: { x: 0.006, y: 0.006, s: 1.015, turn: false }, palm: { x: 0.506, y: 0.006, s: 1.015, turn: false },
  wrist: { x: 0.52, y: 0.58, s: 1.13, turn: false }, arm: { x: 0.006, y: 0.572, s: 0.68, turn: true },
}
export type Island = keyof typeof PLACE
/** Moves c.uv into the atlas in place (v grows downward, as in the image) and says which island each vertex is on. */
export function layout(c: ReturnType<typeof cut>) {
  const n = Math.max(...c.island) + 1, lo = Array.from({ length: n }, () => [9, 9]), hi = Array.from({ length: n }, () => [-9, -9])
  c.island.forEach((k, i) => { for (let d = 0; d < 2; d++) { lo[k][d] = Math.min(lo[k][d], c.uv[i * 2 + d]); hi[k][d] = Math.max(hi[k][d], c.uv[i * 2 + d]) } })
  const name = lo.map((l, k): Island => (l[0] > 3.1 ? 'arm' : hi[k][1] < 2.32 ? 'wrist' : l[0] < 2.3 ? 'back' : 'palm'))
  c.island.forEach((k, i) => {
    const p = PLACE[name[k]], u = c.uv[i * 2] - lo[k][0], v = hi[k][1] - c.uv[i * 2 + 1], w = hi[k][1] - lo[k][1]
    c.uv[i * 2] = p.x + p.s * (p.turn ? w - v : u); c.uv[i * 2 + 1] = p.y + p.s * (p.turn ? u : v)
  })
  return { of: c.island.map((k) => name[k]) }
}

export async function simplify(c: { pos: number[]; uv: number[]; tri: number[]; coarse: number[] }, target: number, error: number) {
  await MeshoptSimplifier.ready
  const n = c.pos.length / 3, P = Float32Array.from(c.pos), w = weldOf(c.pos)
  const nor = normals({ pos: Float64Array.from(c.pos), uv: Float64Array.from(c.uv), tri: Uint32Array.from(c.tri), ...w })
  const A = new Float32Array(n * 5)
  for (let i = 0; i < n; i++) { A.set([nor[i * 3], nor[i * 3 + 1], nor[i * 3 + 2], c.uv[i * 2], c.uv[i * 2 + 1]], i * 5) }
  // edge loops of the sculpt stay put so knuckles fold along them; the plain length of the arm may thin out
  const lock = Uint8Array.from(c.coarse, (v, i) => (c.pos[i * 3 + 2] < 0.012 ? v : 0))
  const [idx, err] = MeshoptSimplifier.simplifyWithAttributes(Uint32Array.from(c.tri), P, 3, A, 5, [0.35, 0.35, 0.35, 0.5, 0.5], lock, target * 3, error, ['LockBorder'])
  const map = new Int32Array(n).fill(-1), pos: number[] = [], uv: number[] = [], tri: number[] = [], from: number[] = []
  for (const i of idx) { if (map[i] < 0) { map[i] = pos.length / 3; pos.push(c.pos[i * 3], c.pos[i * 3 + 1], c.pos[i * 3 + 2]); uv.push(c.uv[i * 2], c.uv[i * 2 + 1]); from.push(i) } tri.push(map[i]) }
  const m: Mesh = { pos: Float64Array.from(pos), uv: Float64Array.from(uv), tri: Uint32Array.from(tri), ...weldOf(pos) }
  // shading normals come from the full sculpt, thinning must not move them
  return { m, err, nor: Float64Array.from(from.flatMap((i) => [nor[i * 3], nor[i * 3 + 1], nor[i * 3 + 2]])) }
}
