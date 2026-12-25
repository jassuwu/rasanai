// Path traces every light of the flat on its own, on the GPU. Runs only at `?bake`, from tools/shot.ts with
// worlds/powercut/bake/run.ts, which writes public/worlds/powercut/light.bin.
import * as THREE from 'three/webgpu'
import { ATLAS, AXES, MIRROR, PROBES, fixed, probeAt } from '../light.ts'
import { BULB, DOOR, MIDDLE, PLATE_IN, PLATE_OUT, ROOM, SCREEN, TUBE } from '../plan.ts'
import { buildBvh } from './bvh.ts'

/** Street lamps shine down; a negative power shines every way. */
export interface Lamp { at: THREE.Vector3; power: number }

export async function bake(lamps: Lamp[], samples: number) {
  // --- triangles
  const tris: number[] = []
  const looks: number[] = []
  const v = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()]
  for (const f of fixed) {
    if (!f.occlude) continue
    const m = f.mesh
    const mats = Array.isArray(m.material) ? m.material : [m.material]
    const g = m.geometry
    const pos = g.attributes.position
    const tint = g.attributes.color
    const n = g.index ? g.index.count : pos.count
    const groups = g.groups.length ? g.groups : [{ start: 0, count: n, materialIndex: 0 }]
    for (const gr of groups) {
      const mat: any = mats[gr.materialIndex ?? 0]
      if (!mat || mat.transparent) continue
      const [r, gg, b] = await albedo(mat)
      const glow = (mat.userData.street as number) ?? 0
      for (let i = gr.start; i < Math.min(n, gr.start + gr.count); i += 3) {
        const ids = [0, 1, 2].map((k) => (g.index ? g.index.getX(i + k) : i + k))
        for (let k = 0; k < 3; k++) v[k].fromBufferAttribute(pos, ids[k]).applyMatrix4(m.matrixWorld)
        for (let k = 0; k < 3; k++) tris.push(v[k].x, v[k].y, v[k].z)
        const t = tint ? [tint.getX(ids[0]), tint.getY(ids[0]), tint.getZ(ids[0])] : [1, 1, 1]
        looks.push(Math.min(0.82, r * t[0]), Math.min(0.82, gg * t[1]), Math.min(0.82, b * t[2]), glow)
      }
    }
  }
  const count = tris.length / 9
  const flat = Float32Array.from(tris)
  const t0 = performance.now()
  const { nodes, order } = buildBvh(flat, count)
  const packed = new Float32Array(count * 16)
  for (let i = 0; i < count; i++) {
    const s = order[i] * 9, o = i * 16, l = order[i] * 4
    packed.set([flat[s], flat[s + 1], flat[s + 2], looks[l], flat[s + 3] - flat[s], flat[s + 4] - flat[s + 1], flat[s + 5] - flat[s + 2], looks[l + 1],
      flat[s + 6] - flat[s], flat[s + 7] - flat[s + 1], flat[s + 8] - flat[s + 2], looks[l + 2], looks[l + 3], 0, 0, 0], o)
  }

  // --- places to light: atlas texels, then vertices, then probes
  const list: [string, number, number][] = []
  let total = ATLAS * ATLAS
  for (const f of fixed) if (!f.shell) total += f.mesh.geometry.attributes.position.count
  const probeFrom = total
  total += PROBES * 6
  const mirrorFrom = total
  total += MIRROR * MIRROR * 2
  const places = new Float32Array(total * 8)
  for (const f of fixed) if (f.shell) texels(f.mesh, places)
  let at = ATLAS * ATLAS
  const p = new THREE.Vector3(), q = new THREE.Vector3(), nm = new THREE.Matrix3()
  for (const f of fixed) {
    if (f.shell) continue
    const g = f.mesh.geometry, pos = g.attributes.position, nor = g.attributes.normal
    list.push([f.key, pos.count, at * 8])
    nm.getNormalMatrix(f.mesh.matrixWorld)
    for (let i = 0; i < pos.count; i++) {
      p.fromBufferAttribute(pos, i).applyMatrix4(f.mesh.matrixWorld)
      q.fromBufferAttribute(nor, i).applyMatrix3(nm).normalize()
      places.set([p.x, p.y, p.z, 1, q.x, q.y, q.z, 0], at++ * 8)
    }
  }
  for (let i = 0; i < PROBES; i++) for (const a of AXES) { const c = probeAt(i); places.set([c.x, c.y, c.z, 1, a[0], a[1], a[2], 0], at++ * 8) }
  // the room as a ball of glass in the middle of it would show it
  for (let j = 0; j < MIRROR; j++) for (let i = 0; i < MIRROR * 2; i++) {
    const lat = ((j + 0.5) / MIRROR - 0.5) * Math.PI, lon = ((i + 0.5) / (MIRROR * 2) - 0.5) * 2 * Math.PI
    places.set([MIDDLE.x, MIDDLE.y, MIDDLE.z, 2, Math.cos(lon) * Math.cos(lat), Math.sin(lat), Math.sin(lon) * Math.cos(lat), Math.PI / MIRROR], at++ * 8)
  }

  console.log(`[bake] ${count} triangles, ${total} places, tree ${(performance.now() - t0).toFixed(0)} ms`)
  const sums = await trace(packed, nodes, places, lamps, samples)

  // --- average, mend the texels nobody can see, group per surface as two vec4 blocks
  const out = new Float16Array(total * 8)
  for (let i = 0; i < total; i++) {
    const n = Math.max(1, sums[i * 12 + 8])
    for (let k = 0; k < 8; k++) sums[i * 12 + k] /= n
    // Mostly the backs of things in sight: this place is inside something.
    sums[i * 12 + 9] = places[i * 8 + 3] > 0 && sums[i * 12 + 9] / n < 0.5 ? 1 : 0
  }
  for (const f of fixed) if (f.shell) { const c = f.mesh.userData.chart; despeckle(sums, c); for (const reach of [1, 2, 4, 8]) calm(sums, c, reach) }
  mend(sums)
  for (const f of fixed) {
    if (f.shell || !f.mesh.geometry.index) continue
    const e = list.find((l) => l[0] === f.key)!
    mendVertices(sums, e[2] / 8, e[1], f.mesh.geometry.index)
    calmVertices(sums, places, e[2] / 8, e[1], f.mesh.geometry.index)
  }
  const texel = ATLAS * ATLAS
  for (let i = 0; i < texel; i++) for (let k = 0; k < 4; k++) { out[i * 4 + k] = sums[i * 12 + k]; out[texel * 4 + i * 4 + k] = sums[i * 12 + 4 + k] }
  for (const [, n, from] of list) for (let i = 0; i < n; i++) {
    const s = (from / 8 + i) * 12
    for (let k = 0; k < 4; k++) { out[from + i * 4 + k] = sums[s + k]; out[from + n * 4 + i * 4 + k] = sums[s + 4 + k] }
  }
  for (let i = 0; i < PROBES * 6; i++) for (let k = 0; k < 8; k++) out[(probeFrom + i) * 8 + k] = sums[(probeFrom + i) * 12 + k]
  for (let i = 0; i < MIRROR * MIRROR * 2; i++) for (let k = 0; k < 8; k++) out[(mirrorFrom + i) * 8 + k] = sums[(mirrorFrom + i) * 12 + k]
  // six bits of mantissa are plenty, and zeros travel light
  const bits = new Uint16Array(out.buffer)
  for (let i = 0; i < bits.length; i++) bits[i] = (bits[i] + 8) & 0xfff0
  let head = JSON.stringify({ probes: probeFrom * 8, mirror: mirrorFrom * 8, list })
  while ((4 + new TextEncoder().encode(head).length) % 4) head += ' '
  const h = new TextEncoder().encode(head)
  const file = new Uint8Array(4 + h.length + out.byteLength)
  new DataView(file.buffer).setUint32(0, h.length, true)
  file.set(h, 4)
  file.set(new Uint8Array(out.buffer), 4 + h.length)
  const zip = new Uint8Array(await new Response(new Blob([file]).stream().pipeThrough(new CompressionStream('gzip'))).arrayBuffer())
  let s = ''
  for (let i = 0; i < zip.length; i += 32768) s += String.fromCharCode(...zip.subarray(i, i + 32768))
  return btoa(s)
}

