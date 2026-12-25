// Poly Haven "wood_floor_worn" at 4k (CC0), and where one board ends and the next begins.
import sharp from 'sharp'
const [from] = process.argv.slice(2)
const out = new URL('../../../public/worlds/sunpatch/floor/', import.meta.url).pathname
await Promise.all([['diff', 'diff', 84], ['nor', 'nor_gl', 86], ['arm', 'arm', 78]].map(([to, name, quality]) =>
  sharp(`${from}/wfw_${name}.jpg`).webp({ quality: quality as number, effort: 4 }).toFile(`${out}${to}.webp`)))
const N = 4096
const data = await sharp(`${from}/wfw_diff.jpg`).toColourspace('srgb').resize(32, N, { fit: 'fill' }).raw().toBuffer()
// The dust in the gaps is grey, the wood never is.
const grey = Array.from({ length: N }, (_, y) => { let s = 0; for (let x = 0; x < 32; x++) { const i = (y * 32 + x) * 3; s += data[i] - data[i + 2] } return s / 32 })
const seams: number[] = []
for (let k = 0; k < 13; k++) {
  const guess = 145 + k * 315.1
  let best = 0, low = 1e9
  for (let y = Math.round(guess - 24); y <= guess + 24; y++) { const v = grey[(y - 1 + N) % N] + grey[y % N] + grey[(y + 1) % N]; if (v < low) { low = v; best = y } }
  seams.push(best)
}
console.log(JSON.stringify(seams), seams.map((s, i) => Math.round(((seams[(i + 1) % 13] - s + N) % N) / N * 2000)).join(' '))
