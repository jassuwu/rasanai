// Looks for the good patterns on every grid and writes pulli-table.ts. Run it again when a grid changes.
import { writeFileSync } from 'node:fs'
import { random } from '@core/feel'
import { edgeKey, grids, orbits, trace, type Grid, type Kolam } from './pulli'

/** All the good ones on a grid: few strands, no lonely circles, and enough crossings to feel woven. */
function choices(grid: Grid) {
  const key = grid.name
  const index = new Map(grid.cells.map((c, i) => [String(c), i]))
  const found: { bits: Uint8Array; of: Map<string, number>; symmetry: Kolam['symmetry']; score: number }[] = []
  for (const mirror of [true, false]) {
    const { of, size, outer } = orbits(grid, mirror)
    const total = size.reduce((a, b) => a + b, 0)
    const all = outer <= 10
    const rnd = random('kolam:' + key + mirror)
    const tries = all ? 1 << outer : 1200
    for (let t = 0; t < tries; t++) {
      const bits = new Uint8Array(outer + 1)
      for (let b = 0; b < outer; b++) bits[b] = all ? (t >> b) & 1 : rnd() < 0.72 ? 1 : 0
      let crosses = 0
      for (let b = 0; b < outer; b++) crosses += bits[b] * size[b]
      const woven = crosses / total
      if (woven < 0.5 || woven > 0.94) continue
      const crossing = (a: number, side: number) => bits[of.get(edgeKey(grid.cells[a], side))!] === 1
      const strands = trace(grid.cells, index, crossing)
      const shortest = Math.min(...strands.map((s) => s.length))
      if (shortest < 6 || strands.length > (mirror ? 7 : 1)) continue
      found.push({ bits, of, symmetry: mirror ? 'mirror' : 'turning', score: (mirror ? 2.4 : 0) - (strands.length - 1) * 0.5 - Math.abs(woven - 0.74) * 3 })
    }
  }
  found.sort((a, b) => b.score - a.score)
  // mostly full mirrors, which the eye can finish by itself, and a few that turn like a wheel
  const best = [...found.filter((f) => f.symmetry === 'mirror').slice(0, 10), ...found.filter((f) => f.symmetry === 'turning').slice(0, 2)]
  return best
}


const rows = [...grids.EVERYDAY, ...grids.LARGE].map((g) => `  '${g.name}': [${choices(g).map((c) => `['${c.symmetry}', '${[...c.bits].slice(0, -1).join('')}']`).join(', ')}],`)
writeFileSync(new URL('./pulli-table.ts', import.meta.url), `// Written by pulli-search.ts: for each grid, which neighbours the strands cross between.
export const TABLE: Record<string, ['mirror' | 'turning', string][]> = {
${rows.join('\n')}
}
`)
