import { random } from '@core/feel'

export interface Turn {
  name: string
  /** Seconds it needs to itself, from its first sign to its last. */
  takes: number
  /** Whether it makes sense now. */
  can(): boolean
  go(): void
}

/**
 * The rain has a life of its own. One thing happens, there is time to look at it, and then another: never two at once,
 * and never the same one twice running. Told once in a chosen order, and after that however it falls.
 */
export function turns(all: Turn[], gap = 7) {
  const r = random(((Math.random() * 1e9) | 0) + 1)
  let told = 0, last = '', next = Infinity, bag: Turn[] = []
  return {
    get last() { return last },
    /** The first one, this many seconds from now. */
    start(time: number, after: number) { next = time + after },
    /** For tests, and for whatever has to happen now. */
    now(name: string, time: number) { const t = all.find((x) => x.name === name)!; last = name; next = time + t.takes + gap; t.go() },
    hold(time: number, seconds: number) { next = Math.max(next, time + seconds) },
    update(time: number) {
      if (time < next) return
      if (told >= all.length && !bag.length) bag = all.filter((t) => t.name !== last).sort(() => r() - 0.5)
      const pick = told < all.length ? all[told++] : bag.shift()!
      if (!pick.can()) { next = time + 0.5; return }
      last = pick.name
      next = time + pick.takes + gap * r.range(0.8, 1.3)
      pick.go()
    },
  }
}
