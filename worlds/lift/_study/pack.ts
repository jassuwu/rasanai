/**
 * Run with bun, no graphics: the furniture, floors, walls and skies of the landings, cut down to what somebody inside the
 * car can see of them. Reads the shared library, writes public/worlds/lift. `bun worlds/lift/_study/pack.ts [things|grounds|far]`
 */
import { NodeIO } from '@gltf-transform/core'
import { ALL_EXTENSIONS } from '@gltf-transform/extensions'
import { dedup, join, meshopt, prune, simplify, textureCompress, weld } from '@gltf-transform/functions'
import { MeshoptDecoder, MeshoptEncoder, MeshoptSimplifier } from 'meshoptimizer'
import { mkdirSync, statSync } from 'node:fs'
import sharp from 'sharp'

const lib = new URL('../../../public/lib/', import.meta.url).pathname, out = new URL('../../../public/worlds/lift/', import.meta.url).pathname
const only = process.argv[2]
const kb = (f: string) => Math.round(statSync(f).size / 1024)
let total = 0
const wrote = (f: string, was = 0) => { total += kb(f); console.log(f.slice(out.length).padEnd(44), String(kb(f)).padStart(5), 'kB', was ? 'was ' + was : '') }

/** pixels of picture, and the share of triangles kept */
const THINGS: Record<string, [size: number, keep?: number]> = {
  potted_plant_01: [512, 0.3], potted_plant_02: [512, 0.5], potted_plant_04: [512, 0.5], sofa_02: [512], wall_clock: [256], WetFloorSign_01: [512], SchoolChair_01: [256, 0.4], classic_laptop: [256, 0.5],
  CoffeeCart_01: [512, 0.5], modern_ceiling_lamp_01: [256], Ottoman_01: [512], covered_car: [1024], concrete_road_barrier: [512, 0.5], metal_trash_can: [512, 0.5], wooden_ladder: [512], cement_bag: [512],
  caged_hanging_light: [512, 0.5], wooden_bucket_01: [512], plastic_broom: [256, 0.5], plastic_crate_01: [512, 0.5], round_wooden_table_01: [512], wine_bottles_01: [512, 0.5], strawberry_chocolate_cake: [768],
  boombox: [512], plastic_monobloc_chair_01: [512], standing_picture_frame_01: [256], alarm_clock_01: [256, 0.5],
}
async function things() {
  await Promise.all([MeshoptDecoder.ready, MeshoptEncoder.ready, MeshoptSimplifier.ready])
  const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder, 'meshopt.encoder': MeshoptEncoder })
  mkdirSync(out + 'things', { recursive: true })
  for (const [id, [size, keep]] of Object.entries(THINGS)) {
    const from = `${lib}models/${id}.glb`, to = `${out}things/${id}.glb`
    const doc = await io.read(from)
    await doc.transform(dedup(), weld(), ...(keep ? [simplify({ simplifier: MeshoptSimplifier, ratio: keep, error: 0.004 })] : []), join(), prune(), textureCompress({ encoder: sharp, targetFormat: 'webp', resize: [size, size], quality: 82 }), meshopt({ encoder: MeshoptEncoder, level: 'medium' }))
    await io.write(to, doc)
    wrote(to, kb(from))
  }
}

/** colour, then relief, then the rest */
const GROUNDS: Record<string, [number, number, number]> = {
  plywood: [2048, 1024, 512], dirty_carpet: [1024, 1024, 512], painted_plaster_wall: [1024, 1024, 512], terrazzo_tiles: [1024, 512, 512], marble_01: [1024, 512, 512],
  concrete_floor_worn_001: [1024, 1024, 512], concrete_floor_02: [1024, 1024, 512], herringbone_parquet: [1024, 1024, 512],
}
async function grounds() {
  await Promise.all(Object.entries(GROUNDS).map(async ([id, sizes]) => {
    mkdirSync(`${out}grounds/${id}`, { recursive: true })
    await Promise.all((['diff', 'nor', 'arm'] as const).map(async (name, i) => {
      const from = `${lib}surfaces/${id}/${name}.webp`, to = `${out}grounds/${id}/${name}.webp`
      await sharp(from).resize(sizes[i], sizes[i], { kernel: 'lanczos3' }).webp({ quality: name === 'nor' ? 84 : 78, smartSubsample: true, effort: 5 }).toFile(to)
      wrote(to, kb(from))
    }))
  }))
}

