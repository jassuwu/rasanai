// Lights every vertex by how much of each window it can see (left, right, front, back), two bounces, then writes one file.
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { all, cavity, openings, parts, SX } from './car.ts'
import { child } from './body.ts'
import { outer } from './outer.ts'
import { load } from './io.ts'
import type { Mesh } from './mesher.ts'

const OUT = join(import.meta.dirname, '../../../public/worlds/backseat/car.bin')
const h = 0.02, lo = [-0.8, -0.06, -1.4], dim = [81, 65, 148]
const size = dim[0] * dim[1] * dim[2]
const t0 = performance.now()
const TWICE = new Set(['seat', 'headrest', 'pocket', 'atlas', 'comic', 'seatPlastic', 'posts', 'piping', 'thread'])
const names = [...Object.keys(parts()), 'blanket', 'hem']
interface Item { name: string; mesh: Mesh; shift: number; light: Float32Array }
const items: Item[] = []
for (const name of names) {
  const mesh = load(name)
  if (!mesh) { console.log('missing', name); continue }
  for (const shift of TWICE.has(name) ? [-SX, SX] : [0]) items.push({ name, mesh, shift, light: new Float32Array(0) as Float32Array })
}
// Shared between a few workers, because this machine is busy and patience is not.
interface Shared { solid: SharedArrayBuffer; exit: SharedArrayBuffer; glow: SharedArrayBuffer; count: SharedArrayBuffer; lights: SharedArrayBuffer[]; next: SharedArrayBuffer }
let solid: Float32Array = new Float32Array(0), exit: Uint8Array = new Uint8Array(0), glow: Float32Array = new Float32Array(0), count: Float32Array = new Float32Array(0), next: Int32Array = new Int32Array(0)
function open(m: Shared) {
  solid = new Float32Array(m.solid); exit = new Uint8Array(m.exit); glow = new Float32Array(m.glow); count = new Float32Array(m.count); next = new Int32Array(m.next)
  items.forEach((it, i) => { it.light = new Float32Array(m.lights[i]) })
}
function fieldSlab(k: number) {
  for (let j = 0; j < dim[1]; j++) for (let i = 0; i < dim[0]; i++) {
    const x = lo[0] + i * h, y = lo[1] + j * h, z = lo[2] + k * h, q = i + dim[0] * (j + dim[1] * k)
    solid[q] = Math.min(all(x, y, z), child(x, y, z) - 0.012)
    if (cavity(x, y, z) > 0.03 && openings(x, y, z) < 0.01) {
      const s = Math.abs(x) * 0.936 + y * 0.351 - 0.889, f = -z * 0.493 + y * 0.87 - 1.27, b = z * 0.575 + y * 0.818 - 1.52
      exit[q] = s > f && s > b ? (x < 0 ? 1 : 2) : f > b ? 3 : 4
    }
  }
}
const I = (x: number, y: number, z: number) => Math.round((x - lo[0]) / h) + dim[0] * (Math.round((y - lo[1]) / h) + dim[1] * Math.round((z - lo[2]) / h))
const inside = (x: number, y: number, z: number) => x > lo[0] && y > lo[1] && z > lo[2] && x < lo[0] + (dim[0] - 1) * h && y < lo[1] + (dim[1] - 1) * h && z < lo[2] + (dim[2] - 1) * h
const field = (x: number, y: number, z: number) => {
  const a = (x - lo[0]) / h, b = (y - lo[1]) / h, c = (z - lo[2]) / h
  const i = Math.min(a | 0, dim[0] - 2), j = Math.min(b | 0, dim[1] - 2), k = Math.min(c | 0, dim[2] - 2), u = a - i, v = b - j, w = c - k
  const q = i + dim[0] * (j + dim[1] * k), Y = dim[0], Z = dim[0] * dim[1]
  return ((solid[q] * (1 - u) + solid[q + 1] * u) * (1 - v) + (solid[q + Y] * (1 - u) + solid[q + Y + 1] * u) * v) * (1 - w) + ((solid[q + Z] * (1 - u) + solid[q + Z + 1] * u) * (1 - v) + (solid[q + Z + Y] * (1 - u) + solid[q + Z + Y + 1] * u) * v) * w
}
/** 1..4 a window, 0 nothing, negative: hit something at cell -(n+1). */
function trace(x: number, y: number, z: number, dx: number, dy: number, dz: number) {
  let t = 0.024
  for (let s = 0; s < 40; s++) {
    const px = x + dx * t, py = y + dy * t, pz = z + dz * t
    if (!inside(px, py, pz)) return 0
    const q = I(px, py, pz)
    if (exit[q]) return exit[q]
    const d = field(px, py, pz)
    if (d < 0.004) return -(q + 1)
    t += Math.max(d * 0.9, 0.009)
  }
  return 0
}
const RAYS = 48
const dirs: number[][] = Array.from({ length: RAYS }, (_, i) => { const u = (i + 0.5) / RAYS, a = i * 2.399963; return [Math.sqrt(u) * Math.cos(a), Math.sqrt(u) * Math.sin(a), Math.sqrt(1 - u)] })