/** Shell panels carry their own rectangle of the atlas and the plane it lies in. */
function texels(m: THREE.Mesh, places: Float32Array) {
  const { x, y, w, h, scale, o, u, v, n } = m.userData.chart
  for (let j = -1; j <= h; j++) for (let i = -1; i <= w; i++) {
    const a = Math.min(Math.max((i + 0.5) / scale, 0.004), w / scale - 0.004), b = Math.min(Math.max((j + 0.5) / scale, 0.004), h / scale - 0.004)
    const id = ((y + j) * ATLAS + x + i) * 8
    places[id] = o.x + u.x * a + v.x * b; places[id + 1] = o.y + u.y * a + v.y * b; places[id + 2] = o.z + u.z * a + v.z * b
    places[id + 3] = 1
    places[id + 4] = n.x; places[id + 5] = n.y; places[id + 6] = n.z
    for (const [hx, hy, hw, hh] of m.userData.chart.holes) if (a > hx && a < hx + hw && b > hy && b < hy + hh) places[id + 3] = 0
  }
}

/** How far apart two brightnesses may be and still be the same light with different luck. */
const alike = (a: number, b: number, floor = 1e-6) => { const r = Math.log((a + floor) / (b + floor)); return Math.exp(-r * r * 7) }
/** Below this a source is only noise: tube, television, street, sky, and the flame's bounce in and out. */
const FLOOR = [2e-3, 1e-3, 1.5e-3, 1e-2, 1e-3, 1e-3]
const B3 = [0.375, 0.25, 0.0625]
/** One path in ten thousand finds the lamp by itself and leaves a spark. */
function despeckle(s: Float32Array, c: { x: number; y: number; w: number; h: number }) {
  const W = c.w + 2, H = c.h + 2
  const id = (i: number, j: number) => ((c.y - 1 + j) * ATLAS + c.x - 1 + i) * 12
  for (const chans of GROUPS) {
    const old = new Float32Array(W * H).fill(-1)
    for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) if (s[id(i, j) + 9]) old[j * W + i] = bright(s, id(i, j), chans)
    const near: number[] = []
    for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
      const v = old[j * W + i]
      if (v <= 0) continue
      near.length = 0
      for (let y = -1; y <= 1; y++) for (let x = -1; x <= 1; x++) { const X = i + x, Y = j + y; if ((x || y) && X >= 0 && Y >= 0 && X < W && Y < H && old[Y * W + X] >= 0) near.push(old[Y * W + X]) }
      if (near.length < 4) continue
      near.sort((a, b) => b - a)
      const most = near[2] * 1.25
      if (v > most) for (const k of chans) s[id(i, j) + k] *= most / v
    }
  }
}
/** Smooths the luck out of a wall and leaves its shadows alone. */
function calm(s: Float32Array, c: { x: number; y: number; w: number; h: number }, reach: number) {
  const W = c.w + 2, H = c.h + 2
  const old = new Float32Array(W * H * 9)
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) { const from = ((c.y - 1 + j) * ATLAS + c.x - 1 + i) * 12, to = (j * W + i) * 9; for (let k = 0; k < 8; k++) old[to + k] = s[from + k]; old[to + 8] = s[from + 9] }
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
    const me = (j * W + i) * 9
    if (!old[me + 8]) continue
    for (let g = 0; g < GROUPS.length; g++) {
      const chans = GROUPS[g]
      if (reach > 4 && g < 3) continue
      const mine = bright(old, me, chans)
      const sum = [0, 0, 0]
      let all = 0
      for (let y = -2; y <= 2; y++) for (let x = -2; x <= 2; x++) {
        const X = i + x * reach, Y = j + y * reach
        if (X < 0 || Y < 0 || X >= W || Y >= H) continue
        const o = (Y * W + X) * 9
        if (!old[o + 8]) continue
        const w = B3[Math.abs(x)] * B3[Math.abs(y)] * alike(mine, bright(old, o, chans), FLOOR[g])
        all += w
        for (let k = 0; k < chans.length; k++) sum[k] += old[o + chans[k]] * w
      }
      const to = ((c.y - 1 + j) * ATLAS + c.x - 1 + i) * 12
      for (let k = 0; k < chans.length; k++) s[to + chans[k]] = sum[k] / all
    }
  }
}
const GROUPS = [[0, 1, 2], [3], [4], [5], [6], [7]]
const bright = (a: Float32Array, o: number, c: number[]) => { let v = 0; for (const k of c) v += a[o + k]; return v }

