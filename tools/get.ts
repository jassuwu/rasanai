#!/usr/bin/env bun
// Poly Haven (CC0) -> public/lib. Safe to run from many processes at once.
import { createHash, randomUUID } from 'node:crypto'
import { existsSync } from 'node:fs'
import { mkdir, mkdtemp, readFile, readdir, rename, rm, stat, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { Logger, NodeIO, getBounds, type Document } from '@gltf-transform/core'
import { ALL_EXTENSIONS } from '@gltf-transform/extensions'
import { dedup, meshopt, prune, simplify, textureCompress, weld } from '@gltf-transform/functions'
import { MeshoptDecoder, MeshoptEncoder, MeshoptSimplifier } from 'meshoptimizer'
import sharp from 'sharp'

const ROOT = resolve(import.meta.dirname, '..')
const LIB = join(ROOT, 'public/lib')
const DATA = join(ROOT, '.data/assets')
const GEN = join(ROOT, 'src/core/assets.gen.ts')
const API = 'https://api.polyhaven.com'
const HEADERS = { 'User-Agent': 'asset-fetch' }
const KINDS = ['model', 'surface', 'hdri'] as const
type Kind = (typeof KINDS)[number]
type Res = '1k' | '2k' | '4k'
const PX: Record<Res, number> = { '1k': 1024, '2k': 2048, '4k': 4096 }
const DEFAULT_RES: Record<Kind, Res> = { model: '1k', surface: '2k', hdri: '1k' }
const DEFAULT_TRIS = 200_000

interface Opts { res?: Res; tris?: number; force: boolean }

// ---------- network and files ----------

async function get(url: string): Promise<Response> {
  for (let attempt = 1; ; attempt++) {
    try {
      const r = await fetch(url, { headers: HEADERS })
      if (r.ok) return r
      if (r.status < 500 && r.status !== 429) throw new Error(`${r.status} ${url}`)
      if (attempt >= 5) throw new Error(`${r.status} ${url}`)
    } catch (e) {
      if (attempt >= 5 || /^Error: 4\d\d /.test(String(e))) throw e
    }
    await Bun.sleep(attempt * 1500)
  }
}

async function download(file: { url: string; md5?: string }): Promise<Buffer> {
  for (let attempt = 1; ; attempt++) {
    const data = Buffer.from(await (await get(file.url)).arrayBuffer())
    if (!file.md5 || createHash('md5').update(data).digest('hex') === file.md5) return data
    if (attempt >= 3) throw new Error(`checksum mismatch: ${file.url}`)
  }
}

async function atomic(path: string, data: Uint8Array | string) {
  await mkdir(dirname(path), { recursive: true })
  const tmp = `${path}.${process.pid}-${randomUUID().slice(0, 6)}.tmp`
  await writeFile(tmp, data)
  await rename(tmp, path)
}

const alive = (pid: number) => {
  try { process.kill(pid, 0); return true } catch (e: any) { return e.code === 'EPERM' }
}

/** mkdir is atomic, so a directory is the lock. Locks left by dead processes are taken over. */
async function locked<T>(name: string, fn: () => Promise<T>): Promise<T> {
  const dir = join(DATA, 'locks', name)
  await mkdir(dirname(dir), { recursive: true })
  for (;;) {
    try { await mkdir(dir); break } catch (e: any) {
      if (e.code !== 'EEXIST') throw e
      const pid = Number(await readFile(join(dir, 'pid'), 'utf8').catch(() => ''))
      const age = Date.now() - (await stat(dir).then((s) => s.mtimeMs, () => Date.now()))
      if (pid ? !alive(pid) : age > 5000) {
        const dead = `${dir}.dead-${randomUUID().slice(0, 6)}`
        await rename(dir, dead).then(() => rm(dead, { recursive: true, force: true }), () => {})
      } else await Bun.sleep(150)
    }
  }
  try {
    await writeFile(join(dir, 'pid'), String(process.pid))
    return await fn()
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
}

// ---------- catalog ----------

const metaPath = (kind: Kind, id: string) =>
  kind === 'model' ? join(LIB, 'models', `${id}.json`)
  : kind === 'surface' ? join(LIB, 'surfaces', id, 'meta.json')
  : join(LIB, 'hdri', `${id}.json`)

const readJson = (path: string) => readFile(path, 'utf8').then(JSON.parse, () => null)

async function metas(kind: Kind): Promise<Record<string, any>> {
  const dir = join(LIB, kind === 'model' ? 'models' : kind === 'surface' ? 'surfaces' : 'hdri')
  const names = (await readdir(dir).catch(() => [] as string[])).sort()
  const ids = kind === 'surface' ? names : names.filter((n) => n.endsWith('.json')).map((n) => n.slice(0, -5))
  const out: Record<string, any> = {}
  for (const id of ids) {
    const meta = await readJson(metaPath(kind, id))
    if (meta) out[id] = meta
  }
  return out
}

const cell = (s: string) => s.replace(/\|/g, '/')

async function writeDocs() {
  const [models, surfaces, skies] = await Promise.all(KINDS.map(metas))
  const table = (head: string[], rows: string[][]) =>
    [head, head.map(() => '---'), ...rows].map((r) => `| ${r.join(' | ')} |`).join('\n')
  const about = (m: any) => cell(`${m.name}: ${m.tags.slice(0, 5).join(', ')}`)
  const total = [models, surfaces, skies].flatMap((k) => Object.values(k) as any[]).reduce((s, m) => s + m.bytes, 0)
  const kits = Object.entries(models as Record<string, any>).filter(([, m]) => m.parts)

  await atomic(join(ROOT, 'docs/ASSETS.md'), `# Asset library

Poly Haven, CC0. ${Object.keys(models).length} models, ${Object.keys(surfaces).length} surfaces, ${Object.keys(skies).length} skies, ${mb(total)}.
This file is written by \`tools/get.ts\`; do not edit it by hand.

Choose by eye: [models](assets-models.jpg), [surfaces](assets-surfaces.jpg), [skies](assets-hdri.jpg).

\`\`\`ts
import { model, part, maps, surface, hdri, catalog } from '@core/assets'
scene.add(await model('SchoolChair_01'))                    // metres, centred, standing on y=0
const tree = await part('fir_sapling', catalog.models.fir_sapling.parts![0])   // one piece of a kit, re-centred
const floor = await surface('wood_floor_worn', { repeat: 3 })  // repeat = room metres / tile metres
scene.environment = await hdri('lythwood_room')
\`\`\`

More: \`bun tools/get.ts search <words>\`, then \`bun tools/get.ts model|surface|hdri <id> [--res 1k|2k|4k]\`.
\`bun tools/get.ts docs\` redraws the contact sheets after you add things.

## Good to know

- Several models are kits laid out side by side (saplings, grass, facade, poles, fire escape, chain link). The size column is the whole kit. Use \`part(id, name)\`; names are listed below the table.
- Heavy scans and trees are simplified to about 200k triangles. Instance trees and grass; do not clone them by the hundred.
- Glass is a faint blended pane and casts no shadow. \`ornate_mirror_01\` only reflects the environment: put a reflector on it for a real mirror.
- Thin needles and wire thin out far away. That is alpha testing; bring them closer or add fog.
- No black leather: \`surface('leather_white', { tint: '#1b1716' })\`. No red oxide: tint \`smooth_concrete_floor\` '#8a3b2c'. Wet road: \`surface('asphalt_04', { roughness: 0.15 })\`. Clean carpet: tint \`curly_teddy_natural\` or \`wool_boucle\`.
- Poly Haven has no paper, cardboard, mugs, phones, curtains, blankets, sinks or toilets. Make those.

## Models

${table(['id', 'what', 'w x h x d (m)', 'tris', 'disk'], Object.entries(models as Record<string, any>).map(([id, m]) =>
  [id, about(m), m.size.join(' x '), `${(m.tris / 1000).toFixed(1)}k`, mb(m.bytes)]))}

### Parts

${kits.map(([id, m]) => `- **${id}**: ${m.parts.join(', ')}`).join('\n')}

## Surfaces

${table(['id', 'what', 'one tile (m)', 'res', 'disk'], Object.entries(surfaces as Record<string, any>).map(([id, m]) =>
  [id, about(m), m.metres.join(' x ') + (m.metal ? ', metal' : ''), m.res, mb(m.bytes)]))}

## Skies (HDRI)

${table(['id', 'what', 'res', 'disk'], Object.entries(skies as Record<string, any>).map(([id, m]) => [id, about(m), m.res, mb(m.bytes)]))}
`)

  const credit = (kind: Kind, all: Record<string, any>) =>
    Object.entries(all).map(([id, m]) => `- ${kind} [${id}](https://polyhaven.com/a/${id}) ${cell(m.name)}`)
  await atomic(join(ROOT, 'docs/credits/set-dressing.md'), `# Set dressing credits

All from Poly Haven (https://polyhaven.com), licence CC0 1.0 (https://polyhaven.com/license).
Files in public/lib are converted copies: glTF to GLB with WebP textures, JPG maps to WebP, HDR unchanged.

${[...credit('model', models), ...credit('surface', surfaces), ...credit('hdri', skies)].join('\n')}
`)
}

/** contact sheets from Poly Haven's own thumbnails, so ids can be picked by eye */
async function sheet(kind: Kind, out: string) {
  const ids = Object.keys(await metas(kind))
  if (!ids.length) return
  const cols = 8, W = 200, H = 176
  const tiles: { input: Buffer; left: number; top: number }[] = []
  const queue = ids.map((id, i) => ({ id, i }))
  await Promise.all(Array.from({ length: 6 }, async () => {
    for (let it = queue.shift(); it; it = queue.shift()) {
      const x = (it.i % cols) * W, y = Math.floor(it.i / cols) * H
      const thumb = join(DATA, 'thumbs', `${kind}-${it.id}.png`)
      if (!existsSync(thumb)) {
        const query = kind === 'hdri' ? 'width=400&height=200' : 'width=256&height=256'
        await atomic(thumb, await download({ url: `https://cdn.polyhaven.com/asset_img/thumbs/${it.id}.png?${query}` }))
      }
      const image = await sharp(thumb).resize(W - 4, H - 24, { fit: 'contain', background: '#3a3a3a' })
        .flatten({ background: '#3a3a3a' }).png().toBuffer()
      const font = Math.min(14, Math.floor((W - 6) / (it.id.length * 0.62)))
      const label = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="22"><text x="${W / 2}" y="16" font-family="Menlo, monospace" font-size="${font}" fill="#fff" text-anchor="middle">${it.id}</text></svg>`
      tiles.push({ input: image, left: x + 2, top: y + 2 }, { input: Buffer.from(label), left: x, top: y + H - 22 })
    }
  }))
  const jpg = await sharp({ create: { width: cols * W, height: Math.ceil(ids.length / cols) * H, channels: 3, background: '#1c1c1c' } })
    .composite(tiles).jpeg({ quality: 86 }).toBuffer()
  await atomic(out, jpg)
}

export async function writeCatalog() {
  await locked('catalog', async () => {
    await writeDocs()
    const block = async (kind: Kind) =>
      Object.entries(await metas(kind)).map(([id, m]) => `    ${JSON.stringify(id)}: ${JSON.stringify(m)},`).join('\n')
    await atomic(GEN, `// Generated by tools/get.ts. Do not edit.
export interface ModelInfo { name: string; size: [number, number, number]; tris: number; bytes: number; res: string; tags: string[]; parts?: string[] }
export interface SurfaceInfo { name: string; metres: [number, number]; metal: boolean; displacement: boolean; bytes: number; res: string; tags: string[] }
export interface HdriInfo { name: string; bytes: number; res: string; tags: string[] }

export const catalog: {
  models: Record<string, ModelInfo>
  surfaces: Record<string, SurfaceInfo>
  hdri: Record<string, HdriInfo>
} = {
  models: {
${await block('model')}
  },
  surfaces: {
${await block('surface')}
  },
  hdri: {
${await block('hdri')}
  },
}

// A new install must not reload the pages other people are looking at: patch the live object instead.
if (import.meta.hot)
  import.meta.hot.accept((next: any) => {
    if (next) for (const k of ['models', 'surfaces', 'hdri'] as const) Object.assign(catalog[k], next.catalog[k])
  })
`)
  })
}

const tagsOf = (info: any): string[] => [...new Set<string>([...(info.categories ?? []), ...(info.tags ?? [])])]

// ---------- models ----------

/**
 * Poly Haven's glTFs point at JPGs with no alpha, so leaves and wire come out solid and glass comes
 * out black. The alpha maps are published separately: fold them back in.
 */
async function fixAlpha(doc: Document, id: string, res: Res, files: any) {
  for (const mat of doc.getRoot().listMaterials()) {
    if (mat.getAlphaMode() === 'OPAQUE') continue
    const name = mat.getName()
    if (/glass|lens/i.test(name)) {
      const dark = /facade/i.test(name) // a building's windows must not show its empty inside
      mat.setBaseColorTexture(null).setMetallicRoughnessTexture(null).setOcclusionTexture(null)
        .setAlphaMode('BLEND').setMetallicFactor(0).setRoughnessFactor(0.05)
        .setBaseColorFactor(dark ? [0.02, 0.03, 0.04, 0.85] : [0.8, 0.85, 0.85, 0.12])
      mat.setExtension('KHR_materials_transmission', null)
      continue
    }
    const base = mat.getBaseColorTexture()
    if (!base) continue
    const stem = base.getURI().split('/').pop()!
    const part = stem.slice(id.length + 1).match(/^(.*?)_?(?:diff|col)/i)?.[1] ?? ''
    const keys = part ? [`${part}_alpha`, `${part}_opacity`, `${part}_mask`] : ['Alpha', 'alpha', 'opacity', 'mask']
    const any = Object.keys(files).filter((k) => /alpha|opacity/i.test(k))
    const entry = [...keys, ...(any.length === 1 ? any : [])].map((k) => files[k]?.[res]).find(Boolean)
    const file = entry?.jpg ?? entry?.png
    if (!file) { mat.setAlphaMode('OPAQUE'); continue }
    const { width, height } = await sharp(base.getImage()!).metadata()
    const alpha = await sharp(await download(file)).resize(width, height, { fit: 'fill' }).toColourspace('b-w').raw().toBuffer()
    // no removeAlpha() here: sharp applies it last and would drop the channel being joined
    const rgba = await sharp(base.getImage()!).toColourspace('srgb').joinChannel(alpha, { raw: { width, height, channels: 1 } }).png().toBuffer()
    mat.setBaseColorTexture(doc.createTexture(`${name}_cutout`).setImage(rgba).setMimeType('image/png'))
    mat.setAlphaMode('MASK').setAlphaCutoff(0.3) // low, so thin needles and wire survive distance
  }
}

async function io() {
  await Promise.all([MeshoptEncoder.ready, MeshoptDecoder.ready, MeshoptSimplifier.ready])
  return new NodeIO()
    .registerExtensions(ALL_EXTENSIONS)
    .registerDependencies({ 'meshopt.encoder': MeshoptEncoder, 'meshopt.decoder': MeshoptDecoder })
}

function triangles(doc: Document) {
  let n = 0
  for (const node of doc.getRoot().listNodes())
    for (const p of node.getMesh()?.listPrimitives() ?? [])
      n += (p.getIndices()?.getCount() ?? p.getAttribute('POSITION')!.getCount()) / 3
  return Math.round(n)
}

async function getModel(id: string, res: Res, o: Opts) {
  const [info, files] = await Promise.all([
    get(`${API}/info/${id}`).then((r) => r.json() as any),
    get(`${API}/files/${id}`).then((r) => r.json() as any),
  ])
  const entry = files.gltf?.[res]?.gltf
  if (!entry) throw new Error(`${id} has no ${res} glTF (is it a model?)`)
  const work = await mkdtemp(join(tmpdir(), 'asset-'))
  try {
    const wanted: [string, { url: string; md5: string }][] = [['model.gltf', entry], ...Object.entries(entry.include) as any]
    for (const [rel, file] of wanted) {
      const path = resolve(work, rel)
      if (!path.startsWith(work + '/')) throw new Error(`unsafe path in ${id}: ${rel}`)
      await mkdir(dirname(path), { recursive: true })
      await writeFile(path, await download(file))
    }
    const nio = await io()
    const doc = await nio.read(join(work, 'model.gltf'))
    doc.setLogger(new Logger(Logger.Verbosity.WARN))
    await fixAlpha(doc, id, res, files)
    await doc.transform(dedup(), weld())

    const budget = o.tris ?? DEFAULT_TRIS
    const before = triangles(doc)
    for (const error of [0.0005, 0.002, 0.008, 0.03]) {
      const now = triangles(doc)
      if (now <= budget * 1.1) break
      await doc.transform(simplify({ simplifier: MeshoptSimplifier, ratio: budget / now, error }))
    }

    await doc.transform(
      prune({ keepAttributes: false, keepLeaves: false }),
      textureCompress({ encoder: sharp, targetFormat: 'webp', resize: [PX[res], PX[res]], quality: 92, slots: /normal/i }),
      textureCompress({ encoder: sharp, targetFormat: 'webp', resize: [PX[res], PX[res]], quality: 86, slots: /^(?!normal).*$/i }),
    )

    // stand it on y=0, centred
    const scene = doc.getRoot().getDefaultScene() ?? doc.getRoot().listScenes()[0]
    const { min, max } = getBounds(scene)
    const shift = [-(min[0] + max[0]) / 2, -min[1], -(min[2] + max[2]) / 2]
    for (const node of scene.listChildren()) {
      const t = node.getTranslation()
      node.setTranslation([t[0] + shift[0], t[1] + shift[1], t[2] + shift[2]])
    }
    const size = [0, 1, 2].map((i) => +(max[i] - min[i]).toFixed(3))
    const parts = scene.listChildren().map((n) => n.getName()).filter(Boolean)
    const tris = triangles(doc)

    await doc.transform(meshopt({ encoder: MeshoptEncoder, level: 'medium', quantizePosition: 15, quantizeTexcoord: 14 }))
    const glb = await nio.writeBinary(doc)
    await atomic(join(LIB, 'models', `${id}.glb`), glb)
    await atomic(metaPath('model', id), JSON.stringify({
      name: info.name, size, tris, bytes: glb.byteLength, res, tags: tagsOf(info),
      ...(parts.length > 1 ? { parts: parts.slice(0, 80) } : {}),
    }))
    console.log(`model ${id}: ${size.join(' x ')} m, ${tris} tris${tris < before * 0.95 ? ` (from ${before})` : ''}, ${mb(glb.byteLength)}`)
  } finally {
    await rm(work, { recursive: true, force: true })
  }
}

// ---------- surfaces ----------

async function getSurface(id: string, res: Res) {
  const [info, files] = await Promise.all([
    get(`${API}/info/${id}`).then((r) => r.json() as any),
    get(`${API}/files/${id}`).then((r) => r.json() as any),
  ])
  const pick = (keys: string[], r: Res = res) => {
    for (const k of keys) {
      const f = files[k]?.[r]
      if (f) return f.jpg ?? f.png
    }
  }
  const diffFile = pick(['Diffuse', 'diff', 'col_01', 'col_1', 'col1', 'Color', 'coll1'])
  const norFile = pick(['nor_gl'])
  if (!diffFile || !norFile) throw new Error(`${id} has no diffuse + normal at ${res} (is it a surface?)`)
  const size = PX[res]
  const load = async (f: any) => (f ? download(f) : undefined)
  const webp = (b: Buffer, quality: number) => sharp(b).resize(size, size, { fit: 'inside' }).webp({ quality, effort: 5 }).toBuffer()

  const [diff, nor] = await Promise.all([load(diffFile), load(norFile)])
  const metalFile = pick(['Metal', 'metal'])
  let arm = await load(pick(['arm']))
  if (!arm) {
    const channel = async (f: any, fallback: number) => {
      const b = await load(f)
      return b
        ? sharp(b).resize(size, size, { fit: 'fill' }).toColourspace('b-w').raw().toBuffer()
        : Buffer.alloc(size * size, fallback)
    }
    const [ao, rough, metal] = await Promise.all([channel(pick(['AO']), 255), channel(pick(['Rough', 'rough']), 200), channel(metalFile, 0)])
    const raw = Buffer.alloc(size * size * 3)
    for (let i = 0; i < size * size; i++) { raw[i * 3] = ao[i]; raw[i * 3 + 1] = rough[i]; raw[i * 3 + 2] = metal[i] }
    arm = await sharp(raw, { raw: { width: size, height: size, channels: 3 } }).png().toBuffer()
  }
  const disp = await load(pick(['Displacement'], '1k'))

  const out: [string, Buffer][] = [
    ['diff.webp', await webp(diff!, 86)],
    ['nor.webp', await webp(nor!, 90)],
    ['arm.webp', await webp(arm, 86)],
  ]
  if (disp) out.push(['disp.webp', await sharp(disp).resize(1024, 1024, { fit: 'inside' }).toColourspace('b-w').webp({ quality: 86 }).toBuffer()])
  for (const [name, data] of out) await atomic(join(LIB, 'surfaces', id, name), data)
  const bytes = out.reduce((s, [, d]) => s + d.length, 0)
  const [w, h] = (info.dimensions ?? [1000, 1000]).map((d: number) => +(d / 1000).toFixed(3))
  await atomic(metaPath('surface', id), JSON.stringify({
    name: info.name, metres: [w, h], metal: !!metalFile, displacement: !!disp, bytes, res, tags: tagsOf(info),
  }))
  console.log(`surface ${id}: ${w} x ${h} m tile, ${mb(bytes)}`)
}

// ---------- hdri ----------

async function getHdri(id: string, res: Res) {
  const [info, files] = await Promise.all([
    get(`${API}/info/${id}`).then((r) => r.json() as any),
    get(`${API}/files/${id}`).then((r) => r.json() as any),
  ])
  const file = files.hdri?.[res]?.hdr
  if (!file) throw new Error(`${id} has no ${res} .hdr (is it an hdri?)`)
  const data = await download(file)
  await atomic(join(LIB, 'hdri', `${id}.hdr`), data)
  await atomic(metaPath('hdri', id), JSON.stringify({ name: info.name, bytes: data.length, res, tags: tagsOf(info) }))
  console.log(`hdri ${id}: ${res}, ${mb(data.length)}`)
}

// ---------- cli ----------

const mb = (n: number) => `${(n / 1048576).toFixed(1)} MB`

export async function install(kind: Kind, id: string, o: Opts) {
  if (!/^[A-Za-z0-9_-]+$/.test(id)) throw new Error(`bad id: ${id}`)
  await locked(`${kind}-${id}`, async () => {
    const have = await readJson(metaPath(kind, id))
    const file = kind === 'model' ? join(LIB, 'models', `${id}.glb`)
      : kind === 'surface' ? join(LIB, 'surfaces', id, 'arm.webp') : join(LIB, 'hdri', `${id}.hdr`)
    // never silently downgrade what someone else already upgraded
    if (!o.force && have && existsSync(file) && (!o.res || PX[have.res as Res] >= PX[o.res])) {
      console.log(`${kind} ${id}: already installed (${have.res})`)
      return
    }
    const res = o.res ?? DEFAULT_RES[kind]
    if (kind === 'model') await getModel(id, res, o)
    else if (kind === 'surface') await getSurface(id, res)
    else await getHdri(id, res)
  })
}

async function list(type: 'models' | 'textures' | 'hdris'): Promise<Record<string, any>> {
  const path = join(DATA, `${type}.json`)
  const fresh = await stat(path).then((s) => Date.now() - s.mtimeMs < 6 * 3600e3, () => false)
  if (fresh) return readJson(path)
  const text = await (await get(`${API}/assets?type=${type}`)).text()
  await atomic(path, text)
  return JSON.parse(text)
}

async function search(words: string[]) {
  const needles = words.map((w) => w.toLowerCase())
  for (const [kind, type] of [['model', 'models'], ['surface', 'textures'], ['hdri', 'hdris']] as const) {
    const hits = Object.entries(await list(type))
      .filter(([id, a]) => {
        const hay = [id, a.name, ...(a.categories ?? []), ...(a.tags ?? []), a.category ?? ''].join(' ').toLowerCase()
        return needles.every((n) => hay.includes(n))
      })
      .sort((a, b) => b[1].download_count - a[1].download_count)
    if (!hits.length) continue
    console.log(`\n${kind} (${hits.length})`)
    for (const [id, a] of hits.slice(0, 40)) {
      const have = existsSync(metaPath(kind, id)) ? '*' : ' '
      const extra = kind === 'model' ? `${a.polycount} tris, ${a.dimensions.map((d: number) => (d / 1000).toFixed(2)).join('x')} m (w d h)`
        : kind === 'surface' ? `${a.dimensions.map((d: number) => (d / 1000).toFixed(1)).join('x')} m` : ''
      console.log(`${have} ${id.padEnd(34)} ${extra.padEnd(34)} ${(a.tags ?? []).slice(0, 6).join(', ')}`)
    }
  }
  console.log('\n* = installed')
}

const usage = `usage:
  bun tools/get.ts model|surface|hdri <id...> [--res 1k|2k|4k] [--tris N] [--force]
  bun tools/get.ts search <words...>
  bun tools/get.ts catalog          rebuild src/core/assets.gen.ts, docs/ASSETS.md and credits
  bun tools/get.ts docs             the same, plus the contact sheets docs/assets-*.jpg`

if (import.meta.main) {
  const args = process.argv.slice(2)
  const flag = (name: string) => {
    const i = args.indexOf(name)
    return i < 0 ? undefined : args.splice(i, 2)[1]
  }
  const res = flag('--res') as Res | undefined
  const tris = Number(flag('--tris')) || undefined
  const fi = args.indexOf('--force')
  const force = fi >= 0 && !!args.splice(fi, 1)
  const [cmd, ...rest] = args
  if (res && !PX[res]) { console.error(usage); process.exit(1) }

  if (cmd === 'search' && rest.length) await search(rest)
  else if (cmd === 'catalog') await writeCatalog()
  else if (cmd === 'docs') {
    await writeCatalog()
    for (const [kind, name] of [['model', 'models'], ['surface', 'surfaces'], ['hdri', 'hdri']] as const)
      await locked(`sheet-${kind}`, () => sheet(kind, join(ROOT, `docs/assets-${name}.jpg`)))
  }
  else if (KINDS.includes(cmd as Kind) && rest.length) {
    let failed = 0
    for (const id of rest) {
      try {
        await install(cmd as Kind, id, { res, tris, force })
        await writeCatalog()
      } catch (e: any) {
        failed++
        console.error(`${cmd} ${id}: FAILED: ${e.message}`)
      }
    }
    process.exit(failed ? 1 : 0)
  } else {
    console.error(usage)
    process.exit(1)
  }
}
