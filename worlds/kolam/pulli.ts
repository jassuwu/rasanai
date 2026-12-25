// The geometry of a sikku (looped) pulli kolam.
//
// Every dot sits in a square tile. A circle of radius s/(2 sqrt 2) round the dot touches the four 45 degree lines that
// join the midpoints of the tile's sides. Between two dots the strands either cross at that midpoint, or each one bends
// away and stays round its own dot. That one choice per pair of neighbours is the whole art: every dot is encircled, no
// line runs through a dot, crossings are single points, and there are never loose ends.
// After Siromoney, Nagata, and Gopalan & VanLeeuwen (arXiv 1503.02130, 2304.14134).
import { random } from '@core/feel'
import { TABLE } from './pulli-table'

export interface Grid {
  /** how a person would say it: "7 to 1" */
  name: string
  /** lattice cells that hold a dot */
  cells: [number, number][]
  /** ner pulli stands square, idukku pulli (each row in the gaps of the last) is the same lattice turned 45 degrees */
  turned: boolean
  /** metres between neighbouring dots */
  spacing: number
}

export interface Kolam {
  grid: Grid
  dots: [number, number][]
  /** every strand as a closed run of points, about STEP metres apart: x, z, tangent x, tangent z */
  strands: Float32Array[]
  length: number
  symmetry: 'mirror' | 'turning'
}

export const STEP = 0.0024

function rhombus(n: number, spacing: number): Grid {
  const h = (n - 1) / 2
  const cells: [number, number][] = []
  for (let j = -h; j <= h; j++) for (let i = -h; i <= h; i++) if (Math.abs(i) + Math.abs(j) <= h) cells.push([i, j])
  return { name: `1 to ${n} to 1`, cells, turned: false, spacing }
}
function square(n: number, spacing: number): Grid {
  const h = (n - 1) / 2
  const cells: [number, number][] = []
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) cells.push([i - h, j - h])
  return { name: `${n} by ${n}`, cells, turned: false, spacing }
}
/** Idukku pulli: rows of n and n-1 in turn. In the turned lattice these are the cells with |u|,|v| inside a square. */
function between(n: number, spacing: number): Grid {
  const cells: [number, number][] = []
  const m = n - 1
  for (let j = -m; j <= m; j++) for (let i = -m; i <= m; i++) if (Math.abs(i + j) <= m && Math.abs(i - j) <= m && ((i + j + m) & 1) === 0) cells.push([i, j])
  // a square of n by n plus the (n-1) by (n-1) in its gaps
  const seen = new Set(cells.map(String))
  for (let j = -m; j <= m; j++) for (let i = -m; i <= m; i++) if (Math.abs(i + j) <= m - 1 && Math.abs(i - j) <= m - 1 && !seen.has(String([i, j]))) cells.push([i, j])
  return { name: `${n}, idukku ${n - 1}`, cells, turned: true, spacing }
}

const EVERYDAY = [rhombus(7, 0.08), square(5, 0.098), between(4, 0.094)]
/** Margazhi mornings and Fridays get a larger one. */
const LARGE = [rhombus(9, 0.066), square(7, 0.076), between(5, 0.078)]

const DX = [1, 0, -1, 0]
const DY = [0, 1, 0, -1]

export function trace(cells: [number, number][], index: Map<string, number>, crossing: (a: number, side: number) => boolean) {
  // state: dot, diagonal 0..3 (45, 135, 225, 315 degrees), sense. Counter-clockwise and clockwise passages through one
  // diagonal are the same piece of line, so one mark per dot and diagonal is enough.
  const used = new Uint8Array(cells.length * 4)
  const strands: { dot: number; diag: number; sense: number }[][] = []
  for (let d0 = 0; d0 < cells.length; d0++) for (let k0 = 0; k0 < 4; k0++) {
    if (used[d0 * 4 + k0]) continue
    const run: { dot: number; diag: number; sense: number }[] = []
    let dot = d0, diag = k0, sense = 1
    for (;;) {
      if (used[dot * 4 + diag]) break
      used[dot * 4 + diag] = 1
      run.push({ dot, diag, sense })
      const side = sense > 0 ? (diag + 1) & 3 : diag
      if (crossing(dot, side)) {
        const [i, j] = cells[dot]
        dot = index.get(`${i + DX[side]},${j + DY[side]}`)!
        // the 45 degree line carries on past the midpoint and meets the next dot's circle on the near side
        diag = sense > 0 ? (side + 1) & 3 : (side + 2) & 3
        sense = -sense
      } else diag = (diag + sense + 4) & 3
    }
    strands.push(run)
  }
  return strands
}

