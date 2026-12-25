// Takes triangles out of the packed car where nobody would miss them, keeping shape, light and seams. Run after pack.ts.
import { copyFileSync, existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { MeshoptSimplifier } from 'meshoptimizer'

const root = resolve(import.meta.dirname, '../../..')
const file = join(root, 'public/worlds/backseat/car.bin'), full = join(root, '.shots/backseat-bake/car.full.bin')
if (process.argv.includes('--new') || !existsSync(full)) copyFileSync(file, full)
await MeshoptSimplifier.ready
const raw = readFileSync(full), buf = raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength) as ArrayBuffer
const n = new Uint32Array(buf, 0, 1)[0], head = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, n))), base = 4 + n
/** Metres of error each thing can hide, by how near and how bright it is. */
const ERR: Record<string, number> = {
  blanket: 0.00022, hem: 0.0003, thread: 0.0001, doorThread: 0.0001, coatThread: 0.00008, door: 0.0007, pillars: 0.0008, seals: 0.0012, webbing: 0.0009, seat: 0.0007, cards: 0.0004, headliner: 0.00025, bench: 0.0012, wall: 0.003, rails: 0.0009, grabs: 0.0006, headrest: 0.0009,
  wheel: 0.0014, gear: 0.0012, slats: 0.001, dash: 0.002, belts: 0.0012, seatPlastic: 0.0012, body: 0.0025, coat: 0.0004, wheels: 0.003, bodyTrim: 0.003, bodyLamps: 0.002, piping: 0.0006, pocket: 0.0008, comic: 0.0008, atlas: 0.0008,
}
const chunks: Uint8Array[] = []
let at = 0, before = 0, after = 0
const put = (a: ArrayBufferView) => { const pad = (4 - (at % 4)) % 4; if (pad) { chunks.push(new Uint8Array(pad)); at += pad } const o = at; chunks.push(new Uint8Array(a.buffer, a.byteOffset, a.byteLength)); at += a.byteLength; return o }
for (const [name, p] of Object.entries(head.meshes) as [string, any][]) {
  const P = new Float32Array(buf, base + p.position, p.v * 3), N = new Int16Array(buf, base + p.normal, p.v * 4), U = new Float32Array(buf, base + p.uv, p.v * 2)
  const L = p.light.map((q: number) => new Uint8Array(buf, base + q, p.v * 4)) as Uint8Array[]
  const index = Uint32Array.from(p.wide ? new Uint32Array(buf, base + p.index, p.i) : new Uint16Array(buf, base + p.index, p.i))
  const scale = MeshoptSimplifier.getScale(P, 3)
  const A = new Float32Array(p.v * 7)
  for (let i = 0; i < p.v; i++) { for (let k = 0; k < 3; k++) A[i * 7 + k] = N[i * 4 + k] / 32767; for (let k = 0; k < 4; k++) A[i * 7 + 3 + k] = L[0][i * 4 + k] / 255 }
  const err = ERR[name] ?? 0.0007
  const [ix] = MeshoptSimplifier.simplifyWithAttributes(index, P, 3, A, 7, [0.012, 0.012, 0.012, 0.02, 0.02, 0.02, 0.02].map((x) => x / scale), null, 0, err / scale, [])
  const map = new Int32Array(p.v).fill(-1), order: number[] = [], out = new Uint32Array(ix.length)
  for (let i = 0; i < ix.length; i++) { if (map[ix[i]] < 0) { map[ix[i]] = order.length; order.push(ix[i]) } out[i] = map[ix[i]] }
  const v = order.length
  const pick = <T extends Float32Array | Int16Array | Uint8Array>(a: T, w: number): T => { const r = new (a.constructor as any)(v * w) as T; order.forEach((s, d) => { for (let k = 0; k < w; k++) r[d * w + k] = a[s * w + k] }); return r }
  before += (p.i / 3) * p.light.length; after += (out.length / 3) * p.light.length
  console.log(name.padEnd(13), p.i / 3, '->', out.length / 3)
  Object.assign(p, { v, i: out.length, wide: v >= 65536, position: put(pick(P, 3)), normal: put(pick(N, 4)), uv: put(pick(U, 2)), index: put(v < 65536 ? new Uint16Array(out) : out), light: L.map((l) => put(pick(l, 4))) })
}
const [gx, gy, gz] = head.grid.dim
head.grid.at = put(new Float32Array(buf, base + head.grid.at, gx * gy * gz * 16))
let json = JSON.stringify(head)
while (json.length % 4) json += ' '
const H = Buffer.from(json)
writeFileSync(file, Buffer.concat([Buffer.from(new Uint32Array([H.length]).buffer), H, ...chunks]))
console.log(before, '->', after, (at / 1e6).toFixed(2) + ' MB')
