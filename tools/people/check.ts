// Steps people without a renderer, over every clip, and says who comes apart.
//   bun tools/people/check.ts [--seeds 300] [--seconds 60] [--part 0/8] [--case]
//   --case only runs the ones that were once seen to vanish or blow up
import { join, resolve } from 'node:path'
import * as THREE from 'three/webgpu'

const site = resolve(import.meta.dirname, '../../public')
const g = globalThis as any
const real = globalThis.fetch
// just enough of a browser for GLTFLoader: files from public/, and pictures that are never looked at
g.Request = class { url: string; constructor(u: string | { url: string }) { this.url = typeof u === 'string' ? u : u.url } }
g.fetch = (r: string | { url: string }) => { const u = typeof r === 'string' ? r : r.url; return u.startsWith('/') ? Promise.resolve(new Response(Bun.file(join(site, u)))) : real(u) }
g.createImageBitmap = async () => ({ width: 1, height: 1, close() {} })
g.ProgressEvent ??= class {}

const { person, people, CLIPS } = await import('../../src/core/people.ts')
type P = Awaited<ReturnType<typeof person>>
type Id = keyof typeof people
type Clip = (typeof CLIPS)[number]
interface Case { id: Id; clip: Clip; seed: number; poses?: [string, number][]; look?: [number, number, number]; /** both hands on a book this high */ book?: number; /** time slows to a stop for four seconds in every ten */ stops?: boolean; /** goes over to another clip every two seconds, some of them played once */ changes?: boolean; at?: number; turn?: number; light?: boolean }

const args = process.argv.slice(2)
const num = (n: string, d: number) => { const i = args.indexOf(`--${n}`); return i < 0 ? d : Number(args[i + 1]) }

interface Result { worst: number; name: string; first: number; why: string; drift: number; bend: number }
const far = (q: THREE.Quaternion, w: ArrayLike<number>) => 2 * Math.acos(Math.min(1, Math.abs(q.x * w[0] + q.y * w[1] + q.z * w[2] + q.w * w[3])))
/**
 * Every bone must stay a rotation. Every frame must bend the clip's own pose, worked out here apart from the mixer, and
 * not last frame's result. And while time stands still nobody may move.
 */
function step(p: P, clip: Clip | null, seconds: number, stops: boolean, each?: (t: number) => void): Result {
  const bones: THREE.Bone[] = []
  p.root.traverse((o) => { if ((o as THREE.Bone).isBone) bones.push(o as THREE.Bone) })
  const inner = p as unknown as { action: THREE.AnimationAction; joints?: THREE.Bone[]; clean?: Float64Array }
  const tracks = inner.action.getClip().tracks.filter((t) => t.name.endsWith('.quaternion') && !/\d[LR]\.|thumb/i.test(t.name)).map((t) => ({ at: (t as any).createInterpolant() as THREE.Interpolant, i: inner.joints?.findIndex((j) => j.name === t.name.split('.')[0]) ?? -1, bone: p.bone(t.name.split('.')[0] as any) }))
  const before = tracks.map(() => new THREE.Quaternion()), was = new THREE.Quaternion()
  const r: Result = { worst: 0, name: '', first: -1, why: '', drift: 0, bend: 0 }
  const fail = (f: number, why: string, name: string) => { if (r.first < 0) { r.first = f; r.why = why; r.name = name } }
  let t = 0, held = false
  for (let f = 0; f < seconds * 60 && r.worst < Infinity; f++) {
    const dt = stops && f % 600 > 360 ? Math.max(0, 1 - ((f % 600) - 360) / 60) / 60 : 1 / 60
    each?.((t += dt))
    p.update(dt)
    for (const b of bones) {
      const q = b.quaternion
      const off = Math.abs(Math.sqrt(q.x * q.x + q.y * q.y + q.z * q.z + q.w * q.w) - 1) + b.position.x * 0 + b.position.y * 0 + b.position.z * 0
      if (off > r.worst || off !== off) { r.worst = off !== off ? Infinity : off; if (r.worst > 0.01) fail(f, 'is no rotation', b.name) }
    }
    tracks.forEach(({ at, i, bone }, k) => {
      const want = at.evaluate(inner.action.time) as ArrayLike<number>
      if (clip && inner.clean && i >= 0) { const d = far(was.fromArray(inner.clean, i * 4), want); r.drift = Math.max(r.drift, d); if (d > 0.01) fail(f, `starts ${(d * 57.3).toFixed(1)} degrees off the clip`, bone.name) }
      r.bend = Math.max(r.bend, far(bone.quaternion, want))
      if (dt === 0 && held) { const d = far(bone.quaternion, before[k].toArray()); if (d > 0.002) fail(f, `moves ${(d * 57.3).toFixed(1)} degrees in no time`, bone.name) }
      before[k].copy(bone.quaternion)
    })
    held = dt === 0
  }
  return r
}
async function run(c: Case, seconds: number) {
  const p = await person(c.id, { seed: c.seed, light: c.light ?? true })
  p.root.rotation.y = ((c.turn ?? 0) * Math.PI) / 180
  p.play(c.clip, { fade: 0, at: c.at })
  for (const [k, w] of c.poses ?? []) p.pose(k as any, w)
  if (c.look) p.lookAt(new THREE.Vector3(...c.look))
  let each: ((t: number) => void) | undefined
  if (c.book) {
    // reading: a page turned every nine seconds with the right hand, a look up every thirteen
    const book = c.book, up = new THREE.Vector3(0, 1, 0), L = new THREE.Vector3(0.17, book, 0.34).applyAxisAngle(up, p.root.rotation.y), R = new THREE.Vector3(), eye = new THREE.Vector3(...(c.look ?? [-1.6, 1.3, 2]))
    each = (t) => {
      const a = Math.min(1, (t % 9) / 1.2) * Math.PI * 2, turn = Math.sin(a / 2), glance = t % 13 > 10
      R.set(-0.17 + 0.3 * turn * turn, book + 0.15 * turn, 0.34).applyAxisAngle(up, p.root.rotation.y)
      p.lookAt(glance ? eye : null); p.pose('headDown', glance ? 0 : 1); p.pose('slump', glance ? 0.3 : 0.75)
    }
    each(0); p.reach('L', L); p.reach('R', R)
  }
  if (c.changes) {
    let k = 0
    each = (t) => { if (t > (k + 1) * 2) { k++; p.play(CLIPS[(c.seed * 13 + k * 17) % CLIPS.length], { fade: [0, 0.15, 0.5, 2.5][k % 4], loop: k % 3 !== 0 }) } }
  }
  const r = step(p, c.changes ? null : c.clip, seconds, !!c.stops, each)
  p.dispose()
  return r
}
const say = (c: Case, r: Awaited<ReturnType<typeof run>>) => `${r.first < 0 ? 'ok  ' : 'BAD '} ${c.id} ${c.clip} seed ${c.seed}${c.poses?.length ? ` ${c.poses.map((x) => x[0]).join('+')}` : ''}${c.book ? ' reading' : ''}${c.stops ? ' while time stops' : ''}: ${r.first < 0 ? `starts within ${(r.drift * 57.3).toFixed(2)} degrees of the clip` : `${r.name} ${r.why}, frame ${r.first}`}`

