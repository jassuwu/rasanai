/** Slabs from before the first day, as they were left: bun worlds/cement/_study/olds.ts */
import { sound } from '../strokes.ts'
import { before } from '../before.ts'
import { Slab } from '../field.ts'
import { play } from '../strokes.ts'
import { stamps } from './marks.ts'
import { render } from './relief.ts'
for (const day of process.argv.slice(2).map(Number)) {
  const m = before(day), s = new Slab(day), t = performance.now()
  for (const k of m) { if (!sound(k)) console.log('unsound', day); play(s, k, stamps) }
  s.finish()
  console.log(day, 'marks', m.map((k) => k.t).join(''), Math.round(performance.now() - t), 'ms')
  await render(s, 'old-' + day, 0, 0, 1400, 1400, 0.32)
}
