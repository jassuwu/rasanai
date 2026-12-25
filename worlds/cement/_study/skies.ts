/** Shrinks four Poly Haven skies to 512 x 256 in public/worlds/cement: only small pieces of them show between the leaves. */
import { readFileSync } from 'node:fs'
const root = new URL('../../../', import.meta.url).pathname
function read(path: string) {
  const b = readFileSync(path)
  let p = 0
  const line = () => { let s = ''; while (b[p] !== 10) s += String.fromCharCode(b[p++]); p++; return s }
  let l = line()
  while (l !== '') l = line()
  const [, h, , w] = line().split(' '), W = +w, H = +h, out = new Float32Array(W * H * 3), row = new Uint8Array(W * 4)
  for (let y = 0; y < H; y++) {
    if (b[p] === 2 && b[p + 1] === 2) {
      p += 4
      for (let c = 0; c < 4; c++) for (let x = 0; x < W;) { let n = b[p++]; if (n > 128) { n -= 128; const v = b[p++]; while (n--) row[x++ * 4 + c] = v } else while (n--) row[x++ * 4 + c] = b[p++] }
    } else { row.set(b.subarray(p, p + W * 4)); p += W * 4 }
    for (let x = 0; x < W; x++) { const e = row[x * 4 + 3], f = e ? 2 ** (e - 136) : 0; for (let c = 0; c < 3; c++) out[(y * W + x) * 3 + c] = row[x * 4 + c] * f }
  }
  return { W, H, out }
}
for (const id of ['qwantani_night_puresky', 'qwantani_dawn_puresky', 'kloofendal_43d_clear_puresky', 'qwantani_sunset_puresky']) {
  const { W, H, out } = read(`${root}public/lib/hdri/${id}.hdr`), w = 512, h = 256, kx = W / w, ky = H / h
  const head = Buffer.from(`#?RADIANCE\nFORMAT=32-bit_rle_rgbe\n\n-Y ${h} +X ${w}\n`), px = Buffer.alloc(w * h * 4)
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const v = [0, 0, 0]
    for (let j = 0; j < ky; j++) for (let i = 0; i < kx; i++) for (let c = 0; c < 3; c++) v[c] += out[((y * ky + j) * W + x * kx + i) * 3 + c] / (kx * ky)
    const m = Math.max(...v)
    if (m < 1e-32) continue
    const e = Math.ceil(Math.log2(m) + 1e-9), f = 256 / 2 ** e
    for (let c = 0; c < 3; c++) px[(y * w + x) * 4 + c] = Math.min(255, v[c] * f)
    px[(y * w + x) * 4 + 3] = e + 128
  }
  await Bun.write(`${root}public/worlds/cement/${id}.hdr`, Buffer.concat([head, px]))
  console.log(id, W, H, '->', px.length)
}
