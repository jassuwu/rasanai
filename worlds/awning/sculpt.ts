/** A limb: from here to there, this thick to that thick, how far it melts into its neighbours, and how flat it is front to back. */
export interface Limb { bone: number; a: number[]; b: number[]; ra: number; rb: number; melt?: number; flat?: number }

const gap = (l: Limb, x: number, y: number, z: number) => {
  const f = l.flat ?? 1, ux = l.b[0] - l.a[0], uy = l.b[1] - l.a[1], uz = (l.b[2] - l.a[2]) * f, px = x - l.a[0], py = y - l.a[1], pz = (z - l.a[2]) * f
  const k = Math.max(0, Math.min(1, (px * ux + py * uy + pz * uz) / (ux * ux + uy * uy + uz * uz || 1)))
  return (Math.hypot(px - ux * k, py - uy * k, pz - uz * k) - (l.ra + (l.rb - l.ra) * k)) / (f > 1 ? 1 + (f - 1) * 0.4 : 1)
}

/**
 * One skin drawn round all the limbs at once, so that nothing looks assembled, and for every point of it the four bones
 * it should follow.
 */
export function sculpt(limbs: Limb[], cell: number, bones: number) {
  const lo = [9, 9, 9], hi = [-9, -9, -9]
  for (const l of limbs) for (let e = 0; e < 3; e++) { const r = Math.max(l.ra, l.rb) + cell * 2; lo[e] = Math.min(lo[e], l.a[e] - r, l.b[e] - r); hi[e] = Math.max(hi[e], l.a[e] + r, l.b[e] + r) }
  const [X, Y, Z] = lo.map((l, e) => Math.ceil((hi[e] - l) / cell) + 1)
  const far = (x: number, y: number, z: number) => {
    let d = 1
    for (const l of limbs) { const g = gap(l, x, y, z), m = l.melt ?? 0.02, h = Math.max(0, m - Math.abs(d - g)) / m; d = Math.min(d, g) - h * h * m * 0.25 }
    return d
  }
  const at = (i: number, j: number, k: number) => i + X * (j + Y * k), v = new Float32Array(X * Y * Z), id = new Int32Array(X * Y * Z).fill(-1)
  // most of the box is air, and one look from the middle of a block is enough to know it
  const S = 4
  for (let K = 0; K < Z; K += S) for (let J = 0; J < Y; J += S) for (let I = 0; I < X; I += S) {
    const m = far(lo[0] + (I + 1.5) * cell, lo[1] + (J + 1.5) * cell, lo[2] + (K + 1.5) * cell), skip = Math.abs(m) > cell * 3.2
    for (let k = K; k < Math.min(Z, K + S); k++) for (let j = J; j < Math.min(Y, J + S); j++) for (let i = I; i < Math.min(X, I + S); i++) v[at(i, j, k)] = skip ? m : far(lo[0] + i * cell, lo[1] + j * cell, lo[2] + k * cell)
  }
  const pos: number[] = [], nor: number[] = [], idx: number[] = [], who: number[] = [], how: number[] = []
  const near = new Float32Array(bones)
  for (let k = 0; k < Z - 1; k++) for (let j = 0; j < Y - 1; j++) for (let i = 0; i < X - 1; i++) {
    let sx = 0, sy = 0, sz = 0, w = 0
    for (let e = 0; e < 12; e++) {
      const ax = e >> 2, s = e & 1, t = (e >> 1) & 1, ox = ax === 0 ? 0 : ax === 1 ? t : s, oy = ax === 0 ? s : ax === 1 ? 0 : t, oz = ax === 0 ? t : ax === 1 ? s : 0
      const p = v[at(i + ox, j + oy, k + oz)], q = v[at(i + ox + +(ax === 0), j + oy + +(ax === 1), k + oz + +(ax === 2))]
      if (p < 0 === q < 0) continue
      const m = p / (p - q)
      sx += ox + (ax === 0 ? m : 0); sy += oy + (ax === 1 ? m : 0); sz += oz + (ax === 2 ? m : 0); w++
    }
    if (!w) continue
    const x = lo[0] + (i + sx / w) * cell, y = lo[1] + (j + sy / w) * cell, z = lo[2] + (k + sz / w) * cell, g = cell * 0.5
    id[at(i, j, k)] = pos.length / 3
    const f = far(x, y, z), nx = far(x + g, y, z) - f, ny = far(x, y + g, z) - f, nz = far(x, y, z + g) - f, l = Math.hypot(nx, ny, nz) || 1
    pos.push(x, y, z); nor.push(nx / l, ny / l, nz / l)
    near.fill(9)
    for (const q of limbs) near[q.bone] = Math.min(near[q.bone], Math.max(0, gap(q, x, y, z)))
    const best = [0, 0, 0, 0], much = [0, 0, 0, 0]
    let least = 9
    for (const q of near) least = Math.min(least, q)
    for (let b = 0; b < bones; b++) {
      const share = Math.exp((least - near[b]) / 0.008)
      for (let s = 0; s < 4; s++) if (share > much[s]) { for (let r = 3; r > s; r--) { best[r] = best[r - 1]; much[r] = much[r - 1] } best[s] = b; much[s] = share; break }
    }
    const sum = much[0] + much[1] + much[2] + much[3]
    who.push(...best); how.push(much[0] / sum, much[1] / sum, much[2] / sum, much[3] / sum)
  }
  for (let k = 1; k < Z - 1; k++) for (let j = 1; j < Y - 1; j++) for (let i = 1; i < X - 1; i++) {
    const inside = v[at(i, j, k)] < 0
    const quad = (q: number, a: number, b: number, c: number, d: number) => {
      if (inside === q < 0) return
      const A = id[a], B = id[b], C = id[c], D = id[d]
      if (inside) idx.push(A, B, C, A, C, D); else idx.push(A, C, B, A, D, C)
    }
    quad(v[at(i + 1, j, k)], at(i, j - 1, k - 1), at(i, j, k - 1), at(i, j, k), at(i, j - 1, k))
    quad(v[at(i, j + 1, k)], at(i - 1, j, k - 1), at(i - 1, j, k), at(i, j, k), at(i, j, k - 1))
    quad(v[at(i, j, k + 1)], at(i - 1, j - 1, k), at(i, j - 1, k), at(i, j, k), at(i - 1, j, k))
  }
  return { pos, nor, idx, who, how }
}
