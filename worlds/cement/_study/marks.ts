/** Practice marks for the pictures, made without a browser: the same Pen as the page uses. */
import { readFileSync } from 'node:fs'
import { inflateRawSync } from 'node:zlib'
import { Slab, TOOL } from '../field.ts'
import { makeStamps } from '../stamps.ts'
import { Pen, type Mark } from '../strokes.ts'
import { strokes } from './hand.ts'

const palm = new Uint8Array(readFileSync(new URL('../../../public/worlds/cement/palm.bin', import.meta.url)))
const print = new Uint8Array(inflateRawSync(readFileSync(new URL('../../../public/worlds/cement/print.bin', import.meta.url))))
export const stamps = makeStamps(palm, print)
let s = 5
const rnd = () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296 }
interface Job { text?: string; lines?: [number, number][][]; x: number; y: number; size?: number; tilt?: number; minute: number; tool?: number; depth?: number; a?: number }
export function make(day: number, jobs: Job[]): Mark[] {
  const slab = new Slab(day), out: Mark[] = []
  for (const j of jobs) {
    const deep = j.depth ?? 8
    if (!j.text && !j.lines) { const p = new Pen(slab, stamps, j.tool ?? TOOL.hand, j.minute, j.x, j.y, j.a ?? 0); for (let d = 0.6; d < deep; d += 0.5) p.press(d); out.push(p.end()); continue }
    for (const pts of j.lines ?? strokes(j.text!, j.x, j.y, j.size ?? 120, j.tilt ?? 0)) {
      const p = new Pen(slab, stamps, j.tool ?? TOOL.reed, j.minute, pts[0][0], pts[0][1])
      p.to(pts[0][0], pts[0][1], deep * 0.5)
      pts.forEach(([x, y], i) => p.to(x + (rnd() - 0.5) * 0.8, y + (rnd() - 0.5) * 0.8, deep * (0.8 + 0.2 * Math.sin(i * 0.7)) * (i < 2 ? 0.8 : 1)))
      out.push(p.end())
    }
  }
  return out
}
