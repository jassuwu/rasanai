// bun worlds/tadka/hands.test.ts: the whole evening without a picture, one plain stroke at a time. Pick, drop, grip, pour, lid.
import { camera, dims, food, hands, lid, moans, oil, p, press, score, see, step, stroke, things, THREE } from './stand'

const { bodies, inPan } = food, { bowl, pan, POT, R, PAN_REST } = dims
oil.t = Number(process.argv[2] ?? 60)
const V = THREE.Vector3
const f = (x: any) => x.toArray().map((k: number) => k.toFixed(3)).join(' ')
const tip = new V()
const say = (n: string) => { hands.right.tip('index', tip); console.log(n.padEnd(9), 'tip', f(tip), '| in the picture', f(tip.clone().project(camera)), '| holding', hands.carrying, bodies.filter((b) => b.alive).length, 'in pan', inPan()) }
/** The pan and the pot in the picture, which is the whole point of the walk between them. */
const left = (n: string) => {
  const c = pan.pos.clone().setY(pan.pos.y + 0.03).project(camera), q = see(POT.x, POT.y + 0.088, POT.z)
  console.log(n.padEnd(9), 'pan', f(pan.pos), '| pan seen at', c.x.toFixed(2), c.y.toFixed(2), 'pot at', q.x.toFixed(2), q.y.toFixed(2), '| tilt', hands.tilt.toFixed(2), 'oil ml', (oil.volume * 1e6).toFixed(1), 'over the pot', (score.inPot * 1e6).toFixed(1), '| attention', JSON.stringify(hands.attention, (_, v) => (typeof v === 'number' ? +v.toFixed(2) : v)))
}
const to = (x: number, y: number, z: number, sec = 0.4) => { const q = see(x, y, z); stroke(Math.max(-0.97, Math.min(0.97, q.x)), Math.max(-0.97, Math.min(0.97, q.y)), sec) }

step(1.5); say('start'); left('start')
const rai = things.sources.find((s) => s.take === 'rai')!
to(rai.at.x, rai.at.y, rai.at.z); step(0.2); say('hover')
press(true); step(0.8); say('dip')
to(0.02, 0.09, 0, 0.6); step(0.1); say('carry')
press(false); step(0.7); say('dropped')
console.log('seeds, mm from the pan centre and over the iron:', bodies.filter((b) => b.alive && b.inPan).slice(0, 10).map((b) => [(b.c.x - pan.pos.x) * 1000, (b.c.z - pan.pos.z) * 1000, (b.c.y - pan.pos.y - bowl(Math.min(R, Math.hypot(b.c.x - pan.pos.x, b.c.z - pan.pos.z)))) * 1000].map((k) => k.toFixed(0)).join('/')).join(' '))
// The part of the handle that can be seen.
const e = see(dims.TALL ? -0.05 : -0.1, 0.095, dims.TALL ? 0.2 : 0.11)
stroke(Math.max(-0.9, e.x), Math.max(-0.9, e.y), 0.5); step(0.2); left('near'); press(true); step(0.35); left('gripped')
let worst = 0
const seen = () => { const c = pan.pos.clone().setY(pan.pos.y + 0.03).project(camera); worst = Math.max(worst, Math.abs(c.x), Math.abs(c.y)) }
const from = p.at.clone(), pot = see(POT.x, POT.y + 0.088, POT.z)
const pull = (k: number, sec: number) => stroke(from.x + (Math.max(-0.78, pot.x) - from.x) * k, from.y + (pot.y - from.y) * k, sec, seen)
pull(0.35, 0.35); left('lifting'); pull(0.6, 0.35); left('carried'); pull(0.85, 0.35); left('leaning')
pull(1, 0.3); left('tip'); step(1, seen); left('pouring'); step(1.2, seen); left('poured')
console.log('furthest the middle of the pan came from the middle of the picture', worst.toFixed(2))
press(false); step(1.6); left('home'); say('home')
console.log('food in pot', bodies.filter((b) => b.alive && b.inPot).length, 'on the loose', bodies.filter((b) => b.alive && !b.inPot && !b.inPan).length, 'pan home', pan.pos.distanceTo(PAN_REST).toFixed(4))
to(lid.position.x, lid.position.y, lid.position.z, 0.4); step(0.2); say('at lid'); press(true); step(0.2); to(POT.x, 0.19, POT.z, 0.9); press(false); step(1)
console.log('lid', f(lid.position), 'on', hands.lidOn)
console.log('out of range', moans.n)
process.exit(0)
