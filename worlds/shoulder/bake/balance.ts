/** Plays the sleeper without a picture, to see how long different people last. `bun worlds/shoulder/bake/balance.ts` */
import * as THREE from 'three'
const g = globalThis as any
g.window = g; g.addEventListener = () => {}; g.matchMedia = () => ({ matches: false, addEventListener() {} }); g.location = { search: '', href: '' }
g.document = { addEventListener() {}, hidden: false, createElement: () => ({ getContext: () => null, style: {} }), documentElement: { style: {} }, body: { append() {} } }
g.innerWidth = 1280; g.innerHeight = 720; g.devicePixelRatio = 1
const { rail } = await import('../rail.ts'), { them } = await import('../them.ts'), { you } = await import('../you.ts')

type Hand = (t: number, p: any) => void
const people: Record<string, Hand> = {
  'never moves': () => {},
  'looks around slowly': (t, p) => { p.at.set(Math.sin(t * 0.21) * 0.6, Math.sin(t * 0.13) * 0.4); p.speed = Math.hypot(Math.cos(t * 0.21) * 0.126, Math.cos(t * 0.13) * 0.05) },
  'a nudge every ten seconds': (t, p) => { const k = t % 10; p.speed = k < 0.35 ? 1.1 : 0 },
  'a flick every ten seconds': (t, p) => { const k = t % 10; p.speed = k < 0.3 ? 3.2 : 0 },
  'cannot sit still': (t, p) => { p.speed = 0.5 + 0.5 * Math.sin(t * 2.3) },
  'one violent shake at 40 s': (t, p) => { p.speed = t > 40 && t < 41.2 ? 5 : 0 },
  'holds breath for the jolts': (t, p) => { const h = t % 20 < 6; p.down = h; p.held = h ? t % 20 : 0 },
}
for (const [name, hand] of Object.entries(people)) {
  const p: any = { at: new THREE.Vector2(), raw: new THREE.Vector2(), speed: 0, down: false, held: 0, wheel: 0, type: 'mouse', touched: true, on() {} }
  const st: any = { camera: { aspect: 1.6 }, steer: 1 }
  const r = rail(), y = you(st, p, r), h = them(y, r), log: string[] = []
  h.allowed = true
  let t = 0
  for (const ev of ['fall', 'murmur', 'stir', 'heavier', 'mumble', 'hand', 'numb', 'stop', 'told'] as const) h.on(ev, (k) => { if (log.length < 26) log.push(`${ev === 'told' ? `told(${Math.round(k)}s)` : ev}@${t.toFixed(0)}`) })
  let peak = 0, jolt = 0, shiver = 0
  for (; t < 820; t += 1 / 60) { hand(t, p); r.step(1 / 60); y.step(1 / 60, t); h.step(1 / 60, t); if (h.state === 'asleep') { peak = Math.max(peak, h.arousal); jolt = Math.max(jolt, y.jolted); shiver = Math.max(shiver, h.shiver) } }
  console.log(name.padEnd(28), 'peak', peak.toFixed(2), 'jolt', jolt.toFixed(2), 'cold', shiver.toFixed(2), log.join(' '))
}
process.exit(0)
