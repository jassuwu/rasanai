// Plays the game in bun and draws it badly, in seconds and without a GPU: for poses, framing and logic, never for looks.
//   bun worlds/glue/tools/soft.ts [study]      pictures land in .shots/glue-soft/
import { canvas } from './stub'
import { mkdirSync } from 'node:fs'
import sharp from 'sharp'
import * as THREE from 'three/webgpu'
const { hand } = await import('@core/hand')
const { pointer } = await import('@core/pointer')
const { head } = await import('@core/camera')
const { makePalm } = await import('../palm'), { makeGive } = await import('../give'), { makeWet } = await import('../wet')
const { makeStrings } = await import('../strings'), { makeBottle } = await import('../bottle'), { play } = await import('../play')
const { setHand, views, LEFT } = await import('../views')
const { SUN } = await import('../room')

const W = Number(process.env.W ?? 960), H = Number(process.env.H ?? 540)
;(globalThis as any).innerWidth = W; (globalThis as any).innerHeight = H
const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(30, W / H, 0.03, 12)
const ticks: { f: (dt: number, t: number) => void; o: number }[] = []
const st: any = { scene, camera, canvas, dt: 1 / 60, time: 0, uTime: { value: 0 }, steer: 1, look() {}, tick(f: any, o = 0) { ticks.push({ f, o }); ticks.sort((a, b) => a.o - b.o); return () => {} } }
const p = pointer(st), h = head(st, p, { eye: views.palm.eye.clone(), target: views.palm.look.clone(), yaw: 0.06, pitch: 0.04, lean: 0.012, sway: 0.5 })
const [left, right] = await Promise.all([hand({ side: 'left', skin: 'brown', sleeve: 'school' }), hand({ side: 'right', skin: 'brown', sleeve: 'school' })])
setHand(left); void LEFT
scene.add(left.root, right.root)
const palm = makePalm(left), give = makeGive()
palm.update(); palm.settle(); palm.land()
const print = new THREE.Texture()
const wet = makeWet(palm, print, give, (x, z) => palm.facing(x, z) > 0.36), strings = makeStrings(), bottle = makeBottle()
scene.add(wet.mesh, strings.mesh)
const world = play({ st, p, h, t: () => ({ say: (x: string) => console.log('  "' + x + '"') }) as any, left, right, palm, give, wet, print, bottle, strings, sound: null, views })
st.tick((dt: number, t: number) => { left.update(dt); palm.update(); palm.land(); world.step(dt, t) }, 10)
const ahead = (s: number) => { for (let i = Math.round(s * 60); i > 0; i--) { st.time += 1 / 60; for (const t of ticks) t.f(1 / 60, st.time) } }

