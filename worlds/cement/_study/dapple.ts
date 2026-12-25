/** The leaf light on 4 x 4 m of ground, drawn without a GPU: bun worlds/cement/_study/dapple.ts */
import sharp from 'sharp'
import { canopyBytes } from '../canopy.ts'
const b = canopyBytes(), n = 512
const tex = (u: number, v: number, c: number) => {
  const x = ((u % 1) + 1) % 1 * n, y = ((v % 1) + 1) % 1 * n, i = Math.floor(x), j = Math.floor(y), a = x - i, d = y - j
  const g = (p: number, q: number) => b[((q % n) * n + (p % n)) * 4 + c] / 255
  return (g(i, j) * (1 - a) + g(i + 1, j) * a) * (1 - d) + (g(i, j + 1) * (1 - a) + g(i + 1, j + 1) * a) * d
}
const ss = (a: number, z: number, v: number) => { const t = Math.max(0, Math.min(1, (v - a) / (z - a))); return t * t * (3 - 2 * t) }
const W = 260, tiles: Buffer[] = []
for (const [az, el] of [[52, 15], [24, 30], [6, 22], [-7, 11]]) {
  const A = az * Math.PI / 180, E = el * Math.PI / 180, dx = Math.sin(A) * Math.cos(E), dy = Math.sin(E), dz = -Math.cos(A) * Math.cos(E), l = Math.hypot(dx, dz)
  const px = Buffer.alloc(W * W)
  let sum = 0
  for (let j = 0; j < W; j++) for (let i = 0; i < W; i++) {
    const x = (i / W - 0.5) * 4, z = (j / W - 0.7) * 4
    const sx = (x * -dz + z * dx) / l, sy = ((x * dx + z * dz) / l) * Math.max(dy, 0.3)
    const high = tex(sx / 2.7, sy / 2.7, 0), low = tex(sy / 3.9 + 0.4, sx / 3.9 + 0.4, 3), twigs = tex(sx / 1.7, sy / 1.7, 1), gaps = tex(sx / 5.3 + 0.213, sy / 5.3 + 0.594, 2)
    const v = Math.min(1, high * (0.4 + gaps * 0.9) + low * 0.6 * gaps + ss(0.52, 0.76, gaps) * 0.85) * (twigs * 0.85 + 0.15)
    sum += v
    const slab = Math.abs(Math.abs(x) - 0.7) < 0.006 && Math.abs(z) < 0.7 || Math.abs(Math.abs(z) - 0.7) < 0.006 && Math.abs(x) < 0.7
    px[j * W + i] = slab ? 255 : 40 + 190 * v
  }
  console.log(az, el, 'mean light', (sum / W / W).toFixed(2))
  tiles.push(await sharp(px, { raw: { width: W, height: W, channels: 1 } }).png().toBuffer())
}
await sharp({ create: { width: W * 2, height: W * 2, channels: 3, background: '#000' } }).composite(tiles.map((input, i) => ({ input, left: (i % 2) * W, top: Math.floor(i / 2) * W }))).png().toFile(new URL('../../../.shots/cement/dapple.png', import.meta.url).pathname)
