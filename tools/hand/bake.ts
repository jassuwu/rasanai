// bun tools/hand/bake.ts [size=4096] [--preview]   compiles and runs the skin baker, then encodes the maps
import { readFileSync } from 'node:fs'
import sharp from 'sharp'
const C = '/private/tmp/hand-cache', here = import.meta.dir, size = Number(process.argv[2] ?? 4096) || 4096, preview = process.argv.includes('--preview')
const run = (...a: string[]) => { const p = Bun.spawnSync(a, { stderr: 'pipe' }); if (p.exitCode) throw new Error(p.stderr.toString()) }
const t = performance.now(), lap = (n: string) => console.log(`${((performance.now() - t) / 1000).toFixed(1)}s ${n}`)
run('clang', '-O3', '-mcpu=native', '-ffast-math', '-w', '-o', `${C}/bake`, `${here}/bake.c`); lap('compiled')
run(`${C}/bake`, `${C}/bake.in`, C, String(size)); lap('baked')
const out = preview ? `${here}/../../.shots/hand/` : `${here}/../../public/lib/hand/`, H = size / 2
const raw = (n: string, w: number, c: 1 | 3) => sharp(readFileSync(`${C}/${n}.raw`).subarray(0, w * w * c), { raw: { width: w, height: w, channels: c } })
await Promise.all([
  raw('micro', size, 1).webp({ quality: 88, effort: 3 }).toFile(`${out}micro.webp`),
  raw('tone', H, 3).webp({ quality: 90, effort: 3, smartSubsample: true }).toFile(`${out}tone.webp`),
  raw('relief', H, 1).webp({ quality: 95, effort: 3 }).toFile(`${out}relief.webp`),
  raw('cavity', H, 1).webp({ quality: 86, effort: 3 }).toFile(`${out}cavity.webp`),
  raw('wear', H, 3).webp({ quality: 88, effort: 3, smartSubsample: true }).toFile(`${out}wear.webp`),
]); lap('encoded')
