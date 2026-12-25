// The kitchen without a picture, for tests: made-up pointer, real hands, real eyes, real oil. Load it first of all.
import { readFileSync } from 'node:fs'
const g = globalThis as any
const tall = process.env.TALL === '1'
g.window ??= g; g.location ??= { search: '', href: 'http://x/' }; g.innerWidth = tall ? 390 : Number(process.env.W ?? 1280); g.innerHeight = tall ? 844 : 800; g.devicePixelRatio = 1
g.matchMedia ??= () => ({ matches: false, addEventListener() {} }); g.addEventListener ??= () => {}
const el = () => ({ style: {}, getContext: () => new Proxy({}, { get: () => () => ({ data: [], addColorStop() {} }), set: () => true }), addEventListener() {}, setAttribute() {}, appendChild() {} })
g.document ??= { createElement: el, createElementNS: el, body: el(), head: el(), documentElement: el(), addEventListener() {}, querySelector: () => null }
const real = g.fetch
g.fetch = async (u: any, o: any) => (String(u).startsWith('/') ? new Response(readFileSync(import.meta.dirname + '/../../public' + u)) : real(u, o))
export const THREE = await import('three/webgpu')
THREE.TextureLoader.prototype.loadAsync = async () => new THREE.DataTexture(new Uint8Array(4), 1, 1) as any
export const moans = { n: 0 }
console.warn = console.error = (...x: any[]) => { if (moans.n++ === 0) console.log('!!', ...x.map((k) => String(k).slice(0, 300))) }
const { play, did } = await import('./play')
const { dabba, plate } = await import('./dabba')
const food = await import('./food')
const { oil, fill, volumeAt, stepOil } = await import('./oil')
const dims = await import('./dims')
const props = await import('./props')
const { eyes, WIDE } = await import('./eyes')
export const TALL = dims.TALL
const { COUNTER, R, WALL, DEPTH, POT, DAL_R, pan } = dims
export { did, food, oil, dims, props, WIDE }

const V = THREE.Vector3
export const camera = new THREE.PerspectiveCamera(TALL ? 50 : 36, innerWidth / innerHeight, 0.03, 14)
camera.position.copy(WIDE.eye); camera.lookAt(WIDE.at); camera.updateMatrixWorld(true); camera.updateProjectionMatrix()
const ticks: { f: any; order: number }[] = []
export const st: any = { scene: new THREE.Scene(), camera, time: 0, steer: 1, grade: { focus: 0.6 }, look() {}, tick(f: any, order = 0) { ticks.push({ f, order }); ticks.sort((a, b) => a.order - b.order); return () => {} } }
const on: any = { down: [], up: [], move: [], tap: [] }
const caster = new THREE.Raycaster()
export const p: any = {
  raw: new THREE.Vector2(), at: new THREE.Vector2(), velocity: new THREE.Vector2(), speed: 0, down: false, held: 0, still: 0, touched: false, type: tall ? 'touch' : 'mouse', smoothing: 18,
  on(e: string, f: any) { on[e].push(f) }, ray(c: any) { caster.setFromCamera(p.at, c); return caster },
}
const prev = new THREE.Vector2(), damp = (a: number, b: number, k: number, dt: number) => a + (b - a) * (1 - Math.exp(-k * dt))
const box = dabba(TALL ? new V(0.135, COUNTER, 0.285) : new V(0.27, COUNTER, 0.062)), dish = plate(TALL ? new V(-0.052, COUNTER, 0.332) : new V(0.302, COUNTER, -0.158))
export const lid = new THREE.Group(), can = props.oilCan(), dial = props.knob()
lid.position.copy(props.LID_REST)
export const things = { sources: [...box.sources, ...dish.sources], lid, lidRest: props.LID_REST, can, canRest: props.CAN_REST, canSpout: props.SPOUT, knob: dial, knobAt: props.KNOB_AT, lighterAt: props.LIGHTER_AT }
export const hands = await play(st, p, things)
export const look = eyes(st, p, hands, box.group.position)
fill(volumeAt(0.053)); oil.t = 60
export const score = { spill: 0, inPot: 0, burner: 0.5 }
const a = new V(), gv = new V()
/** The world's own order of work: pointer, hands, food, oil, eyes, and the head last. */
export function step(sec: number, each?: () => void, dt = 1 / 60) {
  for (let i = 0, n = Math.max(1, Math.round(sec / dt)); i < n; i++) {
    st.time += dt; p.held = p.down ? p.held + dt : 0
    each?.()
    p.at.x = damp(p.at.x, p.raw.x, p.smoothing, dt); p.at.y = damp(p.at.y, p.raw.y, p.smoothing, dt)
    p.velocity.x = damp(p.velocity.x, ((p.at.x - prev.x) * innerWidth) / innerHeight / 2 / dt, 20, dt); p.velocity.y = damp(p.velocity.y, (p.at.y - prev.y) / 2 / dt, 20, dt)
    p.speed = p.velocity.length(); prev.copy(p.at)
    hands.update(dt, st.time)
    pan.inv.copy(pan.q).invert(); gv.set(0, -9.81, 0).sub(pan.acc).applyQuaternion(pan.inv)
    food.stepFood(dt, st.time); stepOil(dt, st.time, gv, score.burner)
    if (oil.spilled > 0) {
      score.spill += oil.spilled
      const r = Math.hypot(oil.spillX, oil.spillZ) || 1
      a.set((oil.spillX / r) * (R + WALL), DEPTH, (oil.spillZ / r) * (R + WALL)).applyQuaternion(pan.q).add(pan.pos)
      if (Math.hypot(a.x - POT.x, a.z - POT.z) < DAL_R) score.inPot += oil.spilled
    }
    look.update(dt, st.time)
    for (const k of ticks) k.f(dt, st.time)
    camera.updateMatrixWorld(true)
  }
}
/** Where something is in the picture right now, -1..1. */
export const see = (x: number, y: number, z: number) => { a.set(x, y, z).project(camera); return new THREE.Vector2(a.x, a.y) }
export const press = (d: boolean) => { p.down = d; p.touched = true; if (d) p.held = 0; for (const h of on[d ? 'down' : 'up']) h(p) }
/** One plain stroke of the mouse, eased like an arm, to a place in the picture. No looking again on the way. */
export function stroke(x: number, y: number, sec: number, each?: () => void) {
  const fx = p.raw.x, fy = p.raw.y, t0 = st.time
  p.touched = true
  step(sec, () => { const k = Math.min(1, (st.time - t0) / sec), e = k * k * (3 - 2 * k); p.raw.set(fx + (x - fx) * e, fy + (y - fy) * e); each?.() })
  p.raw.set(x, y)
}
