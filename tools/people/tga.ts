/** Uncompressed 24/32-bit TGA to top-left RGB(A). sharp cannot read TGA. */
export interface Raster { w: number; h: number; c: 3 | 4; px: Uint8Array }

export async function readTga(file: string): Promise<Raster> {
  const b = new Uint8Array(await Bun.file(file).arrayBuffer())
  if (b[2] !== 2) throw new Error(`${file}: TGA type ${b[2]} is not supported`)
  const w = b[12] | (b[13] << 8)
  const h = b[14] | (b[15] << 8)
  const c = (b[16] / 8) as 3 | 4
  const top = (b[17] & 0x20) !== 0
  const px = new Uint8Array(w * h * c)
  const start = 18 + b[0]
  for (let y = 0; y < h; y++) {
    let s = start + (top ? y : h - 1 - y) * w * c
    let d = y * w * c
    for (let x = 0; x < w; x++, s += c, d += c) {
      px[d] = b[s + 2]
      px[d + 1] = b[s + 1]
      px[d + 2] = b[s]
      if (c === 4) px[d + 3] = b[s + 3]
    }
  }
  return { w, h, c, px }
}
