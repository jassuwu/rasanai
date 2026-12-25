import { random } from '@core/feel'
import type { Drops } from './drops'
import { U } from './mood'
import { lamps, P } from './place'

/** Everything that lets water go besides the awning: ledges, sills, signs, the bracket of the lamp, two broken downpipes. */
export function runoff(spray: Drops) {
  const r = random('runoff')
  const from: { x: number; y: number; z: number; every: number; next: number; size: number }[] = []
  const line = (x0: number, x1: number, y: number, z: number, n: number, every: number, size = 0.0021) => { for (let i = 0; i < n; i++) from.push({ x: r.range(x0, x1), y, z: z + r.range(-0.015, 0.015), every: every * r.range(0.5, 1.7), next: r() * every, size: size * r.range(0.8, 1.25) }) }
  line(-10, P.laneL, 3.28, P.farZ + 0.1, 12, 0.5); line(P.laneR, 6.3, 3.28, P.farZ + 0.1, 12, 0.5)
  line(-9.4, -6, 2.82, P.farZ + 0.09, 8, 0.4)
  line(P.laneL + 0.2, P.laneL + 0.95, 2.36, -9.62, 5, 0.42)
  line(1.65, 4.55, 2.62, P.farZ + 0.12, 9, 0.42)
  // under the lamp, where every one of them lights up on its way down
  const l = lamps[0].at
  line(l.x - 0.16, l.x + 0.16, l.y - 0.33, l.z, 5, 0.22, 0.0026)
  line(P.laneL, P.laneR, 5.95, P.farZ + 0.35, 5, 0.7)
  const pipes = [{ x: -4.08, y: 0.19, z: P.farZ + 0.26 }, { x: 6.2, y: 0.19, z: P.farZ + 0.26 }, { x: 6.5, y: 0.19, z: P.farZ + 0.36 }]
  let owed = 0
  return {
    update(dt: number) {
      const wet = U.wet.value as number, rain = U.rain.value as number, runs = Math.max(0, wet - 0.25) * (0.25 + rain)
      if (runs <= 0) return
      for (const p of from) {
        p.next -= dt * runs * 1.1
        if (p.next > 0) continue
        p.next = p.every * (0.7 + Math.random() * 0.6)
        spray.add(p.x, p.y, p.z, 0, 0, 0, p.size, 1.4, 1)
      }
      owed += dt * 130 * Math.max(0, (U.pool.value as number) - 0.2) * rain
      while (owed >= 1) {
        owed--
        const p = pipes[(Math.random() * pipes.length) | 0], s = 0.5 + Math.random() * 0.7
        spray.add(p.x + (Math.random() - 0.5) * 0.05, p.y + (Math.random() - 0.5) * 0.04, p.z, (Math.random() - 0.5) * 0.5, 0.1 + Math.random() * 0.8, s, 0.0016 + Math.random() * 0.002, 0.7, 1)
      }
    },
  }
}
