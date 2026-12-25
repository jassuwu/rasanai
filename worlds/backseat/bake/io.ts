import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import type { Mesh } from './mesher.ts'

export const CACHE = join(import.meta.dirname, '../../../.shots/backseat-bake')
mkdirSync(CACHE, { recursive: true })

export function save(name: string, m: Mesh) {
  const head = new Uint32Array([m.position.length / 3, m.index.length, m.light ? 1 : 0, 0])
  writeFileSync(join(CACHE, name + '.mesh'), Buffer.concat([head, m.position, m.normal, m.uv, m.index, ...(m.light ? [m.light] : [])].map((a) => Buffer.from(a.buffer, a.byteOffset, a.byteLength))))
}
export function load(name: string): Mesh | null {
  const p = join(CACHE, name + '.mesh')
  if (!existsSync(p)) return null
  const b = readFileSync(p)
  const buf = b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength)
  const [v, i, l] = new Uint32Array(buf, 0, 4)
  let o = 16
  const take = <T>(C: { new (b: ArrayBuffer, o: number, n: number): T; BYTES_PER_ELEMENT: number }, n: number) => { const a = new C(buf as ArrayBuffer, o, n); o += n * C.BYTES_PER_ELEMENT; return a }
  return { position: take(Float32Array, v * 3), normal: take(Float32Array, v * 3), uv: take(Float32Array, v * 2), index: take(Uint32Array, i), light: l ? take(Uint8Array, v * 4) : undefined }
}