// ---------- drawing ----------
const depth = new Float32Array(W * H), px = new Float32Array(W * H * 3)
const L = SUN.clone(), bg = [0.16, 0.12, 0.1]
function tris(pos: ArrayLike<number>, idx: ArrayLike<number>, m: THREE.Matrix4, col: number[], alpha = 1, from = 0, count = idx.length) {
  const pv = new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse), v = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()], s = [new THREE.Vector4(), new THREE.Vector4(), new THREE.Vector4()]
  const a = new THREE.Vector3(), b = new THREE.Vector3()
  for (let f = from; f < from + count; f += 3) {
    let ok = true
    for (let k = 0; k < 3; k++) { v[k].fromArray(pos as any, idx[f + k] * 3).applyMatrix4(m); s[k].set(v[k].x, v[k].y, v[k].z, 1).applyMatrix4(pv); if (s[k].w < 0.02) ok = false }
    if (!ok) continue
    a.subVectors(v[1], v[0]).cross(b.subVectors(v[2], v[0])).normalize()
    const facing = a.dot(b.copy(camera.position).sub(v[0])) > 0 ? 1 : -1
    const sh = 0.32 + 0.75 * Math.max(0, a.dot(L) * facing) + 0.14 * a.y * facing
    const X = s.map((q) => (q.x / q.w + 1) * W / 2), Y = s.map((q) => (1 - q.y / q.w) * H / 2), Z = s.map((q) => q.w)
    const det = (X[1] - X[0]) * (Y[2] - Y[0]) - (X[2] - X[0]) * (Y[1] - Y[0])
    if (Math.abs(det) < 1e-6) continue
    for (let y = Math.max(0, Math.floor(Math.min(...Y))); y <= Math.min(H - 1, Math.max(...Y)); y++) for (let x = Math.max(0, Math.floor(Math.min(...X))); x <= Math.min(W - 1, Math.max(...X)); x++) {
      const w1 = ((x - X[0]) * (Y[2] - Y[0]) - (X[2] - X[0]) * (y - Y[0])) / det, w2 = ((X[1] - X[0]) * (y - Y[0]) - (x - X[0]) * (Y[1] - Y[0])) / det, w0 = 1 - w1 - w2
      if (w0 < -1e-4 || w1 < -1e-4 || w2 < -1e-4) continue
      const o = y * W + x, d = w0 * Z[0] + w1 * Z[1] + w2 * Z[2]
      if (d >= depth[o]) continue
      if (alpha === 1) depth[o] = d
      for (let k = 0; k < 3; k++) px[o * 3 + k] = px[o * 3 + k] * (1 - alpha) + col[k] * sh * alpha
    }
  }
}
function skinned(mesh: THREE.SkinnedMesh) {
  const g = mesh.geometry, n = g.attributes.position.count, P = new Float32Array(n * 3), v = new THREE.Vector3()
  for (let i = 0; i < n; i++) { mesh.getVertexPosition(i, v); v.applyMatrix4(mesh.matrixWorld).toArray(P, i * 3) }
  return P
}
const I = new THREE.Matrix4()
let shot = 0
export async function snap(name: string) {
  scene.updateMatrixWorld(true); camera.updateMatrixWorld(true); camera.updateProjectionMatrix()
  depth.fill(1e9)
  for (let i = 0; i < W * H; i++) for (let k = 0; k < 3; k++) px[i * 3 + k] = bg[k]
  tris([-0.8, 0, -0.68, 0.7, 0, -0.68, -0.8, 0, 0.45, 0.7, 0, 0.45], [0, 2, 1, 1, 2, 3], I, [0.42, 0.24, 0.15])
  scene.traverse((o) => {
    if (!(o as any).isMesh || !o.visible || o === strings.mesh || o === wet.mesh || world.layers.some((l) => o === l.mesh.on || o === l.mesh.off)) return
    const m = o as THREE.Mesh, g = m.geometry
    if ((m as any).isSkinnedMesh) { if (m.name === 'skin' || m.name === 'sleeve') { const P = skinned(m as any); tris(P, g.index!.array, I, m.name === 'skin' ? (right.mesh === m ? [0.7, 0.42, 0.28] : [0.85, 0.56, 0.4]) : [0.8, 0.8, 0.78]) } return }
    if (g.index) tris(g.attributes.position.array, g.index.array, m.matrixWorld, [0.85, 0.85, 0.8])
  })
  if (wet.mesh.visible) {
    const g = wet.mesh.geometry, P = Float32Array.from(g.attributes.position.array), N = g.attributes.normal.array, idx = g.index!.array, keep: number[] = []
    const { gx, gz, GW } = await import('../field'), hs = new Float32Array(P.length / 3)
    for (let v = 0; v < P.length / 3; v++) { const x = wet.skin.uv[v * 2], z = wet.skin.uv[v * 2 + 1]; hs[v] = wet.H[Math.round(gz(z)) * GW + Math.round(gx(x))]; for (let k = 0; k < 3; k++) P[v * 3 + k] += N[v * 3 + k] * (hs[v] + 0.0002) }
    for (let f = 0; f < idx.length; f += 3) if (hs[idx[f]] > 1e-5 && hs[idx[f + 1]] > 1e-5 && hs[idx[f + 2]] > 1e-5) keep.push(idx[f], idx[f + 1], idx[f + 2])
    tris(P, keep, I, [1, 1, 1], 0.4 + 0.6 * wet.wettest)
  }
  for (const l of world.layers) { l.mesh.update(); for (const [m, c, a] of [[l.mesh.on, [0.75, 0.85, 1], 0.45], [l.mesh.off, [0.95, 1, 1], 0.6]] as const) if (m.visible) tris(m.geometry.attributes.position.array, m.geometry.index!.array, I, c as any, a, 0, m.geometry.drawRange.count) }
  const f = world.film
  for (let v = 0; v < f.n; v++) if (!f.bonded[v] && f.rim[v]) { const q = new THREE.Vector3().fromArray(f.x, v * 3).project(camera), x = Math.round((q.x + 1) * W / 2), y = Math.round((1 - q.y) * H / 2); if (x > 0 && y > 0 && x < W && y < H) { px[(y * W + x) * 3] = 1; px[(y * W + x) * 3 + 1] = 0.2; px[(y * W + x) * 3 + 2] = 0.1 } }
  const out = Buffer.alloc(W * H * 3)
  for (let i = 0; i < out.length; i++) out[i] = 255 * Math.pow(Math.min(1, Math.max(0, px[i])), 0.6)
  mkdirSync('.shots/glue-soft', { recursive: true })
  await sharp(out, { raw: { width: W, height: H, channels: 3 } }).jpeg({ quality: 88 }).toFile(`.shots/glue-soft/${study}-${String(++shot).padStart(2, '0')}-${name}.jpg`)
  console.log(name.padEnd(12), facts())
}
export const facts = () => { const f = world.film; let free = 0; for (let v = 0; v < f.n; v++) free += f.bonded[v] ? 0 : 1; return `${world.mode} free ${free}/${f.n} pieces ${f.pieces.map((q) => q.count + ':' + q.bonds).join(' ')} F ${f.grip.force.toFixed(2)} wet ${wet.volume.toFixed(2)}/${wet.wettest.toFixed(2)}` }
const ptr = (el: any, n: string) => el.dispatchEvent(new (globalThis as any).PointerEvent(n, { clientX: at.x * W, clientY: at.y * H }))
const at = { x: 0.5, y: 0.5 }
const to = (x: number, y: number, s: number) => { const n = Math.max(1, Math.round(s * 60)), a = { ...at }; for (let i = 1; i <= n; i++) { const k = i / n, e = k * k * (3 - 2 * k); at.x = a.x + (x - a.x) * e; at.y = a.y + (y - a.y) * e; ptr(globalThis, 'pointermove'); ahead(1 / 60) } }
const down = () => ptr(canvas, 'pointerdown'), up = () => ptr(globalThis, 'pointerup')
/** The loose rim nearest a place on the screen. */
const rim = (x: number, y: number): [number, number] => { const f = world.film; let best = 9, o: [number, number] = [x, y]; for (let v = 0; v < f.n; v++) if (!f.bonded[v] && f.rim[v] && f.pieces[f.piece[v]].bonds) { const q = new THREE.Vector3().fromArray(f.x, v * 3).project(camera), a = (q.x + 1) / 2, b = (1 - q.y) / 2, d = Math.hypot((a - x) * W / H, b - y); if (d < best) { best = d; o = [a, b] } } return o }