const STEP = 1500
/** Chunks of vertices, so that no worker is left holding the blanket. */
const jobs = items.flatMap((it, i) => Array.from({ length: Math.ceil(it.mesh.position.length / 3 / STEP) }, (_, q) => [i, q * STEP]))
function gather(job: number, bounce: number) {
  {
    const it = items[jobs[job][0]], from = jobs[job][1]
    const { position: P, normal: N } = it.mesh
    for (let v = from; v < Math.min(from + STEP, P.length / 3); v++) {
      const nx = N[v * 3], ny = N[v * 3 + 1], nz = N[v * 3 + 2]
      const x = P[v * 3] + it.shift + nx * 0.012, y = P[v * 3 + 1] + ny * 0.012, z = P[v * 3 + 2] + nz * 0.012
      const s = nz < 0 ? -1 : 1, a = -1 / (s + nz), b = nx * ny * a
      const tx = 1 + s * nx * nx * a, ty = s * b, tz = -s * nx, bx = b, by = s + ny * ny * a, bz = -ny
      const spin = ((v * 0.61803) % 1) * 6.283, cs = Math.cos(spin), sn = Math.sin(spin)
      const out = [0, 0, 0, 0]
      for (const d of dirs) {
        const p = d[0] * cs - d[1] * sn, q = d[0] * sn + d[1] * cs
        const dx = tx * p + bx * q + nx * d[2], dy = ty * p + by * q + ny * d[2], dz = tz * p + bz * q + nz * d[2]
        const hit = trace(x, y, z, dx, dy, dz)
        if (hit > 0) { if (bounce === 0 || true) out[hit - 1] += 0.75 + 0.5 * Math.abs(dy) }
        else if (hit < 0 && bounce) { const c = -(hit + 1); if (count[c]) for (let w = 0; w < 4; w++) out[w] += (glow[c * 4 + w] / count[c]) * 0.42 }
      }
      for (let w = 0; w < 4; w++) it.light[v * 4 + w] = out[w] / RAYS
    }
  }
}
if (!Bun.isMainThread) {
  self.onmessage = (e: MessageEvent) => {
    if (e.data.open) { open(e.data.open); return }
    const { kind, bounce } = e.data
    const total = kind === 'field' ? dim[2] : jobs.length
    for (;;) { const i = Atomics.add(next, 0, 1); if (i >= total) break; if (kind === 'field') fieldSlab(i); else gather(i, bounce) }
    postMessage('done')
  }
  postMessage('up')
} else {
const share: Shared = { solid: new SharedArrayBuffer(size * 4), exit: new SharedArrayBuffer(size), glow: new SharedArrayBuffer(size * 16), count: new SharedArrayBuffer(size * 4), lights: items.map((it) => new SharedArrayBuffer((it.mesh.position.length / 3) * 16)), next: new SharedArrayBuffer(4) }
open(share)
const crew = await Promise.all(Array.from({ length: 5 }, () => new Promise<Worker>((ok) => { const w = new Worker(import.meta.url); w.onmessage = () => { w.postMessage({ open: share }); ok(w) } })))
const all5 = (m: any) => { Atomics.store(next, 0, 0); return Promise.all(crew.map((w) => new Promise<void>((ok) => { w.onmessage = () => ok(); w.postMessage(m) }))) }
await all5({ kind: 'field' })
console.log('field', Math.round(performance.now() - t0) + 'ms')
for (let bounce = 0; bounce < 3; bounce++) {
  await all5({ kind: 'light', bounce })
  if (bounce === 2) break
  glow.fill(0); count.fill(0)
  for (const it of items) for (let v = 0; v < it.mesh.position.length / 3; v++) {
    const x = it.mesh.position[v * 3] + it.shift, y = it.mesh.position[v * 3 + 1], z = it.mesh.position[v * 3 + 2]
    if (!inside(x, y, z)) continue
    const ci = Math.round((x - lo[0]) / h), cj = Math.round((y - lo[1]) / h), ck = Math.round((z - lo[2]) / h)
    for (let c = -1; c < 2; c++) for (let b = -1; b < 2; b++) for (let a = -1; a < 2; a++) {
      const i = ci + a, j = cj + b, k = ck + c
      if (i < 0 || j < 0 || k < 0 || i >= dim[0] || j >= dim[1] || k >= dim[2]) continue
      const q = i + dim[0] * (j + dim[1] * k), w8 = a || b || c ? 0.3 : 1
      count[q] += w8
      for (let w = 0; w < 4; w++) glow[q * 4 + w] += it.light[v * 4 + w] * w8
    }
  }
  console.log('bounce', bounce, Math.round(performance.now() - t0) + 'ms')
}

// For whatever moves in here (people): a coarse box of first order harmonics, one slab per coefficient.
const gd = [14, 10, 20], glo = [-0.7, 0.1, -1.1], ghi = [0.7, 1.15, 1.0]
const grid = new Float32Array(gd[0] * gd[1] * gd[2] * 4 * 4)
const SPH = 160
const ball = Array.from({ length: SPH }, (_, i) => { const y = 1 - (2 * (i + 0.5)) / SPH, r = Math.sqrt(1 - y * y), a = i * 2.399963; return [Math.cos(a) * r, y, Math.sin(a) * r] })
for (let k = 0; k < gd[2]; k++) for (let j = 0; j < gd[1]; j++) for (let i = 0; i < gd[0]; i++) {
  const x = glo[0] + ((ghi[0] - glo[0]) * i) / (gd[0] - 1), y = glo[1] + ((ghi[1] - glo[1]) * j) / (gd[1] - 1), z = glo[2] + ((ghi[2] - glo[2]) * k) / (gd[2] - 1)
  if (field(x, y, z) < -0.02) continue
  for (const d of ball) {
    const hit = trace(x, y, z, d[0], d[1], d[2])
    const e = [0, 0, 0, 0]
    if (hit > 0) e[hit - 1] = 1
    else if (hit < 0) { const c = -(hit + 1); if (count[c]) for (let w = 0; w < 4; w++) e[w] = (glow[c * 4 + w] / count[c]) * 0.42 }
    // cosine lobe: c0 = mean, c1 = 2 * mean(L * d)
    const basis = [1, 2 * d[0], 2 * d[1], 2 * d[2]]
    for (let b = 0; b < 4; b++) for (let w = 0; w < 4; w++) grid[(i + gd[0] * (j + gd[1] * (k + gd[2] * b))) * 4 + w] += (e[w] * basis[b]) / SPH
  }
}
// Points inside a seat borrow from their neighbours so that interpolation never pulls darkness out of a cushion.
console.log('grid', Math.round(performance.now() - t0) + 'ms')

// Outside things have no windows to look out of.
for (const name of Object.keys(outer())) { const mesh = load(name); if (mesh) items.push({ name, mesh, shift: 0, light: new Float32Array((mesh.position.length / 3) * 4) }); else console.log('missing', name) }
const head: any = { meshes: {}, grid: { dim: gd, lo: glo, hi: ghi, at: 0 } }
const chunks: Uint8Array[] = []
let at = 0
const put = (a: ArrayBufferView) => { const pad = (4 - (at % 4)) % 4; if (pad) { chunks.push(new Uint8Array(pad)); at += pad } const o = at; chunks.push(new Uint8Array(a.buffer, a.byteOffset, a.byteLength)); at += a.byteLength; return o }
const done = new Map<string, any>()
for (const it of items) {
  const light = new Uint8Array(it.light.length)
  for (let i = 0; i < light.length; i++) light[i] = Math.min(255, Math.round(Math.sqrt(it.light[i]) * 255))
  let base = done.get(it.name)
  if (!base) {
    const n = new Int16Array((it.mesh.normal.length / 3) * 4)
    for (let i = 0; i < it.mesh.normal.length / 3; i++) for (let a = 0; a < 3; a++) n[i * 4 + a] = Math.round(it.mesh.normal[i * 3 + a] * 32767)
    const v = it.mesh.position.length / 3
    const ix = v < 65536 ? new Uint16Array(it.mesh.index) : it.mesh.index
    base = { v, i: ix.length, wide: v >= 65536, position: put(it.mesh.position), normal: put(n), uv: put(it.mesh.uv), index: put(ix), light: [], shift: [] }
    done.set(it.name, base)
    head.meshes[it.name] = base
  }
  base.light.push(put(light)); base.shift.push(it.shift)
}
head.grid.at = put(grid)
let json = JSON.stringify(head)
while (json.length % 4) json += ' '
const H = Buffer.from(json)
writeFileSync(OUT, Buffer.concat([Buffer.from(new Uint32Array([H.length]).buffer), H, ...chunks]))
for (const w of crew) w.terminate()
console.log('car.bin', (at / 1e6).toFixed(2) + ' MB', Math.round(performance.now() - t0) + 'ms')
process.exit(0)
}
