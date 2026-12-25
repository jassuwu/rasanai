/** Fills .shots/cement/drawn.json: older days with drawings and no words, for the poster and the loop. */
import { TOOL } from '../field.ts'
import { make } from './marks.ts'
type P = [number, number]
const D = 20811, day = 20, out: Record<number, unknown> = {}
const ring = (x: number, y: number, r: number, from = 0, to = 6.5): P[] => Array.from({ length: 40 }, (_, i) => { const a = from + (to - from) * i / 39; return [x + Math.cos(a) * r * (1 + 0.03 * Math.sin(a * 3)), y + Math.sin(a) * r] })
const line = (...p: P[]): P[] => p.slice(1).flatMap((b, i) => Array.from({ length: 14 }, (_, k) => [p[i][0] + (b[0] - p[i][0]) * k / 13, p[i][1] + (b[1] - p[i][1]) * k / 13] as P))
const write = (ago: number, jobs: Parameters<typeof make>[1]) => { out[D + day - ago] = make(D + day - ago, jobs) }
const at = { x: 0, y: 0, minute: 640 }
write(1, [{ ...at, lines: [ring(430, 560, 130), ...Array.from({ length: 9 }, (_, i) => { const a = i / 9 * 6.283 + 0.2; return line([430 + Math.cos(a) * 175, 560 + Math.sin(a) * 175], [430 + Math.cos(a) * 245, 560 + Math.sin(a) * 250]) })] }, { x: 1010, y: 460, minute: 600, a: 246, depth: 6 }])
write(2, [{ ...at, lines: [ring(700, 660, 230), ring(620, 590, 14), ring(790, 590, 14), ring(700, 670, 120, 0.35, 2.8)] }])
write(3, [])
write(4, [{ ...at, lines: [line([430, 900], [430, 560], [700, 330], [970, 560], [970, 900], [430, 900]), line([640, 900], [640, 700], [760, 700], [760, 900])] }])
write(5, [{ x: 480, y: 640, minute: 540, a: 250, depth: 7 }, { x: 860, y: 640, minute: 545, a: 8, depth: 7 }])
write(6, [{ ...at, tool: TOOL.finger, depth: 7, lines: [line([300, 700], [500, 560], [700, 700], [900, 560], [1100, 700])] }])
await Bun.write(new URL('../../../.shots/cement/drawn.json', import.meta.url).pathname, JSON.stringify(out))