/** The same for scans, along their edges, where the surface does not turn. */
function calmVertices(s: Float32Array, places: Float32Array, from: number, count: number, index: THREE.BufferAttribute) {
  for (let pass = 0; pass < 2; pass++) {
    const sum = new Float32Array(count * 14)
    const old = new Float32Array(count * 8)
    for (let i = 0; i < count; i++) for (let k = 0; k < 8; k++) old[i * 8 + k] = s[(from + i) * 12 + k]
    for (let i = 0; i < index.count; i += 3) for (let k = 0; k < 3; k++) for (const o of [1, 2]) {
      const a = index.getX(i + k), b = index.getX(i + ((k + o) % 3)), A = (from + a) * 8, B = (from + b) * 8
      const flat = places[A + 4] * places[B + 4] + places[A + 5] * places[B + 5] + places[A + 6] * places[B + 6]
      if (flat < 0.8) continue
      GROUPS.forEach((c, g) => {
        const w = flat * alike(bright(old, a * 8, c), bright(old, b * 8, c), FLOOR[g]) * 0.5
        for (const ch of c) sum[a * 14 + ch] += old[b * 8 + ch] * w
        sum[a * 14 + 8 + g] += w
      })
    }
    for (let i = 0; i < count; i++) GROUPS.forEach((c, g) => { const w = sum[i * 14 + 8 + g]; for (const ch of c) s[(from + i) * 12 + ch] = (old[i * 8 + ch] + sum[i * 14 + ch]) / (1 + w) })
  }
}