const reading: [string, number][] = [['seated', 1], ['headDown', 1], ['slump', 0.75]]
const known: Case[] = [
  { id: 'rohan', clip: 'standC', seed: 22, turn: -8.3, look: [0, 1.55, 9] },
  { id: 'ken', clip: 'standC', seed: 22, turn: -8.3, look: [0, 1.55, 9] },
  { id: 'rohan', clip: 'standC', seed: 5, turn: -8.3, look: [0, 1.55, 9] },
  // as they sit in worlds/sneeze
  ...([['kabir', 11], ['gopal', 32], ['appa', 39]] as [Id, number][]).map(([id, seed]) => ({ id, clip: 'sitBreathe' as Clip, seed, poses: reading, book: 0.79, stops: true, light: id !== 'kabir' })),
]
let bad = 0
for (const c of known) { const r = await run(c, num('seconds', 60)); if (r.first >= 0) bad++; console.log(say(c, r)) }
if (!args.includes('--case')) {
  const ids = Object.keys(people) as Id[]
  const mixes: [string, number][][] = [[], [], [['seated', 1]], reading, [['holdStrap', 1]], [['driving', 1]], [['handsInPockets', 1]], [['huddle', 1]], [['asleepLeft', 1]], [['lookUp', 1]]]
  const seeds = num('seeds', 300), long = num('seconds', 60)
  let runs = 0, worst = 0, drift = 0
  const [part, parts] = args.includes('--part') ? args[args.indexOf('--part') + 1].split('/').map(Number) : [0, 1]
  const t0 = performance.now()
  for (const clip of CLIPS.filter((_, i) => i % parts === part)) {
    let here = 0
    for (let s = 1; s <= seeds; s++) {
      const c: Case = { id: ids[(s * 7 + CLIPS.indexOf(clip)) % ids.length], clip, seed: s, poses: mixes[s % mixes.length], look: [Math.sin(s) * 3, 0.6 + (s % 5) * 0.5, 2 + (s % 7)], book: s % 4 === 3 ? 0.79 : undefined, stops: s % 3 === 0, turn: (s * 37) % 120 - 60 }
      const r = await run(c, s <= 3 ? long * 3 : long / 6)
      runs++; worst = Math.max(worst, r.worst); drift = Math.max(drift, r.drift)
      if (r.first >= 0) { bad++; if (here++ < 3) console.log(say(c, r)) }
    }
    if (here) console.log(`${clip}: ${here} of ${seeds} went bad`)
  }
  const fades = Math.ceil(seeds / parts)
  for (let s = part * fades + 1; s <= (part + 1) * fades; s++) {
    const c: Case = { id: ids[s % ids.length], clip: CLIPS[s % CLIPS.length], seed: s, poses: mixes[s % mixes.length], look: [Math.sin(s) * 3, 1.5, 3], changes: true, stops: s % 3 === 0 }
    const r = await run(c, long)
    runs++; worst = Math.max(worst, r.worst)
    if (r.first >= 0) { bad++; console.log('changing clips:', say(c, r)) }
  }
  console.log(`${runs} runs with ${seeds} seeds, worst length error ${worst.toExponential(1)}, worst start ${(drift * 57.3).toFixed(3)} degrees, ${Math.round((performance.now() - t0) / 1000)} s`)
}
console.log(bad ? `${bad} bad` : 'all fine')
process.exit(bad ? 1 : 0)