function build(grid: Grid, bits: Uint8Array, orbitOf: Map<string, number>, symmetry: Kolam['symmetry']): Kolam {
  const { cells, spacing: s } = grid
  const index = new Map(cells.map((c, i) => [String(c), i]))
  const crossing = (a: number, side: number) => bits[orbitOf.get(edgeKey(cells[a], side))!] === 1 && index.has(`${cells[a][0] + DX[side]},${cells[a][1] + DY[side]}`)
  const c = grid.turned ? Math.SQRT1_2 : 1
  const n = grid.turned ? Math.SQRT1_2 : 0
  const place = (x: number, y: number): [number, number] => [(x * c - y * n) * s, (x * n + y * c) * s]
  const R = 1 / (2 * Math.SQRT2)
  const strands = trace(cells, index, crossing).map((run) => {
    const pts: number[] = []
    for (const { dot, diag, sense } of run) {
      const [i, j] = cells[dot]
      const side = sense > 0 ? (diag + 1) & 3 : diag
      const a0 = Math.PI / 4 + (diag * Math.PI) / 2
      if (crossing(dot, side)) {
        // two straight halves, tile to tile
        const x0 = Math.cos(a0) * R, y0 = Math.sin(a0) * R
        const mx = DX[side] * 0.5, my = DY[side] * 0.5
        const m = Math.max(2, Math.round((2 * Math.hypot(mx - x0, my - y0) * s) / STEP))
        for (let k = 0; k < m; k++) { const u = (k / m) * 2; pts.push(i + x0 + (mx - x0) * u, j + y0 + (my - y0) * u) }
      } else {
        const m = Math.max(2, Math.round(((Math.PI / 2) * R * s) / STEP))
        for (let k = 0; k < m; k++) { const a = a0 + (sense * (k / m) * Math.PI) / 2; pts.push(i + Math.cos(a) * R, j + Math.sin(a) * R) }
      }
    }
    const count = pts.length / 2
    const out = new Float32Array(count * 4)
    for (let k = 0; k < count; k++) { const [x, y] = place(pts[k * 2], pts[k * 2 + 1]); out[k * 4] = x; out[k * 4 + 1] = y }
    for (let k = 0; k < count; k++) {
      const a = ((k + count - 1) % count) * 4, b = ((k + 1) % count) * 4
      const dx = out[b] - out[a], dy = out[b + 1] - out[a + 1], l = Math.hypot(dx, dy) || 1
      out[k * 4 + 2] = dx / l; out[k * 4 + 3] = dy / l
    }
    return out
  })
  strands.sort((a, b) => b.length - a.length)
  return { grid, dots: cells.map(([x, y]) => place(x, y)), strands, length: strands.reduce((l, x) => l + (x.length / 4) * STEP, 0), symmetry }
}

export const edgeKey = ([i, j]: [number, number], side: number) => `${2 * i + DX[side]},${2 * j + DY[side]}`

/** Groups the pairs of neighbours that a symmetry makes equal. */
export function orbits(grid: Grid, mirror: boolean) {
  const has = new Set(grid.cells.map(String))
  const edges: [number, number][] = []
  for (const c of grid.cells) for (const side of [0, 1]) if (has.has(`${c[0] + DX[side]},${c[1] + DY[side]}`)) edges.push(edgeKey(c, side).split(',').map(Number) as [number, number])
  const of = new Map<string, number>()
  const size: number[] = []
  for (const e of edges) {
    if (of.has(String(e))) continue
    const id = size.length
    size.push(0)
    let [x, y] = e
    for (let q = 0; q < 4; q++) {
      for (const p of mirror ? [[x, y], [-x, y]] : [[x, y]]) { const k = p.join(','); if (!of.has(k)) { of.set(k, id); size[id]++ } }
      ;[x, y] = [-y, x]
    }
  }
  // sides with nothing behind them never cross; give them a slot that is always 0
  const outer = size.length
  for (const c of grid.cells) for (let side = 0; side < 4; side++) if (!of.has(edgeKey(c, side))) of.set(edgeKey(c, side), outer)
  return { of, size, outer }
}

/** The good patterns on a grid, best first. They are looked for once, by `bun worlds/kolam/pulli-search.ts`. */
function choices(grid: Grid) {
  return (TABLE[grid.name] ?? []).map(([kind, bits]) => {
    const { of } = orbits(grid, kind === 'mirror')
    return { bits: Uint8Array.from(bits + '0', Number), of, symmetry: kind }
  })
}

export function kolamOf(day: number, o: { grid?: number; pick?: number; large?: boolean } = {}): Kolam {
  const rnd = random('pulli:' + day)
  const list = o.large ? LARGE : EVERYDAY
  // walk through the grids so that two mornings in a row never look alike
  const grid = list[o.grid ?? (((day % list.length) + list.length) % list.length)]
  const good = choices(grid)
  const c = good[(o.pick ?? rnd.int(0, good.length - 1)) % good.length]
  return build(grid, c.bits, c.of, c.symmetry)
}
export const grids = { EVERYDAY, LARGE }