function mend(s: Float32Array) {
  const good = new Uint8Array(ATLAS * ATLAS)
  for (let i = 0; i < good.length; i++) good[i] = s[i * 12 + 9]
  for (let pass = 0; pass < 24; pass++) {
    const was = good.slice()
    for (let y = 0; y < ATLAS; y++) for (let x = 0; x < ATLAS; x++) {
      const i = y * ATLAS + x
      if (was[i]) continue
      let n = 0
      const a = [0, 0, 0, 0, 0, 0, 0, 0]
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1]]) {
        const X = x + dx, Y = y + dy
        if (X < 0 || Y < 0 || X >= ATLAS || Y >= ATLAS || !was[Y * ATLAS + X]) continue
        n++
        for (let k = 0; k < 8; k++) a[k] += s[(Y * ATLAS + X) * 12 + k]
      }
      if (!n) continue
      for (let k = 0; k < 8; k++) s[i * 12 + k] = a[k] / n
      good[i] = 1
    }
  }
}

/** A corner buried in its neighbour borrows light from the corners that can see. */
function mendVertices(s: Float32Array, from: number, count: number, index: THREE.BufferAttribute) {
  const good = new Uint8Array(count)
  let bad = 0
  for (let i = 0; i < count; i++) { good[i] = s[(from + i) * 12 + 9]; if (!good[i]) bad++ }
  if (!bad || bad === count) return
  for (let pass = 0; pass < 8 && bad; pass++) {
    const add = new Map<number, number[]>()
    for (let i = 0; i < index.count; i += 3) for (let k = 0; k < 3; k++) {
      const a = index.getX(i + k)
      if (good[a]) continue
      for (const o of [1, 2]) {
        const b = index.getX(i + ((k + o) % 3))
        if (!good[b]) continue
        let t = add.get(a)
        if (!t) add.set(a, (t = [0, 0, 0, 0, 0, 0, 0, 0, 0]))
        for (let c = 0; c < 8; c++) t[c] += s[(from + b) * 12 + c]
        t[8]++
      }
    }
    for (const [a, t] of add) { for (let c = 0; c < 8; c++) s[(from + a) * 12 + c] = t[c] / t[8]; good[a] = 1; bad-- }
    if (!add.size) break
  }
}

