// Dried glue sticks to itself: where two parts of the film meet they keep a film's width apart, hold on, and tack
// back off when something pulls. Once a frame is enough, it is soft.
import type { Film } from './film'

const CELL = 0.0026, SIZE = 8192, NEAR = 0.0013, REST = 0.00055, LET_GO = 0.0034

export function makeCling(cap: number) {
  const head = new Int32Array(SIZE), next = new Int32Array(cap), mate = new Int32Array(cap).fill(-1), kept = new Float32Array(cap)
  const key = (a: number, b: number, c: number) => ((Math.imul(a, 73856093) ^ Math.imul(b, 19349663) ^ Math.imul(c, 83492791)) >>> 0) % SIZE
  let tacks = 0
  return {
    /** How many let go this frame. */
    get tacks() { return tacks },
    clear() { mate.fill(-1) },
    step(f: Film, dt: number) {
      const { x, uv, w, piece, vel, pieces } = f, n = f.n
      tacks = 0
      head.fill(-1)
      for (let v = 0; v < n; v++) {
        if (w[v] === 0 || pieces[piece[v]]?.asleep) continue
        const i = v * 3, h = key(Math.floor(x[i] / CELL), Math.floor(x[i + 1] / CELL), Math.floor(x[i + 2] / CELL))
        next[v] = head[h]; head[h] = v
      }
      for (let v = 0; v < n; v++) {
        if (w[v] === 0 || pieces[piece[v]]?.asleep) continue
        const i = v * 3
        // Only the cells that a film's width around it reaches into.
        const a0 = Math.floor((x[i] - NEAR) / CELL), a1 = Math.floor((x[i] + NEAR) / CELL), b0 = Math.floor((x[i + 1] - NEAR) / CELL), b1 = Math.floor((x[i + 1] + NEAR) / CELL), c0 = Math.floor((x[i + 2] - NEAR) / CELL), c1 = Math.floor((x[i + 2] + NEAR) / CELL)
        let near = -1, best = NEAR * NEAR
        for (let a = a0; a <= a1; a++) for (let b = b0; b <= b1; b++) for (let c = c0; c <= c1; c++) for (let u = head[key(a, b, c)]; u >= 0; u = next[u]) {
          if (u <= v) continue
          const j = u * 3, dx = x[i] - x[j], dy = x[i + 1] - x[j + 1], dz = x[i + 2] - x[j + 2], d2 = dx * dx + dy * dy + dz * dz
          if (d2 > NEAR * NEAR) continue
          // Neighbours in the sheet are meant to be close.
          if (piece[u] === piece[v]) { const p = uv[u * 2] - uv[v * 2], q = uv[u * 2 + 1] - uv[v * 2 + 1]; if (p * p + q * q < 4.9e-5) continue }
          if (d2 < REST * REST) {
            const d = Math.sqrt(d2) || 1e-6, s = (REST - d) / d * 0.35
            x[i] += dx * s; x[i + 1] += dy * s; x[i + 2] += dz * s; x[j] -= dx * s; x[j + 1] -= dy * s; x[j + 2] -= dz * s
          }
          if (d2 < best) { best = d2; near = u }
        }
        if (near >= 0 && mate[v] < 0) {
          const j = near * 3, r = (vel[i] - vel[j]) ** 2 + (vel[i + 1] - vel[j + 1]) ** 2 + (vel[i + 2] - vel[j + 2]) ** 2
          if (r < 0.04) { mate[v] = near; kept[v] = 0 }
        }
        const u = mate[v]
        if (u < 0) continue
        if (u >= n || w[u] === 0) { mate[v] = -1; continue }
        const j = u * 3, dx = x[j] - x[i], dy = x[j + 1] - x[i + 1], dz = x[j + 2] - x[i + 2], d = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1e-6
        // The longer they have been together the harder they are to part.
        kept[v] = Math.min(1, kept[v] + dt * 0.8)
        if (d > LET_GO * (0.6 + kept[v] * 0.4)) { mate[v] = -1; tacks++; continue }
        const pull = d > REST * 1.3 ? (d - REST) / d * 0.16 * (0.4 + kept[v] * 0.6) : 0, m = 0.12
        x[i] += dx * pull; x[i + 1] += dy * pull; x[i + 2] += dz * pull; x[j] -= dx * pull; x[j + 1] -= dy * pull; x[j + 2] -= dz * pull
        for (let k = 0; k < 3; k++) { const s = (vel[j + k] - vel[i + k]) * m; vel[i + k] += s; vel[j + k] -= s }
      }
    },
  }
}
