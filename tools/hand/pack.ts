import { deflateRawSync } from 'node:zlib'
import type { CapsuleSpec, Header, JointSpec, PadSpec } from '../../src/core/hand/asset.ts'

export interface Packable {
  position: Float32Array; normal: Float32Array; uv: Float32Array; tangent?: Float32Array
  skinIndex: Uint8Array; skinWeight: Float32Array
  /** thickness and curvature, 0..1 */
  flesh?: Float32Array
  /** one index list per material group */
  groups: { name: string; index: number[] | Uint32Array }[]
  joints: JointSpec[]; pads: Record<string, PadSpec>; capsules: CapsuleSpec[]
  morphs?: { name: string; position: Float32Array; normal: Float32Array }[]
  extra?: Header['extra']
}

export function pack(m: Packable): Uint8Array {
  const N = m.position.length / 3
  for (const [n, a] of Object.entries({ position: m.position, normal: m.normal, uv: m.uv, skinWeight: m.skinWeight })) { const i = a.findIndex((v) => !Number.isFinite(v)); if (i >= 0) throw new Error(`${n}[${i}] is not a number`) }
  const box = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity]
  for (let i = 0; i < N * 3; i++) { box[i % 3] = Math.min(box[i % 3], m.position[i]); box[3 + (i % 3)] = Math.max(box[3 + (i % 3)], m.position[i]) }
  const arrays: { name: string; type: Header['arrays'][0]['type']; size: number; data: ArrayBufferView & ArrayLike<number> }[] = []
  const put = (name: string, type: Header['arrays'][0]['type'], size: number, data: any) => arrays.push({ name, type, size, data })
  put('position', 'u16', 3, Uint16Array.from(m.position, (v, i) => Math.round(((v - box[i % 3]) / (box[3 + (i % 3)] - box[i % 3])) * 65535)))
  put('normal', 'i16', 3, Int16Array.from(m.normal, (v) => Math.round(v * 32767)))
  put('uv', 'u16', 2, Uint16Array.from(m.uv, (v) => Math.round(Math.min(1, Math.max(0, v)) * 65535)))
  if (m.tangent) put('tangent', 'i8', 4, Int8Array.from(m.tangent, (v) => Math.round(v * 127)))
  if (m.flesh) put('flesh', 'u8', 2, Uint8Array.from(m.flesh, (v) => Math.round(v * 255)))
  put('skinIndex', 'u8', 4, m.skinIndex)
  const w = new Uint8Array(N * 4)
  for (let i = 0; i < N; i++) {
    let sum = 0, big = 0
    for (let k = 0; k < 4; k++) { w[i * 4 + k] = Math.round(m.skinWeight[i * 4 + k] * 255); sum += w[i * 4 + k]; if (w[i * 4 + k] > w[i * 4 + big]) big = k }
    w[i * 4 + big] += 255 - sum
  }
  put('skinWeight', 'u8', 4, w)
  const all = m.groups.flatMap((g) => Array.from(g.index))
  put('index', N > 65535 ? 'u32' : 'u16', 3, N > 65535 ? Uint32Array.from(all) : Uint16Array.from(all))
  const morphs: Header['morphs'] = [], mi: number[] = [], mp: number[] = [], mn: number[] = []
  for (const t of m.morphs ?? []) {
    let range = 0, count = 0
    for (const v of t.position) range = Math.max(range, Math.abs(v))
    range = Math.max(range, 1e-6)
    for (let i = 0; i < N; i++) {
      const p = [0, 1, 2].map((k) => t.position[i * 3 + k]), n = [0, 1, 2].map((k) => t.normal[i * 3 + k])
      if (Math.hypot(...p) < 1.5e-5 && Math.hypot(...n) < 0.03) continue
      count++; mi.push(i)
      for (let k = 0; k < 3; k++) { mp.push(Math.round((p[k] / range) * 32767)); mn.push(Math.max(-127, Math.min(127, Math.round(n[k] * 63)))) }
    }
    morphs.push({ name: t.name, count, range })
  }
  if (morphs.length) { put('morphIndex', N > 65535 ? 'u32' : 'u16', 1, N > 65535 ? Uint32Array.from(mi) : Uint16Array.from(mi)); put('morphPosition', 'i16', 3, Int16Array.from(mp)); put('morphNormal', 'i8', 3, Int8Array.from(mn)) }

  let at = 0, start = 0
  const header: Header = {
    version: 1, verts: N, tris: all.length / 3, box, joints: m.joints, pads: m.pads, capsules: m.capsules, morphs, extra: m.extra,
    arrays: arrays.map((a) => { const e = { name: a.name, type: a.type, size: a.size, at, len: a.data.length }; at += Math.ceil(a.data.byteLength / 4) * 4; return e }),
    groups: m.groups.map((g) => { const e = { name: g.name, start, count: g.index.length }; start += g.index.length; return e }),
  }
  const round = (_: string, v: unknown) => (typeof v === 'number' && !Number.isInteger(v) ? +v.toPrecision(7) : v)
  const json = new TextEncoder().encode(JSON.stringify(header, round))
  const base = Math.ceil((4 + json.length) / 4) * 4, out = new Uint8Array(base + at)
  new DataView(out.buffer).setUint32(0, json.length, true); out.set(json, 4)
  arrays.forEach((a, i) => out.set(new Uint8Array(a.data.buffer, a.data.byteOffset, a.data.byteLength), base + header.arrays[i].at))
  return deflateRawSync(out, { level: 9 })
}
