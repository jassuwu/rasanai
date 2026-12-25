// The gentle hand. It knows where today's line runs and leans the fingers toward it, a little, when they are already
// going that way. It never draws, and it lets go of anyone who means to go elsewhere.
import { clamp, damp, smooth } from '@core/feel'
import { STEP, type Kolam } from './pulli'

const CELL = 0.012
const W = 128

export interface Guide {
  /** moves (x, z) in place: a little toward the line, never through a dot */
  lean(at: { x: number; z: number; dx: number; dz: number; run: number }, drawing: boolean, dt: number): void
  /** Remembers that flour lies here, and all the way from the point before. `who` is the stroke it belongs to, `thin` flour
   * counts but is no line yet. Answers 2 if this is the line, 1 if it may be, 0 if it lies where nothing was meant to be. */
  cover(x: number, z: number, fromX?: number, fromZ?: number, who?: number, thin?: boolean): number
  /** how far beside the ideal line the drawn one lies here, metres; 9 if there is none, and 100 more than it was where it
   * has been loosened */
  beside(strand: number, i: number): number
  /** the line will not do here */
  loosen(strand: number, i: number): void
  /** every piece of line within `r` of this place */
  near(x: number, z: number, r: number, f: (strand: number, i: number) => void): void
  /** this run counts as drawn, however far off the hand went round */
  accept(strand: number, from: number, to: number): void
  /** the share of the whole line that is covered */
  covered(): number
  /** how far a place is from the nearest line, metres; 9 when nowhere near */
  away(x: number, z: number): number
  /** runs of the line that nobody has drawn yet, longer than `least` metres: [strand, from, to] */
  gaps(least?: number): [number, number, number][]
  /** a loop has closed round this dot */
  onLoop(f: ((x: number, z: number, count: number) => void) | null): void
  loops(): number
  /** another morning, another pattern */
  use(kolam: Kolam): void
  pull: number
}

