// bun worlds/tadka/arms.test.ts: the hand model ends at the elbow. That end must never be seen, whatever is done and wherever the pointer goes.
import { camera, food, hands, lid, oil, p, press, props, see, st, step, stroke, things, THREE, moans, TALL } from './stand'
import type { Hand } from '@core/hand'

const V = THREE.Vector3
interface End { h: Hand; name: string; mesh: any; rim: number[] }
const ends: End[] = [hands.right, hands.left].map((h, k) => {
  let mesh: any = null
  h.root.traverse((o: any) => { if (o.isSkinnedMesh && o.name === 'skin') mesh = o })
  const at = mesh.geometry.attributes.position, far = Math.max(...Array.from({ length: at.count }, (_, i) => at.getZ(i)))
  const rim = Array.from({ length: at.count }, (_, i) => i).filter((i) => at.getZ(i) > far - 0.004)
  return { h, name: k ? 'left' : 'right', mesh, rim: rim.filter((_, i) => i % Math.ceil(rim.length / 24) === 0) }
})
console.log('points on the ends', ends.map((e) => e.rim.length).join(' '))
const a = new V(), seen = new Map<string, { n: number; deep: number; at: string }>()
const say = (v: { toArray(): number[] }) => v.toArray().map((k) => k.toFixed(2)).join(',')
let doing = ''
const watch = () => {
  for (const e of ends) {
    if (!e.h.root.visible) continue
    e.h.root.updateMatrixWorld(true)
    let deep = 0
    for (const i of e.rim) { e.mesh.getVertexPosition(i, a).applyMatrix4(e.mesh.matrixWorld).project(camera); if (a.z < 1) deep = Math.max(deep, 1 - Math.max(Math.abs(a.x), Math.abs(a.y))) }
    if (deep > 0.01) { const k = `${doing}: ${e.name}`, s = seen.get(k) ?? { n: 0, deep: 0, at: '' }; s.n++; if (deep > s.deep) { s.deep = deep; s.at = `pointer ${say(p.raw)} wrist ${say(e.h.root.position)} end ${say(e.mesh.getVertexPosition(e.rim[0], a).applyMatrix4(e.mesh.matrixWorld))} elbow ${say(e.h.elbow!)}` } seen.set(k, s) }
  }
}
const to = (x: number, y: number, z: number, sec = 0.35) => { const q = see(x, y, z); stroke(Math.max(-0.98, Math.min(0.98, q.x)), Math.max(-0.98, Math.min(0.98, q.y)), sec, watch) }
const wait = (s: number) => step(s, watch)
const clear = () => { for (const b of food.bodies) if (b.alive) food.remove(b) }
const round = (what: string) => { doing = what; for (let y = -0.9; y <= 0.9; y += 0.45) for (let x = -0.9; x <= 0.9; x += 0.3) { stroke(x, y, 0.25, watch); wait(0.25) } }

step(1.6)
round('pointing about')
for (const take of ['rai', 'patta', 'mirch'] as const) {
  doing = 'dip ' + take
  const s = things.sources.find((k) => k.take === take)!
  to(s.at.x, s.at.y, s.at.z); press(true); wait(0.4); press(false); wait(0.2)
  round('carrying ' + take)
  doing = 'drop'; to(0, 0.09, 0); press(true); wait(0.05); press(false); wait(0.8); clear()
}
doing = 'can'; to(0.112, 0.06, -0.152); press(true); wait(0.2); to(0, 0.1, 0); wait(1); round('can about'); press(false); wait(0.6)
doing = 'lid on'; to(-0.128, 0.05, -0.281); press(true); wait(0.2); to(-0.285, 0.19, -0.075); wait(0.3); press(false); wait(1); console.log('lid on', hands.lidOn)
doing = 'pour onto the lid'; oil.t = 150; to(0, 0.09, 0); wait(1); to(-0.1, 0.095, 0.11); press(true); to(-0.285, 0.132, -0.075, 0.5); wait(2); press(false); wait(2); console.log('lid on after the pour', hands.lidOn)
// A finger lands on the lid from nowhere: no hover came before it.
for (const type of ['mouse', 'touch']) { doing = 'lid by ' + type; p.type = type; p.raw.set(0.5, -0.6); wait(1.5); p.raw.copy(see(lid.position.x, lid.position.y, lid.position.z)); press(true); wait(0.3); to(-0.285, 0.19, -0.075); press(false); wait(1); console.log('lid on', hands.lidOn); p.raw.copy(see(lid.position.x, lid.position.y + 0.02, lid.position.z)); press(true); to(-0.05, 0.1, -0.2); press(false); wait(1) }
console.log(TALL ? 'tall' : 'wide', seen.size ? 'ARM ENDS SEEN' : 'no arm end seen', 'out of range', moans.n)
for (const [k, s] of seen) console.log('  ', k.padEnd(34), s.n, 'frames,', (s.deep * 100).toFixed(0) + '% inside', s.at)
void st; void props
process.exit(seen.size ? 1 : 0)
