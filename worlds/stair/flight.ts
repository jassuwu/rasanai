// What a hundred thousand steps leave behind: a carpet trodden pale, brass in the corners, a rail worn by palms.
import * as THREE from 'three/webgpu'
import { clamp, wander, type random } from '@core/feel'
import { RAIL, circle, dress, slab, sweep, type Yard } from './kit.ts'

const H = 0.184, D = 0.262
/** Pile and backing. */
const THICK = 0.006
const HALF = 0.3
const S = THREE.MathUtils.smoothstep

export interface Cloths { runner: THREE.Material; border: THREE.Material; line: THREE.Material; brass: THREE.Material }

/**
 * Down the middle of a flight: over every nosing, back under it, and held in each corner by a rod. `lip` is how far the floor above
 * hangs over the first step, `at` turns metres along, across and up into a place. */
export function carpet(y: Yard, m: Cloths, n: number, top: number, seed: number, lip: number, at: (along: number, side: number, height: number) => THREE.Vector3) {
  // the side of it: along, height, and how trodden it is there
  const line: [number, number, number][] = [[lip - 0.006, top + 0.004, 0.5], [lip + 0.004, top + 0.003, 0.8], [lip + 0.0085, top - 0.004, 0.9], [lip + 0.009, top - 0.03, 0.4]]
  for (let i = 1; i < n; i++) {
    const h = top - i * H, back = (i > 1 ? (i - 1) * D : lip) + 0.008, nose = i * D + 0.031
    line.push([back, h + 0.05, 0], [back + 0.001, h + 0.022, 0], [back + 0.005, h + 0.01, 0], [back + 0.014, h + THICK, 0])
    for (let k = 1; k <= 7; k++) { const s = k / 7; line.push([THREE.MathUtils.lerp(back + 0.014, nose - 0.0115, s), h + THICK + 0.0012 * Math.sin(s * 9 + i) - 0.0012, S(s, 0.1, 0.75)]) }
    for (let k = 1; k <= 7; k++) { const a = Math.PI / 2 - (k / 7) * 2.5; line.push([nose - 0.0115 + Math.cos(a) * (0.0115 + THICK), h - 0.0115 + Math.sin(a) * (0.0115 + THICK), 1 - S(k / 7, 0.45, 0.8)]) }
    line.push([i * D + 0.01, h - 0.036, 0])
  }
  const end = top - n * H
  line.push([(n - 1) * D + 0.008, end + 0.03, 0], [(n - 1) * D + 0.0085, end + 0.002, 0])

  const run = [0]
  for (let j = 1; j < line.length; j++) run.push(run[j - 1] + Math.hypot(line[j][0] - line[j - 1][0], line[j][1] - line[j - 1][1]))
  const strip = (mat: THREE.Material, across: number[], edge: -1 | 0 | 1) => {
    const pos: number[] = [], uvs: number[] = [], tone: number[] = [], idx: number[] = []
    const row = across.length
    line.forEach(([s, h, trod], j) => {
      const a = line[Math.max(0, j - 1)], b = line[Math.min(line.length - 1, j + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1])
      const nx = -(b[1] - a[1]) / l, ny = (b[0] - a[0]) / l
      across.forEach((side, i) => {
        // the outermost line of points is tucked under, which is what gives it a thickness
        const under = (edge < 0 && i === 0) || (edge > 0 && i === row - 1) ? THICK : 0
        const p = at(s - nx * under, side + 0.0025 * wander(run[j] * 3, seed), h - ny * under)
        pos.push(p.x, p.y, p.z); uvs.push(run[j] + seed, side)
        // feet keep to the middle, one a little left and one a little right
        const feet = Math.exp(-(((Math.abs(side) - 0.075) / 0.085) ** 2))
        const patch = 0.5 + 0.5 * wander(run[j] * 7 + side * 11, seed + 1) + 0.35 * wander(run[j] * 31 - side * 47, seed + 2)
        tone.push((0.86 + 0.75 * trod * feet * clamp(patch, 0.25, 1.2) + 0.12 * wander(run[j] * 23 + side * 60, seed + 3)) * (trod ? 1 : 0.8))
        if (j && i) { const c = j * row + i; idx.push(c - row - 1, c - row, c - 1, c - row, c, c - 1) }
      })
    })
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2)); g.setIndex(idx); g.computeVertexNormals()
    dress(g, { tone: 1 })
    g.setAttribute('tone', new THREE.Float32BufferAttribute(tone, 1))
    y.add(mat, g)
  }
  const field = Array.from({ length: 25 }, (_, i) => THREE.MathUtils.lerp(-0.25, 0.25, i / 24))
  strip(m.runner, field, 0)
  for (const s of [-1, 1] as const) {
    const sort = (a: number[]) => a.map((k) => k * s).sort((p, q) => p - q)
    strip(m.line, sort([0.25, 0.262]), 0); strip(m.border, sort([0.262, 0.274, 0.287, HALF - 0.001, HALF]), s)
  }

  for (let i = 1; i <= n; i++) {
    const h = i === n ? end + 0.011 : top - i * H + THICK + 0.0065, s = (i > 1 ? (i - 1) * D : lip) + 0.04
    y.add(m.brass, sweep(circle(0.0055, 10), [at(s, -0.336, h), at(s, 0.336, h)], { tone: 1 }))
    for (const k of [-1, 1]) {
      const p = at(s, k * 0.341, h), q = at(s, k * 0.318, h - 0.002)
      y.add(m.brass, dress(new THREE.SphereGeometry(0.0092, 12, 10), { at: [p.x, p.y, p.z], tone: 1.05 }), slab(0.013, 0.021, 0.013, { r: 0.003, at: [q.x, q.y, q.z], tone: 0.8 }))
    }
  }
  // and a brass lip where the floor ends
  const a = at(lip - 0.013, -0.33, top + 0.0025), b = at(lip - 0.013, 0.33, top + 0.0025), wide = Math.abs(b.x - a.x) > Math.abs(b.z - a.z)
  y.add(m.brass, slab(wide ? 0.66 : 0.014, 0.004, wide ? 0.014 : 0.66, { r: 0.002, at: [(a.x + b.x) / 2, a.y, (a.z + b.z) / 2], tone: 0.7 }))
}

