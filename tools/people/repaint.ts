// Lays new pictures into finished people without touching a vertex: bun tools/people/build.ts --repaint [id ...]

/** A .glb with the named pictures replaced. Everything else keeps its bytes, only its place in the file moves. */
export function repaint(glb: Uint8Array, pictures: Record<string, Uint8Array>): { glb: Uint8Array; swapped: string[] } {
  const view = new DataView(glb.buffer, glb.byteOffset, glb.byteLength)
  const n = view.getUint32(12, true), json = JSON.parse(new TextDecoder().decode(glb.subarray(20, 20 + n)))
  const bin = glb.subarray(28 + n, 28 + n + view.getUint32(20 + n, true))
  const fresh = new Map<any, Uint8Array>(), swapped: string[] = []
  for (const im of json.images) if (pictures[im.name]) { fresh.set(json.bufferViews[im.bufferView], pictures[im.name]); swapped.push(im.name) }
  // a packed view keeps its bytes in the file's own buffer 0 and only claims room in a second one that is never stored
  const parts = json.bufferViews.map((v: any) => ({ v, at: v.extensions?.EXT_meshopt_compression ?? v })).filter((x: any) => x.at.buffer === 0) as { v: any; at: any }[]
  parts.sort((a, b) => (a.at.byteOffset ?? 0) - (b.at.byteOffset ?? 0))
  const out: Uint8Array[] = []
  let size = 0
  for (const { v, at } of parts) {
    const from = at.byteOffset ?? 0, bytes = fresh.get(v) ?? bin.subarray(from, from + at.byteLength)
    at.byteOffset = size; at.byteLength = bytes.length
    out.push(bytes); size += bytes.length
    const gap = (4 - (size % 4)) % 4
    if (gap) { out.push(new Uint8Array(gap)); size += gap }
  }
  json.buffers[0].byteLength = size
  let text = new TextEncoder().encode(JSON.stringify(json))
  if (text.length % 4) { const t = new Uint8Array(text.length + 4 - (text.length % 4)).fill(32); t.set(text); text = t }
  const all = new Uint8Array(28 + text.length + size), w = new DataView(all.buffer)
  w.setUint32(0, 0x46546c67, true); w.setUint32(4, 2, true); w.setUint32(8, all.length, true)
  w.setUint32(12, text.length, true); w.setUint32(16, 0x4e4f534a, true); all.set(text, 20)
  w.setUint32(20 + text.length, size, true); w.setUint32(24 + text.length, 0x004e4942, true)
  let o = 28 + text.length
  for (const b of out) { all.set(b, o); o += b.length }
  return { glb: all, swapped }
}