/** How far the film is from its true size and from flat, and how much of it is folded over. */
const shape = () => { const f = world.film; let r = 0, n = 0, back = 0; const a = new THREE.Vector3(); for (let v = 0; v < f.n; v++) a.add(new THREE.Vector3().fromArray(f.nor, v * 3)); a.normalize(); for (let e = 0; e < f.edges; e++) { const i = f.e0[e] * 3, j = f.e1[e] * 3, d = Math.hypot(f.x[i] - f.x[j], f.x[i + 1] - f.x[j + 1], f.x[i + 2] - f.x[j + 2]), l = Math.hypot(f.uv[f.e0[e] * 2] - f.uv[f.e1[e] * 2], f.uv[f.e0[e] * 2 + 1] - f.uv[f.e1[e] * 2 + 1]); r += d / l; n++ } for (let v = 0; v < f.n; v++) if (new THREE.Vector3().fromArray(f.nor, v * 3).dot(a) < 0) back++; const b = new THREE.Box3().setFromArray(f.x.subarray(0, f.n * 3)), s = b.getSize(new THREE.Vector3()); return `length ${(r / n).toFixed(3)} turned ${back} box ${s.toArray().map((q) => (q * 1000).toFixed(0)).join('x')}mm` }
const study = process.argv[2] ?? 'peel', t0 = performance.now()
const studies: Record<string, () => Promise<void>> = {
  async peel() {
    ahead(1); await snap('in')
    let e = rim(0.62, 0.12); to(e[0], e[1], 0.4); ahead(0.3); await snap('hover')
    down(); to(e[0] - 0.02, e[1] + 0.09, 0.9); await snap('a'); to(e[0] - 0.03, e[1] + 0.25, 1.8); await snap('b'); to(e[0] - 0.02, e[1] + 0.5, 2.6); await snap('c'); to(e[0], e[1] + 0.8, 3); await snap('d')
    up(); ahead(0.6); await snap('let-go')
  },
  async across() {
    ahead(1); const e = rim(0.6, 0.75); to(e[0], e[1], 0.4); down()
    to(e[0] - 0.06, e[1] - 0.06, 0.9); await snap('a'); to(e[0] - 0.16, e[1] - 0.14, 1.6); await snap('b'); to(e[0] - 0.34, e[1] - 0.25, 2.4); await snap('c')
  },
  async ways() {
    ahead(0.6)
    for (const [name, x, y, dx, dy] of [['down', 0.46, 0.2, 0.02, 0.42], ['left', 0.55, 0.62, -0.24, -0.06], ['up', 0.33, 0.85, 0.05, -0.45]] as const) {
      const e = rim(x, y); to(e[0], e[1], 0.3); down(); to(e[0] + dx * 0.5, e[1] + dy * 0.5, 1.5); await snap(name + '-a'); to(e[0] + dx, e[1] + dy, 1.8); await snap(name + '-b'); up(); ahead(0.4)
    }
  },
  async left() {
    ahead(0.6)
    let e = rim(0.62, 0.62); to(e[0], e[1], 0.3); down(); to(e[0] - 0.1, e[1] - 0.02, 1.4); await snap('a'); to(e[0] - 0.26, e[1] - 0.05, 2.4); await snap('b'); up(); ahead(0.4)
    e = rim(0.5, 0.85); to(e[0], e[1], 0.3); down(); to(e[0] - 0.14, e[1] - 0.2, 2); await snap('c')
    ahead(0.1); up(); ahead(2.6); await snap('idle')
  },
  async where() { ahead(0.1); for (const [x, z] of [[0.1, 0], [0.12, 0.03], [0.14, 0], [0.14, 0.05], [0.16, 0.02], [0.18, 0]]) { const q = new THREE.Vector3(x, 0, z).project(camera); console.log(x, z, ((q.x + 1) / 2).toFixed(2), ((1 - q.y) / 2).toFixed(2)) } },
  async force() {
    ahead(0.3); for (const [ex, ey, dx, dy, t] of [[0.6, 0.75, -0.2, -0.16, 2.6], [0.62, 0.12, -0.02, 0.4, 3.5], [0.3, 0.4, 0.3, 0.05, 1.2]]) {
      const e = rim(ex, ey); to(e[0], e[1], 0.3); down(); let F = 0, S = 0, line = ''
      for (let k = 1; k <= 10; k++) { to(e[0] + dx * k / 10, e[1] + dy * k / 10, t / 10); F = Math.max(F, world.film.grip.force); S = world.film.grip.strain; line += ` ${F.toFixed(2)}/${S.toFixed(2)}`; F = 0 }
      console.log(line); console.log(facts()); up(); ahead(0.4)
    }
    await snap('after')
  },
  async hold() {
    ahead(0.3); const e = rim(0.6, 0.75); to(e[0], e[1], 0.2); down(); to(e[0] - 0.1, e[1] - 0.08, 0.8)
    world.test!.freeAll(); ahead(1); await snap('rising'); ahead(2.2); await snap('up'); to(0.7, 0.35, 0.8); await snap('turned'); up(); down(); up(); ahead(2.6); await snap('laid')
  },
  async flat() {
    ahead(0.3); const e = rim(0.6, 0.75); to(e[0], e[1], 0.2); down(); to(e[0] - 0.1, e[1] - 0.08, 0.8)
    world.test!.freeAll(); for (const s of [0.5, 0.5, 0.7, 1.4]) { ahead(s); console.log(facts(), shape()); await snap('t') }
  },
  async pour() {
    ahead(0.2); world.test!.fetch(); ahead(0.35); await snap('fetch-a'); ahead(0.4); await snap('fetch-b'); ahead(0.6)
    to(0.42, 0.5, 0.3); down(); to(0.47, 0.45, 1.2); await snap('squeeze-a'); to(0.45, 0.62, 1.6); await snap('squeeze-b'); up(); ahead(1.8); await snap('stand'); ahead(1.4)
    to(0.42, 0.5, 0.2); down(); for (const [x, y] of [[0.52, 0.55], [0.42, 0.6], [0.5, 0.42], [0.44, 0.52]]) to(x, y, 0.6)
    await snap('spread'); up(); ahead(8); await snap('dry')
  },
}
/** The real shot script, played here. */
studies.shot = async () => {
  ;(globalThis as any).__test = { ahead, world, THREE, camera, st, bottle, wet, strings, get film() { return world.film } }
  const run = (await import('../shot')).default, stamp = async (n: string) => { await snap(n) }
  await run({
    page: { async setViewportSize() {} }, base: '', wait: async (n: number) => ahead(n), snap: stamp, begin: async () => {}, burst: async (n: string, c: number, t: number) => { for (let i = 0; i < c; i++) { await snap(`${n}-${i + 1}`); ahead(t / Math.max(1, c - 1)) } },
    move: async (x: number, y: number, t = 0.4) => to(x, y, t), down: async () => down(), up: async () => up(), drag: async () => {}, key: async () => {},
    eval: async (f: any) => (typeof f === 'string' ? (0, eval)(f) : f()), log: (...x: unknown[]) => console.log(' ', ...x),
  } as any)
}
await studies[study]()
console.log('took', ((performance.now() - t0) / 1000).toFixed(1), 's, cpu', ((process.cpuUsage().user) / 1e6).toFixed(1))
process.exit(0)