/** A sky as numbers: rgbe, new style run lengths. */
async function sky(id: string) {
  const b = new Uint8Array(await Bun.file(`${lib}hdri/${id}.hdr`).arrayBuffer())
  let p = 0
  const line = () => { let s = ''; while (b[p] !== 10) s += String.fromCharCode(b[p++]); p++; return s }
  let l = line()
  while (!/^-Y/.test(l)) l = line()
  const [, h, w] = l.match(/-Y (\d+) \+X (\d+)/)!.map(Number), rgb = new Float32Array(w * h * 3), row = new Uint8Array(w * 4)
  for (let y = 0; y < h; y++) {
    p += 4
    for (let c = 0; c < 4; c++) for (let x = 0; x < w;) { let n = b[p++]; if (n > 128) { n -= 128; const v = b[p++]; while (n--) row[c * w + x++] = v } else while (n--) row[c * w + x++] = b[p++] }
    for (let x = 0; x < w; x++) { const f = 2 ** (row[3 * w + x] - 136); for (let c = 0; c < 3; c++) rgb[(y * w + x) * 3 + c] = row[c * w + x] * f }
  }
  /** u and v as three counts them: v is 1 at the zenith */
  const at = (u: number, v: number, c: number) => {
    const x = (((u % 1) + 1) % 1) * w - 0.5, y = Math.min(h - 1.001, Math.max(0, (1 - v) * h - 0.5)), i = Math.floor(x), j = Math.floor(y), s = x - i, t = y - j
    const q = (a: number, d: number) => rgb[(Math.min(h - 1, d) * w + ((a + w) % w)) * 3 + c]
    return (q(i, j) * (1 - s) + q(i + 1, j) * s) * (1 - t) + (q(i, j + 1) * (1 - s) + q(i + 1, j + 1) * s) * t
  }
  return { w, h, at }
}
const srgb = (v: number) => (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055)
/** Brightness without a ceiling, folded into a picture: c / (1 + c). `farther` in places.ts unfolds it. */
async function fold(to: string, w: number, h: number, quality: number, at: (x: number, y: number, c: number) => number) {
  const px = Buffer.alloc(w * h * 3)
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) for (let c = 0; c < 3; c++) { const v = at((x + 0.5) / w, 1 - (y + 0.5) / h, c); px[(y * w + x) * 3 + c] = Math.round(srgb(v / (1 + v)) * 255) }
  await sharp(px, { raw: { width: w, height: h, channels: 3 } }).webp({ quality, smartSubsample: true, effort: 6 }).toFile(to)
  wrote(to)
}
async function far() {
  mkdirSync(out + 'far', { recursive: true })
  const uv = (x: number, y: number, z: number) => { const l = Math.hypot(x, y, z); return [Math.atan2(z, x) / (2 * Math.PI) + 0.5, Math.asin(y / l) / Math.PI + 0.5] }
  // a window is a flat thing: only the piece of evening behind it, seen from the lift
  const pane = async (id: string, name: string, w: number, h: number, y: number, z: number, from: [number, number, number], turn: number) => {
    const s = await sky(id)
    await fold(`${out}far/${name}.webp`, 768, Math.round((768 * h) / w), 88, (u, v, c) => { const [a, b] = uv((u - 0.5) * w - from[0], y + (v - 0.5) * h - from[1], z - from[2]); return s.at(a + turn, b, c) })
  }
  // the towers across the river, ten degrees of them to a metre of glass, from the sill up
  const city = await sky('shanghai_bund')
  await fold(`${out}far/evening.webp`, 1024, 308, 90, (u, v, c) => city.at(0.635 + (u - 0.5) * 0.25, 0.5 + ((v - 0.26) * 27) / 180, c))
  await pane('cobblestone_street_night', 'street', 7, 2.95, 1.47, -6.6, [0, 1.5, 1], 0.13)
  // the same evening half an hour later: darker, the low sky warmer, the sun nearer the water, and paler away from it
  const s = await sky('qwantani_sunset_puresky')
  const px = (u: number, v: number, c: number) => {
    const up = v * 90, from = Math.abs(((u - 0.6 + 1.5) % 1) - 0.5) * 360, low = Math.exp(-up / 9), near = Math.exp(-((from / 55) ** 2))
    const warm = [1 + low * 0.55 * (0.5 + near * 0.5), 1 - low * 0.06, 1 - low * (0.28 + near * 0.2)][c], high = [0.72, 0.82, 1.08][c]
    const raw = s.at(u, 0.5 + (up + 3.3) / 180, c)
    return raw * 0.3 * (warm * low + high * (1 - low)) * (raw > 40 ? 0.5 : 1)
  }
  await fold(`${out}far/dusk.webp`, 2048, 512, 97, px)
}
await Promise.all([!only || only === 'things' ? things() : 0, !only || only === 'grounds' ? grounds() : 0, !only || only === 'far' ? far() : 0])
console.log('together', total, 'kB')
