import { clamp, lerp, smooth } from '@core/feel'

/** u to the right, v up, metres on the cushion; each stroke has its own seconds. */
export type Line = { pts: [number, number][]; seconds: number; nail?: boolean }
type P2 = [number, number]

/** A leaf as velvet draws it by itself: every stroke starts at the rib, so one half lies away from the light and the other half into it. */
const rib = (k: number): P2 => [0.075 - 0.1 * k - 0.06 * Math.sin(k * Math.PI), -0.2 + 0.43 * k]
export const RIB: Line = { pts: Array.from({ length: 9 }, (_, i) => rib(i / 8)), seconds: 1.4 }
/** One vein, k along the rib from 0 to 1, to the right (1) or the left (-1). */
export function vein(k: number, side: 1 | -1, wide = 0.17): Line {
  const [x, y] = rib(k), [x1, y1] = rib(k + 0.01), up = Math.atan2(y1 - y, x1 - x)
  const long = wide * Math.pow(Math.sin(Math.PI * (0.13 + 0.82 * k)), 0.7), pts: P2[] = [[x + side * 0.007, y]]
  let a = up - side * (side > 0 ? 1.2 - 0.5 * k : 1.5 - 0.35 * k)
  for (let i = 0, px = pts[0][0], py = y; i < 6; i++) { px += (Math.cos(a) * long) / 6; py += (Math.sin(a) * long) / 6; a += side * (side > 0 ? 0.08 : 0.02); pts.push([px, py]) }
  return { pts, seconds: 0.25 + long * 4.4 }
}
export const COUNT = 18
/** From the tip down to you, so the hand never covers what it has done. */
export const VEINS: Line[] = Array.from({ length: COUNT }, (_, i) => [vein(0.05 + (i / COUNT) * 0.93, 1), vein(0.05 + (i / COUNT) * 0.93, -1)]).reverse().flat()
export const LEAF: Line[] = [RIB, ...VEINS]
/** Where it lies on the seat, and how large. */
export const LIES = [0.505, 0.33, 1.22] as const

/** A hand left alone with velvet starts to draw. Says where it is on the far cushion and whether it is down. */
export function doodle() {
  const [s0, t0, size] = LIES, GLIDE = 0.3
  const at = { s: 0.75, t: 0.2, down: false, done: false }
  let line = 0, time = -1.3, fromS = at.s, fromT = at.t
  return {
    at,
    step(dt: number) {
      if (at.done) return at
      const { pts, seconds } = LEAF[line], long = seconds * 0.8
      time += dt
      if (time >= long) { line++; time = -GLIDE; fromS = at.s; fromT = at.t; at.down = false; at.done = line === LEAF.length; return at }
      const k = clamp(time / long), x = lerp(k, smooth(k), 0.7) * (pts.length - 1), i = Math.min(pts.length - 2, Math.floor(x)), f = x - i
      const s = s0 - lerp(pts[i][1], pts[i + 1][1], f) * size, t = t0 + lerp(pts[i][0], pts[i + 1][0], f) * size
      at.down = time >= 0
      const go = at.down ? 1 : smooth(time, line ? -GLIDE : -1.3, -0.02)
      at.s = lerp(fromS, s, go); at.t = lerp(fromT, t, go)
      return at
    },
  }
}
