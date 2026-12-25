// bun worlds/tadka/pops.test.ts [degrees]: how the mustard goes, from the first seed to the last, and where it lands.
import { Vector3 } from 'three/webgpu'
import { bodies, events, spawn, stepFood } from './food'
import { fill, oil, stepOil, volumeAt } from './oil'
import { DEPTH, pan, R } from './dims'

const start = Number(process.argv[2] ?? 185), g = new Vector3(0, -9.81, 0), dt = 1 / 60
for (let round = 0; round < 4; round++) {
  for (const b of bodies) { b.alive = false; b.c.set(0, -9, 0) }
  fill(volumeAt(0.052)); oil.t = start
  const at: number[] = [], power: number[] = []
  const high = new Map<object, number>()
  for (let f = 0; f < 60 * 34; f++) {
    if (f === 0) for (let i = 0; i < 45; i++) spawn('rai', new Vector3((Math.random() - 0.5) * 0.03, 0.12 + Math.random() * 0.03, (Math.random() - 0.5) * 0.03), new Vector3(0, -0.2, 0), 0)
    stepFood(dt, f * dt); stepOil(dt, f * dt, g, 0.8)
    for (const e of events) if (e.what === 'pop') { at.push(f * dt); power.push(e.power) }
    for (const b of bodies) if (b.alive && b.popped) high.set(b, Math.max(high.get(b) ?? -1, b.c.y - pan.pos.y))
  }
  at.sort((a, b) => a - b)
  const q = (k: number) => at[Math.floor((at.length - 1) * k)] ?? 0
  const rim = [...high.values()].filter((y) => y > DEPTH).length, out = bodies.filter((b) => b.alive && b.popped && Math.hypot(b.c.x, b.c.z) > R).length
  const together = Math.max(...at.map((t) => at.filter((k) => k >= t && k < t + 0.1).length))
  console.log(`${start} deg: ${at.length} of 45 popped. first ${q(0).toFixed(1)}s, 10% ${q(0.1).toFixed(1)}, half ${q(0.5).toFixed(1)}, 90% ${q(0.9).toFixed(1)}. main burst ${(q(0.9) - q(0.1)).toFixed(1)}s. most in a tenth of a second ${together}. above the rim ${rim}, landed outside ${out}`)
}
