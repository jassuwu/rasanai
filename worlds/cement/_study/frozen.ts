/** Old marks must keep their shape: the same strokes through the kept first version and through this one. bun worlds/cement/_study/frozen.ts */
import { readFileSync } from 'node:fs'
import { Slab } from '../field.ts'
import { play, type Mark } from '../strokes.ts'
import { make, stamps } from './marks.ts'
const K = '../../../.shots/cement/keep/round1/'
const was = { ...(await import(K + 'field.ts')), ...(await import(K + 'strokes.ts')), ...(await import(K + 'stamps.ts')) } as any
const palm = new Uint8Array(readFileSync(new URL('../../../public/worlds/cement/palm.bin', import.meta.url)))
const then = was.makeStamps(palm, 340, 372, 0.6, 16)
const wave = (x: number, y: number) => [Array.from({ length: 60 }, (_, i) => [x + i * 3, y + Math.sin(i / 7) * 30] as [number, number])]
for (const minute of [40, 500, 750, 1010, 1300]) {
  const marks: Mark[] = [
    ...make(20811, [{ lines: wave(200, 300), minute, x: 0, y: 0, tool: 0, depth: 9 }, { lines: wave(220, 320), minute, x: 0, y: 0, tool: 1, depth: 7 }, { lines: wave(600, 260), minute, x: 0, y: 0, tool: 2, depth: 5 }]),
    ...make(20811, [{ minute, x: 900, y: 900, tool: 3, depth: 8, a: 12 }, { minute, x: 500, y: 1000, tool: 4, depth: 2.4, a: 200 }, { lines: wave(820, 880), minute, x: 0, y: 0, tool: 0, depth: 10 }]),
    { t: 5, m: minute, x: 1200, y: 5000, d: ['gJZAGIBqMBiWgFAY'] },
  ]
  const a = new Slab(20811), b = new was.Slab(20811)
  for (const m of marks) { play(a, m, stamps); was.play(b, m, then) }
  a.finish(); b.finish()
  let diff = 0, moved = 0
  const clean = new Slab(20811)
  for (let i = 0; i < a.H.length; i++) { if (a.H[i] !== b.H[i] || a.torn[i] !== b.torn[i] || a.pool[i] !== b.pool[i]) diff++; if (a.H[i] !== clean.H[i]) moved++ }
  console.log('minute', minute, 'marks', marks.length, 'cells touched', moved, 'cells that differ from the first version', diff)
}
