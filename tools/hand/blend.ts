// Minimal .blend reader: enough SDNA to pull meshes, attributes and multires displacement
// out of the CC0 Blender human base mesh bundle without needing Blender itself.
import { readFileSync } from 'node:fs'

interface Block { code: string; len: number; ptr: bigint; sdna: number; nr: number; at: number }
interface Field { type: string; name: string; ptr: boolean; dims: number[]; count: number; size: number; off: number }
export interface Struct { type: string; size: number; fields: Map<string, Field> }

export class Blend {
  buf: Buffer
  blocks: Block[] = []
  byPtr = new Map<bigint, Block>()
  structs: Struct[] = []
  byName = new Map<string, Struct>()

  constructor(path: string) {
    const b = (this.buf = readFileSync(path))
    let at = 12
    let dna: Block | null = null
    while (at < b.length) {
      const code = b.toString('latin1', at, at + 4).replace(/\0/g, '')
      const k: Block = {
        code, len: b.readInt32LE(at + 4), ptr: b.readBigUInt64LE(at + 8),
        sdna: b.readInt32LE(at + 16), nr: b.readInt32LE(at + 20), at: at + 24,
      }
      this.blocks.push(k)
      if (k.ptr) this.byPtr.set(k.ptr, k)
      if (code === 'DNA1') dna = k
      if (code === 'ENDB') break
      at += 24 + k.len
    }
    this.readDna(dna!)
  }

  private readDna(k: Block) {
    const b = this.buf
    let p = k.at + 4
    const strs = () => {
      p += 4
      const n = b.readInt32LE(p); p += 4
      const out: string[] = []
      for (let i = 0; i < n; i++) { const e = b.indexOf(0, p); out.push(b.toString('latin1', p, e)); p = e + 1 }
      p = k.at + Math.ceil((p - k.at) / 4) * 4
      return out
    }
    const names = strs(), types = strs()
    p += 4
    const sizes = types.map((_, i) => b.readUInt16LE(p + i * 2))
    p = k.at + Math.ceil((p + types.length * 2 - k.at) / 4) * 4 + 4
    const n = b.readInt32LE(p); p += 4
    for (let i = 0; i < n; i++) {
      const t = b.readUInt16LE(p), nf = b.readUInt16LE(p + 2); p += 4
      const s: Struct = { type: types[t], size: sizes[t], fields: new Map() }
      let off = 0
      for (let f = 0; f < nf; f++, p += 4) {
        const ty = b.readUInt16LE(p), raw = names[b.readUInt16LE(p + 2)]
        const ptr = raw.startsWith('*') || raw.startsWith('(')
        const dims = [...raw.matchAll(/\[(\d+)\]/g)].map((m) => +m[1])
        const count = dims.reduce((a, c) => a * c, 1)
        const size = (ptr ? 8 : sizes[ty]) * count
        const name = raw.replace(/^[(*]+/, '').replace(/[)\[].*$/, '')
        s.fields.set(name, { type: types[ty], name, ptr, dims, count, size, off })
        off += size
      }
      this.structs.push(s); this.byName.set(s.type, s)
    }
  }

  at(ptr: bigint) { return this.byPtr.get(ptr) }
  view(k: Block, i = 0) { const s = this.structs[k.sdna]; return new View(this, s, k.at + s.size * i) }
  all(code: string) { return this.blocks.filter((k) => k.code === code).map((k) => this.view(k)) }
}

export class View {
  constructor(public f: Blend, public s: Struct, public at: number) {}
  field(n: string) { const f = this.s.fields.get(n); if (!f) throw Error(`${this.s.type}.${n}`); return f }
  has(n: string) { return this.s.fields.has(n) }
  int(n: string, i = 0) {
    const f = this.field(n), a = this.at + f.off, b = this.f.buf
    if (f.type === 'char' || f.type === 'uchar' || f.type === 'int8_t') return b.readInt8(a + i)
    if (f.type === 'short' || f.type === 'int16_t') return b.readInt16LE(a + i * 2)
    return b.readInt32LE(a + i * 4)
  }
  float(n: string, i = 0) { return this.f.buf.readFloatLE(this.at + this.field(n).off + i * 4) }
  ptr(n: string, i = 0) { return this.f.buf.readBigUInt64LE(this.at + this.field(n).off + i * 8) }
  str(n: string) { const f = this.field(n), a = this.at + f.off; const e = this.f.buf.indexOf(0, a); return this.f.buf.toString('latin1', a, Math.min(e, a + f.size)) }
  sub(n: string) { const f = this.field(n); return new View(this.f, this.f.byName.get(f.type)!, this.at + f.off) }
  deref(n: string, i = 0) { const p = this.ptr(n, i); const k = p ? this.f.at(p) : undefined; return k ? this.f.view(k) : null }
  /** ListBase walk */
  *list(n: string) {
    const lb = this.sub(n)
    let k = this.f.at(lb.ptr('first'))
    while (k) { const v = this.f.view(k); yield v; k = this.f.at(v.has('next') ? v.ptr('next') : v.sub('modifier').ptr('next')) }
  }
}

export function layers(v: View, cd: string) {
  const c = v.sub(cd), n = c.int('totlayer'), k = v.f.at(c.ptr('layers'))
  const out: { type: number; name: string; data: bigint }[] = []
  if (!k) return out
  for (let i = 0; i < n; i++) { const l = v.f.view(k, i); out.push({ type: l.int('type'), name: l.str('name'), data: l.ptr('data') }) }
  return out
}
