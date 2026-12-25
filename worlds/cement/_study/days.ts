/** Fills .shots/cement/days.json with practice slabs: today's and six days before it. */
import { TOOL } from '../field.ts'
import { make } from './marks.ts'
const D = 20811
const out: Record<number, unknown> = {}
const day = 20 // practice "today" is this many days after the first slab
const write = (ago: number, jobs: Parameters<typeof make>[1]) => { out[D + day - ago] = make(D + day - ago, jobs) }
write(0, [{ text: 'mira', x: 260, y: 560, size: 190, tilt: -0.03, minute: 560, depth: 8.5 }, { x: 1010, y: 930, minute: 640, a: 14, depth: 6 }, { tool: TOOL.leaf, x: 420, y: 960, minute: 700, a: 40, depth: 2.4 }])
write(1, [{ text: 'sam', x: 180, y: 300, size: 220, minute: 610 }, { text: 'was here', x: 230, y: 640, size: 150, tilt: 0.04, minute: 720 }, { x: 1080, y: 420, minute: 600, a: 246, depth: 6 }])
write(2, [{ text: 'hello', x: 220, y: 420, size: 230, tilt: -0.05, minute: 480 }])
write(3, [])
write(4, [{ text: 'a', x: 420, y: 330, size: 240, minute: 700 }, { text: 'n', x: 760, y: 330, size: 240, minute: 700 }, { text: 'be nice', x: 300, y: 820, size: 140, minute: 900, tool: TOOL.finger, depth: 7 }])
write(5, [{ x: 480, y: 640, minute: 540, a: 250, depth: 7 }, { x: 860, y: 640, minute: 545, a: 8, depth: 7 }])
write(6, [{ text: 'tea at two', x: 160, y: 520, size: 170, minute: 660 }])
await Bun.write(new URL('../../../.shots/cement/days.json', import.meta.url).pathname, JSON.stringify(out))
console.log(Object.entries(out).map(([d, m]) => `${d}: ${(m as any[]).length} marks, ${JSON.stringify(m).length} bytes`).join('\n'))
