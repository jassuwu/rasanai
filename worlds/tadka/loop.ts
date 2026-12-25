// bun worlds/tadka/loop.ts: turns the frames of media.ts into public/worlds/tadka/loop.mp4, with its end faded into its start.
import { mkdirSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import sharp from 'sharp'
const root = join(import.meta.dirname, '../..'), from = join(root, '.shots/tadka/media'), to = join(root, '.shots/tadka/loop'), N = 144, FADE = 14
const file = (i: number) => join(from, `${String(i + 1).padStart(2, '0')}-f.png`)
rmSync(to, { recursive: true, force: true }); mkdirSync(to, { recursive: true })
for (let i = 0; i < N; i++) {
  const out = join(to, `${String(i).padStart(3, '0')}.png`)
  if (i >= FADE) { await sharp(file(i)).removeAlpha().png({ compressionLevel: 1 }).toFile(out); continue }
  const a = await sharp(file(N + i)).removeAlpha().raw().toBuffer({ resolveWithObject: true }), b = await sharp(file(i)).removeAlpha().raw().toBuffer(), k = i / FADE
  for (let p = 0; p < b.length; p++) b[p] = Math.round(a.data[p] * (1 - k) + b[p] * k)
  await sharp(b, { raw: { width: a.info.width, height: a.info.height, channels: 3 } }).png({ compressionLevel: 1 }).toFile(out)
}
const r = Bun.spawnSync(['ffmpeg', '-y', '-loglevel', 'error', '-framerate', '24', '-i', join(to, '%03d.png'), '-c:v', 'libx264', '-preset', 'slow', '-crf', '21', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', '-an', join(root, 'public/worlds/tadka/loop.mp4')])
console.log(r.stderr.toString() || 'done')
