// bun worlds/tadka/lid.test.ts: the lid from the wall onto the pot and off again, one plain stroke each, by mouse and by thumb, quick and slow.
import { hands, lid, p, press, see, step, stroke, TALL } from './stand'
const f = (v: any) => v.toArray().map((k: number) => k.toFixed(2)).join(',')
let on = 0, off = 0, n = 0, m = 0; const bad: string[] = []
const rnd = (() => { let k = 11; return () => (k = (k * 16807) % 2147483647) / 2147483647 })()
step(1.6)
for (const type of ['mouse', 'touch']) for (const sec of (process.argv[2] ?? "0.12,0.35,0.9").split(",").map(Number)) for (const pause of [0, 0.2, 0.8]) for (const from of [[0, 0], [0.8, -0.6], [-0.9, -0.8], [0.2, 0.9]]) {
  p.type = type; p.raw.set(from[0], from[1]); step(1.2)
  // Off the wall and onto the pot, where the pot is when the finger sets off.
  let q = see(lid.position.x + (rnd() - 0.5) * 0.1, lid.position.y + 0.02 + (rnd() - 0.5) * 0.08, lid.position.z); const g = q.clone(); if (type === 'mouse') stroke(q.x, q.y, sec); else p.raw.copy(q), step(1 / 60); press(true); step(pause || 1 / 60)
  q = see(-0.285, 0.15, -0.075); stroke(q.x, q.y, sec); const at = lid.position.clone(); press(false); step(1.4)
  n++; if (hands.lidOn) on++; else bad.push(`ON  ${type} ${sec} ${pause} from ${from}: pressed ${f(g)} dropped ${f(q)} lid then ${f(at)} now ${f(lid.position)}`)
  if (!hands.lidOn) continue
  // And off again, to the right.
  q = see(-0.285, 0.16, -0.075); if (type === 'mouse') stroke(q.x, q.y, sec); else p.raw.copy(q), step(1 / 60); press(true); step(pause || 1 / 60)
  q = see(-0.05, 0.05, -0.2); stroke(q.x, q.y, sec); press(false); step(1.4)
  m++; if (!hands.lidOn) off++; else bad.push(`OFF ${type} ${sec} ${pause} from ${from}: dropped ${f(q)}`)
}
console.log(TALL ? 'tall' : 'wide', `on ${on} of ${n}, off ${off} of ${m}`); for (const b of bad.slice(0, 24)) console.log('  ', b)
process.exit(on === n && off === m ? 0 : 1)
