// bun worlds/tadka/sim.test.ts: plays the physics without a picture and prints what a cook would notice.
import { Vector3 } from 'three/webgpu'
import { bodies, events, inPan, spawn, stepFood, totals } from './food'
import { fill, oil, stepOil, volumeAt } from './oil'
import { pan } from './dims'

fill(volumeAt(0.052))
const g = new Vector3(0, -9.81, 0)
const dt = 1 / 60
let pops = 0
const when: number[] = []
const early = process.argv[2] !== 'late'
oil.t = Number(process.argv[3] ?? 125)
const seconds = Number(process.argv[4] ?? 18)
const cpu = { food: 0, oil: 0 }
for (let f = 0; f < 60 * seconds; f++) {
  const t = f * dt
  if (f === (early ? 0 : 6) * 60) for (let i = 0; i < 45; i++) spawn('rai', new Vector3(0.01 + (Math.random() - 0.5) * 0.02, 0.13 + Math.random() * 0.03, (Math.random() - 0.5) * 0.02), new Vector3(0, -0.2, 0), t)
  if (f === 13 * 60) for (let i = 0; i < 6; i++) spawn('patta', new Vector3((Math.random() - 0.5) * 0.04, 0.12, (Math.random() - 0.5) * 0.04), new Vector3(), t)
  let a = process.cpuUsage().user
  stepFood(dt, t)
  let b = process.cpuUsage().user
  cpu.food += b - a
  stepOil(dt, t, g, 1)
  cpu.oil += process.cpuUsage().user - b
  for (const e of events) if (e.what === 'pop') { pops++; when.push(+t.toFixed(1)) }
  if (pops > Number(process.argv[5] ?? 1e9)) break
  if (f % 120 === 0) console.log(t.toFixed(0).padStart(3), 'oil', oil.t.toFixed(0), 'pops', pops, 'in pan', inPan(), 'bubbles', totals.bubbles, 'cool', oil.cooling.toFixed(1), 'vol', (oil.volume * 1e6).toFixed(1))
}
console.log('popped at', when.join(' '))
const seeds = bodies.filter((b) => b.alive && b.kind === 'rai')
console.log('seed heights over pan bottom, mm', seeds.slice(0, 12).map((b) => ((b.c.y - pan.pos.y) * 1000).toFixed(1)).join(' '), 'nan', seeds.some((b) => b.c.y !== b.c.y))
console.log('cpu ms per frame: food', (cpu.food / 1000 / (60 * seconds)).toFixed(2), 'oil', (cpu.oil / 1000 / (60 * seconds)).toFixed(2))
