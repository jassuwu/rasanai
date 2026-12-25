import { Slab } from '../field.ts'
import { render } from './relief.ts'
/** Slow straight strokes, morning and noon, looked at for ridges across the groove. */
const s = new Slab(20811)
for (const [m, y] of [[480, 0], [768, 60], [960, 120]] as const) {
  s.begin(m)
  let x = 900, py = 1000 + y
  for (let i = 0; i < 110; i++) { const nx = x + 1.25, ny = 1000 + y + (i % 3 === 0 ? 0 : 0.25) + i * 0.1; s.drag(0, x, py, 9, nx, ny, 9); x = nx; py = ny }
  s.lift(0, x, py, 9); s.finish()
}
await render(s, process.argv[2] ?? 'comb', 890, 975, 170, 190, 5)
