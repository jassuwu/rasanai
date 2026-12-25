/**
 * `bun worlds/lift/_study/bodies.ts [seed] [seconds]`: the real skeletons and props, with no
 * renderer. Finds the first moment anything stops being a number, and how far feet slide while they are meant to be planted.
 */
const G = globalThis as any
G.self = G
G.ProgressEvent ??= class { constructor(public type: string, o: any) { Object.assign(this, o) } }
G.createImageBitmap = async () => ({ width: 4, height: 4, close() {} })
const ctx: any = new Proxy({}, { get: (t, k) => (k in t ? t[k] : k === 'measureText' ? () => ({ width: 10 }) : k === 'createLinearGradient' || k === 'createRadialGradient' ? () => ({ addColorStop() {} }) : k === 'getImageData' ? (_: 0, __: 0, w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4) }) : () => {}), set: (t, k, v) => ((t[k] = v), true) })
G.document ??= { createElement: () => ({ width: 1, height: 1, getContext: () => ctx, style: {}, addEventListener() {} }), createElementNS: () => ({ addEventListener() {}, style: {} }) }

const { site } = await import('../../../tools/site.ts')
process.env.BASE_URL = (await site()) + '/'
const THREE = await import('three/webgpu')
const { random } = await import('@core/feel')
const { STOREY } = await import('../car.ts')
const { fresh, keep } = await import('../doc.ts')
const { Body, separate } = await import('../folk.ts')
const { doorAt, feel } = await import('../motion.ts')
type World = import('../folk.ts').World

const seed = Number(process.argv[2] ?? 1), seconds = Number(process.argv[3] ?? 120)
const rnd = random(seed)
let now = 1.7e12 + seed * 7e6
const reals: any[] = [{ id: 'me', who: 'kabir', f: 4, ask: 1 }]
const o = { bodies: ['nila', 'dev', 'kabir'], rnd, act() {} }
const d = fresh(now, reals[0], o)
// everybody carrying something, whatever the dice said
const kits = ['box', 'cake', 'phone', 'balloon']
if (seed % 2 === 0) d.who.filter((r) => !r.r).forEach((r, i) => { r.k = kits[i]; r.to = 8 - i })
const scene = new THREE.Scene()
const all: InstanceType<typeof Body>[] = []
const f = {} as any
const w: World = { now, y: 0, a: 0, open: 0, floor: 4, shown: 4, level: false, newcomer: { id: '', at: -1e12 }, stalled: 0, moving: 0, me: 'me', carBase: 0, landBase: 0, outside: false, rehearse: false }
const dt = 1 / 30
const v = new THREE.Vector3()
let bad = 0, steps = 0
const t0 = now
while (now - t0 < seconds * 1000 && bad < 4) {
  now += dt * 1000
  steps++
  keep(d, now, reals, o); feel(d.leg, now, f)
  w.now = now; w.open = doorAt(d.door, now); w.floor = d.leg.b; w.a = f.a; w.landBase = d.leg.b * STOREY - f.y; w.moving = Math.min(1, Math.abs(f.v) / 1.5); w.stalled = f.stalled
  for (const r of d.who) {
    let b = all.find((x) => x.id === r.i)
    if (!b) { b = new Body(r.i, r, r.i === 'me', now); b.place(now); all.push(b); await b.load(scene) }
    b.rider = r
  }
  for (let i = all.length - 1; i >= 0; i--) if (!d.who.some((r) => r.i === all[i].id)) { all[i].dispose(); all.splice(i, 1) }
  separate(all)
  for (const b of all) {
    const was = b.at.y
    b.update(dt, w, all)
    if (b.rider.s === 1 && was < 0 && b.at.y >= 0) w.newcomer = { id: b.id, at: now }
    const hand = b.who!.bone('handR').getWorldPosition(v).x
    if (!Number.isFinite(b.head.x + b.head.y + b.head.z + hand)) {
      bad++
      const bones = (b.who as any).bones, first = Object.keys(bones).filter((k) => !Number.isFinite(bones[k].quaternion.x + bones[k].quaternion.w + bones[k].position.x))
      console.log('not a number at', ((now - t0) / 1000).toFixed(2), b.id, b.rider.w, b.rider.k, 'inside', b.inside, 'visible', b.root.visible, 'look', JSON.stringify(b.look), 'target', b.target.toArray().map((x) => +x.toFixed(2)), 'root', b.root.position.toArray().map((x) => +x.toFixed(2)), 'bones', first.slice(0, 8).join(','))
    }
  }
}
console.log({ seed, seconds: ((now - t0) / 1000).toFixed(0), steps, bad, people: all.map((b) => b.rider.k || 'me').join(','), heads: all.map((b) => +b.head.y.toFixed(2)) })
process.exit(0)
export {}
