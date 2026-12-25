import { N, Slab, SIZE } from './field.ts'
import { makeStamps, type Stamps } from './stamps.ts'
import { play, type Mark } from './strokes.ts'

export interface Ask { id: number; day: number; marks: Mark[]; want: 'field' | 'skin' | 'small' }
/** Side of the small version that far slabs are drawn with. */
const S = 512
let stamps: Stamps

self.onmessage = (e: MessageEvent) => {
  const m = e.data
  if (m.palm) { stamps = makeStamps(m.palm, m.print); return }
  const ask = m as Ask
  const slab = new Slab(ask.day)
  for (const k of ask.marks) try { play(slab, k, stamps) } catch { /* whatever it was, the others still want their slab */ }
  slab.finish()
  slab.knocks.length = 0
  const post = (self as any).postMessage.bind(self)
  if (ask.want === 'field') {
    const d = slab.data()
    post({ id: ask.id, field: d }, [d.H.buffer, d.torn.buffer, d.pool.buffer])
    return
  }
  const half = new Uint16Array(N * N), bytes = new Uint8Array(N * N * 4)
  slab.compose(0, 0, N - 1, N - 1, half, bytes)
  const small = shrink(slab, bytes)
  if (ask.want === 'small') post({ id: ask.id, small }, [small.buffer])
  else post({ id: ask.id, half, bytes, small }, [half.buffer, bytes.buffer, small.buffer])
}

/** Slopes in rg, depth below the level in b, torn in a. */
function shrink(slab: Slab, bytes: Uint8Array): Uint8Array {
  const { H } = slab, k = N / S, out = new Uint8Array(S * S * 4), h = new Float32Array(S * S), dx = SIZE / S
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    let sum = 0, torn = 0
    for (let j = 0; j < k; j++) for (let i = 0; i < k; i++) { const at = (y * k + j) * N + x * k + i; sum += H[at]; torn += bytes[at * 4] }
    h[y * S + x] = sum / (k * k)
    out[(y * S + x) * 4 + 3] = torn / (k * k)
  }
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const i = y * S + x, gx = (h[y * S + Math.min(S - 1, x + 1)] - h[y * S + Math.max(0, x - 1)]) / (2 * dx), gy = (h[Math.min(S - 1, y + 1) * S + x] - h[Math.max(0, y - 1) * S + x]) / (2 * dx)
    out[i * 4] = Math.max(0, Math.min(255, 128 + gx * 90)); out[i * 4 + 1] = Math.max(0, Math.min(255, 128 + gy * 90))
    out[i * 4 + 2] = Math.max(0, Math.min(255, 96 - h[i] * 12))
  }
  return out
}
