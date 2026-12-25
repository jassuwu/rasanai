/**
 * Shrinks what the front page needs from everybody else's folders. Run it whenever a poster or loop changes:
 *   bun src/hub/bake.ts [--walls]
 * `bun run build` runs it first. Writes public/hub/windows.webp (all posters as small tiles) and src/hub/manifest.gen.json. `--walls` also remakes the surfaces.
 */
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import sharp from 'sharp'

const root = resolve(import.meta.dirname, '../..')
const out = join(root, 'public/hub')
const TILE = { w: 384, h: 240, cols: 6, rows: 4 }
const slugs = ['glue', 'rice', 'velvet', 'static', 'fan', 'shoulder', 'match', 'backseat', 'party', 'powercut', 'awning', 'train', 'penpad', 'kolam', 'snow', 'cement', 'lift', 'sneeze', 'stair', 'tadka', 'chai', 'sunpatch']
mkdirSync(out, { recursive: true })

if (process.argv.includes('--walls') || !existsSync(join(out, 'plaster.webp'))) {
  const lib = join(root, 'public/lib/surfaces')
  const jobs: [string, string, string, number, number][] = [
    ['painted_plaster_wall', 'diff', 'plaster', 1024, 72], ['painted_plaster_wall', 'nor', 'plaster-n', 1024, 80],
    ['white_rough_plaster', 'diff', 'peeled', 1024, 68], ['white_rough_plaster', 'nor', 'peeled-n', 1024, 76],
    ['asphalt_04', 'diff', 'road', 1024, 66], ['asphalt_04', 'nor', 'road-n', 1024, 76],
    ['concrete_pavement', 'diff', 'kerb', 1024, 68], ['concrete_pavement', 'nor', 'kerb-n', 1024, 78],
  ]
  await Promise.all(jobs.map(([id, map, name, size, quality]) => sharp(join(lib, id, map + '.webp')).resize(size, size).webp({ quality }).toFile(join(out, name + '.webp'))))
}

interface Made { poster?: boolean; loop?: boolean; glow?: string; luma?: number; loopId?: string; at?: number; track?: string }
const worlds: Record<string, Made> = {}
const before: Record<string, Made> = (() => { try { return JSON.parse(readFileSync(join(import.meta.dirname, 'manifest.gen.json'), 'utf8')).worlds } catch { return {} } })()

/**
 * `track` is the average colour of the loop, five times a second, because the light on the sill follows the picture and reading a
 * playing video back costs a frame. Some loops go dark on the way (a match does), and nobody should fly into a window just then:
 * for those `at` is the second at which it looks most like the poster. Needs ffmpeg; without it the last bake's answer stays.
 */
function study(slug: string, poster: Buffer) {
  const file = join(root, 'public/worlds', slug, 'loop.mp4')
  const { size, mtimeMs } = statSync(file)
  const loopId = `${size}-${Math.round(mtimeMs)}-2`
  if (before[slug]?.loopId === loopId) return { loopId, at: before[slug].at, track: before[slug].track }
  try {
    const W = 16, H = 10, one = W * H * 3
    const r = Bun.spawnSync(['ffmpeg', '-v', 'error', '-i', file, '-vf', `fps=10,scale=${W}:${H}:flags=area`, '-pix_fmt', 'rgb24', '-f', 'rawvideo', '-'])
    const frames = r.stdout.length / one
    if (r.exitCode || frames < 2) return { at: before[slug]?.at, track: before[slug]?.track }
    let track = ''
    let best = 0, near = Infinity, low = Infinity
    for (let f = 0; f < frames; f++) {
      let off = 0, sum = 0
      for (let i = 0; i < one; i++) { off += Math.abs(r.stdout[f * one + i] - poster[i]); sum += r.stdout[f * one + i] }
      if (off < near) { near = off; best = f }
      low = Math.min(low, sum)
      if (f % 2 === 0) for (let c = 0; c < 3; c++) { let v = 0; for (let i = c; i < one; i += 3) v += r.stdout[f * one + i]; track += Math.round(v / (W * H)).toString(16).padStart(2, '0') }
    }
    return { loopId, at: low < poster.reduce((a, b) => a + b, 0) * 0.55 ? best / 10 : undefined, track }
  } catch { return { at: before[slug]?.at, track: before[slug]?.track } }
}
const parts: { input: Buffer; left: number; top: number }[] = []
const hash = createHash('sha1')
for (const [i, slug] of slugs.entries()) {
  const poster = join(root, 'public/worlds', slug, 'poster.jpg')
  const loop = existsSync(join(root, 'public/worlds', slug, 'loop.mp4'))
  if (!existsSync(poster)) { if (loop) worlds[slug] = { loop }; continue }
  try {
    const bytes = readFileSync(poster)
    const tile = await sharp(bytes).resize(TILE.w, TILE.h, { fit: 'cover' }).png().toBuffer()
    const { channels } = await sharp(tile).stats()
    const [r, g, b] = channels.map((c) => Math.round(c.mean))
    parts.push({ input: tile, left: (i % TILE.cols) * TILE.w, top: Math.floor(i / TILE.cols) * TILE.h })
    worlds[slug] = { poster: true, loop, glow: '#' + [r, g, b].map((v) => v.toString(16).padStart(2, '0')).join(''), luma: +((0.2126 * r + 0.7152 * g + 0.0722 * b) / 255).toFixed(3) }
    if (loop) Object.assign(worlds[slug], study(slug, await sharp(bytes).resize(16, 10, { fit: 'cover' }).removeAlpha().raw().toBuffer()))
    hash.update(slug).update(bytes)
  } catch (e) { console.log(`${slug}: poster is not readable yet (${String(e).slice(0, 80)})`) }
}
await sharp({ create: { width: TILE.w * TILE.cols, height: TILE.h * TILE.rows, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } }).composite(parts).webp({ quality: 80 }).toFile(join(out, 'windows.webp'))
writeFileSync(join(import.meta.dirname, 'manifest.gen.json'), JSON.stringify({ version: hash.digest('hex').slice(0, 8), tiles: slugs, worlds }, null, 1) + '\n')
console.log(`${parts.length} posters, ${Object.values(worlds).filter((w) => w.loop).length} loops`)
