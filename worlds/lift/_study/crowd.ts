/** `bun worlds/lift/_study/crowd.ts [seed]`: twenty minutes of shuffling, no pictures. How close does anybody get? */
import { CAR, STOREY } from '../car.ts'
import { fresh, hold, keep } from '../doc.ts'
import { Body, separate, type World } from '../folk.ts'
import { doorAt, feel, type Feel } from '../motion.ts'
import { random } from '@core/feel'

const seed = Number(process.argv[2] ?? 1)
const rnd = random(seed)
let now = 1e9
const me = { id: 'me', who: 'nila', f: 4, ask: 1 as const }
const crowd: any[] = [me]
const o = { bodies: ['nila', 'dev', 'kabir'], rnd, act() {} }
const d = fresh(now, me, o)
const all = new Map<string, Body>()
const f = {} as Feel
const w: World = { now, y: 0, a: 0, open: 0, floor: 4, shown: 4, level: false, newcomer: { id: '', at: -1e12 }, stalled: 0, moving: 0, me: 'me', carBase: 0, landBase: 0, outside: false, rehearse: false }
const dt = 1 / 30
const was = new Map<string, { key: string; at: number }>()
const near: { t: number; d: number; a: string; b: string }[] = []
let late = 0, stuck = 0, hist = [0, 0, 0, 0], frames = 0, shut = 0
for (let t = 0; t < 1200; t += dt) {
  now += dt * 1000
  if (Math.floor(t / 150) !== Math.floor((t - dt) / 150) && crowd.length < 5) crowd.push({ id: 'r' + crowd.length, who: 'dev', f: rnd.int(2, 8), ask: 1 })
  if (d.door.to === 0 && d.who.some((x) => x.n) && rnd() < 0.03) hold(d, now)
  keep(d, now, crowd, o)
  feel(d.leg, now, f)
  w.now = now; w.open = doorAt(d.door, now); w.floor = d.leg.b; w.a = f.a; w.landBase = d.leg.b * STOREY - f.y
  for (const r of d.who) { let b = all.get(r.i); if (!b) { b = new Body(r.i, r, r.i === 'me', now); all.set(r.i, b); b.place(now) } b.rider = r }
  for (const [id, b] of all) if (!d.who.some((r) => r.i === id)) { b.dispose(); all.delete(id) }
  const list = [...all.values()]
  for (const b of list) b.update(dt, w, list)
  separate(list)
  const inside = list.filter((b) => b.inside)
  for (let i = 0; i < inside.length; i++) for (let k = i + 1; k < inside.length; k++) {
    const x = inside[i].at.distanceTo(inside[k].at)
    hist[x < 0.3 ? 0 : x < 0.36 ? 1 : x < 0.42 ? 2 : 3]++
    if (x < 0.36) near.push({ t, d: x, a: inside[i].id, b: inside[k].id })
  }
  frames++
  // anybody in the doorway while the doors are shut is a ghost
  if (w.open < 0.35) for (const b of list) if (Math.abs(b.at.y + 0.1) < 0.16 && b.root.visible) { shut++; if (shut % 40 === 1) console.log('in the doors', t.toFixed(1), b.id, b.rider.s, b.at.y.toFixed(2), w.open.toFixed(2)) }
  for (const r of d.who) { const b = all.get(r.i)!; const key = String(r.p); if (was.get(r.i)?.key !== key) was.set(r.i, { key, at: now }); if (r.s === 1 && now - r.t > 9000 && now - was.get(r.i)!.at > 6000 && r.p && Math.hypot(b.at.x - r.p[0], b.at.y - r.p[1]) > 0.25) stuck++; if (r.s === 1 && now - r.t > 6000 && !b.inside) late++ }
}
near.sort((a, b) => a.d - b.d)
console.log({ seed, pairs: { under30: hist[0], to36: hist[1], to42: hist[2], more: hist[3] }, worst: near.slice(0, 5).map((x) => `${x.d.toFixed(2)}m at ${x.t.toFixed(0)}s ${x.a}/${x.b}`), stuck, late, inShutDoors: shut, people: all.size, car: CAR.w })
process.exit(0)
