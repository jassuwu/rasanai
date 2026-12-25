import { Slab } from '../field.ts'
import { render, write } from './relief.ts'
import { Pen, play } from '../strokes.ts'
import { stamps } from './marks.ts'
const a = new Slab(20811)
const pen = new Pen(a, stamps, 4, 750, 1150, 1180, 20)
for (let d = 0.4; d < 3; d += 0.4) pen.press(d)
const marks = [pen.end()]
const bird = new Pen(a, stamps, 5, 750, 1000, 1330, 0)
for (let i = 0; i < 7; i++) bird.step(i ? 26 : 0, i % 2 ? -22 : 22, 250, 2.4)
marks.push(bird.end())
const s = new Pen(a, stamps, 0, 750, 980, 1100)
s.to(980, 1100, 5); s.to(980, 1100, 9)
for (let i = 0; i < 90; i++) s.to(980 + i * 1.4, 1100 + Math.sin(i / 9) * 26, 9 + Math.sin(i / 14) * 2)
marks.push(s.end())
a.finish()
const b = new Slab(20811)
for (const m of JSON.parse(JSON.stringify(marks))) play(b, m, stamps)
b.finish()
let diff = 0
for (let i = 0; i < a.H.length; i++) if (a.H[i] !== b.H[i]) diff++
console.log('cells that differ after replay:', diff, 'bytes per stroke', marks.map((m) => JSON.stringify(m).length))
await render(a, 'stamps', 930, 1020, 440, 370, 1.6)
void write
