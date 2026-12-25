// bun worlds/tadka/reach.test.ts: one plain stroke of the mouse to every bowl, from everywhere, by a fast hand and a slow one.
// The aim is taken once, from the picture as it stands before the stroke, and never corrected.
import { camera, food, hands, look, moans, oil, p, press, see, st, step, stroke, things, THREE, did } from './stand'

const V = THREE.Vector3
const bowls = things.sources.filter((s) => s.take)
const f = (k: number) => k.toFixed(2)
const tip = new V()
const rnd = (() => { let n = 7; return () => (n = (n * 16807) % 2147483647) / 2147483647 })()
step(1.5)
for (const s of bowls) { const q = see(s.at.x, s.at.y, s.at.z); console.log(String(s.take).padEnd(9), 'in the opening picture at', f(q.x), f(q.y)) }
for (const [n, x, y, z] of [['pan', 0, 0.09, 0], ['pot rim', -0.19, 0.132, -0.075], ['can', 0.112, 0.06, -0.152], ['knob', 0.035, 0.012, 0.137], ['lighter', things.lighterAt.x, things.lighterAt.y, things.lighterAt.z], ['lid', -0.128, 0.09, -0.29], ['strap', -0.1, 0.095, 0.11]] as const) { const q = see(x, y, z); console.log(n.padEnd(9), f(q.x), f(q.y)) }
hands.right.tip('index', tip).project(camera); console.log('resting hand', f(tip.x), f(tip.y))

let tried = 0, hit = 0, dipped = 0, dips = 0, lost = 0, worst = 0
const misses: string[] = []
const part = process.argv[2] ?? 'all', does = (n: string) => part === 'all' || part === n
let where = ''
const outside: Record<string, number> = {}
const watch = () => { hands.right.tip('index', tip).project(camera); const o = Math.max(Math.abs(tip.x), Math.abs(tip.y)); if (o > 1) { lost++; outside[where] = (outside[where] ?? 0) + 1; worst = Math.max(worst, o) } }
function go(from: string, s: (typeof bowls)[number], sec: number, click: boolean, wobble = 0) {
  // Somebody aims at the middle of the bowl, or a little off it.
  const q = see(s.at.x, s.at.y, s.at.z)
  tried++; where = from + ' -> ' + s.take
  stroke(q.x + (rnd() - 0.5) * wobble, q.y + (rnd() - 0.5) * wobble, sec, watch)
  if (!click) {
    step(0.3, watch)
    const d = hands.right.tip('index', new V()), off = Math.hypot(d.x - s.at.x, d.z - s.at.z)
    if (hands.over === s.take && off < s.radius) hit++; else misses.push(`${from} -> ${s.take} in ${sec}s: over ${hands.over}, ${(off * 1000).toFixed(0)} mm off`)
  } else {
    // Pressed the moment the mouse arrives, without waiting for the hand.
    dips++; did.dipped = null; did.lighter = did.knob = did.flinched = 0
    const lidAt = things.lid.position.clone(), canAt = things.can.position.clone()
    press(true); const o = hands.over; step(0.45, watch); const slow = hands.right.tip('index', new V()).distanceTo(s.at); press(false); step(0.1, watch)
    if (did.dipped === s.take) { hit++; dipped++ } else misses.push(`${from} -> ${s.take} in ${sec}s pressed: dipped in ${did.dipped}, over ${o}, tip ${(slow * 1000).toFixed(0)} mm away, lighter ${did.lighter} knob ${did.knob} flinch ${did.flinched.toFixed(2)} lid moved ${f(lidAt.distanceTo(things.lid.position))} can ${f(canAt.distanceTo(things.can.position))} carrying ${hands.carrying} oil ${Math.round(oil.t)} pointer ${f(p.raw.x)} ${f(p.raw.y)}`)
    // Let it all go again, over the stove.
    p.raw.copy(see(0.0, 0.09, 0)); step(0.3); press(true); step(0.05); press(false); step(0.6)
    for (const b of food.bodies) if (b.alive) food.remove(b)
  }
}
const places: [string, () => void][] = [
  ['the middle', () => { p.raw.set(0, 0); step(0.6) }],
  ['the button', () => { p.raw.set(-0.88, -0.86); step(0.6) }],
  ['the pan', () => { p.raw.copy(see(0, 0.09, 0)); step(1.2) }],
  ['far left', () => { p.raw.set(-0.95, 0.3); step(0.6) }],
  ['top right', () => { p.raw.set(0.95, 0.9); step(0.6) }],
]
for (const click of [false, true]) if (does(click ? 'press' : 'hover')) for (const [name, start] of places) if (!process.argv[3] || name === process.argv[3]) for (const sec of [0.12, 0.35, 1.1]) for (const s of bowls) { start(); go(name, s, sec, click, 0.05) }
// From one bowl to another, over and over, without going anywhere else.
if (does('bowls')) for (const sec of [0.1, 0.3, 0.9]) for (let i = 0; i < 40; i++) go('a bowl', bowls[Math.floor(rnd() * bowls.length)], sec, false, 0.04)
// Out of the deepest lean, with seeds waiting in the oil.
if (does('lean')) for (const sec of [0.15, 0.5, 1.2]) for (const s of bowls) {
  for (const b of food.bodies) if (b.alive) food.remove(b)
  for (let i = 0; i < 30; i++) food.spawn('rai', new V((rnd() - 0.5) * 0.04, 0.1, (rnd() - 0.5) * 0.04), new V(), st.time)
  oil.t = 120; p.raw.copy(see(0, 0.09, 0)); step(5); if (s === bowls[0] && sec === 0.15) step(1)
  const q = see(s.at.x, s.at.y, s.at.z)
  if (Math.abs(q.x) > 0.97 || Math.abs(q.y) > 0.97) continue
  go('bent over the pan', s, sec, false, 0.03)
}
console.log(`\n${hit} of ${tried} reaches landed (${dipped} of ${dips} pressed at once). frames with the fingertip outside the picture: ${lost}${lost ? ', furthest ' + f(worst) : ''}. out of range: ${moans.n}`)
for (const m of misses.slice(0, 25)) console.log('  ', m)
if (lost) console.log('   outside', JSON.stringify(outside))
void look
process.exit(hit === tried && !lost ? 0 : 1)
