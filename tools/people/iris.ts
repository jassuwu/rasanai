import { sat, step } from './maps.ts'

export type Iris = 'dark' | 'brown' | 'hazel' | 'grey' | 'blue'
const IRIS: Record<Iris, [inner: number[], outer: number[]]> = {
  dark: [[62, 36, 21], [36, 22, 15]], brown: [[88, 53, 29], [50, 30, 19]], hazel: [[112, 78, 42], [76, 70, 46]],
  grey: [[122, 112, 92], [92, 104, 108]], blue: [[128, 134, 128], [78, 104, 126]],
}
const hash = (x: number, y: number) => { const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return s - Math.floor(s) }
function noise(x: number, y: number, wrap = 1e9) {
  const x0 = Math.floor(x), y0 = Math.floor(y), u = x - x0, v = y - y0
  const s = u * u * (3 - 2 * u), t = v * v * (3 - 2 * v), m = (i: number) => ((i % wrap) + wrap) % wrap
  return (hash(m(x0), y0) * (1 - s) + hash(m(x0 + 1), y0) * s) * (1 - t) + (hash(m(x0), y0 + 1) * (1 - s) + hash(m(x0 + 1), y0 + 1) * s) * t
}
/** An eye seen straight on, painted: the scans have a photographer's window baked into the iris. `iris` in eyeball radii. */
export function eye(size: number, iris: number, kind: Iris, age: number): Uint8Array {
  const out = new Uint8Array(size * size * 3)
  const [inner, outer] = IRIS[kind]
  const old = sat((age - 25) / 45)
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const X = ((x + 0.5) / size) * 2 - 1, Y = 1 - ((y + 0.5) / size) * 2
    const d = Math.hypot(X, Y) / iris, a = (Math.atan2(Y, X) / Math.PI / 2 + 0.5)
    const red = sat((Math.abs(X) / iris - 1.15) / 1.5) * 0.8 + 0.2 * sat((d - 1.3) / 1.6)
    let vein = 0
    for (const [f, w] of [[9, 0.6], [21, 0.4]]) { const n = noise(X * f + noise(X * 14, Y * 14) * 1.6, Y * f * 1.3 + 7); vein += w * step(0.06, 0, Math.abs(n - 0.5)) }
    vein *= red * (0.35 + 0.4 * old)
    const c = [205 - 14 * old - 14 * red, 194 - 20 * old - 44 * red, 184 - 32 * old - 52 * red]
    c[1] -= 62 * vein; c[2] -= 62 * vein; c[0] -= 16 * vein
    if (d < 1.12) {
      const fib = 0.55 * noise(a * 90, d * 2.2, 90) + 0.3 * noise(a * 190, d * 4 + 9, 190) + 0.15 * noise(a * 34, d * 7 + 3, 34)
      const ring = Math.exp(-(((d - 0.5 - 0.05 * noise(a * 16, 1, 16)) / 0.11) ** 2))
      const t = step(0.38, 0.95, d + (fib - 0.5) * 0.35)
      const lit = (0.55 + 0.95 * fib + 0.35 * ring) * (1 - 0.72 * step(0.78, 1.02, d)) * (0.5 + 0.5 * step(0.34, 0.5, d))
      const pupil = step(0.35, 0.4, d)
      const edge = step(1.1, 0.94, d)
      for (let k = 0; k < 3; k++) c[k] += ((inner[k] * (1 - t) + outer[k] * t) * lit * pupil + 3 * (1 - pupil) - c[k]) * edge
    }
    for (let k = 0; k < 3; k++) out[(y * size + x) * 3 + k] = Math.max(0, Math.min(255, c[k]))
  }
  return out
}