/** The rail as it is now: varnish gone along the top, dark in the groove, a nick here and there. */
export function handrail(points: THREE.Vector3[], r: ReturnType<typeof random>) {
  const path = [points[0].clone()]
  for (let i = 1; i < points.length; i++) {
    const n = Math.max(1, Math.round(points[i].distanceTo(points[i - 1]) / 0.013))
    for (let k = 1; k <= n; k++) path.push(points[i - 1].clone().lerp(points[i], k / n))
  }
  const g = sweep(RAIL, path, { tone: 1 })
  const pos = g.attributes.position as THREE.BufferAttribute, tone = g.attributes.tone as THREE.BufferAttribute
  const row = RAIL.length + 1, seed = Math.floor(r() * 1000)
  const nicks = Array.from({ length: Math.round(path.length / 16) }, () => ({ at: r() * path.length, side: r.range(-0.02, 0.02), long: r.range(0.7, 2.6), deep: r.range(0.0005, 0.0016) }))
  for (let j = 0; j < path.length; j++) {
    const c = path[j]
    const worn = clamp(0.55 + 0.65 * wander(j * 0.05, seed) + 0.3 * wander(j * 0.31, seed + 1), 0, 1.2)
    for (let k = 0; k < row; k++) {
      const i = j * row + k, up = pos.getY(i) - c.y
      const top = S(up, 0.004, 0.034)
      let t = 0.72 + top * (0.35 + 0.85 * worn)
      for (const q of nicks) {
        const hit = Math.exp(-(((j - q.at) / q.long) ** 2)) * top
        if (hit > 0.05 && Math.abs((k / row - 0.5) * 0.09 - q.side) < 0.012) { t *= 1 - 0.65 * hit; pos.setY(i, pos.getY(i) - q.deep * hit) }
      }
      tone.setX(i, t)
    }
  }
  return g
}
