// Cuts a film out of whatever glue has dried on the map: an uneven triangle mesh with its rim on the real edge.
import { CELL, GH, GW, MAP, distances, sampleGrid } from './field'

export interface Sheet {
  n: number
  /** Map coordinates, metres. */
  uv: Float32Array
  thick: Float32Array
  /** Metres in from the rim. */
  inset: Float32Array
  tri: Uint16Array
  /** Scratch for the skin under each vertex, filled by whoever lays the film. */
  home: Float32Array
}

export const SPACING = 0.00172
/** Thinner than this never makes a film, it just wears off. */
export const LEAST = 0.00003

export function cutSheet(thickness: Float32Array, allowed: (x: number, z: number) => boolean, random: () => number, spacing = SPACING): Sheet {
  const d = distances((i) => thickness[i] > LEAST)
  const dist = (x: number, z: number) => sampleGrid(d, x, z)
  const row = spacing * Math.sqrt(3) / 2
  const cols = Math.ceil(MAP.w / spacing) + 1, rows = Math.ceil(MAP.h / row) + 1
  const id = new Int32Array(cols * rows).fill(-1)
  const uv: number[] = []
  for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
    let x = MAP.x0 + (i + (j & 1) * 0.5) * spacing + (random() - 0.5) * spacing * 0.44
    let z = MAP.z0 + j * row + (random() - 0.5) * spacing * 0.44
    let k = dist(x, z)
    if (k > spacing * 0.42) continue
    if (k > -spacing * 0.5) {
      // Sit it exactly on the edge.
      for (let t = 0; t < 3; t++) {
        const e = CELL
        const nx = (dist(x + e, z) - dist(x - e, z)) / (2 * e), nz = (dist(x, z + e) - dist(x, z - e)) / (2 * e), l = Math.hypot(nx, nz) || 1
        k = dist(x, z)
        x -= (nx / l) * k; z -= (nz / l) * k
      }
    }
    if (!allowed(x, z)) continue
    id[j * cols + i] = uv.length / 2
    uv.push(x, z)
  }
  let tri: number[] = []
  const face = (a: number, b: number, c: number) => {
    if (a < 0 || b < 0 || c < 0) return
    const area = (uv[b * 2] - uv[a * 2]) * (uv[c * 2 + 1] - uv[a * 2 + 1]) - (uv[b * 2 + 1] - uv[a * 2 + 1]) * (uv[c * 2] - uv[a * 2])
    if (Math.abs(area) < spacing * spacing * 0.12) return
    const mx = (uv[a * 2] + uv[b * 2] + uv[c * 2]) / 3, mz = (uv[a * 2 + 1] + uv[b * 2 + 1] + uv[c * 2 + 1]) / 3
    if (dist(mx, mz) > spacing * 0.2) return
    // Front of the palm looks down -y, so this winding faces out of the skin.
    if (area > 0) tri.push(a, b, c); else tri.push(a, c, b)
  }
  for (let j = 0; j < rows - 1; j++) for (let i = 0; i < cols - 1; i++) {
    const o = j * cols + i, u = o + cols
    if (j & 1) { face(id[o], id[u + 1], id[o + 1]); face(id[o], id[u], id[u + 1]) }
    else { face(id[o], id[u], id[o + 1]); face(id[o + 1], id[u], id[u + 1]) }
  }
  tri = keepBig(tri, uv.length / 2)
  // Drop vertices nobody uses.
  const map = new Int32Array(uv.length / 2).fill(-1)
  const at: number[] = []
  for (let i = 0; i < tri.length; i++) { const v = tri[i]; if (map[v] < 0) { map[v] = at.length / 2; at.push(uv[v * 2], uv[v * 2 + 1]) } tri[i] = map[v] }
  const n = at.length / 2
  const s: Sheet = { n, uv: Float32Array.from(at), thick: new Float32Array(n), inset: new Float32Array(n), tri: Uint16Array.from(tri), home: new Float32Array(n * 3) }
  for (let i = 0; i < n; i++) {
    const x = s.uv[i * 2], z = s.uv[i * 2 + 1]
    s.inset[i] = Math.max(0, -dist(x, z))
    s.thick[i] = Math.max(0.00005, sampleGrid(thickness, x, z))
  }
  return s
}

/** Only pieces worth peeling: specks and slivers are left out. */
function keepBig(tri: number[], n: number) {
  const parent = Int32Array.from({ length: n }, (_, i) => i)
  const find = (a: number): number => { while (parent[a] !== a) a = parent[a] = parent[parent[a]]; return a }
  // Joined by a shared edge, not by a single corner.
  const edge = new Map<number, number>()
  const f = tri.length / 3
  const fp = Int32Array.from({ length: f }, (_, i) => i)
  const ff = (a: number): number => { while (fp[a] !== a) a = fp[a] = fp[fp[a]]; return a }
  for (let i = 0; i < f; i++) for (let k = 0; k < 3; k++) {
    const a = tri[i * 3 + k], b = tri[i * 3 + ((k + 1) % 3)], key = a < b ? a * 65536 + b : b * 65536 + a
    const o = edge.get(key)
    if (o === undefined) edge.set(key, i); else fp[ff(o)] = ff(i)
  }
  void find
  const size = new Int32Array(f)
  for (let i = 0; i < f; i++) size[ff(i)]++
  const out: number[] = []
  for (let i = 0; i < f; i++) if (size[ff(i)] > 60) out.push(tri[i * 3], tri[i * 3 + 1], tri[i * 3 + 2])
  return out
}
export { GW, GH }
