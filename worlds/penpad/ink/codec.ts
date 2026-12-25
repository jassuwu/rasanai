// A stroke as a short string: twentieths of a millimetre, second differences, six bits a letter. About four letters a point.
import { H, W } from './size'

const ABC = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_'
const BACK = new Int16Array(128).fill(-1)
for (let i = 0; i < 64; i++) BACK[ABC.charCodeAt(i)] = i
export const GRID = 20
const TICK = 0.004
export const MOST_POINTS = 1600
/** No line is longer than thirty metres. */
export const MOST_MM = 30_000

const put = (v: number) => {
  let n = v < 0 ? -v * 2 - 1 : v * 2
  let s = ''
  do { s += ABC[(n & 31) | (n > 31 ? 32 : 0)]; n >>>= 5 } while (n > 0)
  return s
}

/** x, y in mm, t in seconds from the start, p 0..1 or -1 when the device cannot tell. */
export interface Points { x: number[]; y: number[]; t: number[]; p: number[] }
export const points = (): Points => ({ x: [], y: [], t: [], p: [] })

/** Keeps a point only when leaving it out would show. Feed it every sample; `rest` comes out in batches. */
export function thinner(emit: (x: number, y: number, t: number, p: number) => void) {
  let n = 0
  let ax = 0, ay = 0, at = 0
  let bx = 0, by = 0, bt = 0, bp = -1, held = false
  let vx = 0, vy = 0
  return {
    add(x: number, y: number, t: number, p = -1) {
      if (!n++) { ax = x; ay = y; at = t; emit(x, y, t, p); return }
      if (held) {
        const dx = x - ax, dy = y - ay, len = Math.hypot(dx, dy)
        const off = len < 1e-3 ? Math.hypot(bx - ax, by - ay) : Math.abs((bx - ax) * dy - (by - ay) * dx) / len
        const cos = (vx * (x - bx) + vy * (y - by)) / ((Math.hypot(vx, vy) * Math.hypot(x - bx, y - by)) || 1)
        if (off > 0.07 || len > 9 || t - at > 0.11 || cos < 0.4) {
          emit(bx, by, bt, bp)
          ax = bx; ay = by; at = bt
        }
      }
      vx = x - ax; vy = y - ay
      bx = x; by = y; bt = t; bp = p; held = true
    },
    end() { if (held) emit(bx, by, bt, bp); held = false },
  }
}

/** Second differences carry on between batches, so a stroke may be sent in pieces and joined with `+`. */
export function encoder(pressure: boolean) {
  let x = 0, y = 0, t = 0, dx = 0, dy = 0, dt = 0
  return (px: number, py: number, pt: number, pp: number) => {
    const nx = Math.round(px * GRID), ny = Math.round(py * GRID), nt = Math.round(pt / TICK)
    const ex = nx - x, ey = ny - y, et = nt - t
    const s = put(ex - dx) + put(ey - dy) + put(et - dt) + (pressure ? ABC[Math.max(0, Math.min(63, Math.round(pp * 63)))] : '')
    x = nx; y = ny; t = nt; dx = ex; dy = ey; dt = et
    return s
  }
}

/** Reads letters as they come. Anything malformed ends the stroke quietly: it comes from strangers. */
export function decoder(pressure: boolean, emit: (x: number, y: number, t: number, p: number) => void) {
  let x = 0, y = 0, t = 0, dx = 0, dy = 0, dt = 0, n = 0, bad = false
  let lx = 0, ly = 0, gone = 0
  return (s: string) => {
    let i = 0
    const get = () => {
      let v = 0, shift = 0
      for (;;) {
        const c = i < s.length ? BACK[s.charCodeAt(i++) & 127] : -1
        if (c < 0 || shift > 20) { bad = true; return 0 }
        v |= (c & 31) << shift
        shift += 5
        if (!(c & 32)) break
      }
      return v & 1 ? -((v + 1) >> 1) : v >> 1
    }
    while (i < s.length && !bad && n < MOST_POINTS) {
      dx += get(); dy += get(); dt += get()
      const p = pressure ? Math.max(0, BACK[s.charCodeAt(i++) & 127] ?? 0) / 63 : -1
      if (bad) return
      x += dx; y += dy; t += Math.max(0, dt)
      const cx = Math.max(-3, Math.min(W + 3, x / GRID)), cy = Math.max(-3, Math.min(H + 3, y / GRID))
      if (n++ && (gone += Math.hypot(cx - lx, cy - ly)) > MOST_MM) { bad = true; return }
      lx = cx; ly = cy
      emit(cx, cy, t * TICK, p)
    }
  }
}
