// Cuts the library's pictures down to what this room shows of them, once, so that no visitor decodes 2K for a teacup.
//   bun worlds/match/bake.ts      writes public/worlds/match/room/
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import sharp from 'sharp'
import { catalog } from '../../src/core/assets.gen'
import { big, MODELS, TILES } from './list'

const lib = join(import.meta.dir, '../../public/lib')
const out = join(import.meta.dir, '../../public/worlds/match/room')
rmSync(out, { recursive: true, force: true })
mkdirSync(out, { recursive: true })

const cut = (bytes: Uint8Array, side: number, exact: boolean) =>
  sharp(bytes).resize(side, side, { fit: 'inside', withoutEnlargement: true, kernel: 'lanczos3' }).webp({ quality: exact ? 86 : 76, smartSubsample: true, effort: 4 }).toBuffer()

/** Swaps the pictures inside a .glb and packs what is left tightly again. */
async function model(id: string) {
  const file = readFileSync(join(lib, 'models', id + '.glb'))
  const length = file.readUInt32LE(12)
  const json = JSON.parse(file.subarray(20, 20 + length).toString())
  const bin = file.subarray(28 + length)
  const side = big(id, catalog.models[id].size) ? 1024 : 512
  const exact = new Set<number>()
  for (const m of json.materials ?? []) if (m.normalTexture) { const t = json.textures[m.normalTexture.index]; exact.add(t.extensions?.EXT_texture_webp?.source ?? t.source) }
  const pictures = new Map<number, number>((json.images ?? []).map((i: any, n: number) => [i.bufferView, n]))
  const parts: Uint8Array[] = []
  let at = 0
  for (const [n, view] of json.bufferViews.entries()) {
    const packed = view.extensions?.EXT_meshopt_compression
    const place = packed ?? view
    if (place.buffer !== 0) continue
    let bytes: Uint8Array = bin.subarray(place.byteOffset ?? 0, (place.byteOffset ?? 0) + place.byteLength)
    const picture = pictures.get(n)
    if (picture !== undefined) { bytes = await cut(bytes, side, exact.has(picture)); json.images[picture].mimeType = 'image/webp' }
    place.byteOffset = at
    place.byteLength = bytes.length
    parts.push(bytes, new Uint8Array((8 - (bytes.length % 8)) % 8))
    at += bytes.length + ((8 - (bytes.length % 8)) % 8)
  }
  json.buffers[0].byteLength = at
  let text = JSON.stringify(json)
  text += ' '.repeat((4 - (Buffer.byteLength(text) % 4)) % 4)
  const head = Buffer.alloc(20), mid = Buffer.alloc(8), body = Buffer.from(text)
  head.writeUInt32LE(0x46546c67, 0); head.writeUInt32LE(2, 4); head.writeUInt32LE(28 + body.length + at, 8); head.writeUInt32LE(body.length, 12); head.writeUInt32LE(0x4e4f534a, 16)
  mid.writeUInt32LE(at, 0); mid.writeUInt32LE(0x004e4942, 4)
  const done = Buffer.concat([head, body, mid, ...parts])
  writeFileSync(join(out, id + '.glb'), done)
  return [file.length, done.length]
}

async function tile(id: string) {
  let was = 0, is = 0
  for (const kind of ['diff', 'nor', 'arm']) {
    const file = readFileSync(join(lib, 'surfaces', id, kind + '.webp'))
    const done = await cut(file, 1024, kind === 'nor')
    writeFileSync(join(out, `${id}-${kind}.webp`), done)
    was += file.length; is += done.length
  }
  return [was, is]
}

const all = await Promise.all([...MODELS.map(model), ...TILES.map(tile)])
const mb = (i: number) => (all.reduce((n, x) => n + x[i], 0) / 1e6).toFixed(1)
console.log(`${all.length} things, ${mb(0)} MB in, ${mb(1)} MB out`)
