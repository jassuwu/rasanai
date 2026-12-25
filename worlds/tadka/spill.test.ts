// bun worlds/tadka/spill.test.ts: swirls of different haste, then a pour. A swirl keeps the oil in the pan, and a pour puts it in the pot.
import { dims, food, hands, oil, p, press, score, see, step, stroke, THREE } from './stand'
const { pan, POT } = dims, { bodies, spawn } = food, V = THREE.Vector3
const ml = () => (oil.volume * 1e6).toFixed(1), rest = 0.35
oil.t = 180; step(1)
for (let i = 0; i < 40; i++) spawn('rai', new V((Math.random() - 0.5) * 0.04, 0.1, (Math.random() - 0.5) * 0.04), new V(), 1)
for (let i = 0; i < 2; i++) spawn('mirch', new V((Math.random() - 0.5) * 0.04, 0.1, (Math.random() - 0.5) * 0.04), new V(), 1)
step(0.6)
for (const [name, wide, beat] of [['gentle', 0.03, 0.16], ['quick', 0.06, 0.12], ['wild', 0.12, 0.1]] as const) {
  oil.t = 180; stroke(0.3, 0, 0.3); step(4)
  const e = see(-0.1, 0.095, 0.11)
  stroke(e.x, e.y, 0.4); press(true); step(rest)
  const was = oil.volume; let far = 0
  for (let i = 0; i < 9; i++) stroke(e.x + Math.cos(i * 0.9) * wide, e.y + Math.sin(i * 0.9) * wide * 1.6, beat, () => { far = Math.max(far, Math.hypot(pan.pos.x, pan.pos.z), hands.lifted) })
  press(false); step(1)
  console.log('swirl', name.padEnd(7), 'lost', ((was - oil.volume) * 1e6).toFixed(1), 'of', (was * 1e6).toFixed(1), 'ml. the pan went', (far * 100).toFixed(1), 'cm. loose', bodies.filter((b) => b.alive && !b.inPot && !b.inPan).length)
}
const { fill, volumeAt } = await import('./oil')
for (const sec of [0.35, 0.7, 1.4]) {
  fill(volumeAt(0.053)); oil.t = 180; score.spill = score.inPot = 0; step(0.5)
  stroke(0.3, 0, 0.3); step(5)
  const g = see(-0.1, 0.095, 0.11), q = see(POT.x, POT.y + 0.088, POT.z)
  stroke(Math.max(-0.9, g.x), Math.max(-0.9, g.y), 0.4); step(0.1); press(true); step(0.2)
  stroke(Math.max(-0.78, q.x), Math.min(0.78, q.y), sec); step(2.2); press(false); step(1)
  console.log(`pour in ${sec} s: over the pot`, (score.inPot * 1e6).toFixed(1), 'beside it', ((score.spill - score.inPot) * 1e6).toFixed(1), 'left', ml(), 'food in the pot', bodies.filter((b) => b.alive && b.inPot).length, 'loose', bodies.filter((b) => b.alive && !b.inPot && !b.inPan).length)
}
void p
process.exit(0)
