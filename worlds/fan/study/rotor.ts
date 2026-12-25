import { Rotor } from '../rotor.ts'
for (const key of [1, 2, 3]) {
  const r = new Rotor(); r.key = key
  let t = 0; const line: string[] = []; let peak = 0, at = 0
  for (; t < 9; t += 128 / 48000) { r.step(128 / 48000); if (Math.abs(r.shake) > peak) { peak = Math.abs(r.shake); at = r.speed }; if (Math.floor(t * 2) !== Math.floor((t - 128 / 48000) * 2)) line.push(r.speed.toFixed(1)) }
  console.log('key', key, 'up:', line.join(' '), 'shake peak', peak.toFixed(4), 'at', at.toFixed(1), 'steady', Math.abs(r.shake).toFixed(4))
  r.key = 0; t = 0; const down: string[] = []; let last = 0
  let turns: number[] = []
  for (; t < 40; t += 128 / 48000) { r.step(128 / 48000); if (Math.abs(r.speed) > 0) last = t; if (Math.floor(t) !== Math.floor(t - 128 / 48000)) down.push(r.speed.toFixed(2)); if (t > last - 5) turns.push(r.turn) }
  console.log('   down:', down.join(' '), 'stops after', last.toFixed(1), 'rest at', (r.turn % 1).toFixed(3))
}
