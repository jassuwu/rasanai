// Hands that are not yours: whoever else is here, and the house, which lays the dots and closes what was left open.
import type { Flour } from './flour'
import type { Grains } from './grains'
import type { Guide } from './guide'
import type { Kolam } from './pulli'
import { lay, layDot, type Stroke } from './strokes'

interface Line { name: string; who: number; n: number; p: Stroke; kinds: number[]; done: number; owed: number; pace: number }

export interface Hands {
  /** a few more points of somebody's line; `n` says on which of today's kolams */
  hear(name: string, n: number, points: Stroke, offset: number): void
  /** the house draws this, after whatever it is drawing already */
  house(p: Stroke, pace?: number): void
  /** the house lays today's dots, one pinch at a time */
  dots(k: Kolam, day: number): void
  readonly busy: boolean
  /** what others have drawn on this kolam while one watched, and what the guide said of every point of it */
  each(n: number, f: (p: Stroke, kinds: number[]) => void): void
  update(dt: number, hour: number, n: number): void
  clear(): void
}

export function makeHands(flour: Flour, grains: Grains, cover: Guide['cover']): Hands {
  const theirs = new Map<string, Line>()
  let queue: Line[] = [], grid: { k: Kolam; day: number; at: number; owed: number } | null = null, made = 0
  const fall = (x: number, z: number, n: number) => { for (let i = 0; i < n; i++) grains.add(x + (Math.random() - 0.5) * 0.003, 0.02 + Math.random() * 0.018, z + (Math.random() - 0.5) * 0.003, 0, -0.1, 0, 0.0002 + Math.random() * 0.0002, 0.1) }
  let now: Line | null = null
  const land = (x: number, z: number, fromX: number, fromZ: number) => { now!.kinds.push(cover(x, z, fromX, fromZ, now!.who)); fall(x, z, now!.pace > 250 ? 3 : 9) }
  const draw = (l: Line, dt: number, hour: number) => {
    const behind = (l.p.length - l.done) / 3
    if (behind < 1) return
    l.owed += dt * (l.pace > 0 ? l.pace : 24 + behind * 5)
    const n = Math.min(behind, Math.floor(l.owed))
    if (n < 1) return
    l.owed -= n
    const to = l.done + n * 3
    now = l
    lay(flour, l.p, hour, l.name + l.done, l.done, land, 3.2, to)
    l.done = to
  }
  return {
    hear(name, n, points, offset) {
      let l = theirs.get(name)
      if (!l) { if (theirs.size > 60) theirs.delete(theirs.keys().next().value!); l = { name, who: 100 + made++, n, p: [], kinds: [], done: 0, owed: 0, pace: 0 }; theirs.set(name, l) }
      if (offset === l.p.length) l.p.push(...points)
    },
    house(p, pace = 85) { queue.push({ name: 'house' + made, who: 100 + made++, n: 0, p, kinds: [], done: 0, owed: 0, pace }) },
    dots(k, day) { grid = { k, day, at: 0, owed: 0 } },
    each(n, f) { for (const l of theirs.values()) if (l.n === n && l.kinds.length) f(l.p.slice(0, l.kinds.length * 3), l.kinds) },
    get busy() { return queue.length > 0 || grid !== null },
    update(dt, hour, n) {
      for (const l of theirs.values()) if (l.n === n) draw(l, dt, hour)
      if (grid) {
        grid.owed += dt * (grid.k.dots.length / 5)
        while (grid && grid.owed >= 1) {
          grid.owed--
          const [x, z] = grid.k.dots[grid.at]
          layDot(flour, grid.k, grid.day, grid.at); fall(x, z, 40)
          if (++grid.at >= grid.k.dots.length) grid = null
        }
      } else for (let left = 6; left > 0 && queue.length; left--) { draw(queue[0], dt, hour); if (queue[0].done < queue[0].p.length) break; queue.shift() }
    },
    clear() { queue = []; grid = null; for (const [k, l] of theirs) if (l.done > 0) theirs.delete(k) },
  }
}
