import { CAR } from './car.ts'

/**
 * Where strangers stand. Corners first, then the back wall, then the middle, and nobody next to anybody if it can be
 * helped. Everyone moves as little as will do.
 */
export type Spot = readonly [x: number, z: number]
const back = CAR.d - 0.31
const front = 0.47
const side = CAR.w / 2 - 0.29

const LAYOUTS: readonly Spot[][] = [
  [],
  [[side, back]],
  [[-side, back], [side, back]],
  [[-side, back], [side, back], [side - 0.02, front]],
  [[-side, back], [side, back], [-side, front], [side, front]],
  [[-side, back], [side, back], [-side, front], [side, front], [0.12, back - 0.02]],
  [[-side, back], [side, back], [-side, front], [side, front], [0.12, back + 0.03], [-0.33, 0.93]],
  [[-side, back], [side, back], [-side - 0.01, front - 0.05], [side + 0.01, front - 0.05], [0.06, back + 0.03], [-0.37, 0.93], [0.37, 0.93]],
  [[-side, back + 0.03], [side, back + 0.03], [-side - 0.02, front - 0.06], [side + 0.02, front - 0.06], [0.06, back + 0.05], [-0.38, 0.92], [0.38, 0.92], [0, front - 0.08]],
]
export const CAPACITY = LAYOUTS.length - 1
/** Moving at all costs something: a polite person would rather not. */
const FUSS = 0.5

/** `real` people like the back, where they can see everybody: so does everyone, but only they are looking. */
export interface Stander { id: string; p: Spot | null; real?: boolean }

/** `p` null means coming in through the doors. Returns a spot for each, in the same order. */
export function places(who: readonly Stander[]): Spot[] {
  const n = Math.min(who.length, CAPACITY)
  // the sixth stands on the side that somebody real is not looking across
  const eye = who.find((w) => w.real && w.p)?.p
  const left = n === 6 && !!eye && eye[0] < -0.3
  const spots = left ? LAYOUTS[n].map(([x, z]): Spot => [-x, z]) : LAYOUTS[n]
  const cost = who.slice(0, n).map((w) => spots.map(([x, z]) => {
    const view = w.real ? (z < 0.7 ? 1.6 : z < 1.2 ? 0.5 : Math.abs(x) * 0.3) : 0
    if (!w.p) return Math.hypot(x, z + 0.4) + view
    const d = Math.hypot(x - w.p[0], z - w.p[1])
    return (d < 0.2 ? d * 0.3 : d + FUSS) + view
  }))
  let best = Infinity
  const pick: number[] = new Array(n)
  let found: number[] = []
  const used = new Array(n).fill(false)
  const seek = (i: number, sum: number) => {
    if (sum >= best) return
    if (i === n) { best = sum; found = pick.slice(); return }
    for (let s = 0; s < n; s++) {
      if (used[s]) continue
      used[s] = true
      pick[i] = s
      seek(i + 1, sum + cost[i][s])
      used[s] = false
    }
  }
  seek(0, 0)
  return found.map((s) => spots[s])
}