export function makeGuide(first: Kolam): Guide {
  let kolam = first
  let bins: Int32Array[] = []
  let total = 0, count = 0, closed = 0, reach = 0, hold = 0, last = -1, ox = 0, oz = 0
  let offsets: number[] = []
  let X = new Float32Array(), Z = X, TX = X, TZ = X, done = new Uint16Array(), owner = new Uint8Array(), side = new Float32Array(), close = new Float32Array(), open = new Int32Array(), whole = new Uint8Array()
  let listen: ((x: number, z: number, count: number) => void) | null = null

  const g: Guide = {
    pull: 0,
    use(k) {
      kolam = k
      const build: number[][] = Array.from({ length: W * W }, () => [])
      total = 0; count = 0; closed = 0; hold = 0; last = -1
      offsets = k.strands.map((s) => { const o = total; total += s.length / 4; return o })
      X = new Float32Array(total); Z = new Float32Array(total); TX = new Float32Array(total); TZ = new Float32Array(total)
      done = new Uint16Array(total); owner = new Uint8Array(total); side = new Float32Array(total).fill(9); close = new Float32Array(total).fill(9); open = new Int32Array(k.dots.length); whole = new Uint8Array(k.dots.length)
      reach = k.grid.spacing * 0.34
      k.strands.forEach((s, n) => {
        for (let i = 0; i < s.length / 4; i++) {
          const j = offsets[n] + i
          X[j] = s[i * 4]; Z[j] = s[i * 4 + 1]; TX[j] = s[i * 4 + 2]; TZ[j] = s[i * 4 + 3]
          build[cell(X[j], Z[j])].push(j)
          // every piece of line belongs to the dot it goes round
          let near = 9
          for (let d = 0; d < k.dots.length; d++) { const e = (k.dots[d][0] - X[j]) ** 2 + (k.dots[d][1] - Z[j]) ** 2; if (e < near) { near = e; owner[j] = d } }
          open[owner[j]]++
        }
      })
      for (let d = 0; d < open.length; d++) open[d] = Math.floor(open[d] * 0.95)
      bins = build.map((b) => Int32Array.from(b))
    },
    lean(at, drawing, dt) {
      let best = -1, score = 0, alignBest = 0, d2Best = 0, wx = 0, wz = 0
      if (drawing) {
        const moving = at.run > 0.012
        const ci = Math.floor(at.x / CELL) + W / 2, cj = Math.floor(at.z / CELL) + W / 2, n = Math.ceil(reach / CELL)
        for (let j = Math.max(0, cj - n); j <= Math.min(W - 1, cj + n); j++) for (let i = Math.max(0, ci - n); i <= Math.min(W - 1, ci + n); i++) {
          const b = bins[j * W + i]
          for (let q = 0; q < b.length; q++) {
            const k = b[q], ex = X[k] - at.x, ez = Z[k] - at.z, d2 = ex * ex + ez * ez
            if (d2 > reach * reach) continue
            const align = moving ? Math.abs(at.dx * TX[k] + at.dz * TZ[k]) : 0.8
            // it stays with the line it has been following; the neighbour has to be clearly meant
            const s = (1 - Math.sqrt(d2) / reach) * smooth(align, 0.6, 0.95) * (last >= 0 && Math.abs(k - last) < 26 ? 1.5 : 1)
            if (s > score) { score = s; best = k; alignBest = align; d2Best = d2 }
          }
        }
        // a slow hand is a careful hand; a fast one is only passing through
        const want = best < 0 ? 0 : 0.86 * smooth(alignBest, 0.6, 0.94) * (1 - smooth(Math.sqrt(d2Best) / reach, 0.6, 1)) * (1 - smooth(at.run, 0.45, 1.05))
        hold = damp(hold, want, want > hold ? 8 : 6, dt)
        last = hold > 0.12 ? best : -1
        // sideways only: along the line the hand keeps its own time
        if (best >= 0) { const d = -(X[best] - at.x) * TZ[best] + (Z[best] - at.z) * TX[best]; wx = -TZ[best] * d * hold; wz = TX[best] * d * hold }
        // nothing is ever drawn through a dot
        const keep = kolam.grid.spacing * 0.2, soft = 1 - smooth(at.run, 0.5, 1)
        if (moving) for (const [x, z] of kolam.dots) {
          const ex = at.x + wx - x, ez = at.z + wz - z, d = Math.hypot(ex, ez)
          if (d > keep || d < 1e-5) continue
          // to the side the hand is already passing on
          const side = ex * -at.dz + ez * at.dx >= 0 ? 1 : -1
          wx += -at.dz * side * (keep - d) * 0.7 * soft; wz += at.dx * side * (keep - d) * 0.7 * soft
        }
      } else { hold = 0; last = -1 }
      g.pull = hold
      // Whatever it wants, it gets there no faster than a share of the hand's own speed. This is what keeps a line a line.
      const ex = wx - ox, ez = wz - oz, l = Math.hypot(ex, ez), most = (0.035 + 0.5 * Math.min(at.run, 0.7)) * dt, q = l > most ? most / l : 1
      ox += ex * q; oz += ez * q
      at.x += ox; at.z += oz
    },
    beside: (n, i) => side[at(n, i)],
    loosen(n, i) { const k = at(n, i); if (side[k] < 9) side[k] += 100; close[k] = 9 },
    cover(x, z, fromX = x, fromZ = z, who = 1, thin = false) {
      const l = Math.hypot(x - fromX, z - fromZ), n = Math.max(1, Math.ceil(l / 0.006)), dx = l > 3e-4 ? (x - fromX) / l : 0, dz = l > 3e-4 ? (z - fromZ) / l : 0
      let kind = 0
      for (let s = 1; s <= n; s++) kind = mark(fromX + (x - fromX) * (s / n), fromZ + (z - fromZ) * (s / n), dx, dz, who, thin)
      return kind
    },
    near(x, z, r, f) {
      const ci = Math.floor(x / CELL) + W / 2, cj = Math.floor(z / CELL) + W / 2
      for (let j = Math.max(0, cj - 1); j <= Math.min(W - 1, cj + 1); j++) for (let i = Math.max(0, ci - 1); i <= Math.min(W - 1, ci + 1); i++) for (const k of bins[j * W + i]) {
        if ((X[k] - x) ** 2 + (Z[k] - z) ** 2 > r * r) continue
        let n = offsets.length - 1
        while (offsets[n] > k) n--
        f(n, k - offsets[n])
      }
    },
    accept(strand, from, to) { for (let i = from; i < to; i++) if (!done[offsets[strand] + i]) tick(offsets[strand] + i) },
    covered: () => count / total,
    loops: () => closed,
    onLoop(f) { listen = f },
    away(x, z) {
      const ci = Math.floor(x / CELL) + W / 2, cj = Math.floor(z / CELL) + W / 2
      let near = 81
      for (let j = Math.max(0, cj - 1); j <= Math.min(W - 1, cj + 1); j++) for (let i = Math.max(0, ci - 1); i <= Math.min(W - 1, ci + 1); i++) for (const k of bins[j * W + i]) near = Math.min(near, (X[k] - x) ** 2 + (Z[k] - z) ** 2)
      return Math.sqrt(near)
    },
    gaps(least = 0.012) {
      const out: [number, number, number][] = []
      kolam.strands.forEach((s, n) => {
        const len = s.length / 4, o = offsets[n]
        let from = -1
        for (let i = 0; i <= len; i++) {
          const bare = i < len && !done[o + i]
          if (bare && from < 0) from = i
          if (!bare && from >= 0) { if ((i - from) * STEP > least) out.push([n, from, i]); from = -1 }
        }
      })
      return out
    },
  }
  g.use(first)
  return g

  function at(n: number, i: number) { const len = kolam.strands[n].length / 4; return offsets[n] + (((i % len) + len) % len) }

  function tick(k: number, who = 1) {
    done[k] = who; count++
    const d = owner[k]
    if (--open[d] <= 0 && !whole[d]) { whole[d] = 1; closed++; listen?.(kolam.dots[d][0], kolam.dots[d][1], closed) }
  }

  /** A line that goes the same way and lies close by is this line, drawn by a hand and not by a ruler. One that only
   * crosses it covers no more than its own width. */
  function mark(x: number, z: number, dx: number, dz: number, who: number, thin: boolean) {
    const near = kolam.grid.spacing * 0.17, r = Math.ceil(near / CELL)
    const ci = Math.floor(x / CELL) + W / 2, cj = Math.floor(z / CELL) + W / 2
    let kind = 0
    for (let j = Math.max(0, cj - r); j <= Math.min(W - 1, cj + r); j++) for (let i = Math.max(0, ci - r); i <= Math.min(W - 1, ci + r); i++) {
      const b = bins[j * W + i]
      for (let q = 0; q < b.length; q++) {
        const k = b[q], d2 = (X[k] - x) ** 2 + (Z[k] - z) ** 2
        if (d2 > near * near) continue
        const along = Math.abs(dx * TX[k] + dz * TZ[k])
        if (d2 > 0.0055 ** 2 && along < 0.72) continue
        // somebody else's line, or an earlier one, already goes round here: this second one beside it is one too many
        if (!done[k]) tick(k, who)
        if (d2 <= 0.0055 ** 2) {
          kind = Math.max(kind, along > 0.72 ? 2 : 1)
          const beside = (z - Z[k]) * TX[k] - (x - X[k]) * TZ[k]
          if (along > 0.72 && !thin && d2 < close[k]) { close[k] = d2; side[k] = beside }
          else if (side[k] >= 9) side[k] = 100 + beside
        }
        else if (done[k] === who) kind = Math.max(kind, 1)
      }
    }
    return kind
  }

  function cell(x: number, z: number) {
    const i = clamp(Math.floor(x / CELL) + W / 2, 0, W - 1), j = clamp(Math.floor(z / CELL) + W / 2, 0, W - 1)
    return j * W + i
  }
}
