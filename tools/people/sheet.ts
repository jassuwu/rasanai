// docs/people-sheet.jpg: everyone standing, then a row of faces.
//   bun tools/people/sheet.ts [--base http://...]
//   --views only writes the views file, --lay only lays out the pictures already in .shots/_people
import { join, resolve } from 'node:path'
import sharp, { type OverlayOptions } from 'sharp'
import { people } from '../../src/core/people/cast.gen.ts'

const root = resolve(import.meta.dirname, '../..'), shots = join(root, '.shots/_people')
const ids = Object.keys(people) as (keyof typeof people)[]
const FACES = ['nila', 'kabir', 'amma', 'appa', 'meera', 'arjun', 'zoya', 'aman'] as const
const W = 2400, COL = W / 8, BODY = 860, FACE = 380, LABEL = 44
const IDLE = { f: ['standB', 'standD', 'standF'], m: ['stand', 'standC', 'standE'] }

const views: Record<string, unknown> = {}
const rows = Array.from({ length: Math.ceil(ids.length / 8) }, (_, r) => ids.slice(r * 8, r * 8 + 8))
// 2.04 m high at 11 m and 10.6 degrees, so a column is as wide as this many metres
const pitch = (2 * 11 * Math.tan((5.3 * Math.PI) / 180) * (W / BODY)) / 8
rows.forEach((row, r) => {
  views[`sheet${r}`] = {
    who: row.map((id, i) => ({ id, at: [(i - 3.5) * pitch, 0, 0], turn: (3.5 - i) * 2.6 + (i % 2 ? 9 : -7), clip: IDLE[people[id].sex][i % 3], look: [0, 1.55, 9], seed: r * 8 + i + 2 })),
    cam: [0, 1.15, 11], to: [0, 0.93, 0], fov: 10.6, light: 'sheet', size: [W, BODY], frames: 12,
  }
})
for (const id of FACES) {
  const h = people[id].eyes
  views[`sheet-${id}`] = { who: [{ id, look: 'camera', turn: 14 }], cam: [0.06, h + 0.02, 1.3], to: [0, h - 0.03, 0.02], fov: 14.5, light: 'sheet', size: [COL * 2, FACE * 2], frames: 12 }
}
const file = '/tmp/people-sheet-views.ts'
await Bun.write(file, `export default ${JSON.stringify(views)}`)
if (process.argv.includes('--views')) process.exit(0)
if (!process.argv.includes('--lay')) {
  const run = Bun.spawn(['bun', join(import.meta.dirname, 'shot.ts'), file, ...process.argv.slice(2)], { stdout: 'inherit', stderr: 'inherit' })
  if (await run.exited) process.exit(1)
}

const label = (names: readonly string[], y: number) => ({ top: y, left: 0, input: Buffer.from(`<svg width="${W}" height="${LABEL}"><rect width="100%" height="100%" fill="#1b1a18"/>${names.map((n, i) => `<text x="${(i + 0.5) * COL}" y="29" text-anchor="middle" font-family="Helvetica, Arial" font-size="24" fill="#efe9de">${n}</text>`).join('')}</svg>`) })
const layers: OverlayOptions[] = []
let y = 0
for (let r = 0; r < rows.length; r++) {
  layers.push({ input: await sharp(join(shots, `sheet${r}.png`)).toBuffer(), top: y, left: 0 }, label(rows[r], y + BODY))
  y += BODY + LABEL
}
for (const [i, id] of FACES.entries()) layers.push({ input: await sharp(join(shots, `sheet-${id}.png`)).resize(COL, FACE).toBuffer(), top: y, left: i * COL })
layers.push(label(FACES, y + FACE))
y += FACE + LABEL
await sharp({ create: { width: W, height: y, channels: 3, background: '#1b1a18' } }).composite(layers).jpeg({ quality: 88, mozjpeg: true }).toFile(join(root, 'docs/people-sheet.jpg'))
console.log(`docs/people-sheet.jpg ${W}x${y}`)
