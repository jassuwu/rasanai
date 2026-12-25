/** The workers' things and the street's fittings as two meshes with one picture: each stands where it stands, and shares its sheet with the rest. */
import { Document, NodeIO, type Primitive } from '@gltf-transform/core'
import { ALL_EXTENSIONS } from '@gltf-transform/extensions'
import { dequantize, flatten, joinPrimitives, meshopt, mergeDocuments, prune, simplify, transformMesh, unpartition, weld } from '@gltf-transform/functions'
import { MeshoptDecoder, MeshoptEncoder, MeshoptSimplifier } from 'meshoptimizer'
import { renameSync } from 'node:fs'
import sharp from 'sharp'
import { matrix, type At } from '../make.ts'

const root = new URL('../../../', import.meta.url).pathname
await Promise.all([MeshoptDecoder.ready, MeshoptEncoder.ready, MeshoptSimplifier.ready])
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder, 'meshopt.encoder': MeshoptEncoder })
const SHEET = 2048, T = 512

/** material name -> x, y, size on the sheet, in tiles of 512 */
const TILE: Record<string, [number, number, number]> = {
  cement_bag: [0, 0, 2], plastic_monobloc_chair_01: [2, 0, 1], plastic_thermos: [3, 0, 1], wooden_broom: [2, 1, 1], wooden_broom_bristles: [3, 1, 1],
  covered_car: [0, 2, 1], metal_trash_can: [1, 2, 1], metal_trash_can_rust: [2, 2, 1], utility_box_01: [3, 2, 1], water_manhole_cover: [0, 3, 1], street_lamp_01: [1, 3, 1], large_iron_gate: [2, 3, 1],
}
const gate = (z: number): At => ({ x: -1.41, y: -0.03, z, ry: Math.PI / 2, s: 0.44 })
const PLACE: [string, 'near' | 'far', number, At[]][] = [
  ['cement_bag', 'near', 1, [{ x: -1.02, y: -0.05, z: -0.18, ry: 1.45, rz: 0.02 }]],
  ['plastic_monobloc_chair_01', 'near', 1, [{ x: 1.32, y: -0.05, z: -1.35, ry: -0.7 }]],
  ['plastic_thermos', 'near', 1, [{ x: 1.3, y: 0.4, z: -1.33, ry: 1 }]],
  ['wooden_broom', 'near', 1, [{ x: -1.24, y: -0.06, z: -1.9, ry: 1.5, rx: -0.12 }]],
  ['water_manhole_cover', 'near', 0.5, [{ x: 3.6, y: -0.18, z: -2.6 }]],
  ['street_lamp_01', 'near', 1, [{ x: -1.06, y: -0.05, z: -4.35, ry: Math.PI / 2 }]],
  ['large_iron_gate', 'near', 0.5, [gate(-5.5)]],
  ['covered_car', 'far', 0.35, [{ x: 3.0, y: -0.14, z: -9.2, ry: 0.02 }]],
  ['metal_trash_can', 'far', 0.4, [{ x: -1.2, y: -0.04, z: -7.6, ry: 1.35, s: 0.8 }]],
  ['utility_box_01', 'far', 0.6, [{ x: -1.08, y: -0.04, z: -11.6, ry: Math.PI / 2 }]],
  ['street_lamp_01', 'far', 0.4, [{ x: 1.52, y: -0.05, z: -24, ry: -Math.PI / 2 }, { x: 1.52, y: -0.05, z: -44, ry: -Math.PI / 2 }, { x: 8.9, y: 0, z: -15, ry: Math.PI / 2 }, { x: 8.9, y: 0, z: -34, ry: Math.PI / 2 }]],
  ['large_iron_gate', 'far', 0.2, [gate(-22.8), gate(-38.8)]],
]
const layers = { diff: [] as any[], nor: [] as any[], orm: [] as any[] }
const drawn = new Set<string>()
const all = new Document(), scene = all.createScene('props'), buffer = all.createBuffer()
const bins: Record<string, Primitive[]> = { near: [], far: [], glass: [] }
for (const [id, where, share, spots] of PLACE) {
  const d = await io.read(`${root}public/lib/models/${id}.glb`)
  await d.transform(dequantize(), flatten(), weld())
  if (share < 1) await d.transform(simplify({ simplifier: MeshoptSimplifier, ratio: share, error: 0.004 }))
  for (const m of d.getRoot().listMaterials()) {
    const name = m.getName(), t = TILE[name]
    if (!t || drawn.has(name)) { if (!t) console.log('  no tile for', name); continue }
    drawn.add(name)
    const side = t[2] * T, at = { left: t[0] * T, top: t[1] * T }
    const fit = (img: Uint8Array | null | undefined) => (img ? sharp(img).resize(side, side, { kernel: 'lanczos3' }) : null)
    const c = fit(m.getBaseColorTexture()?.getImage()), n = fit(m.getNormalTexture()?.getImage()), r = fit(m.getMetallicRoughnessTexture()?.getImage())
    const raw = async (x: any, alpha: boolean) => { const y = alpha ? x.ensureAlpha() : x.removeAlpha(); return { side, ...at, px: await y.toColourspace('srgb').raw().toBuffer() } }
    if (c) layers.diff.push(await raw(c, true))
    if (n) layers.nor.push(await raw(n, false))
    if (r) { const l = await raw(r, false); if (m.getMetallicFactor() === 0) for (let i = 2; i < l.px.length; i += 3) l.px[i] = 0; layers.orm.push(l) }
    console.log(' ', name, 'metal', m.getMetallicFactor(), 'rough', m.getRoughnessFactor(), m.getAlphaMode(), 'colour', m.getBaseColorFactor().map((v) => +v.toFixed(2)).join(), c ? '' : 'NO COLOUR', n ? '' : 'NO NORMAL', r ? '' : 'NO ROUGH')
  }
  let lo = 9, hi = -9, count = 0
  const map = mergeDocuments(all, d)
  for (const node of d.getRoot().listNodes()) {
    const mesh = node.getMesh()
    if (!mesh) continue
    for (const spot of spots) {
      const own = (map.get(mesh) as any).clone()
      own.listPrimitives().forEach((p: Primitive) => { const q = p.clone(); for (const sem of q.listSemantics()) q.setAttribute(sem, ['POSITION', 'NORMAL', 'TEXCOORD_0'].includes(sem) ? p.getAttribute(sem)!.clone() : null); q.setIndices(p.getIndices()!.clone()); own.removePrimitive(p); own.addPrimitive(q) })
      transformMesh(own, node.getWorldMatrix())
      transformMesh(own, matrix(spot).toArray() as any)
      for (const p of own.listPrimitives() as Primitive[]) {
        const name = p.getMaterial()!.getName(), uv = p.getAttribute('TEXCOORD_0')!, glass = /glass/.test(name), t = TILE[name] ?? TILE.street_lamp_01, e = [0, 0]
        for (let i = 0; i < uv.getCount(); i++) {
          uv.getElement(i, e); lo = Math.min(lo, e[0], e[1]); hi = Math.max(hi, e[0], e[1])
          const inset = 1.5 / (t[2] * T), k = (v: number) => Math.min(1 - inset, Math.max(inset, v))
          uv.setElement(i, [(t[0] + k(e[0]) * t[2]) / 4, (t[1] + k(e[1]) * t[2]) / 4])
        }
        count += p.getIndices()!.getCount() / 3
        bins[glass ? 'glass' : where].push(p)
      }
    }
  }
  console.log(id, where, Math.round(count), 'tris, uv', lo.toFixed(3), hi.toFixed(3))
}
/** Tiles copied in whole, cut-out edges and all. */
const lay = (ground: number[], list: { left: number; top: number; side: number; px: Buffer }[]) => {
  const n = ground.length, out = Buffer.alloc(SHEET * SHEET * n)
  for (let i = 0; i < out.length; i += n) for (let k = 0; k < n; k++) out[i + k] = ground[k]
  for (const l of list) for (let y = 0; y < l.side; y++) l.px.copy(out, ((l.top + y) * SHEET + l.left) * n, y * l.side * n, (y + 1) * l.side * n)
  return sharp(out, { raw: { width: SHEET, height: SHEET, channels: n as 3 | 4 } })
}
const diff = await lay([90, 88, 84, 255], layers.diff).webp({ quality: 84, alphaQuality: 90 }).toBuffer()
const nor = await lay([128, 128, 255], layers.nor).webp({ quality: 90 }).toBuffer(), orm = await lay([255, 200, 0], layers.orm).webp({ quality: 84 }).toBuffer()
const pic = (name: string, b: Buffer) => all.createTexture(name).setImage(new Uint8Array(b)).setMimeType('image/webp')
for (const n of all.getRoot().listNodes()) n.dispose()
for (const sc of all.getRoot().listScenes()) if (sc !== scene) sc.dispose()
const paint = all.createMaterial('props').setBaseColorTexture(pic('diff', diff)).setNormalTexture(pic('nor', nor)).setMetallicRoughnessTexture(pic('orm', orm)).setMetallicFactor(1).setRoughnessFactor(1).setAlphaMode('MASK').setAlphaCutoff(0.5)
const glassM = all.createMaterial('glass')
for (const [name, list] of Object.entries(bins)) {
  for (const p of list) { p.setMaterial(null); for (const sem of p.listSemantics()) p.getAttribute(sem)!.setBuffer(buffer); p.getIndices()!.setBuffer(buffer) }
  const one = joinPrimitives(list)
  one.setMaterial(name === 'glass' ? glassM : paint)
  if (name === 'glass') one.setAttribute('TEXCOORD_0', null)
  scene.addChild(all.createNode(name).setMesh(all.createMesh(name).addPrimitive(one)))
}
await all.transform(prune(), unpartition(), meshopt({ encoder: MeshoptEncoder, level: 'high', quantizeTexcoord: 14 }))
const bytes = await io.writeBinary(all), to = `${root}public/worlds/cement/props.glb`
await Bun.write(to + '.tmp', bytes)
renameSync(to + '.tmp', to)
await sharp(diff).flatten({ background: '#f0f' }).resize(1024).jpeg().toFile(`${root}.shots/cement/sheet-diff.jpg`)
console.log((bytes.length / 1e6).toFixed(2), 'MB')