const means = new Map<any, Promise<[number, number, number]>>()
function albedo(mat: any): Promise<[number, number, number]> {
  let m = means.get(mat)
  if (!m) {
    m = (async () => {
      const c = (mat.userData.mean ? new THREE.Color(mat.userData.mean) : mat.color ?? new THREE.Color(1, 1, 1)) as THREE.Color
      if (mat.userData.mean || !mat.map?.image) return [c.r, c.g, c.b]
      const k = document.createElement('canvas')
      k.width = k.height = 16
      const x = k.getContext('2d', { willReadFrequently: true })!
      x.drawImage(mat.map.image, 0, 0, 16, 16)
      const d = x.getImageData(0, 0, 16, 16).data
      const s = [0, 0, 0]
      const l = new THREE.Color()
      for (let i = 0; i < 256; i++) { l.setRGB(d[i * 4] / 255, d[i * 4 + 1] / 255, d[i * 4 + 2] / 255, THREE.SRGBColorSpace); s[0] += l.r; s[1] += l.g; s[2] += l.b }
      return [(s[0] / 256) * c.r, (s[1] / 256) * c.g, (s[2] / 256) * c.b]
    })()
    means.set(mat, m)
  }
  return m
}

async function trace(tris: Float32Array, nodes: Float32Array, places: Float32Array, lamps: Lamp[], samples: number) {
  const adapter = (await navigator.gpu.requestAdapter({ powerPreference: 'high-performance' }))!
  const device = await adapter.requestDevice({ requiredLimits: { maxStorageBufferBindingSize: adapter.limits.maxStorageBufferBindingSize, maxBufferSize: adapter.limits.maxBufferSize } })
  device.addEventListener('uncapturederror', (e) => console.error('[bake] ' + (e as any).error.message))
  const make = (data: Float32Array, usage = GPUBufferUsage.STORAGE) => {
    const b = device.createBuffer({ size: Math.max(16, data.byteLength), usage: usage | GPUBufferUsage.COPY_DST })
    device.queue.writeBuffer(b, 0, data as any)
    return b
  }
  const n = places.length / 8
  const bulbs = new Float32Array(Math.max(1, lamps.length) * 4)
  lamps.forEach((l, i) => bulbs.set([l.at.x, l.at.y, l.at.z, l.power], i * 4))
  const sums = device.createBuffer({ size: n * 48, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC })
  const run = device.createBuffer({ size: 16, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST })
  const buffers = [make(tris), make(nodes), make(places), make(bulbs), sums]
  const module = device.createShaderModule({ code: wgsl(lamps.length) })
  for (const m of (await module.getCompilationInfo()).messages) if (m.type === 'error') console.error(`[bake] ${m.lineNum}: ${m.message}`)
  const pipe = await device.createComputePipelineAsync({ layout: 'auto', compute: { module, entryPoint: 'main' } })
  const bind = device.createBindGroup({ layout: pipe.getBindGroupLayout(0), entries: [...buffers.map((buffer, binding) => ({ binding, resource: { buffer } })), { binding: 5, resource: { buffer: run } }] })
  const each = 8
  const chunk = 65536
  for (let f = 0; f < Math.ceil(samples / each); f++) {
    for (let from = 0; from < n; from += chunk) {
      device.queue.writeBuffer(run, 0, new Uint32Array([f, each, from, n]))
      const e = device.createCommandEncoder()
      const c = e.beginComputePass()
      c.setPipeline(pipe)
      c.setBindGroup(0, bind)
      c.dispatchWorkgroups(Math.ceil(Math.min(chunk, n - from) / 64))
      c.end()
      device.queue.submit([e.finish()])
      await device.queue.onSubmittedWorkDone()
    }
  }
  const read = device.createBuffer({ size: n * 48, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ })
  const e = device.createCommandEncoder()
  e.copyBufferToBuffer(sums, 0, read, 0, n * 48)
  device.queue.submit([e.finish()])
  await read.mapAsync(GPUMapMode.READ)
  const out = new Float32Array(read.getMappedRange().slice(0))
  device.destroy()
  return out
}

