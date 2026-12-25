import type { Shot } from '../../../tools/shot'
import type { Line } from '../leaf'
import type { Beat } from '../shot'

export type { Line }

const arc = (x: number, y: number, rx: number, ry: number, a: number, b: number, n: number): [number, number][] => Array.from({ length: n + 1 }, (_, i) => { const t = a + ((b - a) * i) / n; return [x + Math.cos(t) * rx, y + Math.sin(t) * ry] })
const P = Math.PI
/** A cat, as anyone draws one. Every line is pulled toward you, the way that comes out dark: anyone who has done this knows which way that is. */
export const CAT: Line[] = [
  { pts: arc(0, 0, 0.098, 0.086, 0.68 * P, 1.24 * P, 12), seconds: 0.4 },
  { pts: arc(0, 0, 0.098, 0.086, 0.32 * P, -0.8 * P, 22), seconds: 0.66 },
  { pts: [[-0.083, 0.138], [-0.074, 0.104], [-0.058, 0.07]], seconds: 0.14 },
  { pts: [[-0.08, 0.137], [-0.046, 0.108], [-0.012, 0.09]], seconds: 0.15 },
  { pts: [[0.083, 0.138], [0.046, 0.112], [0.01, 0.09]], seconds: 0.15 },
  { pts: [[0.086, 0.137], [0.077, 0.104], [0.06, 0.07]], seconds: 0.14 },
  { pts: [[-0.036, 0.024], [-0.037, 0.003]], seconds: 0.1 },
  { pts: [[0.037, 0.024], [0.036, 0.003]], seconds: 0.1 },
  { pts: [[0.002, -0.022], [-0.014, -0.042], [-0.036, -0.032]], seconds: 0.15 },
  { pts: [[0.036, -0.024], [0.022, -0.043], [0.003, -0.026]], seconds: 0.15 },
]
export const WHISKERS: Line[] = [[-1, 0.004, 0.016], [-1, -0.014, -0.016], [-1, -0.032, -0.05], [1, 0.004, 0.016], [1, -0.014, -0.016], [1, -0.032, -0.05]].map(([s, a, b]) => ({ pts: ([[0.056, a], [0.1, (a + b) / 2 + 0.003], [0.15, b]] as [number, number][]).map(([u, v]) => [s * u, v] as [number, number]).sort((p, q) => q[0] - p[0]), seconds: 0.16, nail: true }))

/** Straight onto the cloth, with the marks a hand would leave. */
export const inked = (lines: Line[], s0: number, t0: number, size = 1) => `(() => { const { pile, couch } = window.__test, s = couch.sheets[0]; for (const l of ${JSON.stringify(lines)}) {
  const p = l.pts, out = []
  for (let i = 0; i < p.length - 1; i++) { const a = p[Math.max(0, i - 1)], b = p[i], c = p[i + 1], d = p[Math.min(p.length - 1, i + 2)]; for (let j = 0; j < 8; j++) { const t = j / 8, k = (n) => 0.5 * (2 * b[n] + (c[n] - a[n]) * t + (2 * a[n] - 5 * b[n] + 4 * c[n] - d[n]) * t * t + (3 * b[n] - a[n] - 3 * c[n] + d[n]) * t * t * t); out.push([k(0), k(1)]) } }
  out.push(p[p.length - 1])
  for (let i = 1; i < out.length; i++) pile.stroke(s, ${s0} - out[i-1][1] * ${size}, ${t0} + out[i-1][0] * ${size}, ${s0} - out[i][1] * ${size}, ${t0} + out[i][0] * ${size}, l.nail ? 0.00125 : 0.0077, l.nail ? 1 : 0.95, l.nail ? 0.72 : 0.62, l.nail ? 'nail' : 'pad') } })()`

/** The same drawing as orders for the pointer, through the camera as it stands. */
export async function beats(s: Shot, lines: Line[], s0: number, t0: number, start: number, size = 1, glide = 0.1): Promise<{ beats: Beat[]; end: number }> {
  const flat = lines.map((l) => l.pts.map(([u, v]) => [s0 - v * size, t0 + u * size]))
  const at = await s.eval<[number, number][][]>(`(() => { const { couch, st } = window.__test, f = couch.sheets[0].frame(0, 0); st.camera.updateMatrixWorld(); return ${JSON.stringify(flat)}.map((l) => l.map(([a, b]) => { couch.sheets[0].frame(a, b, f); const p = f.p.clone().project(st.camera); return [p.x / 2 + 0.5, 0.5 - p.y / 2] })) })()`)
  const out: Beat[] = []
  let t = start
  at.forEach((l, i) => {
    const line = lines[i], long = l.reduce((a, p, k) => (k ? a + Math.hypot(p[0] - l[k - 1][0], p[1] - l[k - 1][1]) : 0), 0)
    let run = 0
    out.push([t, l[0][0], l[0][1]]); t += 0.06
    l.forEach((p, k) => { if (k) run += Math.hypot(p[0] - l[k - 1][0], p[1] - l[k - 1][1]); out.push([t + (run / long) * line.seconds, p[0], p[1], 1]) })
    t += line.seconds + 0.04
    out.push([t, ...l[l.length - 1]] as Beat); t += glide
  })
  return { beats: out, end: t }
}
