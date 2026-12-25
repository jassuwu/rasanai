/** The hand print at a few hours, without a browser: bun worlds/cement/_study/handprint.ts */
import { Slab, softness } from '../field.ts'
import { play } from '../strokes.ts'
import { make, stamps } from './marks.ts'
import { render } from './relief.ts'
const out = [[90, 'soup'], [756, 'noon'], [1150, 'evening']] as const
for (const [m, name] of out) {
  const s = softness(m), depth = 8.5 * s + 2.4 * Math.min(1, 6 * s), slab = new Slab(20815)
  const t = performance.now()
  for (const k of make(20815, [{ minute: m, x: 380, y: 700, tool: 3, depth: 1.2 + 8.5 * s }, { minute: m, x: 640, y: 700, tool: 6, depth }])) play(slab, k, stamps)
  slab.finish()
  console.log(name, 'depth', depth.toFixed(1), 'ms', Math.round(performance.now() - t))
  await render(slab, 'print-' + name, 260, 560, 500, 270, 1.6)
}