const vec = (p: THREE.Vector3) => `vec3f(${p.x.toFixed(4)}, ${p.y.toFixed(4)}, ${p.z.toFixed(4)})`
const wgsl = (lamps: number) => {
  const right = new THREE.Vector3(Math.cos(SCREEN.turn), 0, -Math.sin(SCREEN.turn)).multiplyScalar(SCREEN.w / 2)
  const face = new THREE.Vector3(Math.sin(SCREEN.turn), 0, Math.cos(SCREEN.turn))
  return /* wgsl */`
struct Tri { a: vec4f, b: vec4f, c: vec4f, d: vec4f }
struct Node { lo: vec3f, left: u32, hi: vec3f, count: u32 }
struct Place { p: vec4f, n: vec4f }
struct Sum { a: vec4f, b: vec4f, c: vec4f }
struct Run { frame: u32, each: u32, start: u32, total: u32 }
@group(0) @binding(0) var<storage, read> tris: array<Tri>;
@group(0) @binding(1) var<storage, read> nodes: array<Node>;
@group(0) @binding(2) var<storage, read> places: array<Place>;
@group(0) @binding(3) var<storage, read> lamps: array<vec4f>;
@group(0) @binding(4) var<storage, read_write> sums: array<Sum>;
@group(0) @binding(5) var<uniform> run: Run;
const PI = 3.14159265;
var<private> seed: u32;
fn rnd() -> f32 {
  seed = seed * 747796405u + 2891336453u;
  let w = ((seed >> ((seed >> 28u) + 4u)) ^ seed) * 277803737u;
  return f32((w >> 22u) ^ w) / 4294967296.0;
}
fn slab(o: vec3f, inv: vec3f, lo: vec3f, hi: vec3f, far: f32) -> f32 {
  let a = (lo - o) * inv; let b = (hi - o) * inv;
  let t0 = max(max(min(a.x, b.x), min(a.y, b.y)), max(min(a.z, b.z), 0.0));
  let t1 = min(min(max(a.x, b.x), max(a.y, b.y)), min(max(a.z, b.z), far));
  return select(1e30, t0, t0 <= t1);
}
var<private> hitTri: u32;
fn hitRay(o: vec3f, d: vec3f, limit: f32, quick: bool) -> f32 {
  let inv = 1.0 / select(d, vec3f(1e-9), abs(d) < vec3f(1e-9));
  var far = limit;
  var stack: array<u32, 48>;
  var top = 0u; var at = 0u;
  hitTri = 0xffffffffu;
  loop {
    let n = nodes[at];
    if (n.count > 0u) {
      for (var i = n.left; i < n.left + n.count; i++) {
        let e1 = tris[i].b.xyz; let e2 = tris[i].c.xyz;
        let p = cross(d, e2);
        let det = dot(e1, p);
        if (abs(det) < 1e-12) { continue; }
        let s = o - tris[i].a.xyz;
        let u = dot(s, p) / det;
        if (u < 0.0 || u > 1.0) { continue; }
        let q = cross(s, e1);
        let v = dot(d, q) / det;
        if (v < 0.0 || u + v > 1.0) { continue; }
        let t = dot(e2, q) / det;
        if (t > 0.0002 && t < far) { far = t; hitTri = i; if (quick) { return t; } }
      }
      if (top == 0u) { break; }
      top--; at = stack[top];
      continue;
    }
    let l = n.left;
    let tl = slab(o, inv, nodes[l].lo, nodes[l].hi, far);
    let tr = slab(o, inv, nodes[l + 1u].lo, nodes[l + 1u].hi, far);
    if (tl > 1e29 && tr > 1e29) { if (top == 0u) { break; } top--; at = stack[top]; continue; }
    if (tl < tr) { at = l; if (tr < 1e29) { stack[top] = l + 1u; top++; } }
    else { at = l + 1u; if (tl < 1e29) { stack[top] = l; top++; } }
  }
  return select(1e30, far, hitTri != 0xffffffffu);
}
fn clear(o: vec3f, to: vec3f) -> f32 {
  let d = to - o; let l = length(d);
  return select(0.0, 1.0, hitRay(o, d / l, l - 0.004, true) > 1e29);
}
fn cosine(n: vec3f) -> vec3f {
  let r = sqrt(rnd()); let a = rnd() * 2.0 * PI;
  let up = select(vec3f(0.0, 1.0, 0.0), vec3f(1.0, 0.0, 0.0), abs(n.y) > 0.9);
  let t = normalize(cross(up, n)); let b = cross(n, t);
  return normalize(t * r * cos(a) + b * r * sin(a) + n * sqrt(max(0.0, 1.0 - r * r)));
}
// near: keeps a bounce that lands right beside a lamp from outshouting ten thousand that did not
fn point(p: vec3f, n: vec3f, l: vec3f, near: f32) -> f32 {
  let d = l - p; let r2 = max(dot(d, d), near); let c = dot(n, d) / sqrt(r2);
  if (c <= 0.0) { return 0.0; }
  return c / r2 * clear(p, l);
}
fn streetLamp(p: vec3f, n: vec3f) -> f32 {
  let count = arrayLength(&lamps);
  var sum = 0.0; var pick = vec3f(0.0);
  for (var i = 0; i < 8; i++) {
    let k = lamps[min(count - 1u, u32(rnd() * f32(count)))];
    let d = k.xyz - p; let r2 = max(dot(d, d), 0.05); let r = sqrt(r2);
    let down = select(1.0, clamp(d.y / r * 1.6 + 0.25, 0.0, 1.0), k.w > 0.0);
    let w = abs(k.w) * down * max(0.0, dot(n, d) / r) / r2;
    if (w > 0.0) { sum += w; if (rnd() * sum < w) { pick = k.xyz; } }
  }
  if (sum <= 0.0) { return 0.0; }
  return sum / 8.0 * f32(count) * clear(p, pick);
}
fn skyLight(y: f32) -> f32 { return PI * (0.85 + 0.9 * exp(-max(y, 0.0) * 5.0)); }
fn cityGlow(y: f32) -> f32 { return PI * (0.012 + 0.05 * exp(-max(y, 0.0) * 5.0)); }
@compute @workgroup_size(64) fn main(@builtin(global_invocation_id) id: vec3u) {
  let me = run.start + id.x;
  if (me >= run.total) { return; }
  let place = places[me];
  if (place.p.w < 0.5) { return; }
  seed = me * 1973u + run.frame * 926699u + 77u;
  _ = rnd();
  var home = vec3f(0.0); var tv = 0.0; var street = 0.0; var sky = 0.0; var inside = 0.0; var outside = 0.0; var back = 0.0;
  let tubeA = ${vec(TUBE.a)}; let tubeB = ${vec(TUBE.b)};
  let axis = normalize(tubeB - tubeA);
  for (var s = 0u; s < run.each; s++) {
    var n = place.n.xyz;
    var p = place.p.xyz + n * 0.004;
    var thr = vec3f(1.0);
    var night = 1.0;
    if (place.p.w > 1.5) {
      // a picture rather than a place: first find what is there, and whether it shines by itself
      let o = place.p.xyz; let jit = place.n.w;
      let e = normalize(place.n.xyz + (vec3f(rnd(), rnd(), rnd()) - 0.5) * jit);
      let first = hitRay(o, e, 1e29, false);
      let m0 = tubeA - o; let across = normalize(cross(e, axis)); let gap = abs(dot(m0, across));
      let along = cross(axis, across); let u = (dot(m0, along)) / dot(e, along); let at = dot(o + e * u - tubeA, axis);
      if (gap < 0.013 && u > 0.0 && at > 0.0 && at < distance(tubeA, tubeB)) { home += vec3f(0.86, 1.0, 0.98) / (0.026 * distance(tubeA, tubeB)); continue; }
      let sc = ${vec(SCREEN.c)}; let sn = ${vec(face)}; let sr = ${vec(right)};
      let v = dot(sc - o, sn) / dot(e, sn);
      if (v > 0.0 && dot(e, sn) < 0.0) { let q = o + e * v - sc; if (abs(dot(q, sr)) < dot(sr, sr) && abs(q.y) < ${(SCREEN.h / 2).toFixed(4)}) { tv += ${(1 / (SCREEN.w * SCREEN.h)).toFixed(3)}; continue; } }
      if (first > 1e29) { if (e.y > 0.0) { sky += 0.04 * skyLight(e.y) / PI; street += cityGlow(e.y) / PI; } continue; }
      let h = tris[hitTri];
      street += h.d.x;
      n = normalize(cross(h.b.xyz, h.c.xyz)); if (dot(n, e) > 0.0) { n = -n; }
      p = o + e * first + n * 0.0015;
      thr = vec3f(h.a.w, h.b.w, h.c.w) / PI;
      if (p.z < -2.62) { night = 0.1; }
    }
    let sky0 = sky;
    for (var b = 0; b < 5; b++) {
      let grey = dot(thr, vec3f(0.3, 0.5, 0.2));
      let near = select(0.12, 0.0009, b == 0);
      // the tube: one candela broadside, spread along its length
      { let l = mix(tubeA, tubeB, rnd()) + vec3f(0.0, 0.0, 0.016);
        let d = normalize(l - p);
        home += thr * vec3f(0.86, 1.0, 0.98) * point(p, n, l, near) * sqrt(max(0.0, 1.0 - dot(d, axis) * dot(d, axis))); }
      home += thr * vec3f(1.0, 0.62, 0.28) * 0.35 * point(p, n, ${vec(BULB)}, near);
      { let l = ${vec(SCREEN.c)} + ${vec(right)} * (rnd() * 2.0 - 1.0) + vec3f(0.0, ${(SCREEN.h / 2).toFixed(4)}, 0.0) * (rnd() * 2.0 - 1.0);
        let face = max(0.0, dot(normalize(p - l), ${vec(face)}));
        if (face > 0.0) { tv += grey * face * point(p, n, l, near); } }
      ${lamps ? 'street += grey * streetLamp(p, n);' : ''}
      if (b > 0 || place.p.w > 1.5) {
        inside += grey * point(p, n, ${vec(PLATE_IN)} + vec3f(0.0, 0.14, 0.0), 0.05);
        outside += grey * point(p, n, ${vec(PLATE_OUT)} + vec3f(-0.3, 0.72, 0.12), 0.05);
      }
      // from well inside the room the only sky is the door: aim for it
      let gate = vec3f(${DOOR.x0.toFixed(3)} + rnd() * ${(DOOR.x1 - DOOR.x0).toFixed(3)}, rnd() * ${DOOR.h.toFixed(3)}, ${(ROOM.z0 - 0.1).toFixed(3)});
      let aim = gate - p;
      let indoors = p.z > ${(ROOM.z0 + 0.7).toFixed(3)};
      if (indoors) {
        let r2 = dot(aim, aim); let e = aim / sqrt(r2);
        let c = dot(n, e) * -e.z;
        if (c > 0.0) {
          let k = grey * c * ${((DOOR.x1 - DOOR.x0) * DOOR.h).toFixed(4)} / r2 / PI;
          let u = hitRay(p, e, 1e29, false);
          if (u > 1e29) { if (e.y > 0.0) { sky += k * skyLight(e.y); street += k * cityGlow(e.y); } }
          else {
            let q0 = p + e * u;
            if (q0.z < ${(ROOM.z0 - 0.12).toFixed(3)}) {
              // what the light outside does to whatever is seen through the door
              let w = tris[hitTri];
              var m = normalize(cross(w.b.xyz, w.c.xyz)); if (dot(m, e) > 0.0) { m = -m; }
              let q = q0 + m * 0.0015;
              let g2 = k * dot(vec3f(w.a.w, w.b.w, w.c.w), vec3f(0.3, 0.5, 0.2)) * 1.2;
              street += k * PI * w.d.x;
              ${lamps ? 'street += g2 * streetLamp(q, m);' : ''}
              outside += g2 * point(q, m, ${vec(PLATE_OUT)} + vec3f(-0.3, 0.72, 0.12), 0.05);
              let d2 = cosine(m);
              if (d2.y > 0.0 && hitRay(q, d2, 1e29, true) > 1e29) { sky += g2 * skyLight(d2.y); street += g2 * cityGlow(d2.y); }
            }
          }
        }
      }
      let d = cosine(n);
      let t = hitRay(p, d, 1e29, false);
      if (t > 1e29) {
        if (d.y > 0.0 && !indoors) { sky += grey * skyLight(d.y); street += grey * cityGlow(d.y); }
        break;
      }
      // the door has been counted already
      if (indoors && p.z + d.z * t < ${(ROOM.z0 - 0.12).toFixed(3)}) { break; }
      let h = tris[hitTri];
      if (h.d.x > 0.0) { street += grey * PI * h.d.x; }
      var m = normalize(cross(h.b.xyz, h.c.xyz));
      if (dot(m, d) > 0.0) { m = -m; if (b == 0) { back += 1.0; } }
      p = p + d * t + m * 0.0015;
      n = m;
      thr *= vec3f(h.a.w, h.b.w, h.c.w);
      if (b > 1) { let keep = clamp(max(thr.x, max(thr.y, thr.z)) * 1.6, 0.1, 1.0); if (rnd() > keep) { break; } thr /= keep; }
    }
    sky = sky0 + (sky - sky0) * night;
  }
  sums[me].a += vec4f(home, tv);
  sums[me].b += vec4f(street, sky, inside, outside);
  sums[me].c += vec4f(f32(run.each), back, 0.0, 0.0);
}`
}
